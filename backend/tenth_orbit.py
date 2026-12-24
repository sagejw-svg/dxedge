"""The Tenth Orbit: finished runs and optional accounts.

The game is static files under /tenth-orbit/. This router is the only part of
it on the server. It keeps finished runs, the way a DCSS server keeps morgue
files, and lets a player claim a username so that their runs are listed
together.

What is held, and why:
  runs      what the game sends when a run ends: class, outcome, numbers and
            the run log text. Public. A run has no IP address on it.
  accounts  a username (public), a password hash, and an email address only if
            the player gave one (never public, never in a run or a log).
  sessions  the SHA-256 of a random token. The token itself lives only in the
            player's cookie.

Controls:
  - Passwords are hashed with scrypt (N=2^15, r=8, p=3, 16 byte salt), and
    compared in constant time. An unknown username costs the same hash.
  - Sign-up, log-in and uploads are rate limited per IP. A username is locked
    for a while after repeated wrong passwords.
  - The session cookie is HttpOnly, Secure and SameSite=Strict, and scoped to
    this API. Every write also needs the X-Requested-With header, and an
    Origin header, when sent, must be this site.
  - Every field is checked for type, size and allowed values before it is
    stored. A body over the size limit is refused before it is parsed.
  - Nothing here trusts a run. The game runs in the player's browser, so a
    run can be made up. The board is for fun, not for prizes.

There is no password reset by email: the site cannot send mail. Instead each
account has one recovery code, shown once at sign-up. It sets a new password,
and is replaced each time it is used. Only its SHA-256 is stored, which is
enough for a random code of 100 bits. An operator can also reset or remove an
account from the server:
    docker compose exec backend python3 tenth_orbit.py reset-password NAME
    docker compose exec backend python3 tenth_orbit.py delete NAME
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import sys
import threading
import time
from typing import Optional

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError

import database
from ratelimit import RateLimiter

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/tenth-orbit", tags=["tenth-orbit"])

COOKIE = "to_session"
SESSION_DAYS = 30
ANON_RUN_DAYS = 180          # runs with no account are dropped after this
MAX_BODY = 96 * 1024         # bytes, for any request here
MAX_LOG = 64 * 1024          # characters of run log kept
MAX_ACCOUNTS = 50_000
MAX_RUNS = 300_000
LOCK_FAILS = 6               # wrong passwords for one username ...
LOCK_WINDOW = 15 * 60        # ... within this many seconds locks it for the rest of the window
ORIGINS = {"https://dxedge.net", "https://www.dxedge.net", "http://localhost:5173", "http://localhost:3000"}

CLASSES = {"marine", "engineer", "xeno", "ghost"}
MODES = {"fixed", "shifting", "daily", "warrant"}   # warrant is the boss mode, listed and counted apart
ENDS = {"won", "dead", "burn"}
ERAS = {"kestrel", "ochre", "pale", "tomb", "verdant", "cinder"}
NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{2,19}$")
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,189}\.[^@\s]{2,24}$")
RESERVED = {"admin", "administrator", "root", "system", "anonymous", "anon", "moderator", "mod", "dxedge",
            "support", "staff", "official", "null", "undefined", "you", "nobody", "claude"}

signup_limiter = RateLimiter(max_requests=5, window_seconds=3600)
login_limiter = RateLimiter(max_requests=12, window_seconds=900)
secret_limiter = RateLimiter(max_requests=10, window_seconds=900)   # password and email changes, deletion
upload_limiter = RateLimiter(max_requests=30, window_seconds=3600)
read_limiter = RateLimiter(max_requests=90, window_seconds=60)

# scrypt takes about 32 MB a call. Two at a time bounds what a burst can cost.
_hashing = threading.BoundedSemaphore(2)
_fails: dict[str, list[float]] = {}
_fails_lock = threading.Lock()
_ready = False
_ready_lock = threading.Lock()


def email_required() -> bool:
    """One switch. Set TENTH_ORBIT_EMAIL_REQUIRED=1 if abuse makes it necessary."""
    return os.environ.get("TENTH_ORBIT_EMAIL_REQUIRED", "").strip().lower() in {"1", "true", "yes"}


# ---- storage
def _db():
    global _ready
    conn = database.get_conn()
    conn.execute("PRAGMA foreign_keys=ON")
    if not _ready:
        with _ready_lock:
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS to_users (
                    id         INTEGER PRIMARY KEY AUTOINCREMENT,
                    name       TEXT NOT NULL,
                    name_key   TEXT NOT NULL UNIQUE,
                    pw         TEXT NOT NULL,
                    email      TEXT,
                    created_at INTEGER NOT NULL,
                    last_login INTEGER
                );
                CREATE TABLE IF NOT EXISTS to_sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id    INTEGER NOT NULL REFERENCES to_users(id) ON DELETE CASCADE,
                    created_at INTEGER NOT NULL,
                    expires_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_to_sessions_user ON to_sessions(user_id);
                CREATE TABLE IF NOT EXISTS to_runs (
                    id         INTEGER PRIMARY KEY AUTOINCREMENT,
                    rid        TEXT NOT NULL UNIQUE,
                    user_id    INTEGER REFERENCES to_users(id) ON DELETE CASCADE,
                    at         INTEGER NOT NULL,
                    cls        TEXT NOT NULL,
                    mode       TEXT NOT NULL,
                    seed       TEXT,
                    k          TEXT NOT NULL,
                    killer     TEXT,
                    place      TEXT,
                    xl         INTEGER NOT NULL,
                    parts      INTEGER NOT NULL,
                    turns      INTEGER NOT NULL,
                    kills      INTEGER NOT NULL,
                    build      TEXT,
                    log        TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_to_runs_at ON to_runs(at DESC);
                CREATE INDEX IF NOT EXISTS idx_to_runs_user ON to_runs(user_id, at DESC);
            """)
            if "recovery" not in {r["name"] for r in conn.execute("PRAGMA table_info(to_users)")}:
                conn.execute("ALTER TABLE to_users ADD COLUMN recovery TEXT")
            _ready = True
    return conn


