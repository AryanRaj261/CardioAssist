#!/usr/bin/env bash
set -euo pipefail

# Daily PostgreSQL backup script for CardioAssist.
# Schedule via cron, e.g.:
#   0 2 * * * /path/to/CardioAssist/scripts/backup.sh >> /var/log/cardioassist-backup.log 2>&1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${PROJECT_DIR}/backups"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "${BACKUP_DIR}"
OUT_FILE="${BACKUP_DIR}/cardioassist-${TIMESTAMP}.sql.gz"

cd "${PROJECT_DIR}"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' | gzip > "${OUT_FILE}"

# Verify backup file is non-empty and valid gzip
gzip -t "${OUT_FILE}"
echo "[$(date -u +%FT%TZ)] Backup saved: ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"

# Remove backups older than retention window
find "${BACKUP_DIR}" -name "cardioassist-*.sql.gz" -type f -mtime "+${RETENTION_DAYS}" -delete
