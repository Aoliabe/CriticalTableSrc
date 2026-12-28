#!/usr/bin/env bash
# Opens an encrypted copy with your key, to restore it. It changes nothing in the database.
#   sudo bash offsite-open.sh                    the newest one in the cloud
#   sudo bash offsite-open.sh ~/criticaltable_2026-12-28_0400.tar.age    a file you downloaded (on a new server, say)
set -euo pipefail
cd "$(dirname "$0")"; . ./ct-env.sh
need_root "$@"
ct_pick prod
command -v age >/dev/null || die "age is missing: sudo apt install age"
FILE="${1:-}"
if [ -n "$FILE" ]; then [ -f "$FILE" ] || die "There is no file $FILE"
else [ -s "$CT_OFFSITE_RCLONE" ] || die "The cloud isn't set up here. Download the file and give its path."; fi

umask 077
work="$(mktemp -d "$CT_HOME/offsite.XXXXXX")"; opened=0
finish() { [ "$opened" = 1 ] || rm -rf -- "${work:?}"; }
trap finish EXIT
fetched=""
if [ -z "$FILE" ]; then
  name="$(offsite_newest)"; [ -n "$name" ] || die "No copy in the cloud."
  step "Download $name"
  fetched="$work/$name"; FILE="$fetched"
  offsite_rclone copyto "$CT_OFFSITE_REMOTE:$CT_OFFSITE_FOLDER/$name" "$FILE"
fi
read -r -s -p "Paste the key (it doesn't show): " opens; echo
opens="$(printf '%s' "$opens" | tr -d '[:space:]')"
age -d -i <(printf '%s\n' "$opens") "$FILE" | tar -xf - -C "$work" || die "It couldn't be opened: wrong key, or a broken file."
unset opens
gunzip -t "$work"/*.sql.gz
[ -z "$fetched" ] || rm -f -- "${fetched:?}"
chown -R "$CT_USER": "$work"
opened=1
ok "Opened in $work"
echo "To put it in the database:  sudo bash restore-db.sh prod $(echo "$work"/*.sql.gz)"
echo "The site's settings:        $work/apps/server/.env and $work/apps/web/.env"
warn "It isn't encrypted there: delete that folder when you're done."
