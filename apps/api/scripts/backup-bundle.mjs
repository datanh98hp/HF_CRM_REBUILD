import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, realpath, writeFile, cp, readdir } from 'node:fs/promises';
import { dirname, resolve, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import dotenv from 'dotenv';
import { encryptBackupStream, decryptBackupStream, parseBackupKey } from './backup-crypto.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const environments = ['dev', 'test', 'prod', 'prod-local'];
const filesFor = (env) => env === 'prod-local'
  ? ['docker-compose.yml', 'docker-compose.prod.yml', 'docker-compose.prod-local.yml']
  : ['docker-compose.yml', `docker-compose.${env}.yml`];
const parseArgs = (argv) => {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i]?.startsWith('--') || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('Invalid arguments');
    args[argv[i].slice(2)] = argv[i + 1];
  }
  return args;
};
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error((result.stderr || `${command} failed`).trim());
  return result.stdout;
}
function composeArgs(env, project, envFile) {
  return ['compose', '--project-name', project, '--env-file', envFile,
    ...filesFor(env).flatMap((file) => ['-f', resolve(root, file)])];
}
function compose(base, ...args) { return run('docker', [...base, ...args]); }
function tarPath(path) {
  if (process.platform !== 'win32') return path;
  const normalized = path.replace(/\\/g, '/');
  const drivePath = /^([a-z]):\/(.*)$/i.exec(normalized);
  return drivePath ? `/${drivePath[1].toLowerCase()}/${drivePath[2]}` : normalized;
}
function runTar(args) { return run('tar', args, { cwd: root }); }
function storagePaths(env, values) {
  const configured = [values.MINIO_ENDPOINT, values.MINIO_ACCESS_KEY, values.MINIO_SECRET_KEY, values.MINIO_BUCKET].some(Boolean);
  if (configured) throw new Error('MinIO/S3 is configured. Back up the object bucket separately; local bundle mode is unavailable.');
  const raw = [
    { archive: 'contracts-current', path: `./data/${env}/storage/contracts-docs` },
    { archive: 'contracts-legacy', path: `./data/${env}/storage/legacy-contracts` },
    { archive: 'task-evidence', path: `./data/${env}/storage/task-evidence` },
    { archive: 'customer-import', path: `./data/${env}/storage/customer-import` },
  ];
  const seen = new Set();
  return raw.map((item) => ({ ...item, path: resolve(root, item.path) }))
    .filter((item) => !seen.has(item.path) && seen.add(item.path));
}
function assertArchivePath(path, backupDir) {
  const rel = relative(backupDir, path);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`)) throw new Error('Backup file must be inside repository backup/');
}
async function runStream(command, args, input, output) {
  const child = spawn(command, args, { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
  const exit = new Promise((resolveExit, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => resolveExit({ code, signal }));
  });
  let streamError;
  try { await pipeline(input, child.stdin); } catch (error) { streamError = error; }
  const result = await exit;
  if (streamError) throw streamError;
  if (result.code !== 0) throw new Error(`${command} failed (${result.code ?? result.signal})`);
}
async function encryptToFile(sourcePath, outputPath, key) {
  await encryptBackupStream(createReadStream(sourcePath), createWriteStream(outputPath, { flags: 'wx', mode: 0o600 }), key);
}
function validateTarMembers(archivePath, allowed) {
  const entries = runTar(['-tzf', tarPath(archivePath)]).split(/\r?\n/).filter(Boolean);
  for (const entry of entries) {
    const normalized = entry.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
    const parts = normalized.split('/');
    if (!normalized || normalized.startsWith('/') || parts.some((part) => !part || part === '..') || !allowed(normalized)) {
      throw new Error('Backup archive contains an unsafe or unexpected path');
    }
  }
}
async function replaceDirectory(source, destination) {
  await mkdir(destination, { recursive: true });
  for (const entry of await readdir(destination)) await rm(join(destination, entry), { recursive: true, force: true });
  await cp(source, destination, { recursive: true, force: true, preserveTimestamps: true });
}
function swapDatabase(base, user, targetName, stageName, previousName) {
  const q = (name) => `"${name}"`;
  const sql = (statement) => compose(base, 'exec', '-T', 'postgres', 'psql', '-X', '--set=ON_ERROR_STOP=1', '--username', user, '--dbname', 'template1', '--command', statement);
  let blocked = false;
  let oldRenamed = false;
  try {
    sql(`ALTER DATABASE ${q(targetName)} WITH ALLOW_CONNECTIONS false`); blocked = true;
    sql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('${targetName}', '${stageName}') AND pid <> pg_backend_pid()`);
    sql(`ALTER DATABASE ${q(targetName)} RENAME TO ${q(previousName)}`); oldRenamed = true;
    sql(`ALTER DATABASE ${q(stageName)} RENAME TO ${q(targetName)}`);
    return;
  } catch (error) {
    try {
      if (oldRenamed) { sql(`ALTER DATABASE ${q(previousName)} RENAME TO ${q(targetName)}`); oldRenamed = false; }
      if (blocked) sql(`ALTER DATABASE ${q(targetName)} WITH ALLOW_CONNECTIONS true`);
    } catch (rollbackError) {
      throw new Error(`DB swap failed; recover original=${oldRenamed ? previousName : targetName}, restored=${stageName}. Rollback error: ${rollbackError.message}`);
    }
    throw error;
  }
}
async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { operation, environment: env } = args;
  const project = args['project-name'];
  if (!['backup', 'restore'].includes(operation) || !environments.includes(env) || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(project ?? '')) throw new Error('Specify valid --operation, --environment, and --project-name');
  const envFile = resolve(root, env === 'prod-local' ? '.env.prod.local' : `.env.${env}`);
  const values = dotenv.parse(await readFile(envFile));
  const loaded = dotenv.config({ path: envFile }).parsed ?? values;
  const database = process.env.POSTGRES_DB || loaded.POSTGRES_DB;
  const user = process.env.POSTGRES_USER || loaded.POSTGRES_USER;
  const key = parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY?.trim() || loaded.BACKUP_ENCRYPTION_KEY);
  if (!database || !/^[a-z\d_-]{1,63}$/i.test(database) || !user) throw new Error('Selected environment needs valid POSTGRES_DB and POSTGRES_USER');
  const stores = storagePaths(env, values);
  const cargs = composeArgs(env, project, envFile);
  const actual = compose(cargs, 'exec', '-T', 'postgres', 'sh', '-c', 'printf "%s" "$POSTGRES_DB"').trim();
  if (actual !== database) throw new Error('Compose PostgreSQL database does not match selected environment');
  const backupDir = resolve(root, 'backup');
  await mkdir(backupDir, { recursive: true });

  if (operation === 'backup') {
    const file = `finance-crm-${env}-${new Date().toISOString().replace(/[:.]/g, '-')}.bundle.enc`;
    const output = join(backupDir, file);
    const partial = `${output}.partial`;
    const stage = join(backupDir, `.bundle-${process.pid}-${Date.now()}`);
    await mkdir(stage);
    let servicesStopped = false;
    try {
      for (const store of stores) await mkdir(store.path, { recursive: true });
      compose(cargs, 'stop', 'api', 'worker');
      servicesStopped = true;
      const dumpPath = join(stage, 'database.dump');
      const pgDump = spawn('docker', [...cargs, 'exec', '-T', 'postgres', 'sh', '-c', 'exec pg_dump --format=custom --no-owner --no-acl -U "$POSTGRES_USER" "$POSTGRES_DB"'], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
      const dumpExit = new Promise((resolveExit, reject) => { pgDump.once('error', reject); pgDump.once('close', (code) => resolveExit(code)); });
      await pipeline(pgDump.stdout, createWriteStream(dumpPath, { flags: 'wx', mode: 0o600 }));
      if (await dumpExit !== 0) throw new Error('pg_dump failed');
      const tarArgs = ['-czf', tarPath(join(stage, 'files.tar.gz'))];
      for (const store of stores) tarArgs.push('-C', tarPath(dirname(store.path)), store.path.split(/[\\/]/).at(-1));
      runTar(tarArgs);
      const manifest = {
        format: 'hf-crm-backup-bundle-v1', environment: env, database,
        createdAt: new Date().toISOString(), files: stores.map((store) => ({ name: store.archive, path: relative(root, store.path).split(sep).join('/') })),
      };
      await writeFile(join(stage, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
      const archivePath = join(stage, 'bundle.tar.gz');
      const packArgs = ['-czf', tarPath(archivePath), '-C', tarPath(stage), 'database.dump', 'files.tar.gz', 'manifest.json'];
      runTar(packArgs);
      await compose(cargs, 'start', 'api', 'worker');
      servicesStopped = false;
      await encryptToFile(archivePath, partial, key);
      await rename(partial, output);
      process.stdout.write(`Encrypted DB and local documents backup written: ${output}\n`);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    } finally {
      if (servicesStopped) {
        try { compose(cargs, 'start', 'api', 'worker'); }
        catch (error) { process.stderr.write(`CRITICAL: API/worker restart failed: ${error.message}\n`); }
      }
      await rm(stage, { recursive: true, force: true });
    }
    return;
  }

  const archivePath = resolve(root, args.file ?? '');
  assertArchivePath(archivePath, backupDir);
  const backupReal = await realpath(backupDir);
  const archiveReal = await realpath(archivePath);
  const actualRelative = relative(backupReal, archiveReal);
  if (actualRelative === '..' || actualRelative.startsWith(`..${sep}`) || !(await stat(archiveReal)).isFile()) throw new Error('Backup must be a file inside repository backup/');
  const stage = join(backupDir, `.restore-${process.pid}-${Date.now()}`);
  await mkdir(stage);
  let dbCreated = false;
  let servicesStopped = false;
  let activated = false;
  let stagingDb;
  let previousDb;
  try {
    const decrypted = join(stage, 'bundle.tar.gz');
    const decryptOutput = createWriteStream(decrypted, { flags: 'wx', mode: 0o600 });
    await pipeline(decryptBackupStream(createReadStream(archiveReal), key), decryptOutput);
    validateTarMembers(decrypted, (entry) => ['database.dump', 'files.tar.gz', 'manifest.json'].includes(entry));
    runTar(['-xzf', tarPath(decrypted), '-C', tarPath(stage)]);
    const manifest = JSON.parse(await readFile(join(stage, 'manifest.json'), 'utf8'));
    if (manifest.format !== 'hf-crm-backup-bundle-v1' || manifest.environment !== env || manifest.database !== database) throw new Error('Backup environment/database does not match restore target');
    const dbDump = join(stage, 'database.dump');
    const filesTar = join(stage, 'files.tar.gz');
    if (!(await stat(dbDump)).isFile() || !(await stat(filesTar)).isFile()) throw new Error('Backup bundle is incomplete');
    const manifestStores = new Map(manifest.files.map((item) => [item.name, item]));
    for (const store of stores) {
      const entry = manifestStores.get(store.archive);
      if (!entry || entry.path !== relative(root, store.path).split(sep).join('/')) throw new Error(`Backup storage path mismatch: ${store.archive}`);
    }
    const extractedFiles = join(stage, 'files');
    await mkdir(extractedFiles);
    const storageRoots = new Set(stores.map((store) => store.path.split(/[\\/]/).at(-1)));
    validateTarMembers(filesTar, (entry) => {
      const [storageRoot] = entry.split('/');
      return storageRoots.has(storageRoot);
    });
    runTar(['-xzf', tarPath(filesTar), '-C', tarPath(extractedFiles)]);
    for (const store of stores) {
      const source = join(extractedFiles, store.path.split(/[\\/]/).at(-1));
      if (!(await stat(source)).isDirectory()) throw new Error(`Backup is missing storage: ${store.archive}`);
    }

    const restoreId = `${process.pid}_${Date.now()}`;
    stagingDb = `restore_stage_${restoreId}`;
    previousDb = `restore_previous_${restoreId}`;
    compose(cargs, 'stop', 'api', 'worker');
    servicesStopped = true;
    compose(cargs, 'exec', '-T', 'postgres', 'createdb', '--username', user, stagingDb);
    dbCreated = true;
    const pgRestore = spawn('docker', [...cargs, 'exec', '-T', 'postgres', 'sh', '-c', 'exec pg_restore --exit-on-error --no-owner --no-acl --username="$2" --dbname="$1"', 'restore', stagingDb, user], { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
    await pipeline(createReadStream(dbDump), pgRestore.stdin);
    const restoreCode = await new Promise((resolveExit, reject) => { pgRestore.once('error', reject); pgRestore.once('close', resolveExit); });
    if (restoreCode !== 0) throw new Error(`pg_restore failed (${restoreCode})`);

    const fileTarArgs = ['-czf', tarPath(join(stage, 'pre-restore.tar.gz'))];
    for (const store of stores) fileTarArgs.push('-C', tarPath(dirname(store.path)), store.path.split(/[\\/]/).at(-1));
    runTar(fileTarArgs);
    let filesApplied = false;
    let swapped = false;
    try {
      for (const store of stores) {
        const source = join(extractedFiles, store.path.split(/[\\/]/).at(-1));
        await replaceDirectory(source, store.path);
      }
      filesApplied = true;
      swapDatabase(cargs, user, database, stagingDb, previousDb);
      swapped = true;
      activated = true;
      dbCreated = false;
      // Preserve the previous database until an operator explicitly removes it.
    } catch (error) {
      if (swapped) {
        throw new Error(`Database was activated but final cleanup failed. Current DB=${database}, previous DB=${previousDb}. ${error.message}`);
      }
      if (!activated && filesApplied) {
        try {
          const oldFiles = join(stage, 'old-files');
          await mkdir(oldFiles);
          runTar(['-xzf', tarPath(join(stage, 'pre-restore.tar.gz')), '-C', tarPath(oldFiles)]);
          for (const store of stores) {
            const restored = join(oldFiles, store.path.split(/[\\/]/).at(-1));
            await replaceDirectory(restored, store.path);
          }
        } catch (rollbackError) {
          throw new Error(`Restore failed and file rollback also failed. Staging DB ${stagingDb} retained. ${rollbackError.message}`);
        }
      }
      throw error;
    }
    process.stdout.write(`Restored database and local file stores for ${env}. Previous database retained as ${previousDb} for recovery; remove it after validation.\n`);
  } finally {
    if (dbCreated) {
      try { compose(cargs, 'exec', '-T', 'postgres', 'dropdb', '--force', '--username', user, stagingDb); }
      catch (error) { process.stderr.write(`Could not remove staging database ${stagingDb}: ${error.message}\n`); }
    }
    if (servicesStopped) {
      try { compose(cargs, 'start', 'api', 'worker'); }
      catch (error) { process.stderr.write(`CRITICAL: API/worker restart failed: ${error.message}\n`); }
    }
    await rm(stage, { recursive: true, force: true });
  }
}

main().catch((error) => { process.stderr.write(`${error instanceof Error ? error.message : 'Backup bundle failed'}\n`); process.exitCode = 1; });
