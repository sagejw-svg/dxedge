#!/usr/bin/env python3
"""FDR's December 29, 1940 Arsenal of Democracy fireside chat on Listenotr Radio.

The day is still the half-hour grid. specials.json names two plays on
December 29, 2026. Each one starts in the first gap after an episode at or
after 12:30 PM ET and 8:00 PM ET: intro, then the archive.org speech. The
program runs about 40.4 minutes, so it spans more than one half-hour block.
Shows the special would cut into are left off entirely. The next show that
still starts on its mark is unchanged. December 28 and December 30 match the
grid, with no special. December 8 still carries the Day of Infamy address.

Run:  python3 scripts/test_otr_fdr_arsenal.py
"""
import json, os, ssl, subprocess, urllib.request
import http.server, socketserver, threading

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend", "public"))
OTR = os.path.join(ROOT, "otr")
PORT = 8845
CHROME = os.environ.get("OTR_CHROMIUM", "/opt/google/chrome/chrome")
BASE = f"http://127.0.0.1:{PORT}"
TONE = "/tmp/otr-fdr-arsenal-tone.mp3"
INTRO = "fdr-arsenal-of-democracy-1940-12-29-intro.mp3"
SPEECH = "https://archive.org/download/FiresideChatOnNationalSecurity/Fireside%20Chat%20on%20National%20Security%2C%2012%3A29%3A1940.mp3"
CREDIT = "Courtesy of the National Archives (Identifier 2174675)"
TITLE = "FDR Fireside Chat: Arsenal of Democracy, December 29, 1940"
SPEECH_DUR = 2393.18
INTRO_DUR = 30.876735

F = []


def ck(name, cond, detail=""):
    print(("PASS" if cond else "FAIL"), name, ("" if cond else detail))
    if not cond:
        F.append(name)


intro_path = os.path.join(OTR, "live", "specials", INTRO)
probe = subprocess.check_output([
    "ffprobe", "-v", "error", "-show_entries", "format=duration",
    "-of", "default=nw=1:nk=1", intro_path,
], text=True).strip()
intro_dur = float(probe)
ck("intro file is the produced 30.9 second piece", abs(intro_dur - INTRO_DUR) < 0.02, intro_dur)

specials = json.load(open(os.path.join(OTR, "live", "specials.json"), encoding="utf-8"))
entries = [s for s in specials["specials"] if s.get("date") == "2026-12-29"]
ck("specials.json lists the afternoon and evening Arsenal of Democracy plays",
   [s.get("id") for s in entries] == [
       "fdr-arsenal-of-democracy-1940-afternoon",
       "fdr-arsenal-of-democracy-1940-evening",
   ]
   and all(s.get("tz") == "America/New_York" for s in entries)
   and entries[0].get("after") == "12:30" and entries[1].get("after") == "20:00"
   and all(s.get("title") == TITLE and s.get("credit") == CREDIT for s in entries)
   and all(
       [p.get("id") for p in s.get("parts") or []] == ["intro", "speech"]
       and s["parts"][0].get("url") == "specials/" + INTRO
       and abs(s["parts"][0].get("dur") - INTRO_DUR) < 1e-9
       and s["parts"][1].get("url") == SPEECH
       and abs(s["parts"][1].get("dur") - SPEECH_DUR) < 1e-9
       for s in entries
   ), entries)
infamy = [s for s in specials["specials"] if s.get("date") == "2026-12-08"]
ck("the December 8 Day of Infamy plays are still listed",
   [s.get("id") for s in infamy] == [
       "fdr-day-of-infamy-1941-noon",
       "fdr-day-of-infamy-1941-evening",
   ], infamy)

