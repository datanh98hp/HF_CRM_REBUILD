#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  bash scripts/backup.sh <dev|test|prod|prod-local> [--db-only]

Create an encrypted backup in the repository's ignored backup/ directory.
Default bundles include the PostgreSQL database and local backend storage.
Use --db-only for a PostgreSQL-only dump. MinIO/S3 must be backed up separately.

Examples:
  bash scripts/backup.sh dev
  bash scripts/backup.sh test --db-only
  bash scripts/backup.sh prod
  bash scripts/backup.sh prod-local

The matching PostgreSQL Compose service must already be running. The script
briefly stops API/worker while capturing database and files, then restarts them.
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

if [[ $# -lt 1 || $# -gt 2 ]]; then
  fail "Backup requires an environment and optional --db-only."
fi

environment=$1
db_only=false
if [[ $# -eq 2 ]]; then
  [[ $2 == "--db-only" ]] || fail "Unsupported backup option: $2"
  db_only=true
fi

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

if [[ $db_only == true ]]; then
  exec node apps/api/scripts/backup-postgres.mjs \
    --environment "$environment" \
    --project-name "$project_name"
fi

exec node apps/api/scripts/backup-bundle.mjs \
  --operation backup \
  --environment "$environment" \
  --project-name "$project_name"
