#!/usr/bin/env bash
set -euo pipefail

# Backup DB + folder uploads (termasuk uploads/attendance) sebelum sinkronisasi/deploy.
# Jalankan di VM: bash deploy/backup.sh
# Retensi default 7 hari (ubah BACKUP_RETENTION_DAYS).

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
cd "$APP_DIR"

read_env() {
  local key="$1" fallback="${2:-}"
  local value=""
  if [[ -f .env ]]; then
    value="$(grep -E "^${key}=" .env | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" || true)"
  fi
  printf '%s' "${value:-$fallback}"
}

DB_HOST="${DB_HOST:-$(read_env DB_HOST 127.0.0.1)}"
DB_USER="${DB_USER:-$(read_env DB_USER root)}"
DB_PASSWORD="${DB_PASSWORD:-$(read_env DB_PASSWORD '')}"
DB_NAME="${DB_NAME:-$(read_env DB_NAME DB-reffo_digital_printing)}"
STAMP="$(date +%F-%H%M%S)"

mkdir -p "$BACKUP_DIR"

echo "==> Backup database $DB_NAME..."
MYSQL_PWD="$DB_PASSWORD" mysqldump -h "$DB_HOST" -u "$DB_USER" --single-transaction --routines --triggers "$DB_NAME" > "$BACKUP_DIR/db-$STAMP.sql"
echo "    $BACKUP_DIR/db-$STAMP.sql ($(du -h "$BACKUP_DIR/db-$STAMP.sql" | cut -f1))"

echo "==> Backup uploads (termasuk uploads/attendance)..."
if [[ -d "$APP_DIR/uploads" ]]; then
  tar -czf "$BACKUP_DIR/uploads-$STAMP.tar.gz" -C "$APP_DIR" uploads
  echo "    $BACKUP_DIR/uploads-$STAMP.tar.gz ($(du -h "$BACKUP_DIR/uploads-$STAMP.tar.gz" | cut -f1))"
else
  echo "    folder uploads belum ada, dilewati."
fi

echo "==> Bersihkan backup lebih dari $RETENTION_DAYS hari..."
find "$BACKUP_DIR" -type f \( -name 'db-*.sql' -o -name 'uploads-*.tar.gz' \) -mtime +"$RETENTION_DAYS" -delete || true

echo "Backup selesai di $BACKUP_DIR"
