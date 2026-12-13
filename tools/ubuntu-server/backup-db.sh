#!/usr/bin/env bash
# Backs up one database to /backup/<name>/<db>_YYYY-MM-DD_HHMM.sql.gz and keeps 14 days.
# Run every night by the timer 4-site.sh installs; by hand: sudo bash backup-db.sh prod   (or homolog)
# Log: /var/log/criticaltable-backup.log
set -euo pipefail
cd "$(dirname "$0")"; . ./ct-env.sh
need_root "$@"
ct_pick "${1:-}"
KEEP_DAYS=14
LOG=/var/log/criticaltable-backup.log
mkdir -p "$CT_BACKUP_DIR"
if ! mountpoint -q "$CT_BACKUP_ROOT"; then
  echo "$(date -Is) note: $CT_BACKUP_ROOT is not the HDD (2-hdd.sh not run yet); saving on the SSD" >> "$LOG"
fi
out="$CT_BACKUP_DIR/${CT_DB}_$(date +%F_%H%M).sql.gz"
if mysqldump --single-transaction --routines --triggers --default-character-set=utf8mb4 "$CT_DB" | gzip > "$out.part"; then
  mv "$out.part" "$out"
  find "$CT_BACKUP_DIR" -name "${CT_DB}_*.sql.gz" -mtime +"$KEEP_DAYS" -delete
  echo "$(date -Is) ok $out ($(du -h "$out" | cut -f1))" >> "$LOG"
  echo "Saved $out"
else
  rm -f "$out.part"
  echo "$(date -Is) FAILED $CT_DB" >> "$LOG"
  die "Backup of $CT_DB failed."
fi
