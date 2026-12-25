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

A database too large to copy whole in the free disk space is backed up without
its bulk tables: any table with more than BULK_ROWS rows is left out and named
in the output. On this site those are the radio spot feeds, which refill by
themselves. Everything else (accounts, runs, subscriptions, settings) is kept.
Such a backup is named NAME-essentials-TIME.db.gz, and a restore of it puts
its tables back into the live database and leaves the others alone.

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
BULK_ROWS = 1_000_000   # in a database too big to copy whole, tables past this are left out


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


def _fits(db: Path, dest: Path) -> bool:
    wal = db.with_name(db.name + "-wal")
    size = db.stat().st_size + (wal.stat().st_size if wal.exists() else 0)
    return shutil.disk_usage(dest).free >= size * 2 + (64 << 20)


def _copy_whole(db: Path, raw: Path) -> list[str]:
    # SQLite's own online backup: a consistent copy while the site writes.
    src = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=60)
    dst = sqlite3.connect(str(raw))
    try:
        src.backup(dst, pages=2000, sleep=0.02)
    finally:
        dst.close()
        src.close()
    return []


def _copy_essentials(db: Path, raw: Path) -> list[str]:
    """Every table but the bulk ones, read in one transaction so they agree with each other."""
    out = sqlite3.connect(f"file:{raw}", uri=True, isolation_level=None)
    left_out = []
    try:
        out.execute("ATTACH DATABASE ? AS live", (f"file:{db}?mode=ro",))
        out.execute("BEGIN")
        tables = out.execute("SELECT name, sql FROM live.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").fetchall()
        kept = []
        for name, sql in tables:
            try:
                rows = out.execute(f'SELECT MAX(rowid) FROM live."{name}"').fetchone()[0] or 0
            except sqlite3.OperationalError:   # a table without rowids
                rows = out.execute(f'SELECT COUNT(*) FROM live."{name}"').fetchone()[0]
            if rows > BULK_ROWS:
                left_out.append(f"{name} (highest row id {rows})")
                continue
            out.execute(sql)
            out.execute(f'INSERT INTO main."{name}" SELECT * FROM live."{name}"')
            kept.append(name)
        marks = ",".join("?" * len(kept))
        for (sql,) in out.execute(f"SELECT sql FROM live.sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name IN ({marks})", kept).fetchall():
            out.execute(sql)
        out.execute("COMMIT")
        out.execute("DETACH DATABASE live")
    finally:
        out.close()
    return left_out


def backup_one(db: Path) -> tuple[Path, list[str]]:
    dest = _dest()
    whole = _fits(db, dest)
    stamp = time.strftime("%Y%m%d-%H%M%S", time.gmtime())
    raw = dest / f".{db.stem}-{stamp}.tmp"
    packed = dest / f"{db.stem}-{'' if whole else 'essentials-'}{stamp}.db.gz"
    try:
        left_out = _copy_whole(db, raw) if whole else _copy_essentials(db, raw)
        if shutil.disk_usage(dest).free < raw.stat().st_size + (64 << 20):
            raise OSError("not enough free disk to compress the backup")
        fd = os.open(packed, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as f, gzip.GzipFile(fileobj=f, mode="wb", compresslevel=6) as z, open(raw, "rb") as r:
            shutil.copyfileobj(r, z, 1 << 20)
        # Compare with what the scratch copy holds, which is what was meant to be kept.
        verify(packed, _tables(raw))
    except Exception:
        packed.unlink(missing_ok=True)
        raise
    finally:
        raw.unlink(missing_ok=True)
    for kind in ("[0-9]*", "essentials-*"):
        for old in sorted(dest.glob(f"{db.stem}-{kind}.db.gz"))[:-KEEP]:
            old.unlink()
    return packed, left_out


def size_report(db: Path) -> list[str]:
    """How full the file is. Read-only and quick: page counts, and index lookups on the bulk tables."""
    out = []
    conn = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=30)
    try:
        size, pages, free = (conn.execute(f"PRAGMA {q}").fetchone()[0] for q in ("page_size", "page_count", "freelist_count"))
        mb = lambda n: f"{n * size / 1e6:,.0f} MB"
        out.append(f"  size of {db.name}: file {mb(pages)}, in use {mb(pages - free)}, free inside the file {mb(free)} ({100 * free // max(1, pages)}%)")
        day = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() - 86400))
        for (name,) in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").fetchall():
            cols = {r[1] for r in conn.execute(f'PRAGMA table_info("{name}")')}
            top = conn.execute(f'SELECT MAX(rowid) FROM "{name}"').fetchone()[0] or 0
            if top <= BULK_ROWS or "timestamp" not in cols:
                continue
            old, new = conn.execute(f'SELECT MIN(timestamp), MAX(timestamp) FROM "{name}"').fetchone()
            recent = conn.execute(f'SELECT COUNT(*) FROM "{name}" WHERE timestamp >= ?', (day,)).fetchone()[0]
            out.append(f"  {name}: highest id {top:,}, oldest row {old}, newest {new}, {recent:,} rows from the last 24 hours")
    finally:
        conn.close()
    return out


