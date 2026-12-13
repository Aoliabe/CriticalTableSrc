#!/usr/bin/env bash
# Goes back to the commit that was live before the last update (or one you name): the Linux Rollback.exe.
#   bash rollback.sh prod        bash rollback.sh homolog
# Database migrations applied since then are NOT undone; restore a backup if you need that (restore-db.sh).
set -euo pipefail
cd "$(dirname "$0")"; . ./ct-env.sh
[ "$(id -u)" -ne 0 ] || die "Run it without sudo: bash $0 $*"
ct_pick "${1:-}"
cd "$CT_REPO"
[ -z "$(git status --porcelain --untracked-files=no)" ] || die "There are uncommitted changes here. Sort them out first (git status)."

current="$(git rev-parse --short HEAD)"
echo "Recent commits:"; git --no-pager log --oneline -n 10
default="$( [ -f .deploy-previous ] && cat .deploy-previous || git rev-parse --short HEAD~1 )"
echo; warn "Live now: $current"
read -r -p "Commit to roll back to [Enter = $default]: " target
target="${target:-$default}"
git rev-parse --verify --quiet "$target^{commit}" >/dev/null || die "Unknown commit: $target"
git --no-pager log --oneline -n 1 "$target"
read -r -p "Roll back now? (y/n) " yes
[ "$yes" = y ] || die "Cancelled. Nothing changed."

trap 'warn "$CT_SERVICE is DOWN until you fix this and run: sudo systemctl start $CT_SERVICE"' ERR
step "stop $CT_SERVICE";          sudo systemctl stop "$CT_SERVICE"
step "git reset --hard $target";  git reset --hard "$target"
step "npm ci";                    npm ci
step "npm run build -w apps/web"; npm run build -w apps/web
step "start $CT_SERVICE";         sudo systemctl start "$CT_SERVICE"
trap - ERR
ok "Rolled back from $current to $target. The next update.sh moves forward again."
