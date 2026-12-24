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