def run() -> int:
    bad = 0
    dbs = sorted(DATA.glob("*.db"))
    if not dbs:
        print(f"backup: no databases in {DATA}")
        return 1
    for db in dbs:
        try:
            out, left_out = backup_one(db)
            tables = verify(out)
            print(f"backup ok: {out.name} {out.stat().st_size >> 10} KB, restore tested, {len(tables)} tables, {sum(tables.values())} rows")
            try:
                print("\n".join(size_report(db)))
            except Exception as e:   # numbers for the log only; never fail a backup over them
                print(f"  size report failed: {e}")
            if left_out:
                print(f"  {db.name} is too large to copy whole in the free disk space. Kept: {', '.join(tables)}. Left out: {', '.join(left_out)}")
        except Exception as e:   # one bad database must not stop the others
            bad += 1
            print(f"backup FAILED: {db.name}: {e}")
    return 1 if bad else 0


def restore(packed: Path, yes: bool) -> int:
    """Put a backup back. The backend must be stopped."""
    stem, partial = packed.name.rsplit("-", 2)[0], False
    if stem.endswith("-essentials"):
        stem, partial = stem[: -len("-essentials")], True
    live = DATA / f"{stem}.db"
    tables = verify(packed)
    if not yes:
        how = f"put {len(tables)} tables back into" if partial and live.exists() else "replace"
        print(f"would {how} {live} from {packed.name} ({sum(tables.values())} rows). Add --yes, with the backend stopped.")
        return 2
    stamp = time.strftime("%Y%m%d-%H%M%S", time.gmtime())
    if partial and live.exists():
        # The live database keeps its bulk tables. Each table in the backup replaces the live one.
        with tempfile.TemporaryDirectory(dir=packed.parent) as tmp:
            src = Path(tmp) / "restored.db"
            with gzip.open(packed, "rb") as g, open(src, "wb") as dst:
                shutil.copyfileobj(g, dst, 1 << 20)
            conn = sqlite3.connect(str(live), isolation_level=None, timeout=60)
            try:
                conn.execute("ATTACH DATABASE ? AS bak", (str(src),))
                conn.execute("BEGIN IMMEDIATE")
                for name, sql in conn.execute("SELECT name, sql FROM bak.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").fetchall():
                    cols = ", ".join(f'"{r[1]}"' for r in conn.execute(f'PRAGMA bak.table_info("{name}")'))
                    if conn.execute("SELECT 1 FROM main.sqlite_master WHERE type = 'table' AND name = ?", (name,)).fetchone():
                        # The live table keeps its shape and indexes. Its rows are set aside, then replaced.
                        conn.execute(f'CREATE TABLE main."{name}_before_restore_{stamp.replace("-", "_")}" AS SELECT * FROM main."{name}"')
                        conn.execute(f'DELETE FROM main."{name}"')
                    else:
                        conn.execute(sql)
                        for (index,) in conn.execute("SELECT sql FROM bak.sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name = ?", (name,)).fetchall():
                            conn.execute(index)
                    conn.execute(f'INSERT INTO main."{name}" ({cols}) SELECT {cols} FROM bak."{name}"')
                conn.execute("COMMIT")
                conn.execute("DETACH DATABASE bak")
            finally:
                conn.close()
        print(f"restored {len(tables)} tables into {live} from {packed.name}. The old ones are kept as NAME_before_restore_{stamp.replace('-', '_')}; drop them once the site looks right.")
        return 0
    if live.exists():
        aside = live.with_name(f"{live.name}.before-restore-{stamp}")
        shutil.move(live, aside)
        print(f"kept the old database as {aside.name}")
    for extra in (f"{live.name}-wal", f"{live.name}-shm"):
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
