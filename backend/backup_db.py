"""Back up the SQLite databases in /data, and prove each backup restores.

Run inside the backend container, which is where the data volume is mounted:
    docker compose exec -T backend python3 backup_db.py            make backups
    docker compose exec -T backend python3 backup_db.py list       what is kept
    docker compose exec -T backend python3 backup_db.py verify FILE
    docker compose run --rm --no-deps backend python3 backup_db.py restore FILE --yes

scripts/backup/backup.sh runs the first form every night and copies the result
out of the Docker volume to the host. scripts/backup/README.md has the restore
steps.

A backup is only counted once it has been restored: the compressed file is
unpacked to a scratch database, checked with SQLite's integrity check, and its
tables are compared with the live ones. A backup that fails that is deleted
and the run exits non-zero.

The files hold password hashes and any email addresses players gave, so they
are written owner-only.
"""
from __future__ import annotations

import gzip
import os
import shutil
import sqlite3
import sys
import tempfile
import time
from pathlib import Path

DATA = Path(os.environ.get("DXEDGE_DATA_DIR", "/data"))
KEEP = 14   # newest backups kept for each database


def _dest() -> Path:
    d = DATA / "backups"
    d.mkdir(parents=True, exist_ok=True)
    os.chmod(d, 0o700)
    return d


def _tables(path: Path) -> dict[str, int]:
    """Every table and its row count. Raises if the file is not a sound database."""
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=30)
    try:
        ok = conn.execute("PRAGMA integrity_check").fetchone()[0]
        if ok != "ok":
            raise ValueError(f"integrity check: {ok}")
        names = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
        return {n: conn.execute(f'SELECT COUNT(*) FROM "{n}"').fetchone()[0] for n in names}
    finally:
        conn.close()


def verify(packed: Path, live: dict[str, int] | None = None) -> dict[str, int]:
    """Restore a backup to a scratch file and check it. Returns its tables."""
    with tempfile.TemporaryDirectory(dir=packed.parent) as tmp:
        out = Path(tmp) / "restored.db"
        with gzip.open(packed, "rb") as src, open(out, "wb") as dst:
            shutil.copyfileobj(src, dst, 1 << 20)
        got = _tables(out)
    if live is not None:
        missing = sorted(set(live) - set(got))
        if missing:
            raise ValueError(f"tables missing from the backup: {', '.join(missing)}")
        # The site keeps writing while the backup runs, so counts can drift a
        # little. A table that was full and came back empty did not drift.
        emptied = sorted(n for n, c in live.items() if c >= 20 and got[n] == 0)
        if emptied:
            raise ValueError(f"tables empty in the backup: {', '.join(emptied)}")
    return got


def backup_one(db: Path) -> Path:
    dest = _dest()
    need = db.stat().st_size * 2 + (64 << 20)
    free = shutil.disk_usage(dest).free
    if free < need:
        raise OSError(f"not enough free disk: {free >> 20} MB free, {need >> 20} MB wanted")
    stamp = time.strftime("%Y%m%d-%H%M%S", time.gmtime())
    raw = dest / f".{db.stem}-{stamp}.tmp"
    packed = dest / f"{db.stem}-{stamp}.db.gz"
    try:
        # SQLite's own online backup: a consistent copy while the site writes.
        src = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=60)
        dst = sqlite3.connect(str(raw))
        try:
            src.backup(dst, pages=2000, sleep=0.02)
        finally:
            dst.close()
            src.close()
        fd = os.open(packed, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as f, gzip.GzipFile(fileobj=f, mode="wb", compresslevel=6) as z, open(raw, "rb") as r:
            shutil.copyfileobj(r, z, 1 << 20)
        verify(packed, _tables(db))
    except Exception:
        packed.unlink(missing_ok=True)
        raise
    finally:
        raw.unlink(missing_ok=True)
    for old in sorted(dest.glob(f"{db.stem}-*.db.gz"))[:-KEEP]:
        old.unlink()
    return packed


def run() -> int:
    bad = 0
    dbs = sorted(DATA.glob("*.db"))
    if not dbs:
        print(f"backup: no databases in {DATA}")
        return 1
    for db in dbs:
        try:
            out = backup_one(db)
            tables = verify(out)
            print(f"backup ok: {out.name} {out.stat().st_size >> 10} KB, restore tested, {len(tables)} tables, {sum(tables.values())} rows")
        except Exception as e:   # one bad database must not stop the others
            bad += 1
            print(f"backup FAILED: {db.name}: {e}")
    return 1 if bad else 0


def restore(packed: Path, yes: bool) -> int:
    """Put a backup back in place of the live database. The backend must be stopped."""
    name = packed.name.rsplit("-", 2)[0] + ".db"
    live = DATA / name
    tables = verify(packed)
    if not yes:
        print(f"would replace {live} with {packed.name} ({sum(tables.values())} rows). Add --yes, with the backend stopped.")
        return 2
    if live.exists():
        aside = live.with_name(f"{live.name}.before-restore-{time.strftime('%Y%m%d-%H%M%S', time.gmtime())}")
        shutil.move(live, aside)
        print(f"kept the old database as {aside.name}")
    for extra in (f"{name}-wal", f"{name}-shm"):
        (DATA / extra).unlink(missing_ok=True)
    with gzip.open(packed, "rb") as src, open(live, "wb") as dst:
        shutil.copyfileobj(src, dst, 1 << 20)
    print(f"restored {live} from {packed.name}: {_tables(live)}")
    return 0


def main(argv: list[str]) -> int:
    if not argv:
        return run()
    if argv[0] == "list":
        for f in sorted(_dest().glob("*.db.gz")):
            print(f"{f.name}  {f.stat().st_size >> 10} KB")
        return 0
    if argv[0] in {"verify", "restore"} and len(argv) >= 2:
        f = Path(argv[1])
        f = f if f.is_absolute() else _dest() / f.name
        if not f.is_file():
            print(f"no such backup: {f}")
            return 1
        if argv[0] == "verify":
            t = verify(f)
            print(f"restore tested: {f.name}, {len(t)} tables, {sum(t.values())} rows")
            return 0
        return restore(f, "--yes" in argv[2:])
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
