#!/usr/bin/env bash
# Step 4: one copy of the site (production or homolog): code, .env files, database user, build, service, daily backup.
#   sudo bash 4-site.sh prod
#   sudo bash 4-site.sh homolog
# Needs the .env files copied from the Windows server first (README, step 4):
#   ~/env/prod-server.env  ~/env/prod-web.env  ~/env/homolog-server.env  ~/env/homolog-web.env
set -euo pipefail
cd "$(dirname "$0")"; HERE="$PWD"; . ./ct-env.sh
need_root "$@"
ct_pick "${1:-}"
KEY="${1}"; [ "$KEY" = production ] && KEY=prod
as_user() { sudo -u "$CT_USER" -H "$@"; }

SERVER_ENV="$CT_HOME/env/$KEY-server.env"
WEB_ENV="$CT_HOME/env/$KEY-web.env"
[ -f "$SERVER_ENV" ] || die "Missing $SERVER_ENV (copy it from the Windows server, README step 4)."
[ -f "$WEB_ENV" ]    || die "Missing $WEB_ENV (copy it from the Windows server, README step 4)."
sed -i 's/\r$//' "$SERVER_ENV" "$WEB_ENV"   # files copied from Windows end lines with \r

step "Check $SERVER_ENV"
DB_HOST="$(env_value "$SERVER_ENV" DB_HOST)"; DB_PORT="$(env_value "$SERVER_ENV" DB_PORT)"
DB_USER="$(env_value "$SERVER_ENV" DB_USER)"; DB_PASSWORD="$(env_value "$SERVER_ENV" DB_PASSWORD)"
DB_NAME="$(env_value "$SERVER_ENV" DB_NAME)"; PORT="$(env_value "$SERVER_ENV" PORT)"
[ "$DB_NAME" = "$CT_DB" ] || die "DB_NAME is '$DB_NAME', expected '$CT_DB'. Wrong file?"
[ "$DB_PORT" = "$CT_DB_PORT" ] || die "DB_PORT is '$DB_PORT', expected $CT_DB_PORT."
case "$DB_HOST" in 127.0.0.1|localhost) ;; *) die "DB_HOST is '$DB_HOST', expected 127.0.0.1." ;; esac
[ -n "$DB_USER" ] && [ -n "$DB_PASSWORD" ] || die "DB_USER or DB_PASSWORD is empty."
if [ "$KEY" = prod ]; then [ "$PORT" = 3100 ] || die "PORT is '$PORT', Caddy expects 3100."
else [ "$PORT" = 3200 ] || die "PORT is '$PORT', Caddy expects 3200."; fi
grep -q '^NODE_ENV=production' "$SERVER_ENV" || die "NODE_ENV=production is missing."
ok "Looks right."

step "Code: $CT_REPO on branch $CT_BRANCH"
if [ ! -d "$CT_REPO/.git" ]; then
  as_user git clone --branch "$CT_BRANCH" "$CT_SRC_URL" "$CT_REPO"
else
  as_user git -C "$CT_REPO" fetch origin
  as_user git -C "$CT_REPO" checkout "$CT_BRANCH"
  as_user git -C "$CT_REPO" pull --ff-only
fi

step ".env files"
install -o "$CT_USER" -g "$CT_USER" -m 0600 "$SERVER_ENV" "$CT_REPO/apps/server/.env"
install -o "$CT_USER" -g "$CT_USER" -m 0600 "$WEB_ENV" "$CT_REPO/apps/web/.env"

step "Database $CT_DB and its user $DB_USER"
SQL_PASS="${DB_PASSWORD//\\/\\\\}"; SQL_PASS="${SQL_PASS//\'/\\\'}"
mysql <<EOF
CREATE DATABASE IF NOT EXISTS \`$CT_DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$DB_USER'@'127.0.0.1' IDENTIFIED BY '$SQL_PASS';
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED BY '$SQL_PASS';
ALTER USER '$DB_USER'@'127.0.0.1' IDENTIFIED BY '$SQL_PASS';
ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$SQL_PASS';
GRANT ALL PRIVILEGES ON \`$CT_DB\`.* TO '$DB_USER'@'127.0.0.1';
GRANT ALL PRIVILEGES ON \`$CT_DB\`.* TO '$DB_USER'@'localhost';
FLUSH PRIVILEGES;
EOF

step "npm ci and build (a few minutes)"
as_user bash -c "cd '$CT_REPO' && npm ci && npm run build -w apps/web"

step "Service $CT_SERVICE (starts with the machine, restarts if it falls)"
MEMORY_LINE=""; [ "$KEY" = homolog ] && MEMORY_LINE="MemoryMax=400M"
cat > "/etc/systemd/system/$CT_SERVICE.service" <<EOF
# CriticalTable $CT_NAME (tools/ubuntu-server/4-site.sh). Logs: journalctl -u $CT_SERVICE
[Unit]
Description=CriticalTable $CT_NAME
After=network-online.target mysql.service
Wants=network-online.target mysql.service

[Service]
User=$CT_USER
WorkingDirectory=$CT_REPO/apps/server
Environment=NODE_ENV=production TS_NODE_TRANSPILE_ONLY=true
ExecStart=/usr/bin/node $CT_REPO/node_modules/ts-node/dist/bin.js server.ts
Restart=always
RestartSec=5
TimeoutStopSec=5
$MEMORY_LINE

[Install]
WantedBy=multi-user.target
EOF

step "Daily database backup to $CT_BACKUP_DIR"
WHEN="04:00"; [ "$KEY" = homolog ] && WHEN="04:30"
cat > "/etc/systemd/system/$CT_SERVICE-backup.service" <<EOF
[Unit]
Description=CriticalTable $CT_NAME database backup
After=mysql.service

[Service]
Type=oneshot
ExecStart=/bin/bash $HERE/backup-db.sh $KEY
EOF
cat > "/etc/systemd/system/$CT_SERVICE-backup.timer" <<EOF
[Unit]
Description=Daily CriticalTable $CT_NAME database backup

[Timer]
OnCalendar=*-*-* $WHEN
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now "$CT_SERVICE-backup.timer"
systemctl enable "$CT_SERVICE"
systemctl restart "$CT_SERVICE"
sleep 8
systemctl --no-pager --lines=15 status "$CT_SERVICE" || true
curl -s -o /dev/null -w "Page through Caddy: HTTP %{http_code}\n" "http://127.0.0.1:$CT_WEB_PORT/" || true

ok "$CT_NAME is set up. Logs: journalctl -u $CT_SERVICE -f"
