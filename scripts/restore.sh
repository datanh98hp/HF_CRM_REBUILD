#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  bash scripts/restore.sh <dev|test|prod|prod-local> <backup-file-in-repo-backup>

Restore automatically replaces all data in the selected environment's
configured database and local storage; there is no confirmation prompt.
Choose the environment carefully. The current database remains in service
until the encrypted backup has been verified and restored to a temporary DB.
MinIO/S3 files require a separate approved object-store restore procedure.

Example:
  bash scripts/restore.sh dev \backup/finance-crm-dev-2026-12-08T14-30-00-000Z.bundle.enc

Replace the sample filename with the actual backup file under backup/.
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

if [[ $# -ne 2 ]]; then
  fail "Restore requires an environment and exactly one backup file."
fi

environment=$1
backup_file=$2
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

exec node apps/api/scripts/backup-bundle.mjs \
  --operation restore \
  --environment "$environment" \
  --project-name "$project_name" \
  --file "$backup_file"
