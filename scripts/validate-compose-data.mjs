import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const environment = process.argv[2];
const environmentConfigs = {
  dev: { envFile: '.env.dev', files: ['docker-compose.yml', 'docker-compose.dev.yml'] },
  test: { envFile: '.env.test', files: ['docker-compose.yml', 'docker-compose.test.yml'] },
  prod: { envFile: '.env.prod', files: ['docker-compose.yml', 'docker-compose.prod.yml'] },
  'prod-local': {
    envFile: '.env.prod.local',
    files: ['docker-compose.yml', 'docker-compose.prod.yml', 'docker-compose.prod-local.yml'],
  },
};

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function runDocker(args) {
  const dockerCommand = process.platform === 'win32' ? 'docker.exe' : 'docker';
  const result = spawnSync(dockerCommand, args, {
    cwd: repoRoot,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (result.stdout) process.stderr.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    throw new Error(`${dockerCommand} ${args.join(' ')} failed with exit code ${result.status ?? 'unknown'}`);
  }
  return result.stdout.trim();
}

function composeArgs(config) {
  return [
    'compose',
    '--env-file',
    config.envFile,
    ...config.files.flatMap((file) => ['-f', file]),
  ];
}

function normalizePath(value) {
  const normalized = resolve(value).replace(/\\/g, '/');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

try {
  const configFiles = environmentConfigs[environment];
  if (!configFiles) {
    throw new Error(`Unknown environment "${environment}". Expected dev, test, prod, or prod-local.`);
  }
  if (!runDocker(['version', '--format', '{{.Server.Version}}'])) {
    throw new Error('Docker Engine is unavailable.');
  }
  if (!existsSync(resolve(repoRoot, configFiles.envFile))) {
    throw new Error(`Missing ${configFiles.envFile}. Configure it before starting ${environment}.`);
  }

  const args = composeArgs(configFiles);
  const composeConfig = JSON.parse(runDocker([...args, 'config', '--format', 'json']));
  const expectedMounts = [
    ['postgres', '/var/lib/postgresql/data', 'postgres'],
    ['redis', '/data', 'redis'],
    ['api', '/app/data/storage/contracts-docs', 'storage/contracts-docs'],
    ['api', '/app/data/storage/legacy-contracts', 'storage/legacy-contracts'],
    ['api', '/app/data/storage/task-evidence', 'storage/task-evidence'],
    ['api', '/app/data/storage/customer-import', 'storage/customer-import'],
    ['worker', '/app/data/storage/task-evidence', 'storage/task-evidence'],
    ['worker', '/app/data/storage/customer-import', 'storage/customer-import'],
  ];
  for (const [service, target, relativePath] of expectedMounts) {
    const mount = composeConfig.services?.[service]?.volumes?.find((item) => item.target === target);
    const expectedSource = normalizePath(resolve(repoRoot, 'data', environment, ...relativePath.split('/')));
    if (mount?.type !== 'bind' || !mount.source || normalizePath(mount.source) !== expectedSource) {
      throw new Error(
        `Refusing to start: ${service}:${target} must bind to ./data/${environment}/${relativePath}.`,
      );
    }
  }

  const existingVolumes = new Set(runDocker(['volume', 'ls', '--format', '{{.Name}}']).split(/\r?\n/));
  const legacyDataVolumes = {
    postgres: `${composeConfig.name}_postgres_data`,
    redis: `${composeConfig.name}_redis_data`,
  };
  for (const service of ['postgres', 'redis', 'api', 'worker']) {
    const containers = runDocker([...args, 'ps', '-a', '-q', service])
      .split(/\r?\n/)
      .filter(Boolean);
    if (containers.length === 0) {
      const legacyVolume = legacyDataVolumes[service];
      if (legacyVolume && existingVolumes.has(legacyVolume)) {
        throw new Error(
          `Refusing to start: orphaned legacy volume "${legacyVolume}" exists without a ${service} container. ` +
            'Verify or migrate its data, then remove that exact volume before retrying.',
        );
      }
      continue;
    }

    const serviceMounts = expectedMounts.filter(([mountService]) => mountService === service);
    for (const container of containers) {
      const mounts = JSON.parse(runDocker(['inspect', '--format', '{{json .Mounts}}', container]));
      for (const [, target, relativePath] of serviceMounts) {
        const mount = mounts.find((item) => item.Destination === target);
        const expectedSource = normalizePath(resolve(repoRoot, 'data', environment, ...relativePath.split('/')));
        if (mount?.Type !== 'bind' || !mount.Source || normalizePath(mount.Source) !== expectedSource) {
          throw new Error(
            `Refusing to start: existing ${service} container ${container} mounts ${target} from ` +
              `"${mount?.Source ?? 'no source'}", not "./data/${environment}/${relativePath}". ` +
              'Compose would replace this container without copying its data.',
          );
        }
      }
    }
  }
} catch (error) {
  fail(error.message);
}
