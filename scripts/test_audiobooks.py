#!/usr/bin/env python3
"""Headless check of the unlisted Audiobooks page (frontend/public/audiobooks/).

Validates shows.json, then serves frontend/public locally with a stub
/api/feed that returns a Buzzsprout-shaped RSS document for one show and a 502
for another. The page must render every show with its directory links, list
the stub episodes newest first with page and mp3 links, show a fallback for the
failed feed, filter episodes by text, and keep every outbound link in a new tab.
Also checks that rss.buzzsprout.com is on the backend feed proxy allowlist.

Run from the repo root:  python3 scripts/test_audiobooks.py
Needs: pip install playwright && python3 -m playwright install chromium
"""
import http.server
import json
import os
import socketserver
import sys
import threading
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', 'frontend', 'public')
PORT = 8771
FAIL_ID = '2607120'

RSS = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
<channel><title>Stub</title>
<item><title>Chapter 1: Duchess</title><guid isPermaLink="false">Buzzsprout-20252598</guid>
<pubDate>Wed, 10 Dec 2026 03:33:00 -0500</pubDate>
<enclosure url="https://www.buzzsprout.com/2670769/20252598-ch1.mp3" length="1" type="audio/mpeg"/>
<itunes:duration>1221</itunes:duration><itunes:episode>1</itunes:episode><itunes:season>1</itunes:season></item>
<item><title>Chapter 2: Quarter Day</title><guid isPermaLink="false">Buzzsprout-20281397</guid>
<link>https://www.buzzsprout.com/2670769/episodes/20281397</link>
<pubDate>Mon, 15 Dec 2026 19:37:00 -0500</pubDate>
<enclosure url="https://www.buzzsprout.com/2670769/20281397-ch2.mp3" length="1" type="audio/mpeg"/>
<itunes:duration>00:22:22</itunes:duration><itunes:episode>2</itunes:episode></item>
</channel></rss>"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/api/feed':
            feed = parse_qs(u.query).get('url', [''])[0]
            if FAIL_ID in feed:
                self.send_response(502); self.end_headers(); self.wfile.write(b'upstream returned 500'); return
            body = RSS.encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/plain')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers(); self.wfile.write(body); return
        if u.path == '/lib/stat.js':
            self.send_response(200); self.end_headers(); return
        return super().do_GET()


def serve():
    handler = lambda *a, **k: Handler(*a, directory=ROOT, **k)  # noqa: E731
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(('127.0.0.1', PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main():
    fails = []

    def check(cond, msg):
        print(('ok   ' if cond else 'FAIL ') + msg)
        if not cond:
            fails.append(msg)

    data = json.load(open(os.path.join(ROOT, 'audiobooks', 'shows.json')))
    ids = [s['id'] for s in data['shows']]
    check(len(ids) == len(set(ids)), 'show ids unique')
    for s in data['shows']:
        for k in ('id', 'group', 'title', 'short', 'blurb', 'dirs'):
            check(k in s, f'{s.get("short")} has {k}')
        if 'episodes' in s:
            # Hosted on DXEdge: every MP3 must be in the tree.
            for ep in s['episodes']:
                path = os.path.join(ROOT, ep['mp3'].lstrip('/'))
                check(ep['mp3'].startswith('/audiobooks/media/') and os.path.isfile(path), f'{ep["title"]} mp3 present')
            continue
        for k in ('site', 'rss', 'art'):
            check(k in s, f'{s.get("short")} has {k}')
        check(s['rss'].startswith('https://rss.buzzsprout.com/'), f'{s["short"]} rss on buzzsprout')
        check(all(d['url'].startswith('https://') for d in s['dirs']), f'{s["short"]} directory links https')

    proxy = open(os.path.join(HERE, '..', 'backend', 'feedproxy.py')).read()
    check('"rss.buzzsprout.com"' in proxy, 'rss.buzzsprout.com on feed allowlist')

    serve()
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        page = b.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{PORT}/audiobooks/')
        page.wait_for_function('document.querySelectorAll(".err").length >= 1 && '
                               'document.querySelectorAll(".eps").length >= %d' % (len(ids) - 1), timeout=10000)
        check(page.locator('section.show').count() == len(ids), 'every show rendered')
        check(page.locator('.dirs a').count() == sum(len(s['dirs']) for s in data['shows']), 'every directory link rendered')
        first = page.locator('#eps-2670769 .eps li .t')
        check(first.count() == 2, 'stub episodes listed')
        check(first.nth(0).inner_text() == 'Chapter 2: Quarter Day', 'newest first')
        links = page.locator('#eps-2670769 .eps li').nth(1).locator('a')
        hrefs = [links.nth(i).get_attribute('href') for i in range(links.count())]
        check('https://www.buzzsprout.com/2670769/episodes/20252598' in hrefs, 'episode page derived from guid')
        check(page.locator(f'#eps-{FAIL_ID} .err').count() == 1, 'failed feed shows fallback')
        meta = page.locator('#eps-2670769 .eps li .meta').nth(0).inner_text()
        check('22m' in meta and 'E2' in meta, 'duration and episode number shown')
        hosted = [s for s in data['shows'] if 'episodes' in s]
        for s in hosted:
            rows = page.locator(f'[id="eps-{s["id"]}"] .eps li')
            check(rows.count() == len(s['episodes']), f'{s["short"]} hosted episodes listed')
            check(rows.nth(0).locator('button.play').count() == 1, f'{s["short"]} has a play button')
        if hosted:
            s = hosted[0]
            page.locator(f'[id="eps-{s["id"]}"] .eps li button.play').first.click()
            page.wait_for_function('!!document.getElementById("audio").src', timeout=5000)
            check(page.evaluate('document.getElementById("audio").src').endswith(s['episodes'][0]['mp3']), 'hosted episode loads in player')
        page.fill('#q', 'duchess')
        visible = page.locator('#eps-2670769 .eps li:not(.hide)').count()
        check(visible == 1, 'filter narrows episodes')
        page.fill('#q', '')
        outs = page.locator('a[href^="http"]')
        check(all(outs.nth(i).get_attribute('target') == '_blank' for i in range(outs.count())), 'outbound links open new tab')
        check(not errors, 'no page errors ' + '; '.join(errors))
        b.close()

    print(f'\n{len(fails)} failure(s)')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
