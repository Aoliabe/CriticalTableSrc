#!/usr/bin/env bash
# Puts the newest commit of main (prod) or homolog live: the Linux UpdateProd / UpdateHomolog.
#   bash update.sh prod
#   bash update.sh homolog
# Run as your own user (not sudo); it asks for the password once, to stop and start the service.
set -euo pipefail
cd "$(dirname "$0")"; HERE="$PWD"; . ./ct-env.sh
[ "$(id -u)" -ne 0 ] || die "Run it without sudo: bash $0 $*"
ct_pick "${1:-}"
stopped=0
trap '[ $stopped = 1 ] && warn "Update stopped. $CT_SERVICE is DOWN until you fix this and run: sudo systemctl start $CT_SERVICE"' ERR

echo "Updating $CT_NAME: $CT_REPO, service $CT_SERVICE"
cd "$CT_REPO"
branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" = "$CT_BRANCH" ] || die "$CT_REPO is on branch '$branch', but $CT_NAME must be on '$CT_BRANCH'. Nothing changed."
git rev-parse --short HEAD > .deploy-previous      # for rollback.sh

step "git pull";                  git pull --ff-only
step "stop $CT_SERVICE";          sudo systemctl stop "$CT_SERVICE"; stopped=1
step "npm ci";                    npm ci
step "npm run build -w apps/web"; npm run build -w apps/web
step "start $CT_SERVICE";         sudo systemctl start "$CT_SERVICE"; stopped=0
ok "$CT_NAME updated to $(git rev-parse --short HEAD)."
new_migrations="$(git diff --name-only --diff-filter=A "$(cat .deploy-previous)" HEAD -- apps/server/migrations/ | grep '\.sql$' || true)"
if [ -n "$new_migrations" ]; then
  warn "New migrations came with this update; they go in by hand (apps/server/migrations/README.md):"
  for m in $new_migrations; do echo "  sudo bash $HERE/db.sh $1 $CT_REPO/$m"; done
fi

# Production only: say when no backup leaves this machine (5-offsite.sh).
if [ "$CT_NAME" = production ]; then
  if [ ! -e "$CT_OFFSITE_STAMP" ]; then
    warn "No backup copy leaves this machine yet: sudo bash $HERE/5-offsite.sh"
  elif [ -n "$(find "$CT_OFFSITE_STAMP" -mtime +1)" ]; then
    warn "The last off-site backup was on $(date -r "$CT_OFFSITE_STAMP" '+%F %H:%M'). See: tail $CT_BACKUP_LOG; journalctl -u $CT_SERVICE-offsite"
  fi
fi

# Production only: mirror docs/ to the public CriticalTableFiles repo (needs push access set up there, README "Later").
if [ "$CT_NAME" = production ] && [ -d "$CT_DOCS_DIR/.git" ]; then
  trap - ERR
  (
    set -e
    step "public docs → $CT_DOCS_DIR"
    git -C "$CT_DOCS_DIR" pull --ff-only
    rsync -a --delete "$CT_REPO/docs/" "$CT_DOCS_DIR/docs/"
    git -C "$CT_DOCS_DIR" add -A docs
    if [ -n "$(git -C "$CT_DOCS_DIR" status --porcelain docs)" ]; then
      git -C "$CT_DOCS_DIR" commit -m "Docs from CriticalTable $(git rev-parse --short HEAD)"
      git -C "$CT_DOCS_DIR" push
      ok "Public docs updated."
    else
      ok "Public docs already up to date."
    fi
  ) || warn "The site is updated, but the public docs in $CT_DOCS_DIR were not. Fix this and run again."
fi
