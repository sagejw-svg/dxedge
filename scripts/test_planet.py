#!/usr/bin/env python3
"""Headless check of the unlisted Telluria game at /planet/.

The page is a prebuilt static bundle. It must stay out of the site nav,
keep its noindex tag, and show the title screen. The service worker and
nginx treat the directory as mutable, the same way /crawl/ is served.

Run from the repo root:  python3 scripts/test_planet.py
"""
import os
import re
import socketserver
import threading
from http.server import SimpleHTTPRequestHandler

from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
PUBLIC = os.path.join(ROOT, 'frontend', 'public')
PLANET = os.path.join(PUBLIC, 'planet')
PORT = 8787
BUNDLE = 'index-BIU4QDHc.js'
STYLE = 'index-0EN9HNDZ.css'


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = lambda *a, **k: Quiet(*a, directory=PUBLIC, **k)  # noqa: E731
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(('127.0.0.1', PORT), handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main():
    page_html = open(os.path.join(PLANET, 'index.html'), encoding='utf-8').read()
    bundle = open(os.path.join(PLANET, 'assets', BUNDLE), encoding='utf-8').read()
    app = open(os.path.join(ROOT, 'frontend', 'src', 'App.jsx'), encoding='utf-8').read()
    sw = open(os.path.join(PUBLIC, 'sw.js'), encoding='utf-8').read()
    nginx = open(os.path.join(ROOT, 'nginx', 'nginx.conf'), encoding='utf-8').read()

    checks = 0

    def ok(cond, msg):
        nonlocal checks
        checks += 1
        if not cond:
            raise AssertionError(msg)

    ok('noindex, nofollow' in page_html, 'the page asks crawlers to skip it')
    ok(f'/planet/assets/{BUNDLE}' in page_html, 'the bundle is served from /planet/')
    ok(f'/planet/assets/{STYLE}' in page_html, 'the stylesheet is served from /planet/')
    ok('Telluria' in bundle and 'Shape an age. Keep the world.' in bundle,
       'the bundle contains the Telluria title screen')
    ok('href="/planet/"' not in app and "id: 'planet'" not in app, 'the game is not in the site nav')
    cache = re.search(r"CACHE_NAME = 'dxedge-v(\d+)'", sw)
    ok(cache is not None and int(cache.group(1)) >= 240, 'service worker cache bumped')
    ok("url.pathname.startsWith('/planet/')" in sw, 'service worker treats /planet/ as mutable')
    ok('location ^~ /planet/' in nginx, 'nginx does not pin /planet/ for a year')
    baked = []
    for dirpath, _, files in os.walk(PLANET):
        for name in files:
            if name.lower().endswith(('.png', '.woff', '.woff2')):
                continue
            text = open(os.path.join(dirpath, name), encoding='utf-8', errors='replace').read()
            if 'window.__EDITOR_TOKEN=' in text:
                baked.append(name)
    ok(not baked, 'a baked editor token remains in ' + ', '.join(baked))

    srv = serve()
    errors = []
    failed = []
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(
                executable_path='/usr/bin/google-chrome',
                args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
            )
        except Exception:
            browser = p.chromium.launch()
        pg = browser.new_page(viewport={'width': 1280, 'height': 800})
        pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        def note(r):
            if r.status < 400:
                return
            if r.url.endswith('/favicon.ico'):
                return
            failed.append(f'{r.status} {r.url}')
        pg.on('response', note)
        pg.goto(f'http://127.0.0.1:{PORT}/planet/index.html', wait_until='domcontentloaded')
        pg.wait_for_selector('text=Shape an age', timeout=30000)
        ok(pg.title() == 'Telluria', 'title')
        body = pg.inner_text('body')
        ok('Telluria' in body and 'Shape an age' in body, body[:500])
        ok(not failed, failed)
        pg.screenshot(path='/tmp/planet-title.png', full_page=False)
        ok(not errors, errors)
        browser.close()
    srv.shutdown()
    print('planet ok', checks, 'checks')


if __name__ == '__main__':
    main()
