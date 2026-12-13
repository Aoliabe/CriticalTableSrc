#!/usr/bin/env bash
# Step 2: the 465 GB hard disk (sda) as the backup disk, mounted at /backup.
#   sudo bash 2-hdd.sh check    → health report only, changes nothing
#   sudo bash 2-hdd.sh format   → ERASES the disk, makes it ext4, mounts it at /backup for good
set -euo pipefail
cd "$(dirname "$0")"; . ./ct-env.sh
need_root "$@"

DISK=/dev/sda
MODEL="$(lsblk -dno MODEL "$DISK" 2>/dev/null || true)"
SIZE="$(lsblk -dno SIZE "$DISK" 2>/dev/null || true)"
[[ "$MODEL" == *WD5000* ]] || die "$DISK is '$MODEL' ($SIZE), not the WD 500 GB hard disk. Check lsblk; nothing changed."
if lsblk -no MOUNTPOINTS "$DISK" | grep -qE '^/(boot.*)?$'; then die "$DISK holds the system. Nothing changed."; fi

case "${1:-}" in
  check)
    step "Health of $DISK ($MODEL, $SIZE)"
    smartctl -H -A "$DISK" || true
    echo
    echo "Look at: overall-health = PASSED; and the RAW_VALUE (last column) of"
    echo "  Reallocated_Sector_Ct, Current_Pending_Sector, Offline_Uncorrectable → should all be 0."
    echo "Not 0 = the disk is failing (like G:). Then don't trust backups to it alone."
    echo
    echo "A deeper test (about 1–2 hours, disk stays usable):  sudo smartctl -t long $DISK"
    echo "Its result later:                                     sudo smartctl -l selftest $DISK"
    ;;
  format)
    lsblk "$DISK"
    warn "This ERASES everything on $DISK ($MODEL, $SIZE), the old Windows included."
    read -r -p "Type ERASE to go on: " answer
    [ "$answer" = "ERASE" ] || die "Nothing changed."
    step "New partition table and one ext4 partition"
    wipefs -a "$DISK"
    parted -s "$DISK" mklabel gpt mkpart backup ext4 0% 100%
    sleep 2
    mkfs.ext4 -F -L backup "${DISK}1"
    step "Mount at $CT_BACKUP_ROOT, also after every boot"
    mkdir -p "$CT_BACKUP_ROOT"
    UUID="$(blkid -s UUID -o value "${DISK}1")"
    sed -i "\# $CT_BACKUP_ROOT #d" /etc/fstab
    # nofail: the server still boots if this disk dies
    echo "UUID=$UUID $CT_BACKUP_ROOT ext4 defaults,nofail 0 2" >> /etc/fstab
    systemctl daemon-reload
    mount "$CT_BACKUP_ROOT"
    chown "$CT_USER:$CT_USER" "$CT_BACKUP_ROOT"
    df -h "$CT_BACKUP_ROOT"
    ok "Backup disk ready at $CT_BACKUP_ROOT."
    ;;
  *) echo "Use: sudo bash 2-hdd.sh check   or   sudo bash 2-hdd.sh format"; exit 2 ;;
esac
