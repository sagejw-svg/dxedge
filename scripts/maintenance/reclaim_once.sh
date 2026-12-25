#!/bin/bash
# One-time: give back the empty space inside dxedge.db (December 2026).
#
# The spot tables are pruned to 24 hours, but SQLite keeps the freed pages
# inside the file. Measured on 2026-12-25: file 16.7 GB, 106 MB in use, 99%
# free pages, about 5 GB free on the droplet. psk_rebuild.py copies the live
# rows to a new file, verifies it, and swaps it in. The backend is stopped
# while it runs, a few minutes at most. It checks free disk first, leaves the
# old file untouched if anything fails before the swap, and keeps it until
# the site answers healthy on the new one.
#
# Called from deploy.yml right after a successful backup. It runs once: the
# marker is written before the attempt, so a failure is never retried by a
# later deploy without someone reading the log first.
#   Log:    /var/log/dxedge_reclaim.log
#   Marker: /etc/dxedge/db-reclaim-2026-12.done
set -uo pipefail
MARK=/etc/dxedge/db-reclaim-2026-12.done
LOG=/var/log/dxedge_reclaim.log
[ -e "$MARK" ] && exit 0
install -d -m 700 /etc/dxedge
echo "started $(date -u '+%Y-%m-%dT%H:%M:%SZ')" > "$MARK"
echo "[$(date '+%Y-%m-%d %H:%M:%S')] database reclaim starting" | tee -a "$LOG"
/usr/bin/python3 -I /opt/dxedge/scripts/maintenance/psk_rebuild.py 2>&1 | tee -a "$LOG"
rc=${PIPESTATUS[0]}
echo "finished $(date -u '+%Y-%m-%dT%H:%M:%SZ') exit $rc" >> "$MARK"
echo "[$(date '+%Y-%m-%d %H:%M:%S')] database reclaim finished, exit $rc" | tee -a "$LOG"
exit "$rc"
