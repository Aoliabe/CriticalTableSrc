#!/usr/bin/env bash
# Step 3: the programs the site needs: Node 24, MySQL 8.0 (port 3307), Caddy, cloudflared.
# Run once:  sudo bash 3-apps.sh
set -euo pipefail
cd "$(dirname "$0")"; . ./ct-env.sh
need_root
install -d -m 0755 /etc/apt/keyrings

step "Node 24 (NodeSource)"
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" \
  > /etc/apt/sources.list.d/nodesource.list

step "Caddy (official repository)"
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/caddy.gpg
echo "deb [signed-by=/etc/apt/keyrings/caddy.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main" \
  > /etc/apt/sources.list.d/caddy.list

step "cloudflared (Cloudflare repository)"
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /etc/apt/keyrings/cloudflare-main.gpg
echo "deb [signed-by=/etc/apt/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" \
  > /etc/apt/sources.list.d/cloudflared.list

step "Install"
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get -y install nodejs mysql-server caddy cloudflared
node -v; mysql --version; caddy version; cloudflared --version

step "MySQL: port $CT_DB_PORT, this machine only, same settings as on Windows"
cat > /etc/mysql/mysql.conf.d/zz-criticaltable.cnf <<EOF
# CriticalTable (tools/ubuntu-server/3-apps.sh). Same as C:\\CriticalTableDB\\my.ini on the old Windows server.
[mysqld]
port = $CT_DB_PORT
bind-address = 127.0.0.1
mysqlx = OFF
character-set-server = utf8mb4
collation-server = utf8mb4_0900_ai_ci
max_allowed_packet = 64M
innodb_buffer_pool_size = 512M

[client]
port = $CT_DB_PORT
EOF
systemctl enable mysql
systemctl restart mysql
mysql -e "SELECT VERSION(), @@port;"

step "Caddy: pages + /api + /socket.io, production on 127.0.0.1:8080, homolog on :8081"
cp Caddyfile /etc/caddy/Caddyfile
mkdir -p /var/log/caddy && chown caddy:caddy /var/log/caddy
systemctl enable caddy
systemctl reload-or-restart caddy

step "Folders for the code"
install -d -o "$CT_USER" -g "$CT_USER" -m 0755 /srv/CriticalTable /srv/CriticalTableHomolog
install -d -o "$CT_USER" -g "$CT_USER" -m 0755 "$CT_BACKUP_ROOT"

ok "Programs installed. cloudflared is installed but not connected yet (README, step 7)."
