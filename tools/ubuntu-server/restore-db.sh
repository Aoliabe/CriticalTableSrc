#!/usr/bin/env bash
# Replaces a database with a backup: for the move from Windows, or to undo a disaster.
#   sudo bash restore-db.sh prod ~/criticaltable_2026-12-20_0400.sql.zip
#   sudo bash restore-db.sh homolog /backup/criticaltable-homolog/criticaltable_homolog_….sql.gz
# Takes .sql, .sql.gz or .sql.zip (the Windows backups). Stops the site while it works.
set -euo pipefail
cd "$(dirname "$0")"; . ./ct-env.sh
need_root "$@"
ct_pick "${1:-}"
FILE="${2:-}"
[ -f "$FILE" ] || die "Give the backup file: sudo bash restore-db.sh ${1:-prod} <file>"

case "$FILE" in
  *.sql.gz)  reader=(gunzip -c "$FILE") ;;
  *.sql.zip) command -v unzip >/dev/null || die "unzip is missing (sudo apt install unzip)"; reader=(unzip -p "$FILE") ;;
  *.sql)     reader=(cat "$FILE") ;;
  *) die "Expected a .sql, .sql.gz or .sql.zip file." ;;
esac

warn "This REPLACES everything in the database $CT_DB with $FILE."
read -r -p "Type $CT_DB to go on: " answer
[ "$answer" = "$CT_DB" ] || die "Nothing changed."

if mysql -e "USE \`$CT_DB\`; SHOW TABLES;" 2>/dev/null | grep -q .; then
  step "First a backup of what is there now"
  bash ./backup-db.sh "$1"
fi

step "Stop $CT_SERVICE"
systemctl stop "$CT_SERVICE" 2>/dev/null || true
step "Empty $CT_DB and load $FILE"
mysql -e "DROP DATABASE IF EXISTS \`$CT_DB\`; CREATE DATABASE \`$CT_DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
"${reader[@]}" | mysql --default-character-set=utf8mb4 "$CT_DB"
mysql -e "SELECT COUNT(*) AS users FROM \`$CT_DB\`.users;" || true
step "Start $CT_SERVICE"
if systemctl cat "$CT_SERVICE" >/dev/null 2>&1; then systemctl start "$CT_SERVICE"; fi
ok "$CT_DB restored from $FILE."
