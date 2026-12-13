import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { pipeline } from 'node:stream/promises';
import { decryptBackupStream, parseBackupKey } from './backup-crypto.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

class DatabaseSwapRecoveryError extends Error {}

function parseArguments(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    if (!name.startsWith('--') || !argv[index + 1] || argv[index + 1].startsWith('--')) {
      throw new Error('Expected --environment, --project-name, and --file');
    }
    result[name.slice(2)] = argv[index + 1];
    index += 1;
  }
  return result;
}

function composeFilesForEnvironment(environment) {
  if (environment === 'prod-local') {
    return ['docker-compose.yml', 'docker-compose.prod.yml', 'docker-compose.prod-local.yml'];
  }
  return ['docker-compose.yml', `docker-compose.${environment}.yml`];
}

function composeArguments(projectName, envFile, composeFiles) {
  return [
    'compose',
    '--project-name', projectName,
    '--env-file', envFile,
    ...composeFiles.flatMap((file) => ['-f', resolve(repositoryRoot, file)]),
  ];
}

function assertComposeTarget(composeArgs, expectedDatabase) {
  const result = spawnSync('docker', [
    ...composeArgs,
    'exec', '-T', 'postgres', 'sh', '-c', 'printf "%s" "$POSTGRES_DB"',
  ], { encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Cannot reach the selected Compose PostgreSQL service');
  if (result.stdout.trim() !== expectedDatabase) {
    throw new Error('Compose PostgreSQL database does not match the selected environment file');
  }
}

function runPostgresCommand(composeArgs, command, failureMessage) {
  const result = spawnSync('docker', [
    ...composeArgs, 'exec', '-T', 'postgres', ...command,
  ], { stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(failureMessage);
}

function runSql(composeArgs, databaseUser, sql, failureMessage) {
  runPostgresCommand(composeArgs, [
    'psql', '-X', '--set=ON_ERROR_STOP=1',
    '--username', databaseUser, '--dbname', 'template1',
    '--command', sql,
  ], failureMessage);
}

function quoteIdentifier(identifier) {
  return `"${identifier}"`;
}

function announceOverwrite(environment, databaseName) {
  process.stdout.write(`WARNING: this will replace all data in the ${environment} database "${databaseName}".\n`);
}

async function restoreArchive(composeArgs, backupPath, key, databaseUser, targetDatabase) {
  const restore = spawn('docker', [
    ...composeArgs,
    'exec', '-T', 'postgres', 'sh', '-c',
    'exec pg_restore --exit-on-error --no-owner --no-acl --username="$2" --dbname="$1"',
    'restore', targetDatabase, databaseUser,
  ], { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
  const restoreExit = new Promise((resolveExit, rejectExit) => {
    restore.once('error', rejectExit);
    restore.once('close', (code, signal) => resolveExit({ code, signal }));
  }).then(
    (result) => ({ result }),
    (error) => ({ error }),
  );

  let pipelineError;
  try {
    await pipeline(decryptBackupStream(createReadStream(backupPath), key), restore.stdin);
  } catch (error) {
    pipelineError = error;
  }

  const outcome = await restoreExit;
  if (pipelineError) throw pipelineError;
  if ('error' in outcome) throw outcome.error;
  if (outcome.result.code !== 0) {
    throw new Error(`pg_restore failed (exit ${outcome.result.code ?? outcome.result.signal})`);
  }
}

function replaceDatabase(composeArgs, databaseUser, targetDatabase, stagingDatabase, previousDatabase) {
  const target = quoteIdentifier(targetDatabase);
  const staging = quoteIdentifier(stagingDatabase);
  const previous = quoteIdentifier(previousDatabase);
  let targetDisabled = false;
  let previousRenamed = false;

  try {
    runSql(
      composeArgs,
      databaseUser,
      `ALTER DATABASE ${target} WITH ALLOW_CONNECTIONS false`,
      'Could not block new connections to the destination database',
    );
    targetDisabled = true;
    runSql(
      composeArgs,
      databaseUser,
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('${targetDatabase}', '${stagingDatabase}') AND pid <> pg_backend_pid()`,
      'Could not stop connections to the destination database',
    );
    runSql(
      composeArgs,
      databaseUser,
      `ALTER DATABASE ${target} RENAME TO ${previous}`,
      'Could not move the existing database aside',
    );
    previousRenamed = true;
    runSql(
      composeArgs,
      databaseUser,
      `ALTER DATABASE ${staging} RENAME TO ${target}`,
      'Could not activate the restored database',
    );
  } catch (error) {
    try {
      if (previousRenamed) {
        runSql(
          composeArgs,
          databaseUser,
          `ALTER DATABASE ${previous} RENAME TO ${target}`,
          'Could not restore the original database name',
        );
        previousRenamed = false;
        targetDisabled = true;
      }
      if (targetDisabled) {
        runSql(
          composeArgs,
          databaseUser,
          `ALTER DATABASE ${target} WITH ALLOW_CONNECTIONS true`,
          'Could not re-enable connections to the original database',
        );
      }
    } catch (rollbackError) {
      const originalDatabaseLocation = previousRenamed
        ? `Existing data remains under "${previousDatabase}"`
        : `Existing data is under "${targetDatabase}", but connections may remain disabled`;
      throw new DatabaseSwapRecoveryError(
        `Database activation failed. ${originalDatabaseLocation}; restored data remains under "${stagingDatabase}", and automatic rollback failed: ${rollbackError.message}`,
      );
    }
    throw new Error(`Could not activate the restored database; the original database "${targetDatabase}" remains in place. ${error.message}`);
  }

  return previousDatabase;
}

async function main() {
  const args = parseArguments(process.argv.slice(2));
  const environment = args.environment;
  const projectName = args['project-name'];
  if (!['dev', 'test', 'prod', 'prod-local'].includes(environment) || !projectName ||
      !/^[a-z0-9][a-z0-9_-]*$/i.test(projectName)) {
    throw new Error('Specify a valid environment and Compose project');
  }

  const backupDirectory = resolve(repositoryRoot, 'backup');
  const backupPath = resolve(repositoryRoot, args.file ?? '');
  const backupRelativePath = relative(backupDirectory, backupPath);
  if (!args.file || backupRelativePath.startsWith(`..${sep}`) || backupRelativePath === '..' || backupRelativePath === '') {
    throw new Error('The backup file must be inside the repository-root backup directory');
  }
  const resolvedBackupDirectory = await realpath(backupDirectory);
  const resolvedBackupPath = await realpath(backupPath);
  const resolvedBackupRelativePath = relative(resolvedBackupDirectory, resolvedBackupPath);
  if (resolvedBackupRelativePath.startsWith(`..${sep}`) || resolvedBackupRelativePath === '..') {
    throw new Error('The backup file must resolve inside the repository-root backup directory');
  }
  if (!(await stat(resolvedBackupPath)).isFile()) throw new Error('The backup path must be a file');

  const envFileName = environment === 'prod-local' ? '.env.prod.local' : `.env.${environment}`;
  const envFile = resolve(repositoryRoot, envFileName);
  const environmentValues = dotenv.parse(await readFile(envFile));
  dotenv.config({ path: envFile });
  const expectedDatabase = process.env.POSTGRES_DB || environmentValues.POSTGRES_DB;
  const databaseUser = process.env.POSTGRES_USER || environmentValues.POSTGRES_USER;
  if (!expectedDatabase || !/^[a-z0-9_]{1,63}$/i.test(expectedDatabase) || !databaseUser) {
    throw new Error('A valid POSTGRES_DB and POSTGRES_USER are required in the selected environment');
  }
  const key = parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY?.trim() || environmentValues.BACKUP_ENCRYPTION_KEY);
  const composeArgs = composeArguments(projectName, envFile, composeFilesForEnvironment(environment));
  assertComposeTarget(composeArgs, expectedDatabase);
  announceOverwrite(environment, expectedDatabase);

  const restoreId = `${process.pid}_${randomBytes(6).toString('hex')}`;
  const stagingDatabase = `restore_stage_${restoreId}`;
  const previousDatabase = `restore_previous_${restoreId}`;
  runPostgresCommand(composeArgs, [
    'createdb', '--username', databaseUser, stagingDatabase,
  ], 'Could not create the temporary restore database');

  let activated = false;
  let preserveStagingDatabase = false;
  try {
    await restoreArchive(composeArgs, backupPath, key, databaseUser, stagingDatabase);
    try {
      const previous = replaceDatabase(composeArgs, databaseUser, expectedDatabase, stagingDatabase, previousDatabase);
      activated = true;
      runPostgresCommand(composeArgs, [
        'dropdb', '--force', '--username', databaseUser, previous,
      ], `Restore succeeded, but the previous database "${previous}" could not be removed`);
    } catch (error) {
      if (error instanceof DatabaseSwapRecoveryError) preserveStagingDatabase = true;
      throw error;
    }
  } finally {
    if (!activated && !preserveStagingDatabase) {
      try {
        runPostgresCommand(composeArgs, [
          'dropdb', '--force', '--username', databaseUser, stagingDatabase,
        ], `Could not remove temporary restore database "${stagingDatabase}"`);
      } catch (error) {
        process.stderr.write(`${error.message}\n`);
      }
    }
  }

  process.stdout.write(`Backup restored to database ${expectedDatabase}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Database restore failed'}\n`);
  process.exitCode = 1;
});
