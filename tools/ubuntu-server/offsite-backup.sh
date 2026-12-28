#!/usr/bin/env bash
# Encrypts the newest production backup, with the site's .env files, and sends it to the cloud set up by 5-offsite.sh.
# Runs by itself after every night's backup; by hand: sudo bash offsite-backup.sh
set -euo pipefail
cd "$(dirname "$0")"; . ./ct-env.sh
need_root
ct_pick prod
work=""
finish() {
  local code=$?
  [ -z "$work" ] || rm -rf -- "${work:?}"
  [ "$code" -eq 0 ] || echo "$(date -Is) FAILED off-site copy (journalctl -u $CT_SERVICE-offsite)" >> "$CT_BACKUP_LOG"
}
trap finish EXIT
[ -s "$CT_OFFSITE_KEY" ] && [ -s "$CT_OFFSITE_RCLONE" ] || die "Not set up yet: sudo bash 5-offsite.sh"

newest="$(find "$CT_BACKUP_DIR" -maxdepth 1 -name "${CT_DB}_[0-9]*.sql.gz" -mmin -1560 | sort | tail -n 1)"
[ -n "$newest" ] || die "No backup from the last 26 hours in $CT_BACKUP_DIR."
name="$(basename "$newest" .sql.gz).tar.age"

umask 077
work="$(mktemp -d "$CT_BACKUP_DIR/.offsite.XXXXXX")"
tar -cf - -C "$CT_BACKUP_DIR" "$(basename "$newest")" -C "$CT_REPO" apps/server/.env apps/web/.env |
  age -R "$CT_OFFSITE_KEY" -o "$work/$name"
offsite_rclone copyto "$work/$name" "$CT_OFFSITE_REMOTE:$CT_OFFSITE_FOLDER/$name"
[ "$(offsite_newest)" = "$name" ] || die "$name isn't the newest one in the cloud after sending it."
touch "$CT_OFFSITE_STAMP"; chmod 644 "$CT_OFFSITE_STAMP"
echo "$(date -Is) ok off-site $name ($(du -h "$work/$name" | cut -f1))" >> "$CT_BACKUP_LOG"
echo "Sent $name"

# only after a copy got there, so old ones never go while new ones fail
offsite_rclone delete --min-age "${CT_OFFSITE_KEEP}d" --include "${CT_DB}_[0-9]*.tar.age" "$CT_OFFSITE_REMOTE:$CT_OFFSITE_FOLDER" ||
  warn "Sent, but the old copies weren't cleaned up."
