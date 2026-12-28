#!/usr/bin/env bash
# Step 5: an encrypted copy of every night's production backup in a OneDrive, away from this machine.
#   sudo bash 5-offsite.sh
# Connect with the tunnel first, so the Microsoft sign-in opens in the Windows browser:
#   ssh -L 53682:localhost:53682 ctserver@<address>
# This server keeps only the key that locks (public). The one that opens is shown once, for you to keep: without it nobody
# can read the copies. Running it again is fine: it keeps the key and the account it already has.
set -euo pipefail
cd "$(dirname "$0")"; HERE="$PWD"; . ./ct-env.sh
need_root
ct_pick prod
check=""
finish() { [ -z "$check" ] || rm -rf -- "${check:?}"; }
trap finish EXIT

step "Tools: age (encrypts), rclone (uploads)"
DEBIAN_FRONTEND=noninteractive apt-get -y install age rclone
mkdir -p "$CT_OFFSITE_DIR"; chmod 700 "$CT_OFFSITE_DIR"

step "The key"
if [ -s "$CT_OFFSITE_KEY" ]; then
  public="$(cat "$CT_OFFSITE_KEY")"
  echo "There is a key already. Paste the one you saved, to check it."
else
  secret="$(age-keygen 2>/dev/null | grep '^AGE-SECRET-KEY-')" || die "Could not make a key."
  public="$(printf '%s\n' "$secret" | age-keygen -y)"
  echo "This key opens the backups. Save it now in a password manager AND on paper. It isn't kept on this server:"
  printf '\n  %s\n\n' "$secret"
  unset secret
  read -r -p "Saved it? Press Enter: the screen is cleared and you paste it back. "
  clear 2>/dev/null || true
fi
opens=""
for _ in 1 2 3; do
  read -r -s -p "Paste the key (it doesn't show): " opens; echo
  opens="$(printf '%s' "$opens" | tr -d '[:space:]')"
  [ "$(printf '%s\n' "$opens" | age-keygen -y 2>/dev/null || true)" = "$public" ] && break
  warn "That isn't the key."; opens=""
done
[ -n "$opens" ] || die "The key wasn't confirmed. Nothing is set up; run it again."
printf '%s\n' "$public" > "$CT_OFFSITE_KEY"
ok "The key is right."

step "The OneDrive"
if ! offsite_rclone lsd "$CT_OFFSITE_REMOTE:" >/dev/null 2>&1; then
  if [ ! -s "$CT_OFFSITE_RCLONE" ]; then
    printf '[%s]\ntype = onedrive\nregion = global\n' "$CT_OFFSITE_REMOTE" > "$CT_OFFSITE_RCLONE"
    chmod 600 "$CT_OFFSITE_RCLONE"
  fi
  echo "It asks: use a web browser? y. Then open the link it shows (http://127.0.0.1:53682/...) in Windows and sign in."
  echo "Type of connection: OneDrive Personal or Business. Drive: the one called OneDrive. Is that okay? y."
  offsite_rclone config reconnect "$CT_OFFSITE_REMOTE:"
fi
offsite_rclone mkdir "$CT_OFFSITE_REMOTE:$CT_OFFSITE_FOLDER" ||
  die "Can't write there. Run this again; if it doesn't ask you to sign in: sudo rclone --config $CT_OFFSITE_RCLONE config reconnect $CT_OFFSITE_REMOTE:"
ok "Connected."

step "First copy"
bash ./backup-db.sh prod
bash ./offsite-backup.sh

step "Bring it back and open it, as in a disaster"
check="$(mktemp -d "$CT_BACKUP_DIR/.check.XXXXXX")"
newest="$(offsite_newest)"; [ -n "$newest" ] || die "The copy isn't in the OneDrive."
offsite_rclone copyto "$CT_OFFSITE_REMOTE:$CT_OFFSITE_FOLDER/$newest" "$check/copy.tar.age"
age -d -i <(printf '%s\n' "$opens") "$check/copy.tar.age" | tar -xf - -C "$check"
unset opens
gunzip -t "$check"/*.sql.gz
gunzip -c "$check"/*.sql.gz | tail -n 1 | grep '^-- Dump completed' >/dev/null || die "The backup inside is cut short."
[ -s "$check/apps/server/.env" ] || die "The .env isn't in the copy."
ok "$newest opens, and is whole."

step "Every night, right after the backup"
cat > "$CT_UNITS/$CT_SERVICE-offsite.service" <<EOF
# Encrypted copy of the night's backup to the cloud (tools/ubuntu-server/5-offsite.sh). Log: $CT_BACKUP_LOG
[Unit]
Description=CriticalTable off-site backup
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=6h
StartLimitBurst=5

[Service]
Type=oneshot
ExecStart=/bin/bash $HERE/offsite-backup.sh
Restart=on-failure
RestartSec=15min
EOF
mkdir -p "$CT_UNITS/$CT_SERVICE-backup.service.d"
printf '[Unit]\nOnSuccess=%s-offsite.service\n' "$CT_SERVICE" > "$CT_UNITS/$CT_SERVICE-backup.service.d/offsite.conf"
systemctl daemon-reload
ok "Done. The last $CT_OFFSITE_KEEP days stay in the OneDrive folder $CT_OFFSITE_FOLDER. update.sh warns if the copies stop."
