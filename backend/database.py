"""
SQLite persistence layer for DXEdge.
Stores DX spots and solar readings so data survives container restarts.
"""
import sqlite3
import json
import logging
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

logger = logging.getLogger(__name__)

DB_PATH = Path("/data/dxedge.db")


def get_conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


def init_db():
    """Create tables if they don't exist."""
    with get_conn() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS alert_subscriptions (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                callsign    TEXT NOT NULL,
                topic       TEXT NOT NULL UNIQUE,
                alerts      TEXT NOT NULL DEFAULT '["10m_open","k_storm","gray_line"]',
                created_at  TEXT NOT NULL,
                last_sent   TEXT
            );

            CREATE TABLE IF NOT EXISTS spots (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                callsign    TEXT NOT NULL,
                freq        REAL NOT NULL,
                band        TEXT NOT NULL,
                mode        TEXT,
                spotter     TEXT,
                comment     TEXT,
                time_utc    TEXT,
                dxcc        TEXT,
                continent   TEXT,
                timestamp   TEXT NOT NULL,
                UNIQUE(callsign, band, timestamp)
            );

            CREATE INDEX IF NOT EXISTS idx_spots_band      ON spots(band);
            CREATE INDEX IF NOT EXISTS idx_spots_mode      ON spots(mode);
            CREATE INDEX IF NOT EXISTS idx_spots_timestamp ON spots(timestamp DESC);
            CREATE INDEX IF NOT EXISTS idx_spots_callsign  ON spots(callsign);

            CREATE TABLE IF NOT EXISTS solar_readings (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                sfi         INTEGER,
                k_index     REAL,
                a_index     INTEGER,
                ssn         INTEGER,
                x_class     TEXT,
                source      TEXT,
                timestamp   TEXT NOT NULL UNIQUE
            );

            CREATE INDEX IF NOT EXISTS idx_solar_timestamp ON solar_readings(timestamp DESC);

            CREATE TABLE IF NOT EXISTS psk_spots (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                callsign    TEXT NOT NULL,
                freq_hz     INTEGER,
                freq_mhz    REAL,
                band        TEXT NOT NULL,
                snr         INTEGER,
                mode        TEXT,
                country     TEXT,
                dxcc_code   TEXT,
                grid        TEXT,
                receiver    TEXT,
                timestamp   TEXT NOT NULL,
                UNIQUE(callsign, band, timestamp)
            );

            CREATE INDEX IF NOT EXISTS idx_psk_band      ON psk_spots(band);
            CREATE INDEX IF NOT EXISTS idx_psk_timestamp ON psk_spots(timestamp DESC);

            CREATE TABLE IF NOT EXISTS alert_subscriptions (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                callsign    TEXT NOT NULL,
                topic       TEXT NOT NULL UNIQUE,
                alerts      TEXT NOT NULL DEFAULT '["10m_open","k_storm","gray_line"]',
                created_at  TEXT NOT NULL,
                last_sent   TEXT
            );
        """)

# --- Spots ---

def save_spots(spots: list[dict]):
    """Upsert a list of DX cluster spots."""
    if not spots:
        return
    now = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.executemany("""
            INSERT OR IGNORE INTO spots
                (callsign, freq, band, mode, spotter, comment, time_utc, dxcc, continent, timestamp)
            VALUES
                (:callsign, :freq, :band, :mode, :spotter, :comment, :time_utc, :dxcc, :continent, :timestamp)
        """, [
            {
                "callsign":  s.get("callsign", ""),
                "freq":      s.get("freq", 0),
                "band":      s.get("band", ""),
                "mode":      s.get("mode", ""),
                "spotter":   s.get("spotter", ""),
                "comment":   s.get("comment", ""),
                "time_utc":  s.get("time_utc", ""),
                "dxcc":      s.get("dxcc", ""),
                "continent": s.get("continent", ""),
                "timestamp": s.get("timestamp", now),
            }
            for s in spots
        ])


def load_recent_spots(limit: int = 500, band: str = None, mode: str = None) -> list[dict]:
    """Load most recent spots from DB."""
    query = "SELECT * FROM spots"
    params = []
    conditions = []
    if band:
        conditions.append("band = ?")
        params.append(band)
    if mode:
        conditions.append("UPPER(mode) = UPPER(?)")
        params.append(mode)
    # Only spots from last 2 hours
    conditions.append("timestamp >= datetime('now', '-2 hours')")
    if conditions:
        query += " WHERE " + " AND ".join(conditions)
    query += f" ORDER BY timestamp DESC LIMIT {limit}"
    with get_conn() as conn:
        rows = conn.execute(query, params).fetchall()
    return [dict(r) for r in rows]


def prune_old_spots(hours: int = 24):
    """Delete spots older than N hours."""
    with get_conn() as conn:
        result = conn.execute(
            "DELETE FROM spots WHERE timestamp < datetime('now', ? || ' hours')",
            (f"-{hours}",)
        )
        if result.rowcount:
            logger.info(f"Pruned {result.rowcount} old spots")


# --- Solar ---

def save_solar(data: dict):
    """Save a solar reading."""
    with get_conn() as conn:
        conn.execute("""
            INSERT OR IGNORE INTO solar_readings
                (sfi, k_index, a_index, ssn, x_class, source, timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            data.get("sfi"),
            data.get("k_index"),
            data.get("a_index"),
            data.get("ssn"),
            data.get("x_class"),
            data.get("source"),
            data.get("updated", datetime.now(timezone.utc).isoformat()),
        ))


