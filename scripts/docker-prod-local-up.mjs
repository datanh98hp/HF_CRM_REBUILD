import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { access, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = resolve(repoRoot, '.env.prod.local');
const examplePath = resolve(repoRoot, '.env.prod.local.example');

async function ensureLocalEnvironment() {
  try {
    await access(envPath);
    return;
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  const lines = (await readFile(examplePath, 'utf8')).split(/\r?\n/);
  const secrets = new Map([
    ['POSTGRES_PASSWORD', randomBytes(32).toString('base64url')],
    ['AUTH_ACCESS_TOKEN_SECRET', randomBytes(48).toString('base64url')],
    ['BOOTSTRAP_ADMIN_PASSWORD', `Crm-${randomBytes(24).toString('base64url')}9!`],
    ['BACKUP_ENCRYPTION_KEY', randomBytes(32).toString('base64')],
  ]);

  for (const [key, value] of secrets) {
    const matches = lines.reduce((indices, line, index) => {
      if (line.startsWith(`${key}=`)) indices.push(index);
      return indices;
    }, []);
    if (matches.length !== 1) {
      throw new Error(`Expected exactly one ${key} entry in .env.prod.local.example`);
    }
    lines[matches[0]] = `${key}=${value}`;
  }

  try {
    await writeFile(envPath, lines.join('\n'), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    process.stdout.write('Created .env.prod.local with generated local secrets.\n');
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
  }
}

function readEnvValue(contents, key, fallback) {
  const line = contents.split(/\r?\n/).find((entry) => entry.startsWith(`${key}=`));
  if (!line) return fallback;
  return line.slice(key.length + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
}

function replicaCount(raw, key) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 20) {
    throw new Error(`${key} must be an integer between 1 and 20 in .env.prod.local`);
  }
  return String(value);
}

async function main() {
  await ensureLocalEnvironment();
  const envContents = await readFile(envPath, 'utf8');
  const validation = spawnSync('node', ['scripts/validate-compose-data.mjs', 'prod-local'], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (validation.error) throw validation.error;
  if (validation.status !== 0) {
    process.exitCode = validation.status ?? 1;
    return;
  }
  const apiReplicas = replicaCount(readEnvValue(envContents, 'API_REPLICAS', '2'), 'API_REPLICAS');
  const workerReplicas = replicaCount(readEnvValue(envContents, 'WORKER_REPLICAS', '2'), 'WORKER_REPLICAS');
  const args = [
    'compose',
    '--env-file', '.env.prod.local',
    '-f', 'docker-compose.yml',
    '-f', 'docker-compose.prod.yml',
    '-f', 'docker-compose.prod-local.yml',
    'up',
    '--build',
    '--scale', `api=${apiReplicas}`,
    '--scale', `worker=${workerReplicas}`,
    '-d',
  ];
  const result = spawnSync('docker', args, { cwd: repoRoot, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}

main().catch((error) => {
  process.stderr.write(`Unable to start production-local: ${error.message}\n`);
  process.exitCode = 1;
});