def _now() -> int:
    return int(time.time())


# ---- passwords
def hash_password(password: str, salt: Optional[bytes] = None, n: int = 15, r: int = 8, p: int = 3) -> str:
    salt = salt or secrets.token_bytes(16)
    with _hashing:
        key = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2 ** n, r=r, p=p, maxmem=128 * 1024 * 1024, dklen=32)
    b64 = lambda b: base64.b64encode(b).decode("ascii")
    return f"scrypt${n}${r}${p}${b64(salt)}${b64(key)}"


def check_password(password: str, stored: str) -> bool:
    try:
        kind, n, r, p, salt, _ = stored.split("$")
        if kind != "scrypt":
            return False
        again = hash_password(password, base64.b64decode(salt), int(n), int(r), int(p))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(again, stored)


# Checked when the username does not exist, so that a miss takes as long as a hit.
_DUMMY = hash_password(secrets.token_urlsafe(16))


def _password_ok(password: str, name: str) -> Optional[str]:
    if not isinstance(password, str) or len(password) < 10:
        return "Use a password of at least 10 characters."
    if len(password) > 128:
        return "Use a password of at most 128 characters."
    low = password.lower()
    if low == name.lower() or low in {"password12", "passwordpassword", "1234567890", "qwertyuiop", "0123456789", "tenthorbit", "the tenth orbit"}:
        return "That password is too easy to guess."
    half = len(password) // 2
    if len(set(password)) < 5 or password.isdigit() or (len(password) % 2 == 0 and password[:half] == password[half:]):
        return "That password is too easy to guess."
    return None


# ---- recovery codes
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789"   # no 0 O 1 I L U: easy to read back


def new_recovery_code() -> str:
    """Twenty characters in four groups, about 98 bits."""
    raw = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(20))
    return "-".join(raw[i:i + 5] for i in range(0, 20, 5))


def _code_hash(code: str) -> str:
    # However it was typed: any case, with or without the dashes and spaces.
    return hashlib.sha256(re.sub(r"[^A-Z0-9]", "", code.upper()).encode()).hexdigest()


# ---- requests
def _ip(request: Request) -> str:
    return request.headers.get("X-Real-IP") or (request.client.host if request.client else "unknown")


def _limit(limiter: RateLimiter, request: Request):
    ok, wait = limiter.is_allowed(_ip(request))
    if not ok:
        raise HTTPException(429, f"Too many tries. Wait {max(1, wait // 60)} minutes.", headers={"Retry-After": str(wait)})


