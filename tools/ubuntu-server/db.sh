#!/usr/bin/env bash
# The database as administrator (the Linux mysql-admin.cnf line).
#   sudo bash db.sh prod                 → a mysql prompt on criticaltable
#   sudo bash db.sh prod some/047.sql    → runs that file (a migration) on criticaltable
#   sudo bash db.sh homolog …            → the same on criticaltable_homolog
set -euo pipefail
cd "$(dirname "$0")"; . ./ct-env.sh
need_root "$@"
ct_pick "${1:-}"
if [ -n "${2:-}" ]; then
  [ -f "$2" ] || die "No such file: $2"
  mysql --default-character-set=utf8mb4 "$CT_DB" < "$2"
  ok "Ran $2 on $CT_DB."
else
  exec mysql --default-character-set=utf8mb4 "$CT_DB"
fi
