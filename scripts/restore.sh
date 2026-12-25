#!/usr/bin/env bash
set -euo pipefail

# Restore a CardioAssist PostgreSQL backup created by scripts/backup.sh.
# Usage: ./scripts/restore.sh backups/cardioassist-YYYYMMDDTHHMMSSZ.sql.gz

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <path-to-backup.sql.gz>" >&2
  exit 1
fi

BACKUP_FILE="$1"
if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "Backup file not found: ${BACKUP_FILE}" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

gzip -t "${BACKUP_FILE}"
echo "Restoring ${BACKUP_FILE} into PostgreSQL..."

cd "${PROJECT_DIR}"
gunzip -c "${BACKUP_FILE}" | docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1'
echo "Restore complete."