def load_solar_history(hours: int = 48) -> list[dict]:
    """Load solar readings for the last N hours.

    Rows are stored with datetime.isoformat (+00:00 and a T). SQLite's
    datetime('now') uses a space and no offset, and that string does not
    order against the stored values. Compare an ISO cutoff instead.
    """
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT * FROM solar_readings
            WHERE timestamp >= ?
            ORDER BY timestamp ASC
        """, (cutoff,)).fetchall()
    return [dict(r) for r in rows]


def load_latest_solar() -> dict | None:
    """Load the most recent solar reading."""
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM solar_readings ORDER BY timestamp DESC LIMIT 1"
        ).fetchone()
    return dict(row) if row else None


# --- PSK spots ---

# psk_spots keeps a rolling window. Every fetch stamps its spots with the
# fetch time, so UNIQUE(callsign, band, timestamp) never dedupes across
# fetches and the table grows by a full batch per call. With no pruning it
# reached 70.9 million rows and 16 GB by Nov 2026 (prune_old_psk existed but
# was never called), which is what filled the droplet's disk.
PSK_RETENTION_HOURS = 24
PSK_PRUNE_INTERVAL_S = 600
_last_psk_prune = None  # None: prune on the first save after start


def _psk_cutoff(hours: int) -> str:
    # Same format the rows are written in (datetime.isoformat with +00:00),
    # so plain string comparison orders correctly. SQLite's datetime('now')
    # uses a space instead of 'T' and compares wrong against these rows.
    return (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()


def save_psk_spots(spots: list[dict], grid: str):
    """Save PSKReporter spots, pruning the table at most every 10 minutes."""
    global _last_psk_prune
    if not spots:
        return
    now = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.executemany("""
            INSERT OR IGNORE INTO psk_spots
                (callsign, freq_hz, freq_mhz, band, snr, mode,
                 country, dxcc_code, grid, receiver, timestamp)
            VALUES
                (:callsign, :freq_hz, :freq_mhz, :band, :snr, :mode,
                 :country, :dxcc_code, :grid, :receiver, :timestamp)
        """, [
            {**s, "timestamp": now} for s in spots
        ])
    if _last_psk_prune is None or time.monotonic() - _last_psk_prune > PSK_PRUNE_INTERVAL_S:
        _last_psk_prune = time.monotonic()
        try:
            prune_old_psk(PSK_RETENTION_HOURS)
        except sqlite3.Error as e:
            logger.warning(f"PSK prune failed: {e}")


def load_psk_spots(grid4: str, hours: int = 2) -> list[dict]:
    """Load PSK spots for a grid, last N hours."""
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT * FROM psk_spots
            WHERE timestamp >= ?
            ORDER BY snr DESC
        """, (_psk_cutoff(hours),)).fetchall()
    return [dict(r) for r in rows]


def prune_old_psk(hours: int = PSK_RETENTION_HOURS, batch: int = 5000,
                  max_batches: int = 20) -> int:
    """Delete expired PSK rows in small transactions.

    Bounded on purpose: one DELETE over a huge backlog writes every touched
    page to the WAL, can fill the disk, and holds the write lock for minutes.
    At most batch * max_batches rows go per call; steady state is far below.
    """
    cutoff = _psk_cutoff(hours)
    total = 0
    for _ in range(max_batches):
        with get_conn() as conn:
            n = conn.execute(
                "DELETE FROM psk_spots WHERE rowid IN "
                "(SELECT rowid FROM psk_spots WHERE timestamp < ? LIMIT ?)",
                (cutoff, batch),
            ).rowcount
        total += n
        if n < batch:
            break
    return total


# --- Alert subscriptions ---

def save_subscription(callsign: str, topic: str, alerts: list) -> bool:
    import json
    now = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute("""
            INSERT INTO alert_subscriptions (callsign, topic, alerts, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(topic) DO UPDATE SET
                callsign=excluded.callsign,
                alerts=excluded.alerts
        """, (callsign.upper(), topic, json.dumps(alerts), now))
    return True


def get_subscriptions() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM alert_subscriptions").fetchall()
    return [dict(r) for r in rows]


def update_last_sent(topic: str):
    now = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute("UPDATE alert_subscriptions SET last_sent=? WHERE topic=?", (now, topic))


def delete_subscription(topic: str):
    with get_conn() as conn:
        conn.execute("DELETE FROM alert_subscriptions WHERE topic=?", (topic,))