async def _body(request: Request, model):
    """A write: from this site, with the header a form cannot send, small, and valid."""
    if request.headers.get("X-Requested-With") != "tenth-orbit":
        raise HTTPException(403, "Refused.")
    origin = request.headers.get("Origin")
    if origin and origin not in ORIGINS:
        raise HTTPException(403, "Refused.")
    declared = request.headers.get("Content-Length")
    if declared and declared.isdigit() and int(declared) > MAX_BODY:
        raise HTTPException(413, "Too large.")
    raw = b""
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > MAX_BODY:
            raise HTTPException(413, "Too large.")
    try:
        return model.model_validate(json.loads(raw or b"{}"))
    except (ValueError, ValidationError):
        raise HTTPException(422, "That request is not valid.")


def _session_user(request: Request, conn):
    token = request.cookies.get(COOKIE)
    if not token or len(token) > 200:
        return None
    row = conn.execute(
        "SELECT u.* FROM to_sessions s JOIN to_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
        (hashlib.sha256(token.encode()).hexdigest(), _now())).fetchone()
    return row


def _start_session(conn, response: Response, user_id: int):
    token = secrets.token_urlsafe(32)
    now = _now()
    conn.execute("DELETE FROM to_sessions WHERE expires_at <= ?", (now,))
    conn.execute("INSERT INTO to_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                 (hashlib.sha256(token.encode()).hexdigest(), user_id, now, now + SESSION_DAYS * 86400))
    # Keep at most five devices signed in.
    conn.execute("DELETE FROM to_sessions WHERE user_id = ? AND token_hash NOT IN (SELECT token_hash FROM to_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 5)", (user_id, user_id))
    response.set_cookie(COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True, secure=True, samesite="strict", path="/api/tenth-orbit")


def _end_cookie(response: Response):
    response.delete_cookie(COOKIE, path="/api/tenth-orbit", httponly=True, secure=True, samesite="strict")


def _locked(key: str) -> bool:
    with _fails_lock:
        recent = [t for t in _fails.get(key, []) if t > time.time() - LOCK_WINDOW]
        if recent:
            _fails[key] = recent
        else:
            _fails.pop(key, None)
        return len(recent) >= LOCK_FAILS


def _failed(key: str):
    with _fails_lock:
        if len(_fails) > 20_000:
            _fails.clear()
        _fails.setdefault(key, []).append(time.time())


def _me(user) -> dict:
    return {"name": user["name"], "email": bool(user["email"]), "since": user["created_at"], "recovery": bool(user["recovery"])}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class SignUp(Strict):
    name: str = Field(max_length=40)
    password: str = Field(max_length=200)
    email: Optional[str] = Field(default=None, max_length=254)


class LogIn(Strict):
    name: str = Field(max_length=40)
    password: str = Field(max_length=200)


class NewPassword(Strict):
    password: str = Field(max_length=200)
    new_password: str = Field(max_length=200)


class NewEmail(Strict):
    password: str = Field(max_length=200)
    email: Optional[str] = Field(default=None, max_length=254)


class Recover(Strict):
    name: str = Field(max_length=40)
    code: str = Field(max_length=60)
    new_password: str = Field(max_length=200)


class Confirm(Strict):
    password: str = Field(max_length=200)


class Empty(Strict):
    pass


class Run(Strict):
    rid: str = Field(pattern=r"^[a-f0-9]{32}$")
    cls: str
    mode: str
    k: str
    seed: Optional[str] = Field(default=None, max_length=40)
    by: Optional[str] = Field(default=None, max_length=80)
    place: Optional[str] = Field(default=None, max_length=80)
    xl: int = Field(ge=1, le=99)
    parts: list[str] = Field(max_length=6)
    turns: int = Field(ge=0, le=1_000_000)
    kills: int = Field(ge=0, le=100_000)
    build: Optional[str] = Field(default=None, max_length=24)
    log: str = Field(max_length=MAX_LOG)


def _email(value: Optional[str]) -> Optional[str]:
    value = (value or "").strip()
    if not value:
        if email_required():
            raise HTTPException(422, "An email address is required to sign up.")
        return None
    if len(value) > 254 or not EMAIL_RE.match(value):
        raise HTTPException(422, "That does not look like an email address.")
    return value


# ---- accounts
@router.get("/config")
def config():
    return {"email_required": email_required(), "anon_run_days": ANON_RUN_DAYS}


@router.get("/me")
def me(request: Request):
    _limit(read_limiter, request)
    with _db() as conn:
        user = _session_user(request, conn)
        if not user:
            return {"user": None}
        runs = conn.execute("SELECT COUNT(*) c, COALESCE(SUM(k = 'won'), 0) w FROM to_runs WHERE user_id = ?", (user["id"],)).fetchone()
        return {"user": {**_me(user), "runs": runs["c"], "wins": runs["w"]}}


@router.post("/signup")
async def signup(request: Request, response: Response):
    body = await _body(request, SignUp)
    _limit(signup_limiter, request)
    name = body.name
    if not NAME_RE.match(name) or name.lower() in RESERVED:
        raise HTTPException(422, "Usernames are 3 to 20 letters, digits, - or _, starting with a letter or digit.")
    bad = _password_ok(body.password, name)
    if bad:
        raise HTTPException(422, bad)
    email = _email(body.email)
    pw = hash_password(body.password)
    code = new_recovery_code()
    with _db() as conn:
        if conn.execute("SELECT COUNT(*) c FROM to_users").fetchone()["c"] >= MAX_ACCOUNTS:
            raise HTTPException(503, "Sign-ups are closed for now.")
        try:
            cur = conn.execute("INSERT INTO to_users (name, name_key, pw, email, created_at, last_login, recovery) VALUES (?, ?, ?, ?, ?, ?, ?)",
                               (name, name.lower(), pw, email, _now(), _now(), _code_hash(code)))
        except database.sqlite3.IntegrityError:
            raise HTTPException(409, "That username is taken.")
        _start_session(conn, response, cur.lastrowid)
        user = conn.execute("SELECT * FROM to_users WHERE id = ?", (cur.lastrowid,)).fetchone()
    logger.info("tenth-orbit: account created")
    # The only time this code is ever sent. The server keeps its hash.
    return {"user": {**_me(user), "runs": 0, "wins": 0}, "recovery_code": code}


@router.post("/login")
async def login(request: Request, response: Response):
    body = await _body(request, LogIn)
    _limit(login_limiter, request)
    key = body.name.strip().lower()[:40]
    if _locked(key):
        raise HTTPException(429, "Too many wrong passwords for that username. Wait 15 minutes.")
    with _db() as conn:
        user = conn.execute("SELECT * FROM to_users WHERE name_key = ?", (key,)).fetchone()
    good = check_password(body.password, user["pw"] if user else _DUMMY) and bool(user)
    if not good:
        _failed(key)
        raise HTTPException(401, "Wrong username or password.")
    with _db() as conn:
        conn.execute("UPDATE to_users SET last_login = ? WHERE id = ?", (_now(), user["id"]))
        _start_session(conn, response, user["id"])
        runs = conn.execute("SELECT COUNT(*) c, COALESCE(SUM(k = 'won'), 0) w FROM to_runs WHERE user_id = ?", (user["id"],)).fetchone()
    return {"user": {**_me(user), "runs": runs["c"], "wins": runs["w"]}}


@router.post("/recover")
async def recover(request: Request, response: Response):
    """A lost password: the recovery code sets a new one, once."""
    body = await _body(request, Recover)
    _limit(login_limiter, request)
    key = body.name.strip().lower()[:40]
    if _locked(key):
        raise HTTPException(429, "Too many wrong tries for that username. Wait 15 minutes.")
    with _db() as conn:
        user = conn.execute("SELECT * FROM to_users WHERE name_key = ?", (key,)).fetchone()
    stored = (user["recovery"] if user else None) or "0" * 64
    good = hmac.compare_digest(_code_hash(body.code), stored) and bool(user) and bool(user["recovery"])
    if not good:
        _failed(key)
        raise HTTPException(401, "Wrong username or recovery code.")
    bad = _password_ok(body.new_password, user["name"])
    if bad:
        raise HTTPException(422, bad)
    code = new_recovery_code()
    pw = hash_password(body.new_password)
    with _db() as conn:
        # Only if the code is still the one that was checked, so it works once.
        done = conn.execute("UPDATE to_users SET pw = ?, recovery = ?, last_login = ? WHERE id = ? AND recovery = ?",
                            (pw, _code_hash(code), _now(), user["id"], user["recovery"])).rowcount
        if not done:
            raise HTTPException(401, "Wrong username or recovery code.")
        conn.execute("DELETE FROM to_sessions WHERE user_id = ?", (user["id"],))
        _start_session(conn, response, user["id"])
        user = conn.execute("SELECT * FROM to_users WHERE id = ?", (user["id"],)).fetchone()
        runs = conn.execute("SELECT COUNT(*) c, COALESCE(SUM(k = 'won'), 0) w FROM to_runs WHERE user_id = ?", (user["id"],)).fetchone()
    logger.info("tenth-orbit: password reset with a recovery code")
    return {"user": {**_me(user), "runs": runs["c"], "wins": runs["w"]}, "recovery_code": code}


@router.post("/logout")
async def logout(request: Request, response: Response):
    await _body(request, Empty)
    token = request.cookies.get(COOKIE)
    if token:
        with _db() as conn:
            conn.execute("DELETE FROM to_sessions WHERE token_hash = ?", (hashlib.sha256(token.encode()).hexdigest(),))
    _end_cookie(response)
    return {"user": None}


def _confirmed(request: Request, conn, password: str):
    """The signed-in account, after its password is given again."""
    user = _session_user(request, conn)
    if not user:
        raise HTTPException(401, "Log in first.")
    if _locked(user["name_key"]):
        raise HTTPException(429, "Too many wrong passwords. Wait 15 minutes.")
    if not check_password(password, user["pw"]):
        _failed(user["name_key"])
        raise HTTPException(401, "Wrong password.")
    return user


@router.post("/account/password")
async def change_password(request: Request, response: Response):
    body = await _body(request, NewPassword)
    _limit(secret_limiter, request)
    with _db() as conn:
        user = _confirmed(request, conn, body.password)
        bad = _password_ok(body.new_password, user["name"])
        if bad:
            raise HTTPException(422, bad)
        conn.execute("UPDATE to_users SET pw = ? WHERE id = ?", (hash_password(body.new_password), user["id"]))
        conn.execute("DELETE FROM to_sessions WHERE user_id = ?", (user["id"],))   # every device signs in again
        _start_session(conn, response, user["id"])
    return {"ok": True}


@router.post("/account/recovery")
async def change_recovery(request: Request):
    """A fresh recovery code, for an account made before codes existed or a code that was lost or seen."""
    body = await _body(request, Confirm)
    _limit(secret_limiter, request)
    code = new_recovery_code()
    with _db() as conn:
        user = _confirmed(request, conn, body.password)
        conn.execute("UPDATE to_users SET recovery = ? WHERE id = ?", (_code_hash(code), user["id"]))
    return {"recovery_code": code}


@router.post("/account/email")
async def change_email(request: Request):
    body = await _body(request, NewEmail)
    _limit(secret_limiter, request)
    with _db() as conn:
        user = _confirmed(request, conn, body.password)
        email = _email(body.email)
        conn.execute("UPDATE to_users SET email = ? WHERE id = ?", (email, user["id"]))
    return {"email": bool(email)}


@router.post("/account/delete")
async def delete_account(request: Request, response: Response):
    body = await _body(request, Confirm)
    _limit(secret_limiter, request)
    with _db() as conn:
        user = _confirmed(request, conn, body.password)
        conn.execute("DELETE FROM to_users WHERE id = ?", (user["id"],))   # sessions and runs go with it
    _end_cookie(response)
    logger.info("tenth-orbit: account deleted")
    return {"user": None}


# ---- runs
@router.post("/runs")
async def add_run(request: Request):
    body = await _body(request, Run)
    _limit(upload_limiter, request)
    if body.cls not in CLASSES or body.mode not in MODES or body.k not in ENDS or any(p not in ERAS for p in body.parts):
        raise HTTPException(422, "That request is not valid.")
    clean = lambda s: None if s is None else re.sub(r"[\x00-\x1f\x7f]", " ", s).strip()
    log = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", body.log)
    with _db() as conn:
        user = _session_user(request, conn)
        now = _now()
        try:
            cur = conn.execute(
                "INSERT INTO to_runs (rid, user_id, at, cls, mode, seed, k, killer, place, xl, parts, turns, kills, build, log) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (body.rid, user["id"] if user else None, now, body.cls, body.mode, clean(body.seed), body.k, clean(body.by), clean(body.place),
                 body.xl, len(set(body.parts)), body.turns, body.kills, clean(body.build), log))
        except database.sqlite3.IntegrityError:
            return {"id": None, "kept": False}   # sent twice
        conn.execute("DELETE FROM to_runs WHERE user_id IS NULL AND at < ?", (now - ANON_RUN_DAYS * 86400,))
        conn.execute("DELETE FROM to_runs WHERE id <= ?", (cur.lastrowid - MAX_RUNS,))
        return {"id": cur.lastrowid, "kept": True, "name": user["name"] if user else None}


