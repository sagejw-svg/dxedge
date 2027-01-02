"""HTMate privacy policy page.

Apple's App Store listing needs a public Privacy Policy URL. The page is a
standalone HTML file under frontend/public, served by the same directory-index
rule as /forever-zoom/ and /cyber/. It must not fall through to the dashboard
shell, and it must not carry a personal name, callsign, or street address.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest
from fastapi.testclient import TestClient

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PUBLIC = os.path.join(ROOT, "frontend", "public")
PAGE = os.path.join(PUBLIC, "htmate", "privacy", "index.html")

REQUIRED = [
    "HTMate Privacy Policy",
    "Last updated: January 2, 2027",
    "HTMate is an iOS app for configuring and controlling amateur (ham) radios",
    "HTMate has no user accounts, shows no ads, and does not include third-party analytics or tracking.",
    "We do not sell your data.",
    "Location data is processed on your phone and is not collected by the developer.",
    "you can manually share a location card, and you can enable APRS position beaconing.",
    "transmitted over the air via amateur radio",
    "a Discord webhook",
    "nothing is sent automatically",
    "inactive unless a support webhook is configured",
    "We do not collect contact information, identifiers for tracking, purchase history, browsing history, or usage analytics.",
    "HB9HIL, YU4NEP, and OpenStreetMap contributors",
    "HTMate is not directed to children.",
    'the "Last updated" date above will change when we do.',
    "https://discord.gg/e8VaTC8xrV",
]

# Owner identity that appears elsewhere on dxedge.net and must stay off this page.
FORBIDDEN = [
    "K6WRJ",
    "James Wilson",
    "wilsonhaven",
    "San Diego",
    "CM95",
    "ranch",
]


def test_privacy_html_keeps_the_policy_and_omits_personal_details():
    html = open(PAGE, encoding="utf-8").read()
    for phrase in REQUIRED:
        assert phrase in html, phrase
    lowered = html.lower()
    for phrase in FORBIDDEN:
        assert phrase.lower() not in lowered, phrase
    assert 'id="root"' not in html
    assert "/lib/stat.js" not in html
    assert "noindex" not in lowered


@pytest.fixture
def http(tmp_path, monkeypatch):
    dist = tmp_path / "dist"
    privacy = dist / "htmate" / "privacy"
    privacy.mkdir(parents=True)
    (dist / "index.html").write_text(
        "<!doctype html><title>DXEdge - Propagation & DX Intelligence</title><div id=\"root\"></div>",
        encoding="utf-8",
    )
    (privacy / "index.html").write_text(open(PAGE, encoding="utf-8").read(), encoding="utf-8")
    monkeypatch.setenv("DXEDGE_DIST", str(dist))
    import main
    client = TestClient(main.app)
    yield client
    client.close()


def test_privacy_url_is_the_standalone_page(http):
    bare = http.get("/htmate/privacy", follow_redirects=False)
    assert bare.status_code == 301
    assert bare.headers["location"].endswith("/htmate/privacy/")

    page = http.get("/htmate/privacy/")
    assert page.status_code == 200
    assert "HTMate Privacy Policy" in page.text
    assert "Last updated: January 2, 2027" in page.text
    assert "DXEdge - Propagation" not in page.text
    assert 'id="root"' not in page.text

    home = http.get("/")
    assert home.status_code == 200
    assert 'id="root"' in home.text
    news = http.get("/news/", follow_redirects=False)
    assert news.status_code in (401, 403)
