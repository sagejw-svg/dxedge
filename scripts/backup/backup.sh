#!/bin/bash
# Nightly database backup. Installed as a systemd timer by install_backup.sh.
#
# 1. Inside the backend container, backend/backup_db.py copies each database
#    in /data with SQLite's online backup, compresses it, restores it to a
#    scratch file and checks it. A backup that does not restore is deleted.
# 2. The backups are then copied out of the Docker volume to
#    /var/backups/dxedge on the host, so that losing the volume does not lose
#    them as well.
#
# Both copies are on this one droplet. A copy somewhere else is still needed
# to survive losing the droplet; see README.md.
#
# The files hold password hashes and any email addresses players gave. They
# are readable by root only.
set -uo pipefail
cd /opt/dxedge || exit 1
LOG=/var/log/dxedge_backup.log
HOST_DIR=/var/backups/dxedge
log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOG"; }

exec 9>/run/dxedge-backup.lock
flock -n 9 || { log "another backup is running; skipped"; exit 0; }

if ! OUT=$(docker compose exec -T backend python3 backup_db.py 2>&1); then
  log "ERROR: backup failed"
  echo "$OUT" | tee -a "$LOG"
  exit 1
fi
echo "$OUT" | tee -a "$LOG"

# Copy to a fresh directory first and swap it in, so a failed copy never
# leaves the host with fewer backups than it had.
install -d -m 700 "$HOST_DIR"
NEW=$(mktemp -d /var/backups/dxedge.new.XXXXXX) || { log "ERROR: no scratch directory"; exit 1; }
chmod 700 "$NEW"
if docker compose cp backend:/data/backups/. "$NEW/" >/dev/null 2>&1 && ls "$NEW"/*.db.gz >/dev/null 2>&1; then
  chmod 600 "$NEW"/*.db.gz
  rm -rf "$HOST_DIR.old"
  mv "$HOST_DIR" "$HOST_DIR.old" && mv "$NEW" "$HOST_DIR" && rm -rf "$HOST_DIR.old"
  log "host copy ok: $(ls "$HOST_DIR"/*.db.gz | wc -l) files in $HOST_DIR, $(du -sh "$HOST_DIR" | cut -f1)"
else
  rm -rf "$NEW"
  log "ERROR: could not copy the backups out of the container"
  exit 1
fi
exit 0