def _row(r) -> dict:
    return {"id": r["id"], "name": r["name"], "at": r["at"], "cls": r["cls"], "mode": r["mode"], "k": r["k"], "by": r["killer"],
            "place": r["place"], "xl": r["xl"], "parts": r["parts"], "turns": r["turns"], "kills": r["kills"]}


def _kind(mode: Optional[str]) -> str:
    """The run board has two lists: the escape game (the default) and the boss mode. A fixed piece of SQL, never the caller's text."""
    if mode not in (None, "escape", "warrant"):
        raise HTTPException(422, "No such list.")
    return "r.mode = 'warrant'" if mode == "warrant" else "r.mode != 'warrant'"


@router.get("/runs")
def list_runs(request: Request, name: Optional[str] = None, limit: int = 50, mode: Optional[str] = None):
    _limit(read_limiter, request)
    limit = max(1, min(100, limit))
    kind = _kind(mode)
    sql = "SELECT r.*, u.name name FROM to_runs r LEFT JOIN to_users u ON u.id = r.user_id WHERE " + kind
    args: tuple = ()
    if name is not None:
        if not NAME_RE.match(name):
            raise HTTPException(422, "No such player.")
        sql += " AND u.name_key = ?"
        args = (name.lower(),)
    with _db() as conn:
        rows = conn.execute(sql + " ORDER BY r.at DESC, r.id DESC LIMIT ?", args + (limit,)).fetchall()
        total = conn.execute("SELECT COUNT(*) c, COALESCE(SUM(k = 'won'), 0) w FROM to_runs r WHERE " + kind).fetchone()
    return {"runs": [_row(r) for r in rows], "all": total["c"], "wins": total["w"]}


