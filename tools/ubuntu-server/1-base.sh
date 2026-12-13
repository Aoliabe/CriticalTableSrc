#!/usr/bin/env bash
# Step 1: system updates, basic tools, clock, automatic security updates, firewall.
# Run once, with the network cable in:  sudo bash 1-base.sh
set -euo pipefail
cd "$(dirname "$0")"; . ./ct-env.sh
need_root

step "Updates"
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get -y full-upgrade

step "Tools"
DEBIAN_FRONTEND=noninteractive apt-get -y install \
  git curl ca-certificates gnupg unzip zip rsync htop smartmontools ufw unattended-upgrades

step "Clock: Brazil time"
timedatectl set-timezone America/Sao_Paulo

step "Automatic security updates (no automatic reboots)"
dpkg-reconfigure -f noninteractive unattended-upgrades

step "Firewall: only SSH comes in (the site arrives through the Cloudflare Tunnel, which goes out)"
ufw allow OpenSSH
ufw --force enable
ufw status

step "Never sleep"
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null

ok "Base ready. If it said a restart is needed: sudo reboot"
