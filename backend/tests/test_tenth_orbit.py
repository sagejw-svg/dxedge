"""The Tenth Orbit run board and accounts.

A username needs a password. Passwords are never stored or returned. A write
needs the header a plain form cannot send. Email is optional, private, and
removable. Anonymous play still works.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import database
import tenth_orbit as to

H = {"X-Requested-With": "tenth-orbit"}
PW = "correct horse battery"


def run(rid="a" * 32, **over):
    return {"rid": rid, "cls": "ghost", "mode": "shifting", "k": "dead", "seed": "5", "by": "a rime wolf", "place": "The Pale Moon",
            "xl": 4, "parts": ["kestrel"], "turns": 1200, "kills": 9, "build": "test", "log": "The Tenth Orbit, run log\nYou die.\n", **over}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "t.db")
    monkeypatch.setattr(to, "_ready", False)
    monkeypatch.delenv("TENTH_ORBIT_EMAIL_REQUIRED", raising=False)
    for lim in (to.signup_limiter, to.login_limiter, to.secret_limiter, to.upload_limiter, to.read_limiter):
        lim._requests.clear()
    to._fails.clear()
    app = FastAPI()
    app.include_router(to.router)
    with TestClient(app, base_url="https://testserver") as http:
        yield http


def signup(client, name="Ada", password=PW, limit=False, **more):
    if not limit:
        to.signup_limiter._requests.clear()
    return client.post("/api/tenth-orbit/signup", json={"name": name, "password": password, **more}, headers=H)


def test_password_hash_is_salted_slow_and_checks():
    a, b = to.hash_password(PW), to.hash_password(PW)
    assert a != b and a.startswith("scrypt$15$8$3$") and PW not in a
    assert to.check_password(PW, a) and not to.check_password(PW + "x", a) and not to.check_password(PW, "junk")


def test_signup_needs_a_password_and_a_sane_name(client):
    assert signup(client, password="short").status_code == 422
    assert signup(client, password="Ada").status_code == 422
    for weak in ["1234512345", "aaaaaaaaaaaa", "abcdefabcdef", "passwordpassword"]:
        assert signup(client, password=weak).status_code == 422, weak
    assert client.post("/api/tenth-orbit/signup", json={"name": "Ada"}, headers=H).status_code == 422
    for bad in ["ab", "a" * 21, "<script>", "admin", "has space", "-lead", "ünï"]:
        assert signup(client, name=bad).status_code == 422, bad
    res = signup(client)
    assert res.status_code == 200 and res.json()["user"]["name"] == "Ada"
    assert "password" not in res.text and "scrypt" not in res.text
    cookie = res.headers["set-cookie"].lower()
    assert "httponly" in cookie and "secure" in cookie and "samesite=strict" in cookie and "path=/api/tenth-orbit" in cookie
    assert signup(client, name="ADA").status_code == 409            # names differ by more than case
    assert client.get("/api/tenth-orbit/me").json()["user"]["name"] == "Ada"


def test_the_session_token_is_not_what_is_stored(client):
    res = signup(client)
    token = res.cookies.get(to.COOKIE) or client.cookies.get(to.COOKIE)
    with to._db() as conn:
        rows = [r["token_hash"] for r in conn.execute("SELECT token_hash FROM to_sessions")]
        stored = conn.execute("SELECT pw FROM to_users").fetchone()["pw"]
    assert token and token not in rows and len(rows) == 1 and PW not in stored


def test_writes_need_the_header_and_this_origin(client):
    assert client.post("/api/tenth-orbit/signup", json={"name": "Ada", "password": PW}).status_code == 403
    assert client.post("/api/tenth-orbit/signup", json={"name": "Ada", "password": PW}, headers={**H, "Origin": "https://evil.example"}).status_code == 403
    assert client.post("/api/tenth-orbit/runs", json=run()).status_code == 403
    assert client.post("/api/tenth-orbit/signup", json={"name": "Ada", "password": PW}, headers={**H, "Origin": "https://dxedge.net"}).status_code == 200


def test_login_logout_and_lockout(client):
    signup(client)
    assert client.post("/api/tenth-orbit/logout", json={}, headers=H).status_code == 200
    assert client.get("/api/tenth-orbit/me").json()["user"] is None
    wrong = client.post("/api/tenth-orbit/login", json={"name": "ada", "password": "not the password"}, headers=H)
    nobody = client.post("/api/tenth-orbit/login", json={"name": "nobody", "password": "not the password"}, headers=H)
    assert wrong.status_code == nobody.status_code == 401 and wrong.json() == nobody.json()   # no hint which part was wrong
    assert client.post("/api/tenth-orbit/login", json={"name": "ADA", "password": PW}, headers=H).status_code == 200
    client.post("/api/tenth-orbit/logout", json={}, headers=H)
    for _ in range(to.LOCK_FAILS - 1):
        client.post("/api/tenth-orbit/login", json={"name": "Ada", "password": "not the password"}, headers=H)
    assert client.post("/api/tenth-orbit/login", json={"name": "Ada", "password": PW}, headers=H).status_code == 429   # locked, even with the right one


def test_login_is_rate_limited_per_address(client):
    codes = [client.post("/api/tenth-orbit/login", json={"name": f"user{i}", "password": "not the password"}, headers=H).status_code for i in range(14)]
    assert codes[:12] == [401] * 12 and codes[12:] == [429, 429]


def test_signup_is_rate_limited(client):
    codes = [signup(client, name=f"user{i}", limit=True).status_code for i in range(7)]
    assert codes == [200] * 5 + [429] * 2


def test_runs_are_kept_with_or_without_an_account(client):
    anon = client.post("/api/tenth-orbit/runs", json=run(), headers=H)
    assert anon.status_code == 200 and anon.json()["name"] is None
    assert client.post("/api/tenth-orbit/runs", json=run(), headers=H).json()["kept"] is False   # the same run twice
    signup(client)
    mine = client.post("/api/tenth-orbit/runs", json=run(rid="b" * 32, k="won", parts=["kestrel", "pale", "tomb"]), headers=H)
    assert mine.json()["name"] == "Ada"
    board = client.get("/api/tenth-orbit/runs").json()
    assert [r["name"] for r in board["runs"]] == ["Ada", None] and board["all"] == 2 and board["wins"] == 1
    assert [r["k"] for r in client.get("/api/tenth-orbit/runs?name=ada").json()["runs"]] == ["won"]
    assert client.get("/api/tenth-orbit/players").json()["players"][0] == {"name": "Ada", "runs": 1, "wins": 1, "parts": 3, "xl": 4}
    assert client.get("/api/tenth-orbit/me").json()["user"]["runs"] == 1


def test_a_run_is_checked_before_it_is_stored(client):
    post = lambda **o: client.post("/api/tenth-orbit/runs", json=run(**o), headers=H).status_code
    assert post(cls="wizard") == 422 and post(k="cheated") == 422 and post(xl=5000) == 422 and post(parts=["moon"]) == 422
    assert post(rid="nope") == 422 and post(name="Ada") == 422 and post(log="x" * (to.MAX_LOG + 1)) == 422
    big = client.post("/api/tenth-orbit/runs", content=b"{" + b" " * (to.MAX_BODY + 10) + b"}", headers={**H, "Content-Type": "application/json"})
    assert big.status_code == 413
    assert client.get("/api/tenth-orbit/runs").json()["all"] == 0


def test_a_log_is_served_as_plain_text_only(client):
    rid = client.post("/api/tenth-orbit/runs", json=run(log="<script>alert(1)</script>\x00\x07 fine"), headers=H).json()["id"]
    res = client.get(f"/api/tenth-orbit/runs/{rid}/log")
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/plain")
    assert res.headers["x-content-type-options"] == "nosniff" and "default-src 'none'" in res.headers["content-security-policy"]
    assert "\x00" not in res.text and res.text.startswith("Player: anonymous")
    assert client.get("/api/tenth-orbit/runs/999/log").status_code == 404


def test_email_is_optional_private_and_removable(client):
    assert signup(client, email="not an email").status_code == 422
    res = signup(client, email="ada@example.org")
    assert res.json()["user"]["email"] is True and "example.org" not in res.text
    client.post("/api/tenth-orbit/runs", json=run(), headers=H)
    for path in ["/api/tenth-orbit/runs", "/api/tenth-orbit/players", "/api/tenth-orbit/me", "/api/tenth-orbit/runs/1/log"]:
        assert "example.org" not in client.get(path).text, path
    assert client.post("/api/tenth-orbit/account/email", json={"password": "wrong password!", "email": ""}, headers=H).status_code == 401
    assert client.post("/api/tenth-orbit/account/email", json={"password": PW, "email": ""}, headers=H).json() == {"email": False}
    with to._db() as conn:
        assert conn.execute("SELECT email FROM to_users").fetchone()["email"] is None


def test_email_can_be_made_mandatory_with_one_switch(client, monkeypatch):
    monkeypatch.setenv("TENTH_ORBIT_EMAIL_REQUIRED", "1")
    assert client.get("/api/tenth-orbit/config").json()["email_required"] is True
    assert signup(client).status_code == 422
    assert signup(client, email="ada@example.org").status_code == 200


def test_changing_the_password_signs_other_devices_out(client):
    signup(client)
    old = client.cookies.get(to.COOKIE)
    assert client.post("/api/tenth-orbit/account/password", json={"password": PW, "new_password": "short"}, headers=H).status_code == 422
    assert client.post("/api/tenth-orbit/account/password", json={"password": PW, "new_password": "another long one"}, headers=H).status_code == 200
    assert client.get("/api/tenth-orbit/me").json()["user"]["name"] == "Ada"
    import hashlib
    with to._db() as conn:
        left = [r["token_hash"] for r in conn.execute("SELECT token_hash FROM to_sessions")]
    assert len(left) == 1 and hashlib.sha256(old.encode()).hexdigest() not in left and client.cookies.get(to.COOKIE) != old


def test_deleting_an_account_takes_its_runs(client):
    signup(client)
    client.post("/api/tenth-orbit/runs", json=run(), headers=H)
    assert client.post("/api/tenth-orbit/account/delete", json={"password": "wrong password!"}, headers=H).status_code == 401
    assert client.post("/api/tenth-orbit/account/delete", json={"password": PW}, headers=H).status_code == 200
    assert client.get("/api/tenth-orbit/me").json()["user"] is None and client.get("/api/tenth-orbit/runs").json()["all"] == 0
    with to._db() as conn:
        assert conn.execute("SELECT COUNT(*) c FROM to_users").fetchone()["c"] == 0 and conn.execute("SELECT COUNT(*) c FROM to_sessions").fetchone()["c"] == 0


def test_the_operator_can_reset_a_password(client, capsys):
    signup(client)
    assert to._admin(["reset-password", "ada"]) == 0
    temp = capsys.readouterr().out.strip().split(": ")[1]
    client.cookies.clear()
    assert client.post("/api/tenth-orbit/login", json={"name": "Ada", "password": PW}, headers=H).status_code == 401
    assert client.post("/api/tenth-orbit/login", json={"name": "Ada", "password": temp}, headers=H).status_code == 200
    assert to._admin(["delete", "ada"]) == 0 and to._admin(["delete", "ada"]) == 1


def recover(client, code, name="Ada", new="a brand new phrase"):
    return client.post("/api/tenth-orbit/recover", json={"name": name, "code": code, "new_password": new}, headers=H)


def test_a_recovery_code_is_shown_once_and_only_its_hash_is_kept(client):
    res = signup(client)
    code = res.json()["recovery_code"]
    assert len(code) == 23 and code.count("-") == 3 and res.json()["user"]["recovery"] is True
    with to._db() as conn:
        stored = conn.execute("SELECT recovery FROM to_users").fetchone()["recovery"]
    assert code not in stored and len(stored) == 64
    assert "recovery_code" not in client.get("/api/tenth-orbit/me").text
    assert to.new_recovery_code() != to.new_recovery_code()


def test_the_recovery_code_sets_a_new_password_once(client):
    code = signup(client).json()["recovery_code"]
    old_session = client.cookies.get(to.COOKIE)
    client.cookies.clear()
    assert recover(client, "AAAAA-AAAAA-AAAAA-AAAAA").status_code == 401
    assert recover(client, code, name="nobody").json() == recover(client, "AAAAA-AAAAA-AAAAA-AAAAA").json()   # no hint which part was wrong
    assert recover(client, code, new="short").status_code == 422                                   # a weak password does not spend the code
    res = recover(client, f" {code.lower().replace('-', ' ')} ")                                    # typed loosely
    assert res.status_code == 200 and res.json()["user"]["name"] == "Ada"
    fresh = res.json()["recovery_code"]
    assert fresh != code
    with to._db() as conn:
        assert conn.execute("SELECT COUNT(*) c FROM to_sessions").fetchone()["c"] == 1               # other devices are out
    assert client.cookies.get(to.COOKIE) != old_session
    client.cookies.clear()
    assert recover(client, code).status_code == 401                                                 # the old code is spent
    assert client.post("/api/tenth-orbit/login", json={"name": "Ada", "password": PW}, headers=H).status_code == 401
    assert client.post("/api/tenth-orbit/login", json={"name": "Ada", "password": "a brand new phrase"}, headers=H).status_code == 200
    client.cookies.clear()
    assert recover(client, fresh, new="yet another phrase").status_code == 200


def test_recovery_guesses_lock_the_username_and_need_the_header(client):
    code = signup(client).json()["recovery_code"]
    client.cookies.clear()
    assert client.post("/api/tenth-orbit/recover", json={"name": "Ada", "code": code, "new_password": "a brand new phrase"}).status_code == 403
    for _ in range(to.LOCK_FAILS):
        assert recover(client, "AAAAA-AAAAA-AAAAA-AAAAA").status_code == 401
    assert recover(client, code).status_code == 429


def test_a_new_recovery_code_needs_the_password_and_retires_the_old_one(client):
    code = signup(client).json()["recovery_code"]
    assert client.post("/api/tenth-orbit/account/recovery", json={"password": "wrong password!"}, headers=H).status_code == 401
    fresh = client.post("/api/tenth-orbit/account/recovery", json={"password": PW}, headers=H).json()["recovery_code"]
    client.cookies.clear()
    assert recover(client, code).status_code == 401
    assert recover(client, fresh).status_code == 200


def test_an_account_from_before_recovery_codes_still_works(client):
    with to._db() as conn:
        conn.execute("DROP TABLE to_runs"); conn.execute("DROP TABLE to_sessions"); conn.execute("DROP TABLE to_users")
        conn.execute("CREATE TABLE to_users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, pw TEXT NOT NULL, email TEXT, created_at INTEGER NOT NULL, last_login INTEGER)")
        conn.execute("INSERT INTO to_users (name, name_key, pw, created_at) VALUES ('Old', 'old', ?, 1)", (to.hash_password(PW),))
    to._ready = False
    assert recover(client, "", name="Old").status_code == 401            # no code on file: nothing matches, not even an empty one
    res = client.post("/api/tenth-orbit/login", json={"name": "Old", "password": PW}, headers=H)
    assert res.status_code == 200 and res.json()["user"]["recovery"] is False
    fresh = client.post("/api/tenth-orbit/account/recovery", json={"password": PW}, headers=H).json()["recovery_code"]
    client.cookies.clear()
    to._fails.clear()
    assert recover(client, fresh, name="Old").status_code == 200


def test_the_boss_mode_has_its_own_list(client):
    signup(client)
    assert client.post("/api/tenth-orbit/runs", json=run(rid="a" * 32, k="won", parts=["kestrel", "pale", "tomb"]), headers=H).status_code == 200
    assert client.post("/api/tenth-orbit/runs", json=run(rid="b" * 32, mode="warrant", parts=["tomb"]), headers=H).status_code == 200
    escape = client.get("/api/tenth-orbit/runs").json()
    assert (escape["all"], escape["wins"], [r["mode"] for r in escape["runs"]]) == (1, 1, ["shifting"])
    boss = client.get("/api/tenth-orbit/runs?mode=warrant").json()
    assert (boss["all"], boss["wins"], [r["mode"] for r in boss["runs"]]) == (1, 0, ["warrant"])
    assert client.get("/api/tenth-orbit/runs?mode=warrant&name=Ada").json()["runs"][0]["parts"] == 1
    assert client.get("/api/tenth-orbit/players").json()["players"][0]["runs"] == 1
    assert client.get("/api/tenth-orbit/players?mode=warrant").json()["players"][0] == {"name": "Ada", "runs": 1, "wins": 0, "parts": 1, "xl": 4}
    assert client.get("/api/tenth-orbit/runs?mode=nope").status_code == 422
