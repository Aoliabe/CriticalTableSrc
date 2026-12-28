# Shared settings for the scripts in this folder (sourced, not run).
# Production and homolog on the Ubuntu server, the same pair as on the Windows PC (memory.md → Production).

CT_USER="${SUDO_USER:-${USER:-root}}"   # the login that owns the code and runs the services (ctserver); a systemd timer has neither
export HOME="${HOME:-/root}"
CT_HOME="$(getent passwd "$CT_USER" | cut -d: -f6)"
CT_SRC_URL="https://github.com/Aoliabe/CriticalTableSrc.git"
CT_DOCS_URL="https://github.com/Aoliabe/CriticalTableFiles.git"
CT_DOCS_DIR="/srv/CriticalTableFiles"
CT_BACKUP_ROOT="/backup"               # the HDD (sda) once 2-hdd.sh has run; plain folder on the SSD before that
CT_DB_PORT=3307                        # same port as on Windows, so the .env files move over unchanged

CT_BACKUP_LOG=/var/log/criticaltable-backup.log
CT_UNITS=/etc/systemd/system

# The encrypted copy in the cloud (5-offsite.sh)
CT_OFFSITE_DIR=/etc/criticaltable
CT_OFFSITE_KEY="$CT_OFFSITE_DIR/offsite.pub"       # the key that locks; the one that opens is never kept here
CT_OFFSITE_RCLONE="$CT_OFFSITE_DIR/rclone.conf"
CT_OFFSITE_REMOTE=offsite
CT_OFFSITE_FOLDER=CriticalTable-backup
CT_OFFSITE_KEEP=30                                 # days
CT_OFFSITE_STAMP=/var/lib/criticaltable-offsite-ok # touched by every copy that got there
offsite_rclone() { rclone --config "$CT_OFFSITE_RCLONE" "$@"; }
# the newest production copy in the cloud (the names sort by date)
offsite_newest() { offsite_rclone lsf --files-only --include "${CT_DB}_[0-9]*.tar.age" "$CT_OFFSITE_REMOTE:$CT_OFFSITE_FOLDER" | sort | tail -n 1; }

# ct_pick prod|homolog → sets the CT_* of that environment
ct_pick() {
  case "${1:-}" in
    prod|production)
      CT_NAME=production; CT_REPO=/srv/CriticalTable; CT_BRANCH=main; CT_SERVICE=ct
      CT_DB=criticaltable; CT_BACKUP_DIR="$CT_BACKUP_ROOT/criticaltable"; CT_WEB_PORT=8080 ;;
    homolog)
      CT_NAME=homolog; CT_REPO=/srv/CriticalTableHomolog; CT_BRANCH=homolog; CT_SERVICE=ct-homolog
      CT_DB=criticaltable_homolog; CT_BACKUP_DIR="$CT_BACKUP_ROOT/criticaltable-homolog"; CT_WEB_PORT=8081 ;;
    *) echo "Say which one: prod or homolog" >&2; exit 2 ;;
  esac
}

step() { printf '\n\033[36m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[32m%s\033[0m\n' "$*"; }
warn() { printf '\033[33m%s\033[0m\n' "$*"; }
die()  { printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }
need_root() { [ "$(id -u)" -eq 0 ] || die "Run it with sudo: sudo $0 $*"; }

# Reads KEY from an .env file (no quotes handling beyond stripping surrounding ones)
env_value() {
  local v
  v="$(grep -E "^$2=" "$1" | tail -n1 | cut -d= -f2- | tr -d '\r')"
  v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"
  printf '%s' "$v"
}