holidays = json.load(open(os.path.join(OTR, "live", "holidays.json"), encoding="utf-8"))
ranges = {r["id"]: r for r in holidays["ranges"]}
ck("thanksgiving, christmas, and new year ranges are still the only holiday weeks",
   list(ranges) == ["thanksgiving-2026", "christmas-2026", "newyear-2026"]
   and ranges["thanksgiving-2026"]["from"] == "2026-11-23" and ranges["thanksgiving-2026"]["to"] == "2026-11-29"
   and ranges["thanksgiving-2026"]["center"] == "2026-11-26"
   and ranges["thanksgiving-2026"]["counts"] == {"shoulder": 4, "peak": 8, "center": 10}
   and len(ranges["thanksgiving-2026"]["episodes"]) == 10
   and ranges["christmas-2026"]["from"] == "2026-12-18" and ranges["christmas-2026"]["to"] == "2026-12-26"
   and ranges["christmas-2026"]["peak"] == ["2026-12-24", "2026-12-25"]
   and ranges["christmas-2026"]["counts"] == {"shoulder": 4, "peak": 10}
   and len(ranges["christmas-2026"]["episodes"]) == 16
   and ranges["newyear-2026"]["from"] == "2026-12-30" and ranges["newyear-2026"]["to"] == "2027-01-01"
   and ranges["newyear-2026"]["peak"] == ["2026-12-31", "2027-01-01"]
   and ranges["newyear-2026"]["counts"] == {"shoulder": 4, "peak": 8}
   and len(ranges["newyear-2026"]["episodes"]) == 13, list(ranges))
scifi = open(os.path.join(OTR, "live", "scifi", "scifi-live.js"), encoding="utf-8").read()
ck("Sci-Fi Live does not read the specials file", "specials.json" not in scifi)

ctx = ssl.create_default_context()
speech_ok = False
speech_detail = None
try:
    req = urllib.request.Request(SPEECH, method="HEAD", headers={"User-Agent": "dxedge-fdr-check/1.0"})
    with urllib.request.urlopen(req, timeout=45, context=ctx) as resp:
        speech_ok = resp.status == 200 and (resp.headers.get("Content-Type") or "").startswith("audio/")
        speech_detail = (resp.status, resp.headers.get("Content-Type"), resp.headers.get("Content-Length"))
except Exception as exc:
    speech_detail = exc
ck("the Arsenal of Democracy speech answers at archive.org", speech_ok, speech_detail)


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass


def fulfill_mp3(route):
    data = open(TONE, "rb").read()
    rng = route.request.headers.get("range")
    common = {"Content-Type": "audio/mpeg", "Accept-Ranges": "bytes"}
    if rng and rng.startswith("bytes="):
        spec = rng.split("=", 1)[1]
        a, _, b = spec.partition("-")
        start = int(a) if a else 0
        end = int(b) if b else len(data) - 1
        end = min(end, len(data) - 1)
        if start >= len(data) or start > end:
            route.fulfill(status=416, body=b"", headers={"Content-Range": f"bytes */{len(data)}"})
            return
        chunk = data[start:end + 1]
        route.fulfill(status=206, body=chunk, headers={
            **common,
            "Content-Range": f"bytes {start}-{end}/{len(data)}",
            "Content-Length": str(len(chunk)),
        })
        return
    route.fulfill(status=200, body=data, headers={**common, "Content-Length": str(len(data))})