@router.get("/players")
def players(request: Request, limit: int = 25, mode: Optional[str] = None):
    _limit(read_limiter, request)
    limit = max(1, min(100, limit))
    with _db() as conn:
        rows = conn.execute(
            "SELECT u.name, COUNT(*) runs, SUM(r.k = 'won') wins, MAX(r.parts) parts, MAX(r.xl) xl FROM to_runs r JOIN to_users u ON u.id = r.user_id "
            "WHERE " + _kind(mode) + " GROUP BY u.id ORDER BY wins DESC, parts DESC, xl DESC, runs ASC LIMIT ?", (limit,)).fetchall()
    return {"players": [dict(r) for r in rows]}


@router.get("/runs/{run_id}/log")
def run_log(run_id: int, request: Request):
    _limit(read_limiter, request)
    with _db() as conn:
        row = conn.execute("SELECT r.log, u.name FROM to_runs r LEFT JOIN to_users u ON u.id = r.user_id WHERE r.id = ?", (run_id,)).fetchone()
    if not row:
        raise HTTPException(404, "No such run.")
    head = f"Player: {row['name'] or 'anonymous'}\n\n"
    # Plain text and nothing else, whatever the log holds.
    return PlainTextResponse(head + row["log"], headers={
        "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "public, max-age=300"})


# ---- for the operator, from a shell on the server
def _admin(argv: list[str]) -> int:
    if len(argv) != 2 or argv[0] not in {"reset-password", "delete"}:
        print("usage: tenth_orbit.py reset-password NAME | delete NAME")
        return 2
    with _db() as conn:
        user = conn.execute("SELECT * FROM to_users WHERE name_key = ?", (argv[1].lower(),)).fetchone()
        if not user:
            print("no such account")
            return 1
        if argv[0] == "delete":
            conn.execute("DELETE FROM to_users WHERE id = ?", (user["id"],))
            print("deleted, with its runs")
            return 0
        temp = secrets.token_urlsafe(12)
        conn.execute("UPDATE to_users SET pw = ?, recovery = NULL WHERE id = ?", (hash_password(temp), user["id"]))
        conn.execute("DELETE FROM to_sessions WHERE user_id = ?", (user["id"],))
        print(f"temporary password for {user['name']}: {temp}")
        return 0


if __name__ == "__main__":
    sys.exit(_admin(sys.argv[1:]))
