#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  bash scripts/backup-restore.sh backup <dev|test|prod|prod-local> [--db-only]
  bash scripts/backup-restore.sh restore <dev|test|prod|prod-local> \
    <backup-file-in-repo-backup>

The matching PostgreSQL Compose service must already be running.
Restore automatically replaces all data in that environment's configured
database; there is no confirmation prompt. Choose the environment carefully.
The existing database is preserved until the backup has been fully restored
to a temporary database. Default bundles include local contract/task files.
MinIO/S3 must be backed up separately; --db-only creates a database-only dump.

Examples:
  bash scripts/backup-restore.sh backup dev
  bash scripts/backup-restore.sh backup test
  bash scripts/backup-restore.sh backup prod
  bash scripts/backup-restore.sh backup prod-local
  bash scripts/backup-restore.sh restore dev \
    backup/finance-crm-dev-2026-12-04T14-30-00-000Z.dump.enc

Replace the sample backup filename with the actual file under backup/.

For a test stack using a non-default PostgreSQL volume, export the same
TEST_POSTGRES_DATA_VOLUME_NAME used when that stack was started.
COMPOSE_PROJECT_NAME may override the environment's default Compose project.
EOF
}

fail() {
  printf '%s\n' "$1" >&2
  usage >&2
  exit 2
}

if [[ ${1:-} == "-h" || ${1:-} == "--help" ]]; then
  usage
  exit 0
fi

if [[ $# -lt 2 ]]; then
  fail "Missing operation or environment."
fi

operation=$1
environment=$2

case "$environment" in
  dev) default_project=hf_crm ;;
  test) default_project=hf-crm-test ;;
  prod) default_project=hf-crm-prod ;;
  prod-local) default_project=hf-crm-prod-local ;;
  *) fail "Unsupported environment: $environment" ;;
esac

project_name=${COMPOSE_PROJECT_NAME:-$default_project}
if [[ ! $project_name =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ ]]; then
  fail "Invalid Compose project name."
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd -- "$script_dir/.." && pwd)
cd "$repo_root"

case "$operation" in
  backup)
    if [[ $# -eq 3 && $3 == "--db-only" ]]; then
      exec node apps/api/scripts/backup-postgres.mjs \
        --environment "$environment" \
        --project-name "$project_name"
    fi
    if [[ $# -ne 2 ]]; then
      fail "Backup accepts an environment and optional --db-only."
    fi
    exec node apps/api/scripts/backup-bundle.mjs \
      --operation backup \
      --environment "$environment" \
      --project-name "$project_name"
    ;;
  restore)
    if [[ $# -ne 3 ]]; then
      fail "Restore requires exactly one backup file."
    fi
    exec node apps/api/scripts/backup-bundle.mjs \
      --operation restore \
      --environment "$environment" \
      --project-name "$project_name" \
      --file "$3"
    ;;
  *)
    fail "Unsupported operation: $operation"
    ;;
esac