subprocess.check_call([
    "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=30",
    "-ar", "22050", "-ac", "1", "-b:a", "32k", TONE,
])
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=CHROME,
        args=["--autoplay-policy=no-user-gesture-required", "--no-sandbox", "--disable-dev-shm-usage"],
    )

    def open_live(tz="America/New_York", url=BASE + "/otr/live/"):
        c = browser.new_context(viewport={"width": 1100, "height": 900}, timezone_id=tz)
        pg = c.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.route("https://archive.org/**", fulfill_mp3)
        pg.goto(url)
        pg.wait_for_function("window.__listenotr && __listenotr.booted()", timeout=20000)
        return pg, errs, c

    pg, errs, ctx_ny = open_live()
    ck("live page boots with the specials file", not errs and pg.evaluate("__listenotr.failed()") == "", (errs, pg.evaluate("__listenotr.failed()")))

    report = pg.evaluate("""([title, credit, speech]) => {
      function core(it) {
        return [it.kind, it.start, it.dur, it.showId || '', it.epIndex == null ? '' : it.epIndex,
          it.url || '', it.title || '', it.trimmed ? 1 : 0, it.part || ''].join('|');
      }
      function same(date) {
        const day = __listenotr.day(date), grid = __listenotr.grid(date);
        return day.map(core).join('\\n') === grid.map(core).join('\\n')
          && !day.some(function (it) { return it.kind === 'special'; });
      }
      function play(date, after) {
        const grid = __listenotr.grid(date);
        const day = __listenotr.day(date);
        let gap = null;
        for (let i = 0; i < grid.length; i++) {
          const it = grid[i];
          if (it.kind !== 'break' || it.start + 1e-4 < after) continue;
          const prev = grid[i - 1];
          if (prev && prev.kind === 'show') { gap = { breakStart: it.start, prev: prev }; break; }
        }
        const parts = day.filter(function (it) { return it.kind === 'special' && Math.abs(it.start - gap.breakStart) < 1 || (it.kind === 'special' && it.start >= gap.breakStart && it.start < gap.breakStart + 600); });
        const intro = parts.find(function (it) { return it.part === 'intro'; });
        const talk = parts.find(function (it) { return it.part === 'speech'; });
        const end = talk.start + talk.dur;
        const shows = day.filter(function (it) { return it.kind === 'show'; });
        const gshows = grid.filter(function (it) { return it.kind === 'show'; });
        const truncated = [];
        shows.forEach(function (s) {
          const g = gshows.find(function (x) { return x.showId === s.showId && x.epIndex === s.epIndex && x.start === s.start; });
          if (!g || Math.abs(g.dur - s.dur) > 1e-4 || !!g.trimmed !== !!s.trimmed) truncated.push(s.show + '@' + s.start);
        });
        const dropped = gshows.filter(function (g) {
          return !shows.some(function (s) { return s.showId === g.showId && s.epIndex === g.epIndex && s.start === g.start; });
        });
        const droppedHere = dropped.filter(function (g) {
          return g.start < end - 1e-3 && g.start + g.dur > gap.breakStart + 1e-3;
        });
        const resume = gshows.find(function (g) { return g.start + 1e-4 >= end; });
        const airedResume = resume && shows.find(function (s) { return s.showId === resume.showId && s.epIndex === resume.epIndex && s.start === resume.start; });
        let cursor = 0, hole = 0;
        day.forEach(function (it) {
          if (Math.abs(it.start - cursor) > 1e-4) hole++;
          cursor = it.start + it.dur;
        });
        const before = day.filter(function (it) { return it.start + it.dur <= intro.start + 1e-6; }).pop();
        const between = day.find(function (it) { return it.start > intro.start + 1e-6 && it.start + it.dur <= talk.start + 1e-4 && it !== intro; });
        const overlapping = gshows.filter(function (g) {
          return g.start < end - 1e-3 && g.start + g.dur > intro.start + 1e-3;
        });
        const stillAiredOverlap = overlapping.filter(function (g) {
          return shows.some(function (s) { return s.showId === g.showId && s.epIndex === g.epIndex && s.start === g.start; });
        });
        function at(sod) { return __listenotr.onAir(__listenotr.unixFor(date, sod)); }
        const onIntro = at(intro.start + 4);
        const onSpeech = at(talk.start + 0.05);
        const stillPrev = at(intro.start - 0.2);
        const midSpeech = at(talk.start + 20 * 60);
        const clocks = [intro.start, talk.start, end].map(function (sod) {
          const ms = __listenotr.unixFor(date, sod);
          function fmt(tz) {
            return new Intl.DateTimeFormat('en-US', {
              timeZone: tz, weekday: 'short', hour: 'numeric', minute: '2-digit', second: '2-digit',
              fractionalSecondDigits: 3, hour12: true
            }).format(new Date(ms));
          }
          return { sod: sod, et: fmt('America/New_York'), pt: fmt('America/Los_Angeles'), ms: ms };
        });
        return {
          hole: hole, covered: Math.abs(cursor - 86400) < 1e-3,
          intro: intro && { start: intro.start, dur: intro.dur, url: intro.url, show: intro.show, title: intro.title, credit: intro.credit, trimmed: intro.trimmed },
          talk: talk && { start: talk.start, dur: talk.dur, url: talk.url, show: talk.show, title: talk.title, credit: talk.credit, trimmed: talk.trimmed },
          before: before && { kind: before.kind, show: before.show, start: before.start, dur: before.dur, end: before.start + before.dur, trimmed: before.trimmed, showId: before.showId, epIndex: before.epIndex },
          between: !!between,
          prevDur: gap.prev.dur, prevTrim: gap.prev.trimmed, prevShow: gap.prev.show, prevTitle: gap.prev.title,
          truncated: truncated,
          dropped: dropped.map(function (g) { return { show: g.show, title: g.title, start: g.start, dur: g.dur }; }),
          droppedHere: droppedHere.map(function (g) { return { show: g.show, title: g.title, start: g.start, dur: g.dur }; }),
          overlapping: overlapping.map(function (g) { return { show: g.show, title: g.title, start: g.start, dur: g.dur }; }),
          stillAiredOverlap: stillAiredOverlap.map(function (g) { return g.show + '@' + g.start; }),
          resume: airedResume && { show: airedResume.show, start: airedResume.start, dur: airedResume.dur, trimmed: airedResume.trimmed, gridDur: resume.dur },
          onIntro: { part: onIntro.part, off: onIntro.offset, url: onIntro.url, show: onIntro.show, credit: onIntro.credit },
          onSpeech: { part: onSpeech.part, off: onSpeech.offset, url: onSpeech.url, show: onSpeech.show, credit: onSpeech.credit },
          midSpeech: { part: midSpeech.part, kind: midSpeech.kind, show: midSpeech.show, off: midSpeech.offset },
          stillPrev: { kind: stillPrev.kind, show: stillPrev.show, showId: stillPrev.showId, epIndex: stillPrev.epIndex, dur: stillPrev.dur, off: stillPrev.offset },
          clocks: clocks,
          introShort: intro.dur < 8 * 60,
          spansBlocks: (intro.dur + talk.dur) > 30 * 60,
          programDur: intro.dur + talk.dur
        };
      }
      const afternoon = play('2026-12-29', 12 * 3600 + 30 * 60);
      const eve = play('2026-12-29', 20 * 3600);
      const others = ['2026-12-28', '2026-12-30', '2026-11-04', '2026-12-25', '2026-11-26'].map(same);
      const infamy = __listenotr.day('2026-12-08').filter(function (it) { return it.kind === 'special'; }).length;
      const sweep = [];
      for (let d = 16; d <= 31; d++) {
        const key = '2026-12-' + d;
        const n = __listenotr.day(key).filter(function (it) { return it.kind === 'special'; }).length;
        if ((key === '2026-12-29') !== (n === 4)) sweep.push(key + ':' + n);
      }
      return { afternoon: afternoon, eve: eve, others: others, infamy: infamy, sweep: sweep };
    }""", [TITLE, CREDIT, SPEECH])

    def show_play(name, info):
        intro, talk = info["intro"], info["talk"]
        clocks = info["clocks"]
        print(f"  {name} intro {clocks[0]['et']} ET / {clocks[0]['pt']} PT")
        print(f"  {name} speech {clocks[1]['et']} ET / {clocks[1]['pt']} PT")
        print(f"  {name} ends {clocks[2]['et']} ET / {clocks[2]['pt']} PT")
        print(f"  {name} after {info['before'] and info['before']['show']}; resumes {info['resume'] and info['resume']['show']} at {info['resume'] and info['resume']['start']}")
        print(f"  {name} left off: " + ", ".join(f"{d['show']} ({d['title']})" for d in info["droppedHere"]))
        ok = (
            info["hole"] == 0 and info["covered"] and info["introShort"] and info["spansBlocks"]
            and intro and talk
            and intro["show"] == TITLE and talk["show"] == TITLE
            and intro["credit"] == CREDIT and talk["credit"] == CREDIT
            and intro["title"] == CREDIT and talk["title"] == CREDIT
            and not intro["trimmed"] and not talk["trimmed"]
            and abs(intro["dur"] - intro_dur) < 0.02 and abs(talk["dur"] - SPEECH_DUR) < 0.001
            and intro["url"].endswith("/live/specials/" + INTRO) and talk["url"] == SPEECH
            and abs((intro["start"] + intro["dur"]) - talk["start"]) < 1e-4
            and info["before"] and info["before"]["kind"] == "show"
            and abs(info["before"]["end"] - intro["start"]) < 1e-4
            and abs(info["before"]["dur"] - info["prevDur"]) < 1e-4
            and info["before"]["trimmed"] == info["prevTrim"]
            and not info["between"] and not info["truncated"]
            and len(info["droppedHere"]) == 2
            and len(info["overlapping"]) == 2
            and not info["stillAiredOverlap"]
            and info["resume"] and abs(info["resume"]["dur"] - info["resume"]["gridDur"]) < 1e-4
            and info["resume"]["trimmed"] is False
            and info["onIntro"]["part"] == "intro" and abs(info["onIntro"]["off"] - 4) < 0.02
            and info["onIntro"]["url"].endswith(INTRO) and info["onIntro"]["credit"] == CREDIT
            and info["onSpeech"]["part"] == "speech" and 0 <= info["onSpeech"]["off"] < 0.1
            and info["onSpeech"]["url"] == SPEECH and info["onSpeech"]["show"] == TITLE
            and info["midSpeech"]["kind"] == "special" and info["midSpeech"]["part"] == "speech"
            and info["midSpeech"]["show"] == TITLE and info["midSpeech"]["off"] > 19 * 60
            and info["stillPrev"]["kind"] == "show" and info["stillPrev"]["showId"] == info["before"]["showId"]
            and info["stillPrev"]["epIndex"] == info["before"]["epIndex"]
            and abs(info["stillPrev"]["dur"] - info["before"]["dur"]) < 1e-4
            and info["stillPrev"]["off"] < info["stillPrev"]["dur"] - 0.05
        )
        ck(name + " starts at the episode boundary, intro then speech, nothing trimmed", ok, info)

    show_play("afternoon", report["afternoon"])
    show_play("evening", report["eve"])
    omitted = {d["start"] for d in report["afternoon"]["dropped"]}
    held = {d["start"] for d in report["afternoon"]["droppedHere"]} | {d["start"] for d in report["eve"]["droppedHere"]}
    ck("the only shows left off are the four the specials would have cut into",
       omitted == held and len(report["afternoon"]["dropped"]) == 4, report["afternoon"]["dropped"])
    ck("December 28, December 30, a normal Wednesday, Thanksgiving, and Christmas match the grid",
       report["others"] == [True, True, True, True, True], report["others"])
    ck("December 8 still carries the Day of Infamy special", report["infamy"] == 4, report["infamy"])
    ck("only December 29 in the second half of December carries the Arsenal of Democracy special",
       not report["sweep"], report["sweep"])

    both = pg.evaluate("""() => {
      const day = __listenotr.day('2026-12-29').filter(function (it) { return it.kind === 'special' && it.part === 'intro'; });
      return day.map(function (it) { return __listenotr.unixFor('2026-12-29', it.start); });
    }""")
    la, errs_la, ctx_la = open_live("America/Los_Angeles")
    agreed = la.evaluate("""(times) => times.map(function (ms) { return __listenotr.onAir(ms); })""", both)
    ny = pg.evaluate("""(times) => times.map(function (ms) { return __listenotr.onAir(ms); })""", both)
    ck("New York and Los Angeles start both plays at the same instant", agreed == ny and not errs_la, (errs_la, agreed, ny))

    shown = pg.evaluate("""(sod) => {
      __listenotr.setClock(__listenotr.unixFor('2026-12-29', sod));
      return {
        kicker: document.getElementById('lrKicker').textContent,
        show: document.getElementById('lrShow').textContent,
        ep: document.getElementById('lrEp').textContent
      };
    }""", report["afternoon"]["talk"]["start"] + 30)
    ck("now playing during the speech shows the fireside chat and the archives credit",
       shown["kicker"] == "Now playing" and shown["show"] == TITLE and shown["ep"] == CREDIT, shown)
    shown_intro = pg.evaluate("""(sod) => {
      __listenotr.setClock(__listenotr.unixFor('2026-12-29', sod));
      return {
        show: document.getElementById('lrShow').textContent,
        ep: document.getElementById('lrEp').textContent,
        rest: document.getElementById('lrRestList').textContent,
        night: document.getElementById('lrLineup').textContent
      };
    }""", report["afternoon"]["intro"]["start"] + 3)
    ck("the intro and the lineup carry the same title and credit",
       shown_intro["show"] == TITLE and shown_intro["ep"] == CREDIT
       and TITLE in shown_intro["rest"] and CREDIT in shown_intro["rest"]
       and TITLE in shown_intro["night"] and CREDIT in shown_intro["night"], shown_intro)

    pg.evaluate("(sod) => __listenotr.setClock(__listenotr.unixFor('2026-12-29', sod))", report["afternoon"]["intro"]["start"] + 2)
    pg.click("#lrPlay")
    pg.wait_for_function(
        """(name) => { const a = __listenotr.audio(); return !__listenotr.paused() && a.src.indexOf(name) >= 0 && a.time > 0.4 && a.time < 6; }""",
        arg=INTRO, timeout=8000)
    pg.evaluate("(sod) => __listenotr.setClock(__listenotr.unixFor('2026-12-29', sod))", report["afternoon"]["talk"]["start"] + 5)
    pg.wait_for_function(
        """() => { const a = __listenotr.audio(); return a.src.indexOf('FiresideChatOnNationalSecurity') >= 0 && a.time > 2 && a.time < 20; }""",
        timeout=12000)
    ck("playback seeks the intro, then the speech, on the shared clock", True)

    dial, dial_errs, dial_ctx = open_live(url=BASE + "/otr/")
    dial.wait_for_function("window.__otr && window.__listenotr && __listenotr.booted()", timeout=20000)
    dial.evaluate("(sod) => __listenotr.setClock(__listenotr.unixFor('2026-12-29', sod))", report["eve"]["talk"]["start"] + 20)
    dial.wait_for_function(
        """(credit) => { const el = document.querySelector('#networkChips .station[data-net=listenotr] .st-now'); return el && el.textContent.indexOf(credit) >= 0; }""",
        arg=CREDIT, timeout=3000)
    card = dial.evaluate("""() => document.querySelector('#networkChips .station[data-net=listenotr] .st-now').textContent""")
    ck("the station card shows the fireside chat and the credit while the speech is on",
       not dial_errs and TITLE in card and CREDIT in card, (dial_errs[:3], card))
    dial.locator("#networkChips .station[data-net=listenotr]").click()
    dial.wait_for_function("() => __otr.state.network === 'listenotr'", timeout=8000)
    dial.evaluate("(sod) => __listenotr.setClock(__listenotr.unixFor('2026-12-29', sod))", report["eve"]["intro"]["start"] + 4)
    tuned = dial.evaluate("""() => ({
      show: document.getElementById('npShow').textContent,
      ep: document.getElementById('npEp').textContent
    })""")
    ck("the main now-playing line shows the fireside chat and the credit during the intro",
       tuned["show"] == TITLE and CREDIT in tuned["ep"], tuned)

    for c in (ctx_ny, ctx_la, dial_ctx):
        c.close()
    browser.close()

srv.shutdown()
print("FAILS", F)
raise SystemExit(1 if F else 0)
