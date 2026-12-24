# Database backups

## What runs

Every night at 02:40 Pacific, `scripts/backup/backup.sh`:

1. Copies each SQLite database in the data volume (`dxedge.db`, `news.db`) with SQLite's online backup, so the copy is consistent while the site keeps writing.
2. Compresses it, then **restores it to a scratch file and checks it**: SQLite's integrity check, every table present and readable, no full table come back empty. A backup that fails is deleted and the run is logged as an error.
3. Copies the backups out of the Docker volume to `/var/backups/dxedge` on the host.

**A database too large to copy whole.** `dxedge.db` is about 16 GB, nearly all of it radio spot feed rows, and the droplet has about 5 GB free. When a database does not fit twice into the free space, the backup leaves out any table with more than a million rows and says which in the log. Those are the spot feeds, which refill by themselves. Accounts, runs, subscriptions and everything else are kept. Such a file is named `dxedge-essentials-<time>.db.gz`. Restoring it puts its tables back into the live database, sets the replaced rows aside as `NAME_before_restore_<time>`, and leaves the other tables alone.

The newest 14 backups of each database are kept. Every deploy also takes one.

- Log: `/var/log/dxedge_backup.log`
- Timer: `systemctl list-timers dxedge-backup.timer`
- Run one now: `bash /opt/dxedge/scripts/backup/backup.sh`
- List them: `docker compose exec -T backend python3 backup_db.py list`

The files hold password hashes and any email addresses players gave. They are readable by root only. Treat a copy of them like the database itself.

## Restore

From `/opt/dxedge` on the droplet:

```bash
docker compose exec -T backend python3 backup_db.py list
docker compose exec -T backend python3 backup_db.py verify dxedge-YYYYMMDD-HHMMSS.db.gz
docker compose stop backend
docker compose run --rm --no-deps backend python3 backup_db.py restore dxedge-YYYYMMDD-HHMMSS.db.gz --yes
docker compose start backend
```

The restore keeps the database it replaces, as `dxedge.db.before-restore-<time>` in the volume. Delete it once the site looks right.

If the Docker volume itself is gone, copy a file back in first:

```bash
docker compose up -d backend
docker compose exec -T backend mkdir -p /data/backups
docker compose cp /var/backups/dxedge/dxedge-YYYYMMDD-HHMMSS.db.gz backend:/data/backups/
```

Then follow the steps above.

## What this does not cover

Both copies are on the one droplet. If the droplet is lost, so are they. Until the backups are also sent somewhere else (object storage, or the host's own snapshot feature), that risk is open.
