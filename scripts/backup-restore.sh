#!/usr/bin/env bash
set -euo pipefail

# Encrypted manual backup & isolated restore verification script
# Usage: DATABASE_URL=... BACKUP_PASSPHRASE=... ./scripts/backup-restore.sh

BACKUP_DIR="./backups"
mkdir -p "$BACKUP_DIR"
STAMP=$(date +%Y%m%d_%H%M%S)
RAW_FILE="$BACKUP_DIR/peoplecore_${STAMP}.sql"
ENC_FILE="${RAW_FILE}.enc"

if [ -z "${DATABASE_URL:-}" ] || [ -z "${BACKUP_PASSPHRASE:-}" ]; then
  echo "ERROR: DATABASE_URL and BACKUP_PASSPHRASE must be set."
  exit 1
fi

pg_dump "$DATABASE_URL" --no-owner --no-acl -f "$RAW_FILE"
openssl enc -aes-256-cbc -salt -pbkdf2 -in "$RAW_FILE" -out "$ENC_FILE" -pass env:BACKUP_PASSPHRASE
rm -f "$RAW_FILE"
echo "Encrypted backup created: $ENC_FILE"

if [ -n "${TEST_DATABASE_URL:-}" ]; then
  openssl enc -d -aes-256-cbc -pbkdf2 -in "$ENC_FILE" -pass env:BACKUP_PASSPHRASE | psql "$TEST_DATABASE_URL"
  echo "Verified restore into isolated TEST_DATABASE_URL."
fi
