"""Database backups: a backup counts only if it restores."""
import gzip
import os
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest

import backup_db


@pytest.fixture
def data(tmp_path, monkeypatch):
    monkeypatch.setattr(backup_db, "DATA", tmp_path)
    conn = sqlite3.connect(tmp_path / "dxedge.db")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("CREATE TABLE to_users (id INTEGER PRIMARY KEY, name TEXT)")
    conn.executemany("INSERT INTO to_users (name) VALUES (?)", [(f"player{i}",) for i in range(50)])
    conn.commit()
    conn.close()
    return tmp_path


def test_a_backup_is_made_private_and_restore_tested(data, capsys):
    assert backup_db.main([]) == 0
    assert "restore tested" in capsys.readouterr().out
    files = list((data / "backups").glob("dxedge-*.db.gz"))
    assert len(files) == 1
    assert files[0].stat().st_mode & 0o077 == 0 and (data / "backups").stat().st_mode & 0o077 == 0
    assert backup_db.verify(files[0]) == {"to_users": 50}
    assert not list((data / "backups").glob(".*.tmp"))


def test_a_damaged_backup_is_caught(data):
    assert backup_db.main([]) == 0
    f = next((data / "backups").glob("*.db.gz"))
    raw = bytearray(gzip.decompress(f.read_bytes()))
    raw[100:4000] = b"\xff" * 3900
    f.write_bytes(gzip.compress(bytes(raw)))
    with pytest.raises(Exception):
        backup_db.verify(f)
    f.write_bytes(b"not a backup")
    with pytest.raises(Exception):
        backup_db.verify(f)


def test_a_backup_that_lost_a_table_fails(data):
    assert backup_db.main([]) == 0
    f = next((data / "backups").glob("*.db.gz"))
    with pytest.raises(ValueError):
        backup_db.verify(f, {"to_users": 50, "to_runs": 3})
    empty = data / "empty.db"
    sqlite3.connect(empty).execute("CREATE TABLE to_users (id INTEGER)").connection.commit()
    packed = data / "backups" / "dxedge-x.db.gz"
    packed.write_bytes(gzip.compress(empty.read_bytes()))
    with pytest.raises(ValueError):
        backup_db.verify(packed, {"to_users": 50})


def test_restore_puts_the_data_back_and_keeps_the_old_file(data, capsys):
    assert backup_db.main([]) == 0
    name = next((data / "backups").glob("*.db.gz")).name
    conn = sqlite3.connect(data / "dxedge.db")
    conn.execute("DELETE FROM to_users")
    conn.commit()
    conn.close()
    assert backup_db.main(["restore", name]) == 2            # asks for --yes first
    assert sqlite3.connect(data / "dxedge.db").execute("SELECT COUNT(*) FROM to_users").fetchone()[0] == 0
    assert backup_db.main(["restore", name, "--yes"]) == 0
    assert sqlite3.connect(data / "dxedge.db").execute("SELECT COUNT(*) FROM to_users").fetchone()[0] == 50
    assert len(list(data.glob("dxedge.db.before-restore-*"))) == 1


def test_only_the_newest_backups_are_kept(data, monkeypatch):
    monkeypatch.setattr(backup_db, "KEEP", 2)
    stamps = iter(["20260101-000000", "20260102-000000", "20260103-000000"])
    monkeypatch.setattr(backup_db.time, "strftime", lambda *a: next(stamps))
    for _ in range(3):
        backup_db.backup_one(data / "dxedge.db")
    assert sorted(f.name for f in (data / "backups").glob("*.db.gz")) == ["dxedge-20260102-000000.db.gz", "dxedge-20260103-000000.db.gz"]


def test_a_missing_database_is_an_error(tmp_path, monkeypatch):
    monkeypatch.setattr(backup_db, "DATA", tmp_path)
    assert backup_db.main([]) == 1


@pytest.fixture
def big(data, monkeypatch):
    """A database that does not fit, with one bulk table."""
    conn = sqlite3.connect(data / "dxedge.db")
    conn.execute("CREATE TABLE spots (id INTEGER PRIMARY KEY, call TEXT)")
    conn.execute("CREATE INDEX idx_users_name ON to_users(name)")
    conn.executemany("INSERT INTO spots (call) VALUES (?)", [(f"K{i}",) for i in range(300)])
    conn.commit()
    conn.close()
    monkeypatch.setattr(backup_db, "_fits", lambda db, dest: False)
    monkeypatch.setattr(backup_db, "BULK_ROWS", 100)
    return data


def test_a_database_too_big_to_copy_keeps_everything_but_its_bulk_tables(big, capsys):
    assert backup_db.main([]) == 0
    out = capsys.readouterr().out
    assert "Left out: spots (highest row id 300)" in out and "Kept: to_users" in out
    f = next((big / "backups").glob("dxedge-essentials-*.db.gz"))
    assert backup_db.verify(f) == {"to_users": 50}
    assert f.stat().st_mode & 0o077 == 0


def test_restoring_essentials_puts_those_tables_back_and_leaves_the_rest(big, capsys):
    assert backup_db.main([]) == 0
    name = next((big / "backups").glob("*.db.gz")).name
    conn = sqlite3.connect(big / "dxedge.db")
    conn.execute("DELETE FROM to_users WHERE id > 5")
    conn.execute("INSERT INTO spots (call) VALUES ('NEW')")
    conn.commit()
    conn.close()
    assert backup_db.main(["restore", name]) == 2
    assert backup_db.main(["restore", name, "--yes"]) == 0
    conn = sqlite3.connect(big / "dxedge.db")
    assert conn.execute("SELECT COUNT(*) FROM to_users").fetchone()[0] == 50
    assert conn.execute("SELECT COUNT(*) FROM spots").fetchone()[0] == 301           # the bulk table was not touched
    old = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE name LIKE 'to_users_before_restore_%'")]
    assert len(old) == 1 and conn.execute(f'SELECT COUNT(*) FROM "{old[0]}"').fetchone()[0] == 5
    assert conn.execute("SELECT tbl_name FROM sqlite_master WHERE name = 'idx_users_name'").fetchone()[0] == "to_users"   # still indexed
    conn.close()


def test_restoring_essentials_with_no_database_left_makes_one(big):
    assert backup_db.main([]) == 0
    name = next((big / "backups").glob("*.db.gz")).name
    (big / "dxedge.db").unlink()
    assert backup_db.main(["restore", name, "--yes"]) == 0
    assert sqlite3.connect(big / "dxedge.db").execute("SELECT COUNT(*) FROM to_users").fetchone()[0] == 50


def test_the_log_says_how_full_the_file_is(big, capsys):
    conn = sqlite3.connect(big / "dxedge.db")
    conn.execute("ALTER TABLE spots ADD COLUMN timestamp TEXT")
    conn.execute("UPDATE spots SET timestamp = '2020-01-01T00:00:00+00:00'")
    conn.execute("UPDATE spots SET timestamp = '2999-01-01T00:00:00+00:00' WHERE id > 290")
    conn.commit()
    conn.close()
    assert backup_db.main([]) == 0
    out = capsys.readouterr().out
    assert "size of dxedge.db: file" in out and "free inside the file" in out
    assert "spots: highest id 300, oldest row 2020-01-01T00:00:00+00:00" in out and "10 rows from the last 24 hours" in out
