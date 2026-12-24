#!/bin/bash
# Installs the nightly database backup (scripts/backup/backup.sh) as a systemd
# timer. Called from deploy.yml on every deploy; idempotent and never fails
# the deploy (always exits 0).
#
# Runs at 02:40 Pacific every night. Persistent=true: a run missed while the
# droplet was off happens at the next boot.

set -uo pipefail
LOG=/var/log/dxedge_backup.log
log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG"; }

SERVICE=/etc/systemd/system/dxedge-backup.service
TIMER=/etc/systemd/system/dxedge-backup.timer

want_service='[Unit]
Description=DXEdge nightly database backup
After=docker.service

[Service]
Type=oneshot
ExecStart=/bin/bash /opt/dxedge/scripts/backup/backup.sh
User=root
Nice=10
IOSchedulingClass=idle
TimeoutStartSec=30min
StandardOutput=null
StandardError=append:/var/log/dxedge_backup.log'

want_timer='[Unit]
Description=DXEdge nightly database backup (02:40 Pacific)

[Timer]
OnCalendar=*-*-* 02:40:00 America/Los_Angeles
Persistent=true

[Install]
WantedBy=timers.target'

changed=0
if [ "$(cat "$SERVICE" 2>/dev/null)" != "$want_service" ]; then
  printf '%s\n' "$want_service" > "$SERVICE"; changed=1
fi
if [ "$(cat "$TIMER" 2>/dev/null)" != "$want_timer" ]; then
  printf '%s\n' "$want_timer" > "$TIMER"; changed=1
fi

if [ "$changed" = "1" ]; then
  systemctl daemon-reload
  systemctl enable --now dxedge-backup.timer >/dev/null 2>&1
  log "installed or updated dxedge-backup timer"
else
  systemctl is-enabled --quiet dxedge-backup.timer || systemctl enable --now dxedge-backup.timer >/dev/null 2>&1
fi
exit 0
