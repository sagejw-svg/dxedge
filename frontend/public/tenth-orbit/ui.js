// The Tenth Orbit: screen, sound and input. Rules live in engine.js.
(() => {
'use strict'
const { TUNE, MINDS, MON, GEAR, ITEM, CLASSES, PERKS, ERAS, AGES, KIN, MOMENTS, GASES, HACKS, MUTATIONS, CONDITIONS, RIGS, LOOKS, ART, SHOP, UPGRADES } = globalThis.TO_DATA
const { T, cheb, SIGHT, readSeed, dailySeed, the } = globalThis.TO
const WAR = globalThis.TO.WARRANT || null   // the boss mode's tables. Missing only if a stale page loaded without warrant.js.
const open = globalThis.TO.open || (o => new globalThis.TO.Game(o))
const isW = h => h.mode === 'warrant'
const ATLAS = globalThis.TO_ATLAS
const $ = q => document.querySelector(q)
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k !== null && k !== undefined)); return e }
const store = {
  get(k, d) { try { const v = localStorage.getItem('tenth-orbit-' + k); return v === null ? d : JSON.parse(v) } catch { return d } },
  set(k, v) { try { localStorage.setItem('tenth-orbit-' + k, JSON.stringify(v)) } catch { /* private window or full: play on without it */ } },
  del(k) { try { localStorage.removeItem('tenth-orbit-' + k) } catch { /* same */ } },
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

// ---- tiles
const atlas = new Image()
function tile(c, name, x, y, s = 32) {
  const i = ATLAS.index[name]
  if (i === undefined) return
  c.drawImage(atlas, i % ATLAS.cols * 32, Math.floor(i / ATLAS.cols) * 32, 32, 32, x, y, s, s)
}
const noise = globalThis.TO.grain
const from = (v, n) => typeof v[1] === 'number' ? v[0] + ((v[2] || 0) + n % v[1]) : v[n % v.length]
function doll(c, x, y, s, cls, w, suit, gun) {
  const k = CLASSES[cls]
  tile(c, k.base, x, y, s)
  tile(c, ART.legs[Object.keys(CLASSES).indexOf(cls)], x, y, s)
  tile(c, ART.boots, x, y, s)
  if (k.hair) tile(c, k.hair, x, y, s)
  tile(c, GEAR[suit].pt, x, y, s)
  if (gun && GEAR[gun].pt) tile(c, GEAR[gun].pt, x, y, s)
  tile(c, GEAR[w].pt, x, y, s)
}
function icon(name, px) {
  const c = el('canvas', { width: 32, height: 32 })
  const g = c.getContext('2d')
  if (typeof name === 'function') name(g); else tile(g, name, 0, 0)
  if (px) c.style.width = c.style.height = px + 'px'
  return c
}

// ---- sound: recorded clips from audio/, with a short synth voice standing in for
// any clip that has not arrived yet or could not be read
let ac = null, mute = store.get('mute', false), loud = store.get('loud', 100), out = null
// Everything but the music goes through one volume control.
function speaker() { if (!out) { out = ac.createGain(); out.gain.value = loud / 100; out.connect(ac.destination) } return out }
const CLIPS = { shot: 3, hit: 3, ouch: 3, die: 2, boom: 2, blaze: 1, pick: 2, beep: 2, alert: 1, blink: 1, level: 1, 'level-up': 1, rewind: 1, flash: 1, throw: 1 }, clips = {}
let fetched = false
// Phones only allow sound after a touch, so everything starts from the first one.
function loadClips() {
  if (mute || fetched) return
  try { ac = ac || new AudioContext() } catch { return }
  fetched = true
  for (const [k, n] of Object.entries(CLIPS)) for (let i = 0; i < n; i++) {
    fetch(`audio/${k}${i || ''}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => new Promise((ok, no) => ac.decodeAudioData(b, ok, no))).then(b => (clips[k] = clips[k] || []).push(b)).catch(() => {})
  }
}
let heard = {}
function sound(k) {
  if (mute || !SFX[k]) return
  loadClips()
  if (!clips[k]) return SFX[k]()
  try {
    if (ac.state === 'suspended') ac.resume()
    // Five shots landing in one turn should not be five times as loud.
    if (ac.currentTime - (heard[k] ?? -1) < .05) return
    heard[k] = ac.currentTime
    const o = ac.createBufferSource(); o.buffer = clips[k][Math.floor(Math.random() * clips[k].length)]
    o.playbackRate.value = .95 + Math.random() * .1; o.connect(speaker()); o.start()
  } catch { /* no audio here */ }
}

// ---- music: one looping track for the station and one for each past. Off until asked
// for, and nothing is downloaded before then.
let music = store.get('music', false), level = store.get('music-level', 70), fader = null, band = null, playing = '', wanted = ''
const tapes = {}
const HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
// An iPhone ignores the volume of a player, so there the music goes through the mixer too.
function volume() {
  if (!band) return
  if (!fader) { band.volume = level / 100; if (Math.abs(band.volume - level / 100) < .01) return }
  try {
    ac = ac || new AudioContext()
    if (!fader) { fader = ac.createGain(); ac.createMediaElementSource(band).connect(fader).connect(ac.destination) }
    fader.gain.value = level / 100
    if (ac.state === 'suspended') ac.resume()
  } catch { /* it plays at full volume instead */ }
}
async function tune(k = wanted) {
  wanted = k
  if (!music || !k || document.hidden) { if (band) band.pause(); return }
  // An iPhone lets a player start later on its own only if it first played inside a
  // touch, so it plays silence at once and the track when that has arrived.
  if (!band) { band = Object.assign(new Audio(HUSH), { loop: true }); volume(); band.play().catch(() => {}) }
  if (playing !== k) {
    tapes[k] = tapes[k] || fetch(`audio/music-${k}.mp3`).then(r => r.ok ? r.blob() : Promise.reject()).then(b => URL.createObjectURL(b))
    let src
    try { src = await tapes[k] } catch { delete tapes[k]; return }   // offline: the next level tries again
    if (wanted !== k) return
    if (playing !== k) { band.src = src; playing = k }
  }
  if (music && !document.hidden) { volume(); band.play().catch(() => {}) }
}
const score = () => !G ? 'station' : ERAS[G.S.at.split(':')[0]] ? G.S.at.split(':')[0] : G.S.at === 'dock' ? 'dock' : 'station'
document.addEventListener('visibilitychange', () => tune())
for (const k of ['click', 'touchend', 'keydown']) addEventListener(k, () => { loadClips(); if (music && (!band || band.paused)) tune() }, true)

function tone(f, to, len, type, vol, wait = 0) {
  if (mute) return
  try {
    ac = ac || new AudioContext()
    if (ac.state === 'suspended') ac.resume()
    const t = ac.currentTime + wait, o = ac.createOscillator(), g = ac.createGain()
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len)
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len)
    o.connect(g).connect(speaker()); o.start(t); o.stop(t + len)
  } catch { /* no audio here */ }
}
const SFX = {
  blaze: () => { tone(90, 30, .6, 'sawtooth', .14); tone(400, 60, .35, 'square', .04) }, beep: () => { tone(880, 880, .05, 'square', .03); tone(1175, 1175, .07, 'square', .03, .07) },
  hit: () => tone(190, 70, .08, 'square', .05), shot: () => tone(900, 160, .11, 'sawtooth', .035), ouch: () => tone(130, 48, .16, 'sawtooth', .08),
  die: () => tone(300, 40, .24, 'triangle', .1), pick: () => { tone(620, 640, .05, 'sine', .06); tone(930, 940, .08, 'sine', .06, .05) },
  'level-up': () => [440, 554, 659, 880].forEach((f, i) => tone(f, f, .16, 'triangle', .07, i * .08)), alert: () => tone(740, 990, .1, 'square', .03),
  boom: () => { tone(120, 28, .5, 'sawtooth', .16); tone(70, 24, .6, 'square', .1) }, blink: () => tone(260, 1500, .18, 'sine', .07),
  throw: () => tone(300, 700, .12, 'sine', .05),
  rewind: () => { for (let i = 0; i < 7; i++) tone(1200 - i * 130, 1500 - i * 130, .07, 'triangle', .07, i * .055) }, flash: () => tone(1400, 300, .5, 'sine', .07), level: () => tone(160, 320, .4, 'sine', .07),
}

// ---- state of the screen
let G = null, cls = store.get('cls', 'marine'), mode = store.get('mode', 'shifting'), target = 0, auto = null, hover = null
let cam = { x: 0, y: 0 }, size = 48, fx = [], pos = new Map(), shake = 0, flash = null, lastLog = 0, saveIn = 0, rewindGlow = 0
const map = $('#map'), cx = map.getContext('2d'), dlg = $('#dlg')

// ---- title
let poster = null
function drawPoster() {
  const c = $('#poster'), d = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight, g = c.getContext('2d')
  c.width = W * d; c.height = H * d; g.scale(d, d)
  const sky = g.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#0d0b14'); sky.addColorStop(.6, '#1d1330'); sky.addColorStop(1, '#4a1f3c')
  g.fillStyle = sky; g.fillRect(0, 0, W, H)
  for (let i = 0; i < 420; i++) { const n = noise(i, 7), m = noise(i, 11); g.globalAlpha = .25 + (n % 70) / 100; g.fillStyle = m % 9 ? '#fff' : '#ffc9b4'; const s = n % 23 ? 1.2 : 2.4; g.fillRect(n / 65535 * W, m / 65535 * H, s, s) }
  g.globalAlpha = 1
  const R = Math.max(W, H) * 1.15, px = W * .3, py = H + R * .74      // the planet
  for (let i = 9; i > 0; i--) { g.fillStyle = `rgba(255,125,94,${.028 * (10 - i) * .6})`; g.beginPath(); g.arc(px, py, R + i * 13, 0, 7); g.fill() }
  const land = g.createRadialGradient(px, py - R * .1, R * .7, px, py, R)
  land.addColorStop(0, '#1a0f22'); land.addColorStop(.86, '#54273f'); land.addColorStop(.985, '#d9644e'); land.addColorStop(1, '#ffd0a8')
  g.fillStyle = land; g.beginPath(); g.arc(px, py, R, 0, 7); g.fill()
  g.save(); g.beginPath(); g.arc(px, py, R, 0, 7); g.clip()
  for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(255,214,180,${.03 + (i % 5) * .014})`; g.lineWidth = 3 + i % 7 * 2; g.beginPath(); g.ellipse(px, py, R * (1 - i * .011), R * (1 - i * .016), .05 * Math.sin(i), 3.4 + i % 3 * .3, 5.9 - i % 4 * .25); g.stroke() }
  g.restore()
  // ten orbits, nine of them spent
  for (let i = 0; i < 10; i++) { g.strokeStyle = i === 0 ? '#ff7d5e' : `rgba(159,227,208,${.3 - i * .024})`; g.lineWidth = i ? 1 : 2; g.beginPath(); g.arc(px, py, R * 1.045 + i * i * 2.4 + i * 9, 3.5, 6.1); g.stroke() }
  // Kestrel
  const wide = W > 900, a = Math.asin((px - W * (wide ? .43 : .72)) / (R * 1.045)) * -1 - Math.PI / 2, r = R * 1.045, s = Math.max(.62, Math.min(1.5, W / 1100))
  g.save(); g.translate(px + Math.cos(a) * r, py + Math.sin(a) * r); g.rotate(-.2); g.scale(s, s)
  const trail = g.createLinearGradient(0, 0, -330, 40)
  trail.addColorStop(0, 'rgba(255,170,120,.85)'); trail.addColorStop(1, 'rgba(255,90,70,0)')
  g.fillStyle = trail; g.beginPath(); g.moveTo(20, -34); g.quadraticCurveTo(-150, 0, -340, 34); g.quadraticCurveTo(-150, 46, 20, 44); g.fill()
  g.fillStyle = '#2b2440'; g.strokeStyle = '#8d83a8'; g.lineWidth = 2
  const box = (x, y, w, h, f) => { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, 4); g.fill(); g.stroke() }
  g.strokeStyle = '#6d6488'; g.lineWidth = 11; g.beginPath(); g.ellipse(0, 4, 78, 24, 0, 0, 7); g.stroke()
  g.strokeStyle = '#c3bad6'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, 80, 24, 0, 0, 7); g.stroke()
  box(-13, -72, 26, 140, '#4b4265'); box(-20, -36, 40, 30, '#665b84'); box(-17, 22, 34, 22, '#5b5178'); box(-7, -96, 14, 26, '#7c7199')
  for (const x of [-1, 1]) { g.save(); g.scale(x, 1); box(20, -56, 74, 16, '#2c4a78'); g.strokeStyle = '#7ba7dc'; g.lineWidth = 1; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(20 + i * 12, -56); g.lineTo(20 + i * 12, -40); g.stroke() } g.restore(); g.strokeStyle = '#8d83a8'; g.lineWidth = 2 }
  for (let i = 0; i < 26; i++) { const t = i / 26 * 6.28; if (noise(i, 3) % 3) { g.fillStyle = noise(i, 5) % 4 ? '#ffd9a0' : '#ff7d5e'; g.fillRect(Math.cos(t) * 79 - 1.5, Math.sin(t) * 24 + 2, 3, 3) } }
  g.fillStyle = '#ffd9a0'; for (let i = 0; i < 5; i++) g.fillRect(-6 + i % 2 * 8, -62 + i * 24, 4, 5)
  g.restore()
}
function title() {
  stop(); G = null; tune('station')
  $('#game').hidden = true; $('#title').hidden = false
  $('#resume').hidden = !store.get('save', null)
  const box = $('#classes'); box.replaceChildren()
  for (const [k, c] of Object.entries(CLASSES)) {
    const b = el('button', { onclick: () => { cls = k; store.set('cls', k); marks() } }, icon(g => doll(g, 0, 0, 32, k, c.gear[0], c.gear[2], c.gear[1])), el('b', { textContent: c.n }), el('span', { textContent: c.d }))
    b.setAttribute('role', 'radio'); b.dataset.cls = k
    box.append(b)
  }
  marks()
  const r = store.get('record', { runs: 0, wins: 0 })
  $('#seed').value = ''
  const best = store.get('history', []).filter(h => h.daily === today()).sort(rank)[0]
  $('#daily-d').textContent = `One new station and new moons a day, the same for everyone.${best ? ` Your best today: ${outcome(best).toLowerCase()}.` : ''}`
  const rw = store.get('record-w', { runs: 0, wins: 0 })
  $('#record').textContent = (rw.runs ? `Warrant: all three served in ${rw.wins} of ${rw.runs} run${rw.runs === 1 ? '' : 's'}. Escape: ` : '') + (r.runs ? `Your record: ${r.wins} escape${r.wins === 1 ? '' : 's'} in ${r.runs} run${r.runs === 1 ? '' : 's'}. About one run in ten is meant to make it.` : (rw.runs ? 'about one run in ten is meant to make it out.' : 'About one run in ten is meant to make it out.'))
  drawPoster()
}
function marks() {
  for (const b of document.querySelectorAll('#classes button')) b.setAttribute('aria-checked', b.dataset.cls === cls)
  for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-checked', b.dataset.mode === mode)
  $('#seed-l').hidden = mode !== 'shifting' && mode !== 'warrant'
}
for (const b of document.querySelectorAll('#modes button')) b.onclick = () => { mode = b.dataset.mode; store.set('mode', mode); marks() }
$('#start').onclick = () => {
  if (mode === 'warrant' && !WAR) return location.reload()   // an old copy of the page: fetch the new one
  const n = () => crypto.getRandomValues(new Uint32Array(1))[0], typed = $('#seed').value.trim(), day = mode === 'daily' ? today() : null
  store.del('save')
  if (location.hash) history.replaceState(null, '', location.pathname)
  begin(open({ mode: mode === 'fixed' || mode === 'warrant' ? mode : 'shifting', cls, daily: day, seed: day ? dailySeed(day) : typed ? readSeed(typed) : n() % 1e9 + 1, dice: n() }))
}
// The daily map turns over at midnight Pacific, for everyone at once.
function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format() }
function useSeed(seed, m = 'shifting') { mode = m; marks(); $('#seed').value = seed }
// A shared link ends in #seed=123.
function linked() { const m = /^#seed=(.+)$/.exec(location.hash); if (m && !G) { try { useSeed(decodeURIComponent(m[1]).slice(0, 40)) } catch { /* a mangled link: ignore it */ } } }
addEventListener('hashchange', linked)
$('#codex').onclick = () => codex()
$('#runs').onclick = () => runs()
$('#resume').onclick = () => {
  try { begin(open({ save: JSON.stringify(store.get('save', null)) })) } catch { store.del('save'); title() }
}
$('#how').onclick = help
$('#settings').onclick = settings

function begin(g) {
  G = g; target = 0; throwing = cursor = null; fx = []; pos.clear(); lastLog = 0
  $('#title').hidden = true; $('#game').hidden = false
  $('#log').replaceChildren()
  buildActs(); resize(); snap(); refresh(); map.focus(); tune(score())
  hint(G.S.w ? 'Three warrants: two levels, then a boss, three times. There is no orbit clock here, but the alert rises the longer you stay on a level.' : 'Tap or click a tile to walk there. Press o, or Explore, to heal up and look around. Kestrel burns up after 10 orbits, and resting spends them.')
  if (G.S.prompt || G.p.owed) did()   // a choice was waiting when the run was saved
}
function save() { if (G && !G.S.over) store.set('save', G.S) }
addEventListener('visibilitychange', () => { if (document.hidden) save() })
addEventListener('pagehide', save)

let hintT = 0
function hint(t) { const h = $('#hint'); h.textContent = t; h.hidden = false; clearTimeout(hintT); hintT = setTimeout(() => { h.hidden = true }, 6000) }

// ---- turning one action into a screen update
function did(ok) {
  if (!G) return
  for (const e of G.fx.splice(0)) addFx(e)
  learn()
  if (G.news) { hint(G.news); G.news = null; fresh = true }
  if (ok) { hover = null; $('#tip').hidden = true; if (++saveIn % 15 === 0) save() }
  refresh()
  if (G.S.over) { stop(); if (!G.canRewind()) store.del('save'); setTimeout(over, 650) } else if (G.S.prompt) { stop(); ({ route, trophy })[G.S.prompt.k] ? ({ route, trophy })[G.S.prompt.k]() : gift() } else if (G.p.owed) { stop(); perk() }
}
function addFx(e) {
  const now = performance.now()
  sound(e.s || e.k)
  if (e.k === 'ouch') { if (store.get('still', false)) return; shake = Math.min(10, 2 + e.n / G.p.mhp * 30); return }
  if (e.k === 'level') { tune(score()); pos.clear(); snap(); save(); stop(); return }
  if (e.k === 'rewind') { rewindGlow = now; pos.clear(); snap(); return }
  if (e.k === 'flash') { flash = { c: e.c, t: now }; return }
  if (['num', 'shot', 'die', 'hit', 'boom', 'blaze', 'blink', 'alert', 'lunge'].includes(e.k)) fx.push({ ...e, t: now + fx.filter(f => f.k === e.k && f.x === e.x && f.y === e.y && now - f.t < 80).length * 110 })
}

// What a rest costs, in the words the clock uses.
const price = t => `${Math.ceil(t)} ${Math.ceil(t) === 1 ? 'turn' : 'turns'}` + (G.S.w ? '' : ` (${orbits(t)} orbit)`)
// Explore heals first. A short rest just happens and says its price. A long one, or any
// rest with the clock low, asks first.
function explore(to) {
  const S = G.S, full = G.mendCost(), left = S.limit - S.time
  if (to === undefined && G.canMend()) {
    if (!S.w && (full >= TUNE.orbitTurns / 4 || left < 3 * TUNE.orbitTurns)) return askRest(full, left)
    hint(`Resting ${price(full)}, then exploring.${S.w && isFinite(G.calm()) ? ' The alert keeps rising.' : ''} Tap to stop.`)
  }
  const upto = to === undefined ? 1 : to
  run(() => G.autoStep(upto), () => { const f = way(); hint(f ? 'Nothing left to explore. Press > or Onward to move on.' : 'Nothing left to explore here.') }, () => G.canMend(upto) ? 8 : 34)
}
function askRest(full, left) {
  const p = G.p, part = G.mendCost(.6), go = to => () => { dlg.close(); map.focus(); explore(to) }
  show(false, el('h2', { textContent: 'Rest first?' }), el('p', { textContent: `Healing fully will cost ${orbits(full)} orbit. You have ${orbits(left)} left. You also heal as you walk, just as fast.` }),
    el('div', { className: 'opts big' }, opt(null, `Heal fully (${orbits(full)} orbit)`, `Wait ${Math.ceil(full)} turns here, then explore.`, go(1)),
      ...(p.hp < p.mhp * .6 ? [opt(null, `Patch up to 60% (${orbits(part)} orbit)`, `Wait ${Math.ceil(part)} turns here, then explore.`, go(.6))] : []),
      opt(null, 'Explore now', 'Spend nothing. You heal on the move.', go(0))),
    el('div', { className: 'row' }, btn('Cancel', shut)))
}
function act(name, arg) {
  if (!G || dlg.open || G.S.over) return
  stop()
  if (throwing) { throwing = null; uninspect() }
  const p = G.p, m = aim()
  if (name === 'explore') return explore()
  if (name === 'rest') { if (G.threats().some(o => o.aware)) return hint('Not with something hunting you.'); const airy = () => G.gas('o2', p) >= 2; if (p.hp >= p.mhp && !(airy() && p.en < p.men)) return hint(p.en < p.men ? 'You are healed. Explore new ground to get your energy back.' : 'You are already rested.'); if (p.hp < p.mhp) hint(`Resting ${price(G.mendCost())}. Tap or press a key to stop.`); let n = 0; return run(() => (p.hp >= p.mhp && !(airy() && p.en < p.men)) || n++ > 220 ? false : G.wait('rest')) }
  if (name === 'wait') { hint('You skip a turn.'); return did(G.wait()) }
  if (name === 'rig') return operate()
  if (name === 'go') return onward()
  if (name === 'back') { const f = G.feat(p.x, p.y); if (f && f.k === 'back') return enter(f); const b = G.L.feats.find(q => q.k === 'back'); return b ? run(() => G.travelStep(b.x, b.y)) : hint('There is no way back from here.') }
  if (name === 'fight') return fight()
  if (name === 'fire') { if (p.g === 'none') return hint('You have no gun yet. There is one on Deck 2.'); if (!m) return hint('Nothing hostile in sight.'); return did(G.fire(m.id)) }
  if (name === 'ability') { if (G.cls.ab.target && !m) return hint('Nothing hostile in sight.'); return did(G.ability(m && m.id)) }
  if (name === 'air') { if (G.cls.air.target && !m) return hint('Nothing hostile in sight.'); return did(G.breathe(m && m.id)) }
  if (name === 'hack') return G.atVault() ? lock() : hint('There is no vault door beside you.')
  if (name === 'close') return did(G.closeDoor())
  if (name === 'item') {
    if (ITEM[arg].place) return aimThrow(arg)
    let t = m
    if (arg === 'ration' && !(target && t && t.id === target)) t = G.L.mons.filter(o => G.sees(o) && G.def(o).life === 'beast' && !G.def(o).elite && !o.follow).sort((a, b) => (a.disp === 'h' ? 0 : 1) - (b.disp === 'h' ? 0 : 1) || cheb(a, p) - cheb(b, p))[0]
    if (ITEM[arg].target && !t) return hint(arg === 'ration' ? 'No beast in sight to offer it to.' : 'Nothing hostile in sight.')
    return did(G.use(arg, t && t.id))
  }
  if (name === 'rewind') { if (!G.S.rewinds) return hint('No rewinds left.'); if (!G.canRewind()) return hint('Nothing to rewind yet on this level.'); return did(G.rewind()) }
  if (name === 'pack') return pack()
  if (name === 'equip') return equipMenu()
  if (name === 'powers') return powers()
  if (USES[name]) return useMenu(name)
  if (name === 'you') return you()
  if (name === 'map') return chart()
  if (name === 'log') return history_()
  if (name === 'look') { inspect(p.x, p.y); return hint('Move the cursor to look around. Enter walks there, Escape stops.') }
  if (name === 'quit') { save(); return title() }
  if (name === 'help') return help()
  if (name === 'codex') return codex()
  if (name === 'settings') return settings()
}
// The creature you mean: the one you picked, or the nearest hostile.
function aim() { const t = target && G.byId(target); return t && G.sees(t) ? t : G.nearest() }
function fight() {
  const m = aim()
  if (!m) return hint('Nothing hostile in sight.')
  if (cheb(m, G.p) <= 1) return did(G.attack(m.id))
  did(G.travelStep(m.x, m.y))
}
function way() { const f = G.feat(G.p.x, G.p.y); return f && usable(f) ? f : goal() }
function usable(f) { return !(f.k === 'start' || (f.k === 'node' && f.done) || (f.k === 'part' && G.L.taken) || (f.k === 'shuttle' && G.S.launch) || (f.k === 'tank' && f.open) || (f.k === 'grave' && (f.done || !G.boss)) || (f.k === 'term' && f.bad >= 2) || f.k === 'leak' || f.k === 'seep') }
// Things under your feet that Onward should not trigger. Tapping yourself still does.
function pointless(f) { return (f.k === 'back' && !G.L.taken) || (f.k === 'gate' && G.S.parts.length >= 3) }
function goal() {
  const L = G.L, seen = f => f && L.seen[f.y * L.w + f.x], find = k => L.feats.find(f => f.k === k)
  if (L.taken) return find('back')
  const f = find('next') || find('part') || (G.S.at === 'hub' && G.S.parts.length >= 3 ? find('hatch') : find('gate')) || find('shuttle')
  return seen(f) ? f : null
}
function onward() {
  const here = G.feat(G.p.x, G.p.y)
  if (here && usable(here) && !pointless(here)) return enter(here)
  const f = goal()
  if (!f && G.S.w && G.boss) return hint(`The way out opens when ${the(G.def(G.boss))} is down.`)
  if (!f) { hint('Looking for the way onward.'); return run(() => { const q = goal(); return q ? (q.x === G.p.x && q.y === G.p.y ? false : G.travelStep(q.x, q.y)) : G.exploreStep() }, () => { if (!goal()) hint('No way onward found yet. Something may be in the way.') }) }
  if (f.x === G.p.x && f.y === G.p.y) return enter(f)
  run(() => G.travelStep(f.x, f.y))
}
function enter(f) { if (f.k === 'gate') return gate(); if (f.k === 'node') return moment(); if (f.k === 'term') return terminal(); if (f.k === 'shop') return shop(); did(G.interact()) }

// Repeat a step until something worth stopping for happens.
function run(step, done, pace = () => 34) {
  const seen = new Set(G.threats().map(m => m.id)), S = G.S
  if (G.threats().some(m => m.aware)) { did(step()); return }
  const at = S.at
  let hp = G.p.hp
  const tick = () => {
    auto = null
    if (!G) return
    fresh = false
    const ok = step()
    did(ok)
    if (fresh) return
    if (!ok) { if (done && !G.S.prompt && !G.S.over && !G.p.owed) done(); return }
    const foes = G.threats().filter(m => !seen.has(m.id))
    if (foes.length) { const d = G.def(foes[0]); hint(`${d.n[0].toUpperCase() + d.n.slice(1)} ${foes[0].asleep ? 'ahead, asleep' : foes[0].aware ? 'has seen you' : 'in sight'}.`) }
    if (foes.length || G.S !== S || S.over || S.prompt || G.p.owed || S.at !== at || G.p.hp < hp - .01 || G.threats().some(m => m.aware)) return
    hp = G.p.hp
    auto = setTimeout(tick, pace())
  }
  tick()
}
function stop() { if (auto) clearTimeout(auto); auto = null }

// ---- panels
function refresh() {
  if (!G) return
  const S = G.S, p = G.p, L = G.L
  $('#goal').textContent = 'Goal: ' + G.goal(); $('#place b').textContent = L.n; $('#place span').textContent = L.sub + (L.cond ? `. ${G.condName(G.era(), L.cond)}` : '')
  if (S.w) alarm(); else {
  const total = Math.round(S.limit / TUNE.orbitTurns), ticks = $('#ticks')
  if (ticks.children.length !== total) ticks.replaceChildren(...Array.from({ length: total }, () => el('i')))
  ;[...ticks.children].forEach((t, i) => t.style.setProperty('--f', Math.max(0, Math.min(100, ((i + 1) * TUNE.orbitTurns - S.time) / TUNE.orbitTurns * 100)) + '%'))
  const left = Math.max(0, S.limit - S.time)
  $('#clock-t').textContent = S.launch ? `Launch in ${S.launch}` : `${(left / TUNE.orbitTurns).toFixed(1)} orbits left`
  }
  const bar = (q, v, m, t) => { $(q + ' i').style.width = Math.max(0, Math.min(100, v / m * 100)) + '%'; $(q + ' span').textContent = t }
  bar('.hp', p.hp, p.mhp, `Health ${Math.ceil(p.hp)}/${p.mhp}`)
  bar('.en', p.en, p.men, `Energy ${Math.floor(p.en)}/${p.men}`)
  const lo = p.xl > 1 ? G.need(p.xl - 1) : 0
  bar('.xp', p.xp - lo, G.need(p.xl) - lo, `Level ${p.xl}`)
  const st = [['Armor', G.ac()], ['Evade', G.ev()], ['Stealth', G.stealth().toFixed(1)], ['Melee', Math.round(G.meleeDmg())], ['Gun', p.g === 'none' ? 0 : Math.round(G.gunDmg())], [G.round() === 'cells' ? 'Cells' : 'Rounds', G.shots()]]
  $('#stats').replaceChildren(...st.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))))
  if (!S.w) $('#stats').append(el('div', { className: 'wide coin' }, el('dt', { textContent: 'Coins' }), el('dd', { textContent: G.coins() })))
  $('#stats').append(...['w', 'g', 's'].map(q => el('div', { className: 'wide', textContent: p[q] === 'none' ? 'No gun yet' : `${G.letter(p[q])}) ${GEAR[p[q]].n}` })))
  const bad = !G.safeAir(), state = [S.w && G.warned().has(p.y * L.w + p.x) && 'On a marked square', S.w && G.burning(p) && 'Standing in fire', p.cloak > 0 && 'Cloaked', p.slow > 0 && 'Slowed', p.poison > 0 && 'Poisoned', p.burn > 0 && 'Burning', p.seal > 0 && 'Holding your breath',
    G.gas('fuel', p) >= 1 && 'In fuel gas', G.gas('co2', p) >= 2 && (bad ? 'Choking on CO2' : 'In CO2'), G.gas('thin', p) >= 2 && (bad ? 'No air' : 'In thin air'), G.gas('o2', p) >= 2 && 'In oxygen',
    L.feats.some(f => f.k === 'leak' && cheb(f, p) <= 2 && G.clear(f, p)) && 'Taking radiation', L.raid && !L.taken && `Raid in ${Math.max(0, Math.ceil(L.raid - S.time))} turns`, L.cond === 'raid' && !L.raid && !L.taken && G.era() && !S.levels[G.era() + ':2'] && 'Raid clock: 150 turns, starting on the next level', p.rad >= 1 && `Radiation ${Math.floor(p.rad)} of ${TUNE.mutateAt}`].filter(Boolean)
  $('#state').textContent = state.join(', ')
  $('#state').classList.toggle('bad', state.some(t => ['On a marked square', 'Standing in fire', 'Poisoned', 'Burning', 'Choking on CO2', 'No air', 'In fuel gas', 'Taking radiation'].includes(t)))
  const lvl = $('#lvl'); lvl.replaceChildren()
  if (L.pool) lvl.append(...(L.paid ? ['Level cleared, full credit taken.'] : ['Level XP: ', el('b', { textContent: L.got }), ` of ${L.pool}. The rest is yours when you get past them.`]))
  lvl.append(el('div', { textContent: S.w ? `Warrants served: ${S.parts.length} of 3.${S.w.tro.length ? ` Trophies: ${S.w.tro.map(k => WAR.TROPHY[k].n).join(', ')}.` : ''}` : `Parts: ${S.parts.length ? S.parts.map(e => ERAS[e].part).join(', ') : 'none yet'} (${S.parts.length} of 3)` }))
  const list = L.mons.filter(m => G.sees(m)).sort((a, b) => 'hfn'.indexOf(a.disp) - 'hfn'.indexOf(b.disp) || cheb(a, p) - cheb(b, p)).slice(0, 9)
  $('#near').replaceChildren(...list.map(m => {
    const b = el('button', { onclick: () => { target = target === m.id ? 0 : m.id; refresh() }, className: m.id === target ? 'on' : '' }, icon(MON[m.k].t), el('span', { className: m.disp, textContent: G.def(m).n }), el('small', { textContent: mood(m) }))
    return b
  }))
  const log = $('#log'), newest = S.log
  log.replaceChildren(...newest.slice(-40).map(l => el('p', { className: l.k + (l.t < S.time - 3 ? ' old' : ''), textContent: l.m })))
  log.scrollTop = log.scrollHeight
  const boss = S.w && G.boss, bar_ = $('#boss')
  bar_.hidden = !boss; $('#view').classList.toggle('boss', !!boss)
  if (boss) {
    const d = G.def(boss), ph = boss.ph || 0
    bar_.children[0].textContent = `${cap(d.n)}${boss.stun > 0 ? ' (stunned)' : ''}`; bar_.querySelector('u').style.width = Math.max(0, boss.hp / boss.mhp * 100) + '%'
    bar_.dataset.name = d.n; bar_.dataset.tip = `${WAR.BOSS[boss.k].brief} Health ${Math.max(0, Math.ceil(boss.hp))} of ${boss.mhp}. It changes its ways at two thirds and at one third, the notches on the bar${ph ? `, and has done so ${ph === 1 ? 'once' : 'twice'}` : ''}. Freezing or stunning it cancels whatever it has marked.`
  }
  acts(); mini(); draw()
}
// The boss mode has an alert in place of the orbit clock.
function alarm() {
  const w = G.S.w, max = WAR.WT.alertMax, ticks = $('#ticks'), n = G.calm()
  if (ticks.children.length !== max) ticks.replaceChildren(...Array.from({ length: max }, () => el('i')))
  ;[...ticks.children].forEach((t, i) => t.style.setProperty('--f', (i < w.alert ? 100 : i === w.alert ? G.heat() * 100 : 0) + '%'))
  $('#clock-t').textContent = `Alert ${w.alert} of ${max}, ${isFinite(n) ? (w.alert >= max ? 'patrol in ' : 'rises in ') + Math.ceil(n) : 'holding'}`
}
function mood(m) {
  const hurt = m.hp < m.mhp ? `, ${Math.max(1, Math.round(m.hp / m.mhp * 100))}% health` : ''
  const s = m.stun ? 'frozen' : G.lured(m) ? 'following the noise' : m.follow ? 'with you' : m.disp === 'f' ? 'friendly' : m.disp === 'n' ? (m.irk >= 3 ? 'losing patience' : 'neutral') : m.asleep ? 'asleep' : m.aware ? 'hunting you' : 'has not seen you'
  return s[0].toUpperCase() + s.slice(1) + hurt
}
function buildActs() {
  const box = $('#acts'), ab = CLASSES[G.S.cls].ab
  const list = [['explore', 'Explore', 'o'], ['go', 'Onward', '>'], ['back', 'Go back', '<'], ['hack', 'Hack the vault', ''], ['rig', 'Use the machine', 'E'], ['fight', 'Attack', 'Tab'], ['fire', 'Shoot', 'f'], ['ability', ab.n, 'a'], ['air', CLASSES[G.S.cls].air.n, 'a'], ['close', 'Close door', 'C'], ['rest', 'Rest', '5'], ['wait', 'Skip turn', 's'], ['rewind', 'Rewind', 'z'], ['pack', 'Inventory', 'i'], ['map', 'Map', 'X']]
  box.replaceChildren(...list.map(([a, n, k]) => { const b = el('button', { onclick: () => { act(a); map.focus() } }, el('span', { textContent: n }), el('kbd', { textContent: k })); b.dataset.a = a; return b }))
  for (const [k, v] of Object.entries(ITEM)) if (v.key) { const b = el('button', { onclick: () => { act('item', k); map.focus() } }, icon(v.t), el('span', {}), el('kbd', { textContent: v.key })); b.dataset.i = k; b.setAttribute('aria-label', v.n); box.append(b) }
  box.append(...[['settings', 'Settings'], ['codex', 'Codex'], ['help', 'Help'], ['quit', 'Save and quit']].map(([a, n]) => { const b = el('button', { onclick: () => act(a), textContent: n }); b.dataset.a = a; return b }))
}
function acts() {
  const p = G.p
  for (const b of document.querySelectorAll('#acts [data-i]')) { const n = p.items[b.dataset.i] || 0; b.hidden = !n; b.children[1].textContent = n }
  const set = (a, t, hot, off) => { const b = $(`#acts [data-a=${a}]`); b.children[0].textContent = t; b.classList.toggle('hot', !!hot); b.setAttribute('aria-disabled', !!off) }
  const f = G.feat(p.x, p.y), here = f && usable(f) && !pointless(f)
  $('#acts [data-a=back]').hidden = !(f && f.k === 'back' && !G.L.taken)
  const verb = { grave: 'Break the seal', next: G.S.w ? 'Go onward' : G.era() ? 'Go deeper' : 'Take the lift', back: 'Enter the rift', gate: 'Use the gate', part: 'Take the part', term: 'Use the terminal', shop: 'Trade', tank: 'Open the valve', node: 'Change the past', hatch: 'Open the hatch', shuttle: 'Launch' }
  set('go', here ? verb[f.k] : 'Onward', here || G.L.taken)
  set('fire', p.g === 'none' ? 'No gun' : `Shoot (${G.shots()})`, 0, p.g === 'none' || !G.shots())
  set('ability', G.cls.ab.n, 0, p.en < G.cls.ab.c)
  set('air', G.cls.air.n, 0, p.en < G.cls.air.c)
  const v = G.atVault()
  $('#acts [data-a=hack]').hidden = !v || v.bad >= 2; $('#acts [data-a=hack]').classList.add('hot')
  const rig = G.rigs().filter(r => !r.spent); $('#acts [data-a=rig]').hidden = !rig.length; $('#acts [data-a=rig]').classList.add('hot'); if (rig.length) set('rig', rig.length > 1 ? 'Use a machine' : `Use the ${rig[0].n.toLowerCase()}`, 1)
  $('#acts [data-a=close]').hidden = !(G.L.air && [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([a, b]) => G.tile(p.x + a, p.y + b) === T.OPEN))
  set('rewind', `Rewind (${G.S.rewinds})`, p.hp < p.mhp * .3 && G.S.rewinds, !G.S.rewinds)
  const better = p.pack.some(k => { const g = GEAR[k], c = GEAR[p[g.slot]]; return g.slot === 's' ? g.ac > c.ac : g.dmg > c.dmg })
  set('pack', 'Inventory', better)
}
// What each button does: hover over it, or press and hold it on a phone.
function about(b) {
  if (b.dataset.tip) return [b.dataset.name, b.dataset.tip]
  if (b.closest('#side')) return panel(b)
  const p = G.p, a = b.dataset.a, i = b.dataset.i, key = b.querySelector('kbd'), k = key && key.textContent
  if (i) return [`${ITEM[i].n} × ${p.items[i] || 0}`, ITEM[i].d, k]
  const f = G.feat(p.x, p.y), here = f && usable(f) && !pointless(f), { ab, air } = G.cls
  const d = {
    explore: `Heals you up if nothing is near, then walks to the nearest place you have not seen. Exploring is optional: it finds gear and supplies and recharges your energy, but ${G.S.w ? 'the alert keeps rising' : 'the clock keeps running'}. Stops when something appears.`,
    go: here ? 'Uses what you are standing on.' : 'Walks to your goal, looking for it first if you have not seen it yet. Uses it if you are standing on it.', back: 'Returns the way you came.',
    hack: 'Tries the lock on the vault door beside you. The odds are shown first.', fight: 'Hits the nearest hostile creature, or walks toward it if it is out of reach.',
    fire: p.g === 'none' ? 'You have no gun yet. There is one on Deck 2.' : `Shoots your target, or the nearest hostile creature. Uses one of your ${ITEM[G.round()].n}. You have ${G.shots()}. Other rounds can be loaded from your inventory.`,
    ability: `${ab.c} energy. ${ab.d}`, air: `${air.c} energy. ${air.d}`, close: 'Shuts the open door beside you, which holds gas in or out.', rest: `Waits until you are healed, or something finds you. ${G.S.w ? 'The alert keeps rising, except in a boss room.' : 'Orbits keep passing.'} Energy comes back mostly from exploring.`,
    wait: 'Lets one turn pass where you stand.', rig: 'Draws on the machinery beside you. Each kind works once on each deck.',
    rewind: `Takes back your last ${TUNE.rewindTurns} turns, even your death. You have ${G.S.rewinds}. An echo of you will come looking.`, pack: 'Your gear and supplies. Lit up when something in your pack is better than what you have on.',
    map: 'The whole level so far. Pick a place on it to walk there.', settings: 'Volume for music and sound effects, and screen shake.', codex: 'What you have learned about every creature you have met.', help: 'How to play, and every key.', quit: 'Saves this run and goes back to the title. You can continue it later.',
  }[a]
  return d && [b.children[0] ? b.children[0].textContent : b.textContent, d, k]
}
// The same for the panel: the clock, the bars and each number.
function panel(b) {
  const p = G.p, S = G.S, left = Math.max(0, S.limit - S.time)
  if (b.id === 'clock' && S.w) return ['Alert', `This mode has no orbit clock. Instead, staying on a level raises the alert: ${WAR.WT.grace} quiet turns, then a step every ${WAR.WT.alertTurns}. Each step brings a patrol in behind you, puts more hostiles on every level after this one and more guards beside the next boss. It tops out at ${WAR.WT.alertMax}, and serving a warrant takes two steps off. It does not rise in a boss room.${isFinite(G.calm()) ? ` Next step in ${Math.ceil(G.calm())} turns.` : ''}`]
  if (b.id === 'lvl' && S.w) return ['Level XP, warrants and trophies', 'Each level holds a set amount of XP. You earn it by killing creatures or by getting past them: leave the level and everything still alive pays in full. Serve all three warrants to win. Each one served lets you keep one trophy for the rest of the run.' + S.w.tro.map(k => ` ${WAR.TROPHY[k].n}: ${WAR.TROPHY[k].d}`).join('')]
  if (b.id === 'clock') return ['Orbits', `Your clock. Kestrel burns up when the last orbit ends, and one orbit is ${TUNE.orbitTurns} turns. Everything spends it: walking, resting, and the time you are away in the past. A full heal from near death costs almost half an orbit. Launch the shuttle before it runs out. You have ${Math.ceil(left)} turns left.`]
  if (b.id === 'lvl') return ['Level XP and parts', 'Each level holds a set amount of XP. You earn it by killing creatures or by getting past them: leave the level and everything still alive pays in full. Any three parts from the past will fly the shuttle.']
  if (b.matches('.hp')) return ['Health', 'You die at zero. It comes back slowly by itself, so rest (5) when nothing is hunting you. Stims and oxygen bring it back faster.']
  if (b.matches('.en')) return ['Energy', 'Pays for your abilities (a). It comes back mostly from seeing new ground, and only slowly from waiting. Dynamos and oxygen refill it.']
  if (b.matches('.xp')) return [`Level ${p.xl}`, `${Math.floor(p.xp)} XP of the ${G.need(p.xl)} the next level needs. Levels make you tougher and let you learn something new.`]
  const k = b.querySelector('dt')
  if (!k) return ['Your gear', 'What you hold and wear. Open the inventory (i) to compare or change it.']
  return [k.textContent, { Armor: 'Takes the edge off every hit you take. It comes from your suit.', Evade: 'Your chance of dodging a hit. Heavy suits lower it.', Stealth: 'How easily you slip past things that have not seen you. Higher is quieter.',
    Melee: 'How hard your hand weapon hits.', Gun: p.g === 'none' ? 'You have no gun yet.' : 'How hard each shot hits.', Cells: 'Ammunition. Every shot uses one.', Rounds: `${ITEM[G.round()].n[0].toUpperCase()}${ITEM[G.round()].n.slice(1)}, loaded in place of plain cells. ${ITEM[G.round()].d.replace('Ammunition. ', '')} When they run out the gun goes back to cells.`, Coins: 'Money. Coins lie about on most levels. A vending unit on Deck 3, and one somewhere in each past, sells supplies, special rounds and upgrades, and pays a little for what you do not need.' }[k.textContent]]
}
function explain(b) {
  const t = $('#btn-tip'), q = b && about(b)
  t.hidden = !q
  if (!q) return
  const home = b.closest('dialog') || document.body; if (t.parentNode !== home) home.append(t)   // a dialog covers everything outside it
  t.replaceChildren(el('b', { textContent: q[0][0].toUpperCase() + q[0].slice(1) }), q[1], ...(q[2] && matchMedia('(hover: hover)').matches ? [el('em', { textContent: ` Key: ${q[2]}` })] : []))
  const r = b.getBoundingClientRect()
  t.style.left = Math.max(8, Math.min(r.left + r.width / 2 - t.offsetWidth / 2, innerWidth - t.offsetWidth - 8)) + 'px'
  t.style.top = (r.top - t.offsetHeight - 8 < 8 ? Math.min(innerHeight - t.offsetHeight - 8, r.bottom + 8) : r.top - t.offsetHeight - 8) + 'px'
}
for (const [bar, pick] of [[$('#acts'), '#acts button'], [dlg, '.inv button[data-tip]'], [$('#side'), '#clock, #bars .bar, #stats div, #lvl'], [$('#boss'), '#boss']]) {
  const over = e => G && e.target.closest(pick)
  let hold = null, held = false, from = null
  const drop = () => { clearTimeout(hold); hold = null }
  bar.addEventListener('pointerover', e => { if (e.pointerType !== 'touch') explain(over(e)) })
  bar.addEventListener('pointerout', e => { if (e.pointerType !== 'touch' && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(pick))) explain() })
  bar.addEventListener('pointerleave', () => { drop(); explain() })
  bar.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) explain(over(e)) })
  bar.addEventListener('focusout', () => explain())
  bar.addEventListener('pointerdown', e => {
    held = false; explain()
    const b = over(e)
    if (e.pointerType !== 'touch' || !b) return
    from = e; drop(); hold = setTimeout(() => { held = true; explain(b); if (navigator.vibrate) navigator.vibrate(12) }, 380)
  })
  bar.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 10) drop() })
  bar.addEventListener('pointerup', () => { drop(); if (held) setTimeout(() => { held = false }, 60) })
  bar.addEventListener('pointercancel', () => { drop(); explain() })
  bar.addEventListener('scroll', () => { drop(); explain() })
  bar.addEventListener('contextmenu', e => { if (over(e)) e.preventDefault() })
  // Lifting a finger that was asking a question should not also press the button.
  bar.addEventListener('click', e => { if (held) { held = false; e.stopPropagation(); e.preventDefault() } }, true)
}
addEventListener('pointerdown', e => { if (!e.target.closest('#acts button, .inv button[data-tip], #clock, #bars .bar, #stats div, #lvl, #boss')) explain() }, true)
function settings() {
  const row = (name, note, on, flip, now, slide) => {
    const say = el('output', { textContent: now === undefined ? '' : now + '%' }), box = el('input', { type: 'checkbox', checked: on, onchange: () => flip(box.checked) }), id = 'set-' + name.split(' ')[0].toLowerCase()
    const bar = now === undefined ? null : el('input', { type: 'range', min: 0, max: 100, step: 5, value: now, oninput: () => { say.textContent = bar.value + '%'; if (!box.checked) { box.checked = true; flip(true) } slide(+bar.value) } })
    if (bar) bar.setAttribute('aria-label', name + ' volume')
    box.id = id
    return el('div', { className: 'set' }, el('label', { htmlFor: id }, box, el('b', { textContent: name })), ...(bar ? [el('div', {}, bar, say)] : []), el('p', { textContent: note }))
  }
  show(false, el('h2', { textContent: 'Settings' }),
    row('Music', 'Heavy tracks for the station, the docking ring and each past. Off until you turn it on.', music, v => { music = v; store.set('music', v); tune(score()) }, level, v => { level = v; store.set('music-level', v); volume() }),
    row('Sound effects', 'Shots, hits, doors and alarms.', !mute, v => { mute = !v; store.set('mute', mute); sound('beep') }, loud, v => { loud = v; store.set('loud', v); if (out) out.gain.value = v / 100; sound('beep') }),
    row('Keep my runs on the server', 'When a run ends, its result and its run log go to dxedge.net, where anyone can read them. They carry your username if you are logged in, and no name if you are not. Nothing else about you or this device goes with it.', sharing(), v => { store.set('share', v); if (!v) store.del('unsent') }),
    row('Screen shake', 'The view jolts when you are hit.', !store.get('still', false), v => store.set('still', !v)),
    el('p', { className: 'foot', textContent: 'Saved on this device. If you hear nothing on an iPhone, check that it is not in silent mode.' }),
    el('div', { className: 'row' }, btn('Done', shut, 'go')))
}
function mini() { const c = $('#mini'); if (c.offsetParent) plot(c, 5) }
function plot(c, k) {
  const L = G.L
  c.width = L.w * k; c.height = L.h * k
  const g = c.getContext('2d')
  g.fillStyle = '#0f0b19'; g.fillRect(0, 0, c.width, c.height)
  for (let i = 0; i < L.g.length; i++) {
    if (!L.seen[i] || L.g[i] === T.VOID) continue
    g.fillStyle = [0, '#5b5075', '#c79a5b', '#8a7048', '#2f6fa8', '#c8452e', '#3f7a4c', '#6fc6d4', '#6a6180', 0, '#ffd34a'][L.g[i]] || '#352c4a'
    if (L.g[i] === T.FLOOR && G.vis[i]) g.fillStyle = '#8478a6'
    g.fillRect(i % L.w * k, Math.floor(i / L.w) * k, k, k)
  }
  const dot = (o, col, r) => { g.fillStyle = col; g.fillRect(o.x * k - r, o.y * k - r, k + 2 * r, k + 2 * r) }
  for (const o of L.items) if (L.seen[o.y * L.w + o.x]) dot(o, '#c9a6ff', 0)
  for (const f of L.feats) if (L.seen[f.y * L.w + f.x] && f.k !== 'seep' && !(f.k === 'tank' && f.open)) dot(f, f.k === 'leak' ? '#9dff5a' : f.k === 'shop' ? '#ffd34a' : f.k === 'term' ? '#6cc8f4' : f.k === 'tank' ? '#ffd34a' : '#9fe3d0', f.k === 'tank' ? 0 : 1)
  for (const m of L.mons) if (G.sees(m) || L.scan > G.S.time || G.senses(m)) dot(m, m.disp === 'h' ? '#ff7d5e' : m.disp === 'f' ? '#a5e29a' : '#f2cf4a', 0)
  dot(G.p, '#fff', 1)
}

// ---- the map
function resize() {
  const d = Math.min(2, devicePixelRatio || 1), W = $('#view').clientWidth, H = $('#view').clientHeight
  map.width = W * d; map.height = H * d
  size = Math.max(28, Math.min(64, Math.round(Math.min(W / 19, H / 13) / 4) * 4))
  if (W < 600) size = Math.max(32, Math.floor(W / 11))
}
function snap() { cam.x = G.p.x; cam.y = G.p.y }
addEventListener('resize', () => { if (!G) drawPoster() })
const watch = new ResizeObserver(() => { if (G && $('#view').clientWidth) { resize(); draw() } })
watch.observe($('#view'))

let fresh = false   // something new came into view, so stop and look
let raf = 0, last = 0
function draw() { if (!raf) raf = requestAnimationFrame(frame) }
function frame(now) {
  raf = 0
  if (!G || $('#game').hidden) return
  if (now - last < 30) { raf = requestAnimationFrame(frame); return }
  const dt = Math.min(.1, (now - last) / 1000); last = now
  const d = Math.min(2, devicePixelRatio || 1), W = map.width / d, H = map.height / d, L = G.L, s = size, look = LOOKS[L.look], tick = Math.floor(now / 260)
  const ease = calm ? 1 : 1 - Math.pow(.0000004, dt)
  cam.x += (G.p.x - cam.x) * ease; cam.y += (G.p.y - cam.y) * ease
  if (cheb(cam, G.p) > 8) snap()
  shake *= .8
  const jolt = calm || shake < .4 ? 0 : (Math.random() - .5) * shake
  const ox = Math.round(W / 2 - (cam.x + .5) * s + jolt), oy = Math.round(H / 2 - (cam.y + .5) * s + jolt)
  cx.setTransform(d, 0, 0, d, 0, 0)
  cx.imageSmoothingEnabled = false
  // open space behind everything
  cx.fillStyle = look === LOOKS.station || look === LOOKS.clean ? '#07050d' : look.tint
  cx.fillRect(0, 0, W, H)
  if (look === LOOKS.station || look === LOOKS.clean) for (let i = 0; i < 260; i++) {
    const n = noise(i, 21), m = noise(i, 37), z = .25 + (i % 4) * .15
    const x = ((n / 65535 * W * 1.4 - cam.x * s * z * .4) % (W + 20) + W + 20) % (W + 20), y = ((m / 65535 * H * 1.4 - cam.y * s * z * .4) % (H + 20) + H + 20) % (H + 20)
    cx.globalAlpha = .3 + z * .7; cx.fillStyle = i % 11 ? '#e6e0ff' : '#ffb59c'; cx.fillRect(x, y, i % 13 ? 1.5 : 2.5, i % 13 ? 1.5 : 2.5)
  }
  cx.globalAlpha = 1
  const x0 = Math.max(0, Math.floor(-ox / s)), y0 = Math.max(0, Math.floor(-oy / s)), x1 = Math.min(L.w - 1, Math.ceil((W - ox) / s)), y1 = Math.min(L.h - 1, Math.ceil((H - oy) / s))
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * L.w + x, t = L.g[i]
    if (!L.seen[i] || t === T.VOID) continue
    const px = ox + x * s, py = oy + y * s, n = noise(x, y)
    if (t === T.WALL) { tile(cx, from(look.wall, n % 5 ? n % 3 : n), px, py, s); if (look.wall[0].includes('volcanic')) { cx.fillStyle = 'rgba(24,4,4,.45)'; cx.fillRect(px, py, s, s) } } else {
      tile(cx, from(look.floor, n), px, py, s)
      if (look === LOOKS.sand) { cx.fillStyle = 'rgba(70,40,14,.38)'; cx.fillRect(px, py, s, s) }
      if (t === T.DOOR || t === T.OPEN) tile(cx, ART.doors[look.door][t === T.OPEN ? 1 : 0], px, py, s)
      if (t === T.WATER) tile(cx, from(look === LOOKS.jungle ? ART.pool : ART.water, n + tick), px, py, s)
      if (t === T.LAVA) tile(cx, from(ART.lava, n + (tick >> 1)), px, py, s)
      if (t === T.TREE) tile(cx, from(look.tree, n), px, py, s)
      if (t === T.VAULT) tile(cx, ART.vault, px, py, s)
      if (t === T.GLASS) { cx.fillStyle = 'rgba(7,5,13,.6)'; cx.fillRect(px, py, s, s); tile(cx, ART.glass, px, py, s) }
      if (t === T.BLOCK) { const off = L.spent && G.rig(x, y).spent; if (off) cx.globalAlpha = .35; tile(cx, from(look.block || LOOKS.station.block, n), px, py, s); cx.globalAlpha = 1 }
    }
  }
  const vis = o => G.vis[o.y * L.w + o.x], known = o => L.seen[o.y * L.w + o.x]
  for (const f of L.feats) if (known(f)) feature(f, ox + f.x * s, oy + f.y * s, s, now)
  // burning ground, and the squares a boss has marked, with the moves left before they are hit
  if (L.fire) for (const i in L.fire) if (L.fire[i] > G.S.time && G.vis[i]) tile(cx, from(ART.fire, (i % 7) + Math.floor(now / 140)), ox + (i % L.w) * s, oy + Math.floor(i / L.w) * s, s)
  if (L.tele && L.tele.length) for (const [i, t] of G.warned()) {
    if (!L.seen[i]) continue
    const px = ox + (i % L.w) * s, py = oy + Math.floor(i / L.w) * s, beat = calm ? .5 : .5 + Math.sin(now / (t.left <= 1 ? 90 : 220)) * .5
    cx.fillStyle = `rgba(255,${t.left <= 1 ? 60 : 150},40,${.2 + beat * .22})`; cx.fillRect(px + 1, py + 1, s - 2, s - 2)
    cx.strokeStyle = t.left <= 1 ? '#ff5a3a' : '#ffb35a'; cx.lineWidth = 2; cx.strokeRect(px + 2, py + 2, s - 4, s - 4)
    label(String(t.left), px + s / 2, py + s * .66, '#fff', s * .46)
  }
  for (const it of L.items) if (known(it)) tile(cx, it.gear ? GEAR[it.gear].t : ITEM[it.k].t, ox + it.x * s + s * .1, oy + it.y * s + s * .1, s * .8)
  // what is in the air, thicker where there is more of it
  for (const k in L.air || {}) for (const i in L.air[k]) {
    const x = i % L.w, y = Math.floor(i / L.w)
    if (!G.vis[i] || x < x0 || x > x1 || y < y0 || y > y1) continue
    cx.globalAlpha = Math.min(k === 'fuel' ? .55 : .6, .12 + L.air[k][i] * .07)
    const w = calm ? 0 : Math.sin(now / 700 + x * 1.7 + y * 2.3) * s * .06
    tile(cx, ART.air[k], ox + x * s + w - s * .1, oy + y * s - w - s * .1, s * 1.2)
  }
  cx.globalAlpha = 1
  // creatures slide between cells
  const drawAt = (id, o) => { let q = pos.get(id); if (!q || cheb(q, o) > 3) pos.set(id, q = { x: o.x, y: o.y }); q.x += (o.x - q.x) * Math.min(1, ease * 1.6); q.y += (o.y - q.y) * Math.min(1, ease * 1.6); return q }
  for (const m of L.mons) {
    const scan = L.scan > G.S.time || G.senses(m)
    if (!vis(m) && !scan) { pos.delete(m.id); continue }
    const q = drawAt(m.id, m), def = G.def(m)
    let px = ox + q.x * s, py = oy + q.y * s
    const l = fx.find(f => f.k === 'lunge' && f.id === m.id && now - f.t < 150)
    if (l) { const k = Math.sin((now - l.t) / 150 * Math.PI) * .4; px += (l.x - m.x) * s * k; py += (l.y - m.y) * s * k }
    cx.globalAlpha = vis(m) ? 1 : .55
    cx.strokeStyle = m.disp === 'h' ? '#ff6a4d' : m.disp === 'f' ? '#a5e29a' : '#f2cf4a'
    cx.lineWidth = m.id === target ? 3 : 1.5
    cx.beginPath(); cx.ellipse(px + s / 2, py + s * .9, s * .4, s * .12, 0, 0, 7); cx.stroke()
    const big = def.boss || def.huge ? 1.35 : def.elite ? 1.2 : 1
    tile(cx, def.t, px - s * (big - 1) / 2, py - s * (big - 1), s * big)
    if (m.stun) { cx.fillStyle = 'rgba(127,216,255,.35)'; cx.fillRect(px + s * .1, py + s * .1, s * .8, s * .8) }
    if (m.hp < m.mhp) { cx.fillStyle = '#1a0d12'; cx.fillRect(px + s * .12, py + s - 4, s * .76, 4); cx.fillStyle = m.disp === 'h' ? '#ff6a4d' : '#a5e29a'; cx.fillRect(px + s * .12, py + s - 4, s * .76 * m.hp / m.mhp, 4) }
    if (m.disp === 'h' && !m.aware && !m.stun) label(m.asleep ? 'z' : '?', px + s * .84, py + s * .3, m.asleep ? '#cdd8ff' : '#ffe9a8', s * .34)
    cx.globalAlpha = 1
  }
  const me = drawAt('me', G.p)
  cx.globalAlpha = G.p.cloak > 0 ? .5 : 1
  if (G.p.hp > 0) doll(cx, ox + me.x * s, oy + me.y * s, s, G.S.cls, G.p.w, G.p.s, G.p.g)
  cx.globalAlpha = 1
  // what you remember but cannot see
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * L.w + x; if (L.seen[i] && !G.vis[i] && L.g[i] !== T.VOID) { cx.fillStyle = 'rgba(9,6,16,.62)'; cx.fillRect(ox + x * s, oy + y * s, s, s) } }
  const lx = ox + (me.x + .5) * s, ly = oy + (me.y + .5) * s, glow = cx.createRadialGradient(lx, ly, s, lx, ly, s * (SIGHT + 2)), [r, g, b] = look.light
  glow.addColorStop(0, `rgba(${r},${g},${b},.10)`); glow.addColorStop(.6, 'rgba(0,0,0,0)'); glow.addColorStop(1, 'rgba(6,3,12,.42)')
  cx.fillStyle = glow; cx.fillRect(0, 0, W, H)
  if (L.lure && L.seen[L.lure.y * L.w + L.lure.x]) {
    const qx = ox + L.lure.x * s, qy = oy + L.lure.y * s
    tile(cx, ITEM.lure.t, qx, qy, s)
    cx.strokeStyle = '#ffd34a'; cx.lineWidth = 2
    for (const o of [0, .5]) { const k = calm ? .5 : (now / 900 + o) % 1; cx.globalAlpha = 1 - k; cx.beginPath(); cx.arc(qx + s / 2, qy + s / 2, s * (.4 + k * 1.6), 0, 7); cx.stroke() }
    cx.globalAlpha = 1
  }
  if (hover && (throwing || L.seen[hover.y * L.w + hover.x])) { cx.strokeStyle = throwing ? (G.canLob(hover.x, hover.y, throwing) ? '#9fe3d0' : '#ff6a4d') : '#fff9'; cx.lineWidth = 1.5; cx.strokeRect(ox + hover.x * s + 1, oy + hover.y * s + 1, s - 2, s - 2) }
  effects(ox, oy, s, now)
  if (rewindGlow && now - rewindGlow < 700) { const k = 1 - (now - rewindGlow) / 700; cx.fillStyle = `rgba(159,227,208,${k * .45})`; for (let i = 0; i < H; i += 7) cx.fillRect((Math.random() - .5) * 40 * k, i, W, 3) }
  if (flash) { const k = 1 - (now - flash.t) / 480; if (k <= 0) flash = null; else { cx.globalAlpha = k * .4; cx.fillStyle = flash.c; cx.fillRect(0, 0, W, H); cx.globalAlpha = 1 } }
  if (!dlg.open || fx.length) raf = requestAnimationFrame(frame)
}
function label(t, x, y, c, px) { cx.font = `700 ${Math.round(px)}px Petch, sans-serif`; cx.textAlign = 'center'; cx.lineWidth = 3; cx.strokeStyle = '#0d0b14'; cx.strokeText(t, x, y); cx.fillStyle = c; cx.fillText(t, x, y) }

function feature(f, x, y, s, now) {
  const halo = (c, r) => { const g = cx.createRadialGradient(x + s / 2, y + s / 2, 0, x + s / 2, y + s / 2, s * r); g.addColorStop(0, c); g.addColorStop(1, 'transparent'); cx.globalAlpha = .55 + Math.sin(now / 420) * .2; cx.fillStyle = g; cx.fillRect(x - s * r, y - s * r, s * (1 + 2 * r), s * (1 + 2 * r)); cx.globalAlpha = 1 }
  if (f.k === 'start') return tile(cx, ART.start, x, y, s)
  if (f.k === 'back') { if (G.L.taken) { halo('#5aa8ff', 1.6); return tile(cx, ART.rift, x, y, s) } return tile(cx, G.era() ? ART.portal : ART.back, x, y, s) }
  if (f.k === 'next') { if (G.era()) { halo('#b48cff', 1.2); return tile(cx, ART.portal, x, y, s) } return tile(cx, ART.next, x, y, s) }
  if (f.k === 'node') { if (!f.done) halo('#ffe39a', 1.1); return tile(cx, ART.node, x, y, s) }
  if (f.k === 'shop') { halo('#ffd34a', .9); return tile(cx, ART.shop, x, y, s) }
  if (f.k === 'term') { const on = f.bad < 2; if (on) halo('#6cc8f4', .9); return tile(cx, on ? ART.term : ART.termOff, x, y, s) }
  if (f.k === 'tank') return tile(cx, f.open ? ART.tank.open : ART.tank[f.gas], x, y, s)
  if (f.k === 'leak') { halo('#9dff5a', 1.9); return tile(cx, ART.leak, x, y, s) }
  if (f.k === 'seep') return tile(cx, ART.seep, x, y, s)
  if (f.k === 'grave') { const live = !f.done && G.boss; if (live && G.warned().has(f.y * G.L.w + f.x)) halo('#ffe066', 1.2); cx.globalAlpha = live ? 1 : .4; tile(cx, 'dngn/vaults/necropolis_gravestone_0', x, y, s); cx.globalAlpha = 1; return }
  if (f.k === 'part') { tile(cx, ART.dais, x, y, s); if (!G.L.taken) { halo(ERAS[G.era()].hue, 1.3); tile(cx, ERAS[G.era()].pt, x + s * .15, y - s * .12 + Math.sin(now / 500) * s * .05, s * .7) } return }
  if (f.k === 'hatch') return tile(cx, G.S.parts.length >= 3 ? ART.hatchOpen : ART.hatchShut, x, y, s)
  if (f.k === 'gate') {
    halo('#b48cff', 2.2)
    cx.save(); cx.translate(x + s / 2, y + s * .35)
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + now / 2600; cx.fillStyle = i < 10 - G.orbit() + 1 ? '#ff7d5e' : '#5b4c78'; cx.beginPath(); cx.arc(Math.cos(a) * s * .95, Math.sin(a) * s * .95, s * .07, 0, 7); cx.fill() }
    cx.restore()
    return tile(cx, ART.gate, x - s * .2, y - s * .4, s * 1.4)
  }
  if (f.k === 'shuttle') {
    const first = G.L.feats.find(q => q.k === 'shuttle')
    if (f !== first) return
    const w = s / 32
    cx.save(); cx.translate(x + s, y + s * .5); cx.scale(w, w)
    if (G.S.launch) { cx.fillStyle = `rgba(255,150,90,${.5 + Math.random() * .4})`; cx.beginPath(); cx.moveTo(-34, 14); cx.lineTo(-52 - Math.random() * 16, 18); cx.lineTo(-34, 24); cx.fill() }
    cx.lineWidth = 1.5; cx.strokeStyle = '#1b1626'
    const poly = (pts, c) => { cx.fillStyle = c; cx.beginPath(); pts.forEach(([a, b], i) => i ? cx.lineTo(a, b) : cx.moveTo(a, b)); cx.closePath(); cx.fill(); cx.stroke() }
    poly([[-34, 4], [-40, -20], [-24, -18], [-10, 4]], '#a84c3c'); poly([[-36, 4], [-22, -10], [14, -14], [36, 2], [40, 12], [30, 22], [-34, 24]], '#d9d2e4')
    poly([[-36, 14], [40, 12], [30, 22], [-34, 24]], '#8d83a8'); poly([[12, -11], [30, 1], [16, 4], [8, -2]], '#7fd8ff'); poly([[-16, 16], [8, 15], [-14, 34], [-28, 34]], '#a84c3c')
    cx.restore()
  }
}

function effects(ox, oy, s, now) {
  fx = fx.filter(f => now - f.t < 900)
  for (const f of fx) {
    const a = now - f.t, x = ox + (f.x + .5) * s, y = oy + (f.y + .5) * s
    if (a < 0) continue
    if (f.k === 'num' && a < 800) { cx.globalAlpha = Math.min(1, 2 - a / 400); label(String(f.n), x, y - s * .3 - a / 800 * s * .7, f.c, s * .42); cx.globalAlpha = 1 }
    if (f.k === 'alert' && a < 650) label('!', x, y - s * .5, f.c || '#ff6a4d', s * .7)
    if (f.k === 'shot' && a < 190) {
      const tx = ox + (f.tx + .5) * s, ty = oy + (f.ty + .5) * s, k = a / 190, k0 = Math.max(0, k - .35)
      cx.strokeStyle = f.c; cx.lineWidth = s * .1; cx.lineCap = 'round'; cx.shadowColor = f.c; cx.shadowBlur = 12
      cx.beginPath(); cx.moveTo(x + (tx - x) * k0, y + (ty - y) * k0); cx.lineTo(x + (tx - x) * k, y + (ty - y) * k); cx.stroke(); cx.shadowBlur = 0
    }
    if (f.k === 'hit' && a < 130) { cx.strokeStyle = '#fff'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(x - s * .3, y + s * .25); cx.lineTo(x - s * .3 + s * .6 * a / 130, y + s * .25 - s * .5 * a / 130); cx.stroke() }
    if (f.k === 'die' && a < 380) { cx.globalAlpha = 1 - a / 380; tile(cx, f.tile, x - s / 2, y - s / 2, s); for (let i = 0; i < 9; i++) { const q = i / 9 * 6.28; cx.fillStyle = '#ffb59c'; cx.fillRect(x + Math.cos(q) * a / 380 * s * .8, y + Math.sin(q) * a / 380 * s * .8, 4, 4) } cx.globalAlpha = 1 }
    if (f.k === 'boom' && a < 420) { const k = a / 420; cx.globalAlpha = 1 - k; cx.fillStyle = '#ffb066'; cx.beginPath(); cx.arc(x, y, s * 1.7 * Math.sqrt(k), 0, 7); cx.fill(); cx.fillStyle = '#fff3d0'; cx.beginPath(); cx.arc(x, y, s * (1 - k), 0, 7); cx.fill(); cx.globalAlpha = 1 }
    if (f.k === 'blaze' && a < 620) { cx.globalAlpha = 1 - a / 620; for (const c of f.cells) { const X = c % G.L.w, Y = Math.floor(c / G.L.w); if (G.vis[c]) tile(cx, from(ART.fire, X * 3 + Y * 5 + Math.floor(a / 90)), ox + X * s - s * .1, oy + Y * s - s * .1, s * 1.2) } cx.globalAlpha = 1 }
    if (f.k === 'blink' && a < 340) { cx.strokeStyle = '#9fe3d0'; cx.lineWidth = 3; cx.globalAlpha = 1 - a / 340; for (const [bx, by, r] of [[x, y, 1 - a / 340], [ox + (f.tx + .5) * s, oy + (f.ty + .5) * s, a / 340]]) { cx.beginPath(); cx.arc(bx, by, s * .8 * Math.max(.01, r), 0, 7); cx.stroke() } cx.globalAlpha = 1 }
  }
}

// ---- pointer
function cell(e) { const r = map.getBoundingClientRect(), W = r.width, H = r.height; return { x: Math.floor((e.clientX - r.left - W / 2) / size + cam.x + .5), y: Math.floor((e.clientY - r.top - H / 2) / size + cam.y + .5) } }
map.addEventListener('pointermove', e => { if (!G || e.pointerType === 'touch') return; hover = cell(e); tip(e) })
map.addEventListener('pointerleave', e => { if (e.pointerType === 'touch') return; hover = null; $('#tip').hidden = true })
map.addEventListener('contextmenu', e => e.preventDefault())
// A finger acts when it lifts, so that holding it still can mean "what is this?".
let press = null
const unpress = () => { if (press) clearTimeout(press.t); press = null }
map.addEventListener('pointerdown', e => {
  if (!G || dlg.open || e.button) return
  e.preventDefault(); map.focus()
  if (auto) { stop(); return }
  if (e.pointerType !== 'touch') return tap(cell(e))
  unpress()
  if (!e.isPrimary) return
  if (!$('#tip').hidden) { hover = null; $('#tip').hidden = true; draw(); return }
  const at = { clientX: e.clientX, clientY: e.clientY }, c = cell(e)
  press = { at, c, held: false, t: setTimeout(() => { if (!press || !G || dlg.open) return; press.held = true; hover = c; tip(at, true); draw(); if (navigator.vibrate) navigator.vibrate(12) }, 380) }
})
map.addEventListener('pointermove', e => { if (press && !press.held && Math.hypot(e.clientX - press.at.clientX, e.clientY - press.at.clientY) > 14) unpress() })
map.addEventListener('pointerup', e => { if (e.pointerType !== 'touch' || !press) return; const { held, c } = press; unpress(); if (!held && G && !dlg.open) tap(c) })
map.addEventListener('pointercancel', unpress)
function tap(c) {
  if (throwing) return throwAt(c)
  const p = G.p, m = G.mon(c.x, c.y), L = G.L
  if (c.x < 0 || c.y < 0 || c.x >= L.w || c.y >= L.h) return
  if (c.x === p.x && c.y === p.y) { const f = G.feat(p.x, p.y); return f && usable(f) ? enter(f) : did(G.wait()) }
  if (m && G.sees(m)) {
    if (m.disp === 'h') {
      if (cheb(m, p) <= 1) return did(G.attack(m.id))
      if (target === m.id && G.shots() > 0 && G.clear(p, m)) return did(G.fire(m.id))
      target = m.id
      hint(G.shots() > 0 ? `Targeting the ${G.def(m).n}. Tap again to shoot.` : `Targeting the ${G.def(m).n}.`)
      return refresh()
    }
    if (cheb(m, p) <= 1) return did(G.move(m.x - p.x, m.y - p.y))
  }
  if (!L.seen[c.y * L.w + c.x]) return
  if (L.g[c.y * L.w + c.x] === T.VAULT) return door()
  if (L.g[c.y * L.w + c.x] === T.BLOCK) return machine(c)
  run(() => G.p.x === c.x && G.p.y === c.y ? false : G.travelStep(c.x, c.y))
}
// Tapping a vault door walks up to it, and then hacks it.
// Tapping a machine walks up to it, and then asks what to do with it.
function machine(c) {
  if (cheb(c, G.p) <= 1) return operate()
  const spots = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => ({ x: c.x + a, y: c.y + b }))).filter(q => PASS[G.tile(q.x, q.y)] && G.L.seen[q.y * G.L.w + q.x]).sort((a, b) => Math.hypot(a.x - G.p.x, a.y - G.p.y) - Math.hypot(b.x - G.p.x, b.y - G.p.y))
  if (spots.length) run(() => cheb(c, G.p) <= 1 ? false : G.travelStep(spots[0].x, spots[0].y))
}
function operate() {
  const list = G.rigs()
  if (!list.length) return hint('There is no machine beside you.')
  show(false, el('h2', { textContent: 'Use a machine' }), el('p', { textContent: 'Each kind works once on each deck. It takes one turn.' }),
    el('div', { className: 'opts' }, ...list.map(r => { const b = opt(icon(Object.keys(RIGS).find(t => RIGS[t].k === r.k)), r.n, r.spent ? r.off : r.d, () => { dlg.close(); if (!did(G.operate(r.k))) hint(G.S.log[G.S.log.length - 1].m); map.focus() }); b.disabled = r.spent; return b })),
    el('div', { className: 'row' }, btn('Leave it', shut)))
}
function door() { const v = G.L.vault; if (G.atVault()) return lock(); run(() => G.p.x === v.ox && G.p.y === v.oy ? false : G.travelStep(v.ox, v.oy)) }
const GROUND = ['Wall', 'Open ground', 'Closed door', 'Open door', 'Water. You cannot cross it.', 'Lava. You cannot cross it.', 'Something tall. It blocks your view.', 'Window', 'An obstacle', 'Open space', 'Vault']
function tip(e, touch) {
  const t = $('#tip'), L = G.L, c = hover, i = c.y * L.w + c.x
  if (c.x < 0 || c.y < 0 || c.x >= L.w || c.y >= L.h || !L.seen[i]) { if (!touch) { t.hidden = true; return } t.replaceChildren('You have not seen this spot yet.'); return put() }
  const m = G.mon(c.x, c.y), f = G.feat(c.x, c.y), it = L.items.find(o => o.x === c.x && o.y === c.y)
  t.replaceChildren()
  const air = G.vis[i] && Object.keys(GASES).filter(k => G.gas(k, c) >= 1).map(k => el('div', { className: 'gas', textContent: `${GASES[k].n}: ${GASES[k].d}` })) || []
  if (G.S.w) {
    const w = G.warned().get(i)
    if (w) air.unshift(el('div', { className: 'gas', textContent: `${WAR.MARK[w.k].n}, in ${w.left} ${w.left === 1 ? 'move' : 'moves'}: ${WAR.MARK[w.k].d}` }))
    if (G.vis[i] && G.burning(c)) air.unshift(el('div', { className: 'gas', textContent: 'Burning ground: hurts anything that ends its turn here. It goes out in a few turns.' }))
  }
  if (c.x === G.p.x && c.y === G.p.y && touch && !f) t.append(el('b', { textContent: 'You' }), 'Tap here to wait a turn.')
  else if (m && G.sees(m)) {
    const d = G.def(m), st = G.stats(m.k, L.danger)
    const o = Math.round(100 * G.odds(G.hitMelee(), st.ev)), h = Math.round(100 * G.odds(st.acc, G.ev()))
    t.append(el('b', { className: m.disp, textContent: d.n }), el('div', { textContent: d.d }), el('em', { textContent: `${mood(m)}. ${MINDS[d.mind].n}: ${MINDS[d.mind].d} You hit it ${o}% of the time. It hits you ${h}%, for up to ${Math.round(st.dmg * 1.1)}.${d.terr && m.disp === 'n' ? ' Dislikes company within 2 tiles.' : ''}${m.boss ? ' ' + WAR.BOSS[m.k].brief : ''}` }), ...(G.lineOf(m) ? [el('em', { textContent: ` One of ${KIN[G.lineOf(m)].n.toLowerCase()}.` })] : []))
  } else if (f) {
    const text = { grave: f.done ? ['A sealed grave', 'You broke its seal. Nothing will climb out of it.'] : G.boss ? ['A grave', 'The Buried King can raise one of the shrouded dead from it. Stand on it and break the seal to close it for good.'] : ['A grave', 'Quiet now. There is nothing to do here.'],
      back: L.taken ? ['The rift', 'Takes you and the part back to Kestrel.'] : ['The way back', 'Leads where you came from.'], next: ['The way onward', 'Leaving pays full XP for everything still alive here.'], gate: ['The Chronogate', 'Six places in the past. Pick one.'], hatch: ['Docking hatch', 'Opens with three parts.'], node: ['A loose moment', f.done ? 'You have already changed this.' : 'Something here can go two ways. Either one changes the present, at a price.'], part: ['The part you came for', 'Taking it wakes the level.'], shuttle: ['The shuttle', 'Fit the parts, then stay within two tiles until it launches.'], start: ['Sealed stairs', 'Nothing down there any more.'],
      shop: ['Vending unit', `Sells supplies, special rounds and upgrades for coins, and pays a little for what you do not need. Stand on it to trade. You have ${G.coins()} coins.`],
      term: ['Terminal', f.bad >= 2 ? 'Locked out.' : 'Stand on it to hack it. Two mistakes raise the alarm.'], leak: ['Radiation leak', `Doses you within 2 tiles. Every ${TUNE.mutateAt} points mutates you, for better or worse.`],
      tank: f.open ? ['Empty tank', 'Nothing left in it.'] : [`${GASES[f.gas].n} tank`, `${GASES[f.gas].d} Stand on it to open the valve, or shoot at something beside it.`], seep: ['A seep', `${GASES[f.gas].n} leaks out of here every few turns.`] }[f.k]
    t.append(el('b', { textContent: text[0] }), text[1])
  } else if (it) t.append(el('b', { textContent: it.gear ? GEAR[it.gear].n : ITEM[it.k].n }), it.gear ? gearText(it.gear) : ITEM[it.k].d)
  else if (L.g[i] === T.VAULT) t.append(el('b', { textContent: 'Vault door' }), L.vault.bad >= 2 ? 'Its lock has jammed. Only a terminal can open it now.' : `Stand beside it to hack the lock: ${Math.round(G.vaultOdds() * 100)}% a try. Two mistakes raise the alarm.`)
  else if (L.g[i] === T.BLOCK) { const r = G.rig(c.x, c.y); t.append(el('b', { textContent: r.n }), r.spent ? r.off : `${r.d} Stand beside it to use it. Each kind works once on each deck.`) }
  else if (touch) t.append(el('b', { textContent: GROUND[L.g[i]] }))
  else if (!air.length) { t.hidden = true; return }
  t.append(...air)
  put()
  function put() {
    t.hidden = false
    const v = $('#view').getBoundingClientRect(), x = e.clientX - v.left, y = e.clientY - v.top
    // Under the pointer for a mouse, above the finger for a hand.
    const left = touch ? x - t.offsetWidth / 2 : x + 18, over = y - t.offsetHeight - 34, top = touch ? (over >= 8 ? over : y + 40) : y + 18
    t.style.left = Math.max(8, Math.min(left, v.width - t.offsetWidth - 8)) + 'px'; t.style.top = Math.max(8, Math.min(top, v.height - t.offsetHeight - 8)) + 'px'
  }
}

// Throwing at a spot: tap it, or move the cursor there and press Enter.
let throwing = null
function aimThrow(k) {
  if (!(G.p.items[k] > 0)) return
  throwing = k
  const m = aim()
  cursor = hover = m ? { x: m.x, y: m.y } : { x: G.p.x, y: G.p.y }
  aimHint(); draw()
}
// While you aim, the hint gives the odds for the tile under the cursor.
function aimHint() {
  const k = throwing, c = cursor, ok = c && !(c.x === G.p.x && c.y === G.p.y) && G.canLob(c.x, c.y, throwing), miss = ok ? Math.round(G.scatter(c.x, c.y) * 100) : 0
  hint(`Tap where to throw the ${ITEM[k].n}, or move the cursor and press Enter. ${ok ? (miss ? `Here it has a ${miss}% chance to land a tile off.` : 'This close it lands where you aim.') : 'The farther the throw, the more likely it lands a tile off.'} Tap yourself or press Escape to keep it.`)
}
function throwAt(c) {
  if (c.x === G.p.x && c.y === G.p.y) { throwing = null; uninspect(); return hint('You put it away.') }
  if (!G.canLob(c.x, c.y, throwing)) return hint('You cannot throw it there. Pick open ground you can see, within 8 tiles.')
  const k = throwing
  throwing = null; uninspect(); $('#hint').hidden = true; did(G.lob(k, c.x, c.y))
}

// Looking around with the keyboard: x, then the movement keys.
let cursor = null
function inspect(x, y) {
  const L = G.L
  if (x < 0 || y < 0 || x >= L.w || y >= L.h || cheb({ x, y }, G.p) > 12) return
  cursor = hover = { x, y }
  const r = map.getBoundingClientRect()
  tip({ clientX: r.left + r.width / 2 + (x - cam.x) * size, clientY: r.top + r.height / 2 + (y - cam.y) * size }, true); draw()
}
function uninspect() { cursor = hover = null; $('#tip').hidden = true; draw() }

// ---- keys
const MOVES = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], Home: [-1, -1], PageUp: [1, -1], End: [-1, 1], PageDown: [1, 1], k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0], y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1] }
const PAD = { Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1] }
// The letters are the ones Dungeon Crawl Stone Soup uses for the same thing.
const KEYS = {
  o: 'explore', Tab: 'fight', v: 'fight', f: 'fire', p: 'fire', a: 'powers', z: 'rewind', q: 'q', r: 'r', V: 'V',
  5: 'rest', '.': 'wait', s: 'wait', E: 'rig', '>': 'go', G: 'go', Enter: 'go', '<': 'back', i: 'pack', e: 'equip', w: 'equip', W: 'equip',
  A: 'you', m: 'you', '@': 'you', '%': 'you', x: 'look', X: 'map', '\\': 'codex', C: 'close', _: 'log', S: 'quit', '?': 'help',
}
addEventListener('keydown', e => {
  if (!G || dlg.open || e.metaKey || e.altKey) return
  if (document.activeElement.closest && document.activeElement.closest('#side, #acts') && (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab')) return
  const mv = PAD[e.code] || MOVES[e.key]
  if (e.ctrlKey) {   // ctrl and a direction attacks that way, whoever is there
    if (e.key === 'p') { e.preventDefault(); return act('log') }
    if (mv && e.key.length > 1) { e.preventDefault(); stop(); const m = G.mon(G.p.x + mv[0], G.p.y + mv[1]); return m && G.sees(m) ? did(G.attack(m.id)) : hint('Nobody there to attack.') }
    return
  }
  if (cursor) {
    e.preventDefault()
    if (throwing) {
      if (mv) { const c = { x: cursor.x + mv[0], y: cursor.y + mv[1] }; if (cheb(c, G.p) <= SIGHT) cursor = hover = c; aimHint(); return draw() }
      if (e.key === 'Enter' || e.key === '.') return throwAt(cursor)
      if (e.key === 'Escape') { throwing = null; uninspect(); hint('You put it away.') }
      return
    }
    if (mv) return inspect(cursor.x + mv[0], cursor.y + mv[1])
    const c = cursor; uninspect()
    if (e.key === 'Enter' || e.key === '.') { const s = G.L.seen[c.y * G.L.w + c.x]; if (s) run(() => G.p.x === c.x && G.p.y === c.y ? false : G.travelStep(c.x, c.y)) }
    return
  }
  if (e.code === 'Numpad5') { e.preventDefault(); return act('rest') }
  if (mv && G.tile(G.p.x + mv[0], G.p.y + mv[1]) === T.VAULT && (!mv[0] || !mv[1])) { e.preventDefault(); stop(); return lock() }
  if (mv) { e.preventDefault(); stop(); return e.shiftKey && e.key.length > 1 ? run(() => G.move(mv[0], mv[1])) : did(G.move(mv[0], mv[1])) }
  const big = { H: 'h', J: 'j', K: 'k', L: 'l', Y: 'y', U: 'u', B: 'b', N: 'n' }[e.key]
  if (big) { e.preventDefault(); const [a, b] = MOVES[big]; return run(() => G.move(a, b)) }
  if (e.key === 'Tab' && e.shiftKey) { e.preventDefault(); return act('fire') }
  if (KEYS[e.key]) { e.preventDefault(); return act(KEYS[e.key]) }
  if (e.key === 'Escape') { stop(); target = 0; refresh() }
})

// ---- dialogs
function show(must, ...kids) {
  stop(); explain()
  $('#dlg-b').replaceChildren(...kids)
  dlg.oncancel = e => { if (must) e.preventDefault() }
  if (!dlg.open) dlg.showModal()
  dlg.scrollTop = 0
  // Swapping one screen for another removes the button that had focus, and the keys go nowhere.
  // Put focus on the screen's own action if it has one (Equip, Take), or on its first choice.
  if (!dlg.contains(document.activeElement) || document.activeElement === dlg) { const b = dlg.querySelector('.row button.go[data-key]:not([disabled])') || dlg.querySelector('button:not([disabled])'); if (b) b.focus({ preventScroll: true }) }
}
function shut() { dlg.close(); if (G) { map.focus(); refresh() } }
dlg.addEventListener('close', () => { explain(); if (G) draw() })
// Arrow keys walk through the choices on any menu, and Enter takes the one that is lit.
function step(e, list) {
  const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
  if (!d || !list.length || e.target.matches('input, textarea, pre')) return null
  e.preventDefault(); e.stopPropagation()
  const i = list.indexOf(document.activeElement), b = list[i < 0 ? (d > 0 ? 0 : list.length - 1) : (i + d + list.length) % list.length]
  b.focus(); b.scrollIntoView({ block: 'nearest' })
  return b
}
addEventListener('keydown', e => {
  if (G || dlg.open || $('#title').hidden || e.ctrlKey || e.metaKey || e.altKey) return
  const b = step(e, [...document.querySelectorAll('#title button')].filter(q => q.offsetParent))
  if (b && b.matches('[role=radio]')) b.click()
  if (e.key === 'Enter' && (!e.target.closest || !e.target.closest('button:not([role=radio]), a'))) { e.preventDefault(); $('#start').click() }
})
dlg.addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input, textarea')) return; if (step(e, [...dlg.querySelectorAll('button:not([disabled])')])) return; const b = [...dlg.querySelectorAll('[data-key]:not([disabled])')].find(q => q.dataset.key === e.key) || dlg.querySelectorAll('.opts button:not([disabled])')[+e.key - 1]; if (b) { e.preventDefault(); e.stopPropagation(); b.click() } })   // or the game hears the same key once the menu is gone
const opt = (ic, b, t, fn, more) => el('button', { onclick: fn }, ic, el('b', { textContent: b }), ...(more ? [more] : []), el('span', { textContent: t }))
const btn = (t, fn, c) => el('button', { textContent: t, onclick: fn, className: c || '' })

function gearText(k) {
  const g = GEAR[k], cur = G.p[g.slot]
  if (g.slot === 's') return `Armor ${g.ac}, evasion ${g.ev >= 0 ? '+' : ''}${g.ev}, stealth ×${g.st}${g.sealed ? ', sealed against bad air' : ''}. You wear ${GEAR[cur].n}: armor ${GEAR[cur].ac}.`
  const extra = (g.stab ? ' Deadly against anything unaware.' : '') + (g.stun ? ' Can stun.' : '')
  return `Damage ${g.dmg}, accuracy ${g.acc >= 0 ? '+' : ''}${g.acc}.${extra} You have ${GEAR[cur].n}: damage ${GEAR[cur].dmg}.`
}
// The same, for an item you may already be wearing.
function gearTip(k) {
  const g = GEAR[k]
  const extra = [g.stab && 'Deadly against anything unaware.', g.stun && 'Can stun.', g.sealed && 'Sealed against bad air.', g.slot === 'g' && 'Each shot uses one power cell.'].filter(Boolean).join(' ')
  const own = g.slot === 's' ? `Armor ${g.ac}, evasion ${signed(g.ev)}, stealth ×${g.st}.` : `Damage ${g.dmg}, accuracy ${signed(g.acc)}.`
  return `${own} ${extra}${worn(k) ? ' You have it on.' : ''}`.replace(/  +/g, ' ').trim()
}
function gift() {
  const q = G.S.prompt
  show(true, el('h2', { textContent: `The ${q.who} offers you one thing` }), el('p', { textContent: 'Take your pick.' }), el('div', { className: 'opts' }, ...q.opts.map((o, i) => opt(icon(o.gear ? GEAR[o.gear].t : ITEM[o.k].t), o.gear ? GEAR[o.gear].n : `${o.n > 1 ? o.n + ' × ' : ''}${ITEM[o.k].n}`, o.gear ? gearText(o.gear) : ITEM[o.k].d, () => { G.choose(i); dlg.close(); did(true); map.focus() }))))
}
function route() {
  const q = G.S.prompt, pick = i => () => { G.choose(i); dlg.close(); did(true); map.focus() }
  show(true, el('h2', { textContent: `${G.routeText(q.opts[0]).place}: choose a door` }), el('p', { textContent: 'Each door leads to a different level, and you only see one of them. What is behind it is shown, and so is anything unusual about the level.' }),
    el('div', { className: 'opts big' }, ...q.opts.map((o, i) => {
      const t = G.routeText(o), b = opt(null, t.n, t.d, pick(i))
      b.append(t.cond ? el('span', { className: 'cond' }, el('strong', { textContent: t.cond.n + '. ' }), el('i', { className: 'f', textContent: t.cond.up + ' ' }), el('i', { className: 'h', textContent: t.cond.down })) : el('span', { className: 'cond', textContent: 'No special conditions.' }))
      return b
    })))
}
function trophy() {
  const q = G.S.prompt, d = WAR.BOSS[q.boss].def
  show(true, el('h2', { textContent: 'The warrant is served' }), el('p', { textContent: `Take one thing from ${the(d)}. It stays with you for the rest of this run.` }),
    el('div', { className: 'opts' }, ...q.opts.map((k, i) => opt(icon(d.t), WAR.TROPHY[k].n, WAR.TROPHY[k].d, () => { G.choose(i); dlg.close(); did(true); map.focus() }))))
}
function perk() {
  show(true, el('h2', { textContent: `Level ${G.p.xl}` }), el('p', { textContent: 'Choose what you have learned.' }), el('div', { className: 'opts' }, ...G.perkChoices().map(k => opt(null, PERKS[k].n, PERKS[k].d, () => { G.takePerk(k); dlg.close(); did(true); map.focus() }))))
}
function scene(k) {   // a small view of the place, made of its own tiles
  const e = ERAS[k], look = LOOKS[e.look], c = el('canvas', { width: 160, height: 96 }), g = c.getContext('2d'), s = 32
  for (let y = 0; y < 3; y++) for (let x = 0; x < 5; x++) tile(g, from(y ? look.floor : look.wall, noise(x + k.length, y)), x * s, y * s, s)
  const extra = { caves: ART.water, lava: ART.lava, jungle: ART.pool }[e.style]
  if (extra) for (const [x, y] of [[4, 2], [3, 2], [4, 1]]) tile(g, from(extra, x + y), x * s, y * s, s)
  tile(g, look.tree[0], 0, 40, s); tile(g, MON[e.spawn.n[0][0]].t, 100, 34, 40); tile(g, MON[e.spawn.h[0][0]].t, 48, 48, 44)
  return c
}
function gate() {
  const S = G.S, list = Object.entries(ERAS)
  show(false, el('h2', { textContent: 'When do you want to go?' }),
    el('p', { textContent: `Any three parts will fly the shuttle. You have ${S.parts.length}${S.parts.length ? ': ' + S.parts.map(k => ERAS[k].part.toLowerCase()).join(', ') : ''}. Every part you bring back makes the next past more dangerous, and time passes here while you are gone. Each past has its own conditions this run. The difficulty shown is a rough guess for you as you are now.` }),
    el('div', { className: 'opts eras' }, ...list.map(([k, e]) => {
      const done = S.parts.includes(k)
      const b = opt(scene(k), e.n, done ? `You have the ${e.part}. This door is closed.` : `${e.d} Holds the ${e.part}.${S.visited.includes(k) ? ' You have been here.' : ''}`, () => { dlg.close(); did(G.interact(k)); map.focus() }, el('em', { textContent: e.when }))
      const c = CONDITIONS[G.condition(k)], built = S.levels[k + ':1'], v = G.risk(k), lv = v < 1.5 ? 0 : v < 2.2 ? 1 : v < 3 ? 2 : 3
      if (!done) b.querySelector('em').append(el('i', { className: 'risk r' + lv, textContent: ['Easier', 'Moderate', 'Hard', 'Brutal'][lv] }))
      if (!done && (!built || built.cond)) b.append(el('span', { className: 'cond' }, el('strong', { textContent: G.condName(k) + '. ' }), el('i', { className: 'f', textContent: c.up + ' ' }), el('i', { className: 'h', textContent: c.down })))
      if (!done && !built) for (const f of Object.keys(KIN)) { const v = G.regard(f, k); if (v) b.append(el('span', { className: 'cond' }, el('strong', { textContent: KIN[f].n + ' remember you. ' }), el('i', { className: v > 0 ? 'f' : 'h', textContent: v > 0 ? 'You will be welcome.' : 'You will not be welcome.' }))) }
      // A past you have finished says so in words, not only by being dimmed.
      if (done) { b.querySelector('em').append(el('i', { className: 'mark', textContent: '✓ Complete' })); b.classList.add('done') }
      b.disabled = done
      return b
    })), el('div', { className: 'row' }, btn('Not yet', shut)))
}
// Set out the way DCSS does it: grouped, one letter per item, and a letter opens that item.
const SLOTS = { w: ['Hand weapons', 'in hand'], g: ['Guns', 'at your side'], s: ['Suits', 'being worn'] }
const worn = k => G.p[GEAR[k].slot] === k
const byLetter = (a, b) => { const o = k => { const c = G.letter(k); return c >= 'a' ? c.charCodeAt(0) : c.charCodeAt(0) + 100 }; return o(a) - o(b) }
const owned = slot => [...(G.p[slot] === 'none' ? [] : [G.p[slot]]), ...G.p.pack.filter(k => GEAR[k].slot === slot)].sort(byLetter)
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n)
const gain = (k, q) => { const c = GEAR[G.p[GEAR[k].slot]]; return Math.round(((GEAR[k][q] || 0) - (c[q] || 0)) * 100) / 100 }
function item(letter, ic, name, note, tone, fn) {
  const b = el('button', { onclick: fn }, el('kbd', { textContent: letter }), ic, el('span', { textContent: name }), el('small', { textContent: note, className: tone }))
  b.dataset.key = letter
  return b
}
const tipped = (b, name, text) => { b.dataset.name = name; b.dataset.tip = text; return b }
function gearRow(k, fn) {
  const pairs = GEAR[k].slot === 's' ? [['ac', 'armor'], ['ev', 'evasion']] : [['dmg', 'damage'], ['acc', 'accuracy']], v = gain(k, pairs[0][0])
  const diff = pairs.filter(([q]) => gain(k, q)).map(([q, w]) => `${signed(gain(k, q))} ${w}`).join(', ')
  return tipped(item(G.letter(k), icon(GEAR[k].t), GEAR[k].n, worn(k) ? SLOTS[GEAR[k].slot][1] : diff || 'same numbers', worn(k) ? 'worn' : v > 0 ? 'f' : v < 0 ? 'h' : '', fn), GEAR[k].n, gearTip(k))
}
// A saved change reads 'pale:2:0', plus ':old' if it predates the prices.
function changed(id) { const [e, d, i, old] = id.split(':'), c = MOMENTS[e][d - 1].picks[i]; return old ? { ...c, down: '' } : c }
function moment() {
  const q = G.moment()
  show(false, el('h2', { textContent: q.t }), el('p', { textContent: `${q.d} Change it and the present changes too, for better and for worse. You can only do this once.` }),
    el('div', { className: 'opts bends' }, ...q.picks.map((c, i) => el('button', { onclick: () => { dlg.close(); did(G.interact(i)); map.focus() } }, el('b', { textContent: c.n }), el('span', { className: 'f', textContent: c.up }), el('span', { className: 'h', textContent: c.down }), ...(c.kin ? [el('span', { textContent: `${KIN[c.kin[0]].n} will remember it ${c.kin[1] > 0 ? 'kindly' : 'as a wrong'}.` })] : [])))),
    el('div', { className: 'row' }, btn('Leave it as it was', shut)))
}
const odds = v => el('em', { textContent: `${Math.round(v * 100)}%` })
function terminal() {
  const f = G.feat(G.p.x, G.p.y), jobs = G.jobs()
  if (!jobs.length) return hint('This terminal has nothing more to give you.')
  show(false, el('h2', { textContent: 'Hack the terminal' }), el('p', { textContent: `Each try takes 3 turns, and being hit spoils it. ${f.bad ? 'You have made one mistake. Another raises the alarm and locks you out.' : 'The first mistake is a warning. The second raises the alarm and locks you out.'}` }),
    el('div', { className: 'opts jobs' }, ...jobs.map(j => el('button', { onclick: () => { dlg.close(); hacked(() => G.hack(j.k)) } }, el('b', { textContent: j.n }), odds(j.odds), el('span', { textContent: j.d })))),
    el('div', { className: 'row' }, btn('Leave it', shut)))
}
function lock() {
  const v = G.atVault()
  if (!v) return
  if (v.bad >= 2) return hint('The lock has jammed. Only a terminal can open it now.')
  show(false, el('h2', { textContent: 'Vault door' }), el('p', { textContent: `Three items are locked inside. Each try takes 3 turns, and being hit spoils it. ${v.bad ? 'You have made one mistake. Another jams the lock and raises the alarm.' : 'The first mistake is a warning. The second jams the lock and raises the alarm.'}` }),
    el('div', { className: 'opts jobs' }, el('button', { onclick: () => { dlg.close(); hacked(() => G.crack()) } }, el('b', { textContent: 'Hack the lock' }), odds(G.vaultOdds()), el('span', { textContent: 'Your class, your level and the danger here set the odds.' }))),
    el('div', { className: 'row' }, btn('Leave it', shut)))
}
function hacked(go) { sound('beep'); did(go()); hint(G.S.log[G.S.log.length - 1].m); map.focus() }
function pack() {
  const p = G.p, S = G.S
  const items = Object.keys(ITEM).filter(k => p.items[k] > 0).sort(byLetter)
  show(false, el('h2', { textContent: 'Inventory' }), el('p', { textContent: `${CLASSES[S.cls].n}, level ${p.xl}. Hover over an item, or press and hold it, to see what it does. Pick it to see more.` }),
    ...Object.entries(SLOTS).flatMap(([slot, [t]]) => [el('h3', { textContent: t }), el('div', { className: 'inv' }, ...owned(slot).map(k => gearRow(k, () => look(k))))]),
    el('h3', { textContent: 'Supplies' }), items.length ? el('div', { className: 'inv' }, ...items.map(k => tipped(item(G.letter(k), icon(ITEM[k].t), `${p.items[k]} × ${ITEM[k].n}`, ITEM[k].key ? `${USES[ITEM[k].key][1]} (${ITEM[k].key})` : k === 'coin' ? 'money' : k === G.round() && p.g !== 'none' ? 'ammunition, loaded' : 'ammunition', '', () => look(k)), ITEM[k].n, ITEM[k].d))) : el('p', { textContent: 'Nothing left.' }),
    el('h3', { textContent: 'You' }), ...aboutYou(),
    el('div', { className: 'row' }, btn('Close', shut, 'go')))
}
// One item, with its numbers beside what you have on.
function look(k) {
  const g = GEAR[k], p = G.p, d = g || ITEM[k], kids = [el('div', { className: 'face' }, icon(d.t), el('div', {}, el('h2', { textContent: `${G.letter(k)} - ${d.n}` }), el('p', { textContent: g ? `${SLOTS[g.slot][0].slice(0, -1)}${worn(k) ? ', ' + SLOTS[g.slot][1] : ''}.` : `You have ${p.items[k]}.` })))], row = []
  if (g) {
    const cur = GEAR[p[g.slot]], stats = g.slot === 's' ? [['Armor', 'ac'], ['Evasion', 'ev'], ['Stealth', 'st']] : [['Damage', 'dmg'], ['Accuracy', 'acc']]
    const show1 = (o, q) => q === 'st' ? '×' + o.st : q === 'dmg' || q === 'ac' ? o[q] : signed(o[q])
    kids.push(el('table', { className: 'cmp' }, el('tr', {}, ...['', 'This', ...(worn(k) ? [] : [`${cur.n}`, 'Change'])].map(t => el('th', { textContent: t }))),
      ...stats.map(([n, q]) => { const v = gain(k, q); return el('tr', {}, el('td', { textContent: n }), el('td', { textContent: show1(g, q) }), ...(worn(k) ? [] : [el('td', { textContent: show1(cur, q) }), el('td', { textContent: v ? signed(v) : 'same', className: v > 0 ? 'f' : v < 0 ? 'h' : '' })])) })))
    const extra = [g.stab && `Hits ${g.stab}× as hard against anything unaware.`, g.stun && `${Math.round(g.stun * 100)}% chance to stun on a hit.`, g.slot === 'g' && 'Each shot uses one power cell.', g.sealed && 'Sealed: bad air cannot hurt you, and radiation is a quarter weaker.', g.slot === 's' && !worn(k) && 'Changing suits takes two turns.'].filter(Boolean)
    if (extra.length) kids.push(el('p', { className: 'foot', textContent: extra.join(' ') }))
    if (!worn(k)) {
      const b = btn('Equip (e)', () => wear(k), 'go'); b.dataset.key = 'e'; row.push(b)
      const sv = btn(`Salvage for ${TUNE.salvage} power cells (s)`, () => { dlg.close(); did(G.salvage(k)); map.focus() }); sv.dataset.key = 's'; row.push(sv)
      kids.push(el('p', { className: 'foot', textContent: `Gear you will not use can be salvaged for ${TUNE.salvage} power cells. It takes a turn and cannot be undone.` }))
    }
  } else {
    kids.push(el('p', { className: 'foot', textContent: d.d }))
    if ((d.ammo || k === 'cells') && p.g !== 'none') {
      if (G.round() === k) kids.push(el('p', { textContent: 'Loaded. Your gun fires these until they run out.' }))
      else { const b = btn('Load (l)', () => { G.load(k); did(true); pack() }, 'go'); b.dataset.key = 'l'; row.push(b); kids.push(el('p', { textContent: `Your gun is loaded with ${ITEM[G.round()].n}. Loading takes no time.` })) }
    }
    if (d.key) { const b = btn(`${USES[d.key][1][0].toUpperCase()}${USES[d.key][1].slice(1)} (${d.key})`, () => { dlg.close(); map.focus(); act('item', k) }, 'go'); b.dataset.key = d.key; row.push(b); if (d.place) kids.push(el('p', { textContent: 'You choose the spot next.' })); if (d.target) kids.push(el('p', { textContent: 'It goes to the creature you have targeted, or the nearest one that fits.' })) }
  }
  show(false, ...kids, el('div', { className: 'row' }, ...row, btn('Back', pack)))
  dlg.oncancel = e => { e.preventDefault(); pack() }
}
function wear(k) { dlg.close(); did(G.equip(k)); map.focus() }
// q, r and V, each with the things DCSS would file under that letter.
const USES = { q: ['Take what?', 'take'], r: ['Run which device?', 'run'], V: ['Use which gadget?', 'use'] }
const USE_NONE = { q: 'You have nothing to take.', r: 'You have no device to run.', V: 'You have no gadgets.' }
function useMenu(key) {
  const list = Object.keys(ITEM).filter(k => ITEM[k].key === key && G.p.items[k] > 0).sort(byLetter)
  if (!list.length) return hint(USE_NONE[key])
  show(false, el('h2', { textContent: USES[key][0] }), el('div', { className: 'inv' }, ...list.map(k => item(G.letter(k), icon(ITEM[k].t), `${G.p.items[k]} × ${ITEM[k].n}`, ITEM[k].d, 'long', () => { dlg.close(); map.focus(); act('item', k) }))), el('div', { className: 'row' }, btn('Cancel', shut)))
}
// A vending unit. One press buys or sells one thing, and nothing here takes a turn.
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const coinsText = n => `${n} ${n === 1 ? 'coin' : 'coins'}`
function shop(said) {
  const f = G.shop()
  if (!f) return
  const p = G.p, have = G.coins(), keep = said !== undefined, top = keep ? dlg.scrollTop : 0, lit = keep && document.activeElement && document.activeElement.dataset.id
  let n = 0
  const row = (id, ic, name, note, tone, tipName, tipText, go) => {
    const b = tipped(item(LETTERS[n++] || '', ic, name, note, tone, () => { const ok = go(); did(ok); shop(G.S.log[G.S.log.length - 1].m) }), tipName, tipText)
    b.dataset.id = id
    return b
  }
  const upIcon = k => icon(k === 'edge' ? GEAR[p.w].t : k === 'weave' ? GEAR[p.s].t : GEAR[p.g === 'none' ? 'pistol' : p.g].t)
  const buys = f.stock.map((o, i) => [o, i]).filter(([o]) => o.n > 0).map(([o, i]) => {
    const c = G.cost(o), g = o.gear && GEAR[o.gear], lot = SHOP.lot[o.k] || 1, own = g && G.has(o.gear)
    return g ? row('b' + o.gear, icon(g.t), g.n, own ? 'you have one' : coinsText(c), own ? '' : c <= have ? 'f' : 'h', g.n, gearText(o.gear), () => G.buy(i))
      : row('b' + o.k, icon(ITEM[o.k].t), `${lot > 1 ? lot + ' × ' : ''}${ITEM[o.k].n}`, coinsText(c), c <= have ? 'f' : 'h', ITEM[o.k].n, `${ITEM[o.k].d}${lot > 1 ? ` Sold by the box of ${lot}.` : ''} The unit has ${o.n} left.${o.k === 'chrono' ? '' : ` You have ${p.items[o.k] || 0}.`}`, () => G.buy(i))
  })
  const ups = Object.entries(UPGRADES).map(([k, u]) => {
    const lv = G.up(k), full = lv >= u.max, c = G.upCost(k)
    return row('u' + k, upIcon(k), `${u.n}, ${lv} of ${u.max}`, full ? 'fitted in full' : coinsText(c), full ? '' : c <= have ? 'f' : 'h', u.n, `${u.d} Each level adds as much again and costs more than the last. It stays with you whatever you carry.`, () => G.upgrade(k))
  })
  const sells = [...[...new Set(p.pack)].sort(byLetter).map(k => row('s' + k, icon(GEAR[k].t), GEAR[k].n, '+' + coinsText(G.worth(k)), 'f', GEAR[k].n, `${gearTip(k)} Spare gear. Salvaging it instead gives ${TUNE.salvage} power cells.`, () => G.sell(k))),
    ...Object.keys(ITEM).filter(k => p.items[k] > 0 && G.worth(k) > 0).sort(byLetter).map(k => row('s' + k, icon(ITEM[k].t), `${ITEM[k].n} (you have ${p.items[k]})`, '+' + coinsText(G.worth(k)), 'f', ITEM[k].n, `${ITEM[k].d} Sells one at a time.`, () => G.sell(k)))]
  show(false, el('h2', { textContent: 'Vending unit' }), el('p', {}, 'You have ', el('b', { textContent: coinsText(have) }), '. One press buys or sells one. Trading takes no time. Hover over a line, or press and hold it, to see what it does.'),
    ...(said ? [el('p', { className: 'said', textContent: said })] : []),
    el('h3', { textContent: 'Buy' }), buys.length ? el('div', { className: 'inv' }, ...buys) : el('p', { textContent: f.gen === G.S.parts.length && G.S.at === 'hub' ? 'Sold out. It restocks when you bring back a part.' : 'Sold out.' }),
    el('h3', { textContent: 'Upgrades' }), el('div', { className: 'inv' }, ...ups),
    el('h3', { textContent: 'Sell' }), sells.length ? el('div', { className: 'inv' }, ...sells) : el('p', { textContent: 'You have nothing it will take. It pays for spare gear and supplies, never for what you have on.' }),
    el('div', { className: 'row' }, btn('Close', shut, 'go')))
  if (keep) { dlg.scrollTop = top; const b = lit && dlg.querySelector(`[data-id="${lit}"]`); if (b) b.focus({ preventScroll: true }) }
}
function powers() {
  const { ab, air } = G.cls, S = G.S, list = [[ab.n, `${ab.c} energy. ${ab.d}`, 'ability', G.p.en < ab.c], [air.n, `${air.c} energy. ${air.d}`, 'air', G.p.en < air.c], [`Rewind (${S.rewinds})`, `Take back your last ${TUNE.rewindTurns} turns.`, 'rewind', !S.rewinds]]
  show(false, el('h2', { textContent: 'Use which ability?' }), el('div', { className: 'inv' }, ...list.map(([n, d, a, off], i) => { const b = item('abcdef'[i], el('span'), n, d, 'long', () => { dlg.close(); map.focus(); act(a) }); b.classList.add('power'); b.disabled = off; return b })), el('div', { className: 'row' }, btn('Cancel', shut)))
}
function chart() {
  const L = G.L, k = Math.max(4, Math.min(16, Math.floor(Math.min((Math.min(innerWidth, 780) - 90) / L.w, (innerHeight - 230) / L.h)))), c = el('canvas', { className: 'chart' })
  plot(c, k)
  c.onclick = e => { const r = c.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * L.w), y = Math.floor((e.clientY - r.top) / r.height * L.h); if (!L.seen[y * L.w + x]) return; dlg.close(); map.focus(); run(() => G.p.x === x && G.p.y === y ? false : G.travelStep(x, y)) }
  show(false, el('h2', { textContent: L.n }), el('p', { textContent: `${L.sub}. Pick a place you have seen to walk there.` }), ...(L.cond ? [el('p', { textContent: `${G.condName(G.era(), L.cond)}. ${CONDITIONS[L.cond].up} ${CONDITIONS[L.cond].down}` })] : []), c, el('div', { className: 'row' }, btn('Close', shut, 'go')))
}
function history_() { show(false, el('h2', { textContent: 'Messages' }), el('ul', { className: 'lines' }, ...G.S.log.map(l => el('li', { textContent: l.m }))), el('div', { className: 'row' }, btn('Close', shut, 'go'))); dlg.scrollTop = dlg.scrollHeight }
// Where a line stands on you in each place you have not reached yet, by what you have done so far.
function kinNews(f) {
  const ahead = AGES.filter(e => KIN[f].heir[e] && !G.S.levels[e === 'dock' ? e : e + ':1'])
  const name = e => e === 'dock' ? 'the docking ring' : ERAS[e].n, list = v => ahead.filter(e => G.regard(f, e) === v).map(name).join(', ')
  const good = list(1), bad = list(-1)
  if (!good && !bad) return [el('span', { textContent: 'You are nobody to them yet.' })]
  return [...(good ? [el('span', { className: 'f', textContent: `Will welcome you at: ${good}.` })] : []), ...(bad ? [el('span', { className: 'h', textContent: `Will turn on you at: ${bad}.` })] : [])]
}
function aboutYou() {
  const p = G.p, S = G.S, perks = Object.entries(p.perks), past = S.changes.map(changed), muts = Object.entries(p.mut)
  return [el('ul', {}, el('li', { textContent: `${G.cls.ab.n}: ${G.cls.ab.d}` }), el('li', { textContent: `${G.cls.air.n}: ${G.cls.air.d}` }), el('li', { textContent: `Rewinds × ${S.rewinds}. Each takes back your last ${TUNE.rewindTurns} turns.` }), ...perks.map(([k, n]) => el('li', { textContent: `${PERKS[k].n}${n > 1 ? ' ×' + n : ''}: ${PERKS[k].d}` }))),
    ...(S.w ? [el('h3', { textContent: 'Trophies' }), S.w.tro.length ? el('ul', { className: 'bent' }, ...S.w.tro.map(k => el('li', {}, el('b', { textContent: WAR.TROPHY[k].n }), el('span', { className: 'f', textContent: WAR.TROPHY[k].d })))) : el('p', { textContent: 'None yet. Each warrant you serve lets you keep one of three.' })] : []),
    ...(S.w ? [] : [el('h3', { textContent: 'Coins and upgrades' }), el('p', { textContent: `You have ${coinsText(G.coins())}. Vending units, on Deck 3 and once in each past, sell supplies, special rounds and the upgrades below, and pay a little for what you do not need.${Object.keys(p.up || {}).length ? '' : ' Nothing fitted yet.'}` }),
      ...(Object.keys(p.up || {}).length ? [el('ul', { className: 'bent' }, ...Object.entries(p.up).filter(([k]) => UPGRADES[k]).map(([k, n]) => el('li', {}, el('b', { textContent: UPGRADES[k].n + (n > 1 ? ' ×' + n : '') }), el('span', { className: 'f', textContent: UPGRADES[k].d }))))] : [])]),
    el('h3', { textContent: 'Mutations' }), el('p', { textContent: `Radiation ${Math.floor(p.rad)} of ${TUNE.mutateAt}. Leaks, the Chronogate and rewinding all add to it. At ${TUNE.mutateAt} it changes you once and starts again.${muts.length ? '' : ' Nothing has changed yet.'}` }),
    ...(muts.length ? [el('ul', { className: 'bent' }, ...muts.map(([k, n]) => el('li', {}, el('b', { textContent: MUTATIONS[k].n + (n > 1 ? ' ×' + n : '') }), el('span', { className: MUTATIONS[k].up ? 'f' : 'h', textContent: MUTATIONS[k].d }))))] : []),
    el('h3', { textContent: 'Who remembers you' }), el('p', { textContent: 'What you do to these three lines in one past, their descendants know in every later one. Talking and feeding count for a little, killing and changed moments for a lot.' }),
    el('ul', { className: 'bent' }, ...Object.entries(KIN).map(([f, K]) => { return el('li', {}, el('b', { textContent: K.n }), el('span', { textContent: K.d }), ...kinNews(f)) })),
    ...(past.length ? [el('h3', { textContent: 'What you changed' }), el('ul', { className: 'bent' }, ...past.map(c => el('li', {}, el('b', { textContent: c.n }), el('span', { className: 'f', textContent: c.up }), ...(c.down ? [el('span', { className: 'h', textContent: c.down })] : []))))] : [])]
}
function you() { show(false, el('h2', { textContent: `${G.cls.n}, level ${G.p.xl}` }), ...aboutYou(), el('div', { className: 'row' }, btn('Close', shut, 'go'))) }
function equipMenu() {
  const spare = G.p.pack.length
  show(false, el('h2', { textContent: 'Equip which item?' }), el('p', { textContent: spare ? 'Press its letter. The change is against what you have on now.' : 'You have no spare gear yet.' }),
    ...Object.entries(SLOTS).flatMap(([slot, [t]]) => { const q = owned(slot); return q.some(k => !worn(k)) ? [el('h3', { textContent: t }), el('div', { className: 'inv' }, ...q.map(k => { const b = gearRow(k, () => wear(k)); b.disabled = worn(k); return b }))] : [] }),
    el('div', { className: 'row' }, btn('Cancel', shut, spare ? '' : 'go')))
}
function help() {
  const keys = [['Move', 'arrows, numpad, hjklyubn'], ['Run', 'shift and a direction'], ['Heal up, then explore', 'o'], ['Go onward, use', '> or G'], ['Go back', '<'], ['Attack nearest', 'Tab or v'], ['Shoot nearest', 'f or p'], ['Attack that way', 'ctrl and an arrow'], ['Abilities', 'a'], ['Rewind', 'z'], ['Take a stim, cloak or iodine', 'q'], ['Run a device', 'r'], ['Use a gadget', 'V'], ['Rest', '5'], ['Skip a turn', 's or .'], ['Use the machine beside you', 'E'], ['Inventory', 'i'], ['Equip', 'e, w or W'], ['About you', 'A or @'], ['Close a door', 'C'], ['Look around', 'x'], ['Map', 'X'], ['Codex', '\\'], ['Messages', '_ or ctrl p'], ['Save and quit', 'S'], ['This list', '?']]
  const W = WAR && WAR.WT, warrant = !WAR ? [] : [el('h3', { textContent: 'Warrant, the boss mode' }), el('ul', {}, ...[
    'Three acts. Each is two short levels and then the one the warrant names. Serve all three warrants to win. Which boss comes first changes with the seed.',
    `There is no orbit clock. Staying on a level raises the alert instead: ${W.grace} quiet turns, then a step every ${W.alertTurns}. Each step brings a patrol in behind you, puts more hostiles on every level after and more guards beside the next boss. Serving a warrant takes two steps off.`,
    'A boss marks the squares it is about to hit, with a count on them. Each move you make takes one off the count. Be off them before it runs out. Hover over a marked square, or press and hold it, to see what is coming.',
    'Freezing or stunning a boss cancels whatever it has marked. Every boss changes its ways at two thirds and at one third of its health, shown as notches on its bar.',
    'Between levels you choose a door. Each shows what is behind it: an armory, a medic, a vault or a hot zone, and any condition on that level.',
    `A served warrant gives back ${Math.round(W.mend * 100)}% of your health and lets you keep one of that boss’s three trophies for the rest of the run.`,
    `Everyone is issued a pistol and ${W.cells} power cells. Nothing carries over between runs.`,
    'Everything else works as it does in the escape game: rings, XP for getting past things, terminals, gas, rewinds and the rest.',
  ].map(t => el('li', { textContent: t })))]
  show(false, el('h2', { textContent: 'How to play' }), ...(G && G.S.w ? warrant : []), ...(G && G.S.w ? [el('h3', { textContent: 'The escape game' })] : []),
    el('ul', {}, ...[
      'Reach the Chronogate on Deck 3. Go into the past and bring back any three parts. Then open the docking hatch, reach the shuttle and stay beside it until it launches.',
      'Each past is two levels deep. When you take the part, the way you came in becomes a rift home. Run for it.',
      'Not everything wants to fight. Red rings are hostile, yellow rings are neutral, green rings are friendly. Walk into a friend to talk. Some neutrals lose patience if you crowd them.',
      'You earn XP for every creature on a level, whether you beat it or get past it. Whatever is left pays out when you leave the level by the way onward. Killing friends pays nothing.',
      'z means asleep, ? means it has not seen you. Striking first against either does extra damage.',
      'Glowing hourglasses are moments you can change. Every past has two, and each can go two ways. Whatever you choose, Kestrel gains something and pays for it.',
      'Terminals can map the deck, open a vault, stand down machines or flood a room with gas. Vault doors can be hacked from beside them too. The odds are shown first, and a second mistake raises the alarm.',
      'The big machines on Kestrel work. Dynamos recharge you, coolant lines freeze your enemies, life support heals you, and storm conduits strike what hunts you. Each kind works once on each deck.',
      'Kestrel burns up after 10 orbits. Resting spends them. A full heal from near death costs almost half an orbit, and you heal just as fast on the move. Explore asks before a long rest.',
      'Energy comes back as you see new ground. Waiting barely restores it, though oxygen and dynamos help.',
      'Opening a door takes a turn. You step through on the next one, so anything beside you gets a swing first.',
      'Gas spreads, and closed doors hold it in. Fuel gas burns when a shot crosses it. CO2 chokes whatever breathes. Oxygen heals you and feeds a fire. Sealed suits keep bad air out.',
      'Radiation comes from leaks, the Chronogate and rewinding. Enough of it mutates you, and half of all mutations help. Iodine clears it and undoes one mutation at random. A rare gene serum undoes only the bad ones.',
      'Each run gives every past its own condition, with a gain and a risk. The Chronogate shows them before you choose.',
      'Three lines run through history: the makers, the old herd and the settlers. Help or harm them in one past and their descendants greet you by it in every later one. Your page (A) shows where you stand.',
      `Spare gear can be salvaged: open it in your inventory and press s. Each piece gives ${TUNE.salvage} power cells, takes a turn, and is gone for good.`,
      `Coins lie about on most levels. A vending unit on Deck 3, and one somewhere in each past, sells supplies, special rounds and upgrades for your guns, blade and suit. It also pays for spare gear and supplies, at ${Math.round(SHOP.back * 100)}% of its own price. Trading takes no time, and the Deck 3 unit restocks whenever you bring back a part.`,
      'Special rounds load themselves when you get them. To change what is loaded, open the rounds in your inventory and press l.',
      'A noisemaker pulls hostile creatures to wherever you throw it. Land it by something territorial and let them sort it out.',
      'Hover over anything to inspect it, buttons included. On a touch screen, press and hold.',
      'Sound effects are on and music is off to begin with. Settings has a switch and a volume for each.',
      'Rewind takes back your last 8 turns, even your death, but an echo of you will come looking.',
    ].map(t => el('li', { textContent: t }))), ...(G && G.S.w ? [] : warrant),
    el('h3', { textContent: 'Keys' }), el('p', { textContent: 'These match Dungeon Crawl Stone Soup. The buttons under the map do the same things.' }), el('div', { className: 'keys' }, ...keys.map(([a, b]) => el('div', {}, el('span', { textContent: a }), el('kbd', { textContent: b })))),
    el('div', { className: 'row' }, btn('Close', shut, 'go')))
}
function over() {
  if (!G || !G.S.over || G.S.over.shown) return
  const S = G.S, o = S.over
  o.shown = 1
  const undo = o.k === 'dead' && G.canRewind()
  const sum = el('div', { className: 'sum' }, ...[['Level', G.p.xl], S.w ? ['Warrants', S.parts.length + ' of 3'] : ['Parts', S.parts.length + ' of 3'], S.w ? ['Turns', Math.floor(S.time)] : ['Orbits left', Math.max(0, (S.limit - S.time) / TUNE.orbitTurns).toFixed(1)], ['Beaten', S.stats.kills], ['Slipped past', S.stats.bypassed], ['Left in peace', S.stats.spared]].map(([a, b]) => el('div', {}, el('b', { textContent: b }), a)))
  const final = () => {
    const key = S.w ? 'record-w' : 'record', r = store.get(key, { runs: 0, wins: 0 }), h = entry()
    r.runs++; if (o.k === 'won') r.wins++
    store.set(key, r); store.del('save')
    if (sharing()) store.set('unsent', [h.rid, ...store.get('unsent', [])].slice(0, 5))
    // Older runs keep their result but drop their report, so the list stays small.
    store.set('history', [h, ...store.get('history', [])].slice(0, 300).map((q, i) => { if (i >= LOGS && q.log) { const { log, ...keep } = q; q = keep } if (i < REPORTS) return q; const { rep, last, kit, log, ...rest } = q; return rest }))
    send()
    report(h, true)
  }
  if (undo) {
    show(true, el('h2', { textContent: 'You died' }), el('p', { textContent: `Killed by ${o.by}. You have ${S.rewinds} rewind${S.rewinds > 1 ? 's' : ''} left. Take back your last ${TUNE.rewindTurns} turns? An echo of you will come looking.` }), sum,
      el('div', { className: 'row' }, btn(`Rewind (${S.rewinds})`, () => { dlg.close(); did(G.rewind()); map.focus() }, 'go'), btn('Let it end', final), btn('Inventory and character', () => sheet({ cls: S.cls, xl: G.p.xl, kit: kit() }, () => { o.shown = 0; over() }))))
    return
  }
  final()
}

// ---- run reports
const REPORTS = 40, LOGS = 8   // full reports for the last 40 runs, and the whole message history for the last 8
const BUILD = '2026-12-29.2'  // goes into every run log, so a log says which rules it was played under

// The run as plain text, the way a DCSS morgue file tells it: to read later, or to hand to someone else.
function morgue(h) {
  const r = h.rep || {}, q = h.kit, c = CLASSES[h.cls], out = [], n = r.n || {}
  const add = (...l) => out.push(...l), head = t => add('', `== ${t} ==`)
  const tally = o => Object.entries(o || {}).sort((a, b) => b[1] - a[1]), total = o => Object.values(o || {}).reduce((a, b) => a + b, 0)
  const names = o => tally(o).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'
  const pad = (t, w) => (t + ' '.repeat(w)).slice(0, Math.max(w, String(t).length))
  add(`The Tenth Orbit, run log (build ${h.build || 'before logs carried one'})`, 'https://dxedge.net/tenth-orbit/', `Ended ${new Date(h.d).toLocaleString('en-US')}`, '')
  add(`${c.n}, level ${h.xl}. ${{ won: isW(h) ? 'Served all three warrants.' : 'Escaped Kestrel.', dead: `Died: killed by ${h.by} at ${h.n}.`, burn: `Burned up with Kestrel, at ${h.n}.` }[h.k]}`)
  if (isW(h)) add(`Mode: Warrant, seed ${h.seed}`, `Turn ${h.time}.`, `Warrants served: ${h.parts.length} of 3${h.parts.length ? ' (' + h.parts.map(quarry).join(', ') + ')' : ''}`, `Trophies: ${(q && q.tro || []).map(k => WAR.TROPHY[k] ? WAR.TROPHY[k].n : k).join(', ') || 'none'}`)
  else add(`Timeline: ${line(h)}${h.mode !== 'fixed' ? `, seed ${h.seed}` : ''}`, `Turn ${h.time} of ${h.limit}, ${orbits(Math.max(0, h.limit - h.time))} orbits left.`, `Parts: ${h.parts.length} of 3${h.parts.length ? ' (' + h.parts.map(e => ERAS[e].part).join(', ') + ')' : ''}`)
  if (q) {
    head('Character')
    add(`Health ${q.hp}/${q.mhp}  Energy ${q.en}/${q.men}  Radiation ${q.rad}/${TUNE.mutateAt}  Rewinds unused ${q.rewinds}`)
    if (q.fin) add(Object.entries(q.fin).map(([k, v]) => `${k} ${v}`).join('  '))
    const gear = k => `${GEAR[k].n} (${GEAR[k].slot === 's' ? `armor ${GEAR[k].ac}, evasion ${signed(GEAR[k].ev)}, stealth x${GEAR[k].st}` : `damage ${GEAR[k].dmg}, accuracy ${signed(GEAR[k].acc)}`})`
    for (const k of q.on) if (k !== 'none') add(`${pad(cap(SLOTS[GEAR[k].slot][1]) + ':', 14)}${gear(k)}`)
    add(`Spare gear:   ${q.pack.filter(k => GEAR[k]).map(gear).join('; ') || 'none'}`)
    add(`Supplies:     ${Object.entries(q.items).filter(([k, v]) => ITEM[k] && v > 0).map(([k, v]) => `${v} ${ITEM[k].n}`).join(', ') || 'none'}`)
    add(`Learned:      ${Object.entries(q.perks).filter(([k]) => PERKS[k]).map(([k, v]) => PERKS[k].n + (v > 1 ? ' x' + v : '')).join(', ') || 'nothing'}`)
    if (Object.keys(q.up || {}).length) add(`Upgrades:     ${Object.entries(q.up).filter(([k]) => UPGRADES[k]).map(([k, v]) => UPGRADES[k].n + (v > 1 ? ' x' + v : '')).join(', ')}`)
    add(`Mutations:    ${Object.entries(q.mut).filter(([k]) => MUTATIONS[k]).map(([k, v]) => `${MUTATIONS[k].n}${v > 1 ? ' x' + v : ''} (${MUTATIONS[k].d})`).join('; ') || 'none'}`)
    if (q.changes.length) { head('What you changed in the past'); for (const x of q.changes.map(changed)) add(`${x.n}. Gain: ${x.up}${x.down ? ' Price: ' + x.down : ''}`) }
    const deeds = Object.entries(q.deeds || {}).filter(([f]) => KIN[f])
    if (deeds.length) { head('Who remembers you'); for (const [f, o] of deeds) add(`${KIN[f].n}: ${Object.entries(o).map(([e, v]) => `${signed(v)} in ${ERAS[e] ? ERAS[e].n : e}`).join(', ')}`) }
  }
  head('Creatures')
  add(`Killed ${h.kills}${n.killed ? ': ' + names(n.killed) : ''}`, `Slipped past ${h.bypassed}${n.passed ? ': ' + names(n.passed) : ''}`, `Left in peace ${h.spared}${n.spared ? ': ' + names(n.spared) : ''}`)
  if (h.talked) add(`Friends you dealt with: ${h.talked}`)
  if (n.used) { head('What you used'); add(names(n.used)) }
  if (n.coins) { head('Coins'); add(`Found ${n.coins.found || 0}, from sales ${n.coins['from sales'] || 0}, spent ${n.coins.spent || 0}`) }
  if (h.rep) {
    const hurt = tally(r.hurt).filter(x => x[1] >= 1), turn = turning(h), w = r.why || {}
    if (hurt.length) { head(`Where your health went (${Math.round(total(r.hurt))} lost in all)`); for (const [k, v] of hurt) add(`${pad(Math.round(v), 5)} ${cap(k)}`) }
    head(isW(h) ? 'Where your turns went' : 'Where your orbits went'); for (const [k, v] of tally(r.place)) add(`${pad(isW(h) ? Math.round(v) : orbits(v), 5)} ${k}`)
    add(`Standing still: ${isW(h) ? '' : orbits(r.idle) + ' orbits ('}${Math.round(r.idle)} turns${isW(h) ? '' : ')'}. Healing before exploring ${Math.round(w.heal || 0)}, resting ${Math.round(w.rest || 0)}, waiting for bad air ${Math.round(w.air || 0)}, skipped turns ${Math.round(r.idle - (w.heal || 0) - (w.rest || 0) - (w.air || 0))}.`)
    if (r.path) { head('Route'); for (const s of r.path) add(`${pad('turn ' + s.t, 10)} ${s.n}`) }
    if (r.marks.length) { head('Key moments'); for (const m of r.marks) add(`${pad('turn ' + m.t, 10)} ${m.m}`) }
    if (turn) { head('Turning point'); add(turn) }
  }
  const log = h.log || (h.last || []).map(m => ['', m])
  head(h.log ? `Message history (last ${log.length})` : 'Last moments'); for (const [t, m] of log) add(t === '' ? m : `${pad('[' + t + ']', 7)} ${m}`)
  return out.join('\n') + '\n'
}
function saveLog(h) {
  const a = el('a', { href: URL.createObjectURL(new Blob([morgue(h)], { type: 'text/plain' })), download: `tenth-orbit-${new Date(h.d).toISOString().slice(0, 16).replace(/[T:]/g, '-')}-${CLASSES[h.cls].n.toLowerCase()}-${h.k === 'won' ? 'escaped' : h.k === 'burn' ? 'burned' : 'died'}.txt` })
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
const cap = t => t[0].toUpperCase() + t.slice(1)
const quarry = e => { const b = WAR && Object.values(WAR.BOSS).find(b => b.era === e); return b ? b.def.n : e }
const SERVED = n => n === 0 ? 'No warrants served' : `${n} of 3 warrants served`
const PARTS = n => n === 0 ? 'No parts' : n === 1 ? '1 part' : `${n} parts`
const outcome = h => isW(h) ? (h.k === 'won' ? 'All three warrants served' : SERVED(h.parts.length)) : h.k === 'won' ? 'Escaped' : PARTS(h.parts.length)
const rank = (a, b) => (b.k === 'won') - (a.k === 'won') || b.parts.length - a.parts.length || b.xl - a.xl
const line = h => isW(h) ? 'Warrant' : h.daily ? `Daily, ${day(h.daily + 'T12:00')}` : h.mode === 'fixed' ? 'Fixed' : 'Shifting'
const day = d => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const orbits = t => (t / TUNE.orbitTurns).toFixed(1)
function entry() {   // everything a report needs, so that it can be read again later
  const S = G.S, o = S.over
  return { d: Date.now(), rid: [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''), cls: S.cls, mode: S.mode, seed: S.seed, daily: S.daily || null, k: o.k, by: o.by, n: G.L.n, xl: G.p.xl, parts: S.parts, time: Math.floor(S.time), limit: S.limit, ...S.stats, rep: S.rep, last: S.log.slice(-6).map(l => l.m), kit: kit(), log: S.log.map(l => [l.t, l.m]), build: BUILD }   // kit.tro: trophies, in the boss mode
}
// What you were carrying and what you had become, kept with the report.
function kit() { const p = G.p; return { fin: { Armor: G.ac(), Evade: G.ev(), Stealth: +G.stealth().toFixed(2), Melee: Math.round(G.meleeDmg()), Gun: p.g === 'none' ? 0 : Math.round(G.gunDmg()) }, deeds: G.S.deeds || {}, on: [p.w, p.g, p.s], pack: [...p.pack], items: { ...p.items }, perks: { ...p.perks }, mut: { ...p.mut }, up: { ...(p.up || {}) }, hp: Math.max(0, Math.ceil(p.hp)), mhp: p.mhp, en: Math.floor(p.en), men: p.men, rad: Math.floor(p.rad), rewinds: G.S.rewinds, changes: [...G.S.changes], ...(G.S.w ? { tro: [...G.S.w.tro] } : {}) } }
function sheet(h, back) {
  const q = h.kit, c = CLASSES[h.cls], many = (o, T) => Object.entries(o).filter(([k]) => T[k])
  const gear = (k, note) => item('', icon(GEAR[k].t), GEAR[k].n, `${note}. ${GEAR[k].slot === 's' ? `Armor ${GEAR[k].ac}, evasion ${signed(GEAR[k].ev)}, stealth ×${GEAR[k].st}` : `Damage ${GEAR[k].dmg}, accuracy ${signed(GEAR[k].acc)}`}.`, 'long')
  const items = many(q.items, ITEM).filter(([, n]) => n > 0), perks = many(q.perks, PERKS), muts = many(q.mut, MUTATIONS), past = q.changes.map(changed)
  const list = rows => { const d = el('div', { className: 'inv still' }, ...rows); for (const b of d.children) b.disabled = true; return d }
  show(false, el('h2', { textContent: `${c.n}, level ${h.xl}` }), el('p', { textContent: `Health ${q.hp} of ${q.mhp}, energy ${q.en} of ${q.men}, radiation ${q.rad} of ${TUNE.mutateAt}, ${q.rewinds} ${q.rewinds === 1 ? 'rewind' : 'rewinds'} unused.` }),
    el('h3', { textContent: 'In use at the end' }), list(q.on.filter(k => k !== 'none').map(k => gear(k, SLOTS[GEAR[k].slot][1][0].toUpperCase() + SLOTS[GEAR[k].slot][1].slice(1)))),
    ...(q.pack.length ? [el('h3', { textContent: 'Spare gear you never put on' }), list(q.pack.map(k => gear(k, 'In your pack')))] : []),
    el('h3', { textContent: 'Supplies left unused' }), items.length ? list(items.map(([k, n]) => item('', icon(ITEM[k].t), `${n} × ${ITEM[k].n}`, ITEM[k].d, 'long'))) : el('p', { textContent: 'None. You used everything you had.' }),
    el('h3', { textContent: 'What you had learned' }), perks.length ? el('ul', { className: 'bent' }, ...perks.map(([k, n]) => el('li', {}, el('b', { textContent: PERKS[k].n + (n > 1 ? ' ×' + n : '') }), el('span', { textContent: PERKS[k].d })))) : el('p', { textContent: 'Nothing yet.' }),
    ...(Object.keys(q.up || {}).length ? [el('h3', { textContent: 'Upgrades fitted' }), el('ul', { className: 'bent' }, ...many(q.up, UPGRADES).map(([k, n]) => el('li', {}, el('b', { textContent: UPGRADES[k].n + (n > 1 ? ' ×' + n : '') }), el('span', { className: 'f', textContent: UPGRADES[k].d }))))] : []),
    ...(q.tro && q.tro.length ? [el('h3', { textContent: 'Trophies' }), el('ul', { className: 'bent' }, ...q.tro.filter(k => WAR.TROPHY[k]).map(k => el('li', {}, el('b', { textContent: WAR.TROPHY[k].n }), el('span', { className: 'f', textContent: WAR.TROPHY[k].d }))))] : []),
    ...(muts.length ? [el('h3', { textContent: 'Mutations' }), el('ul', { className: 'bent' }, ...muts.map(([k, n]) => el('li', {}, el('b', { textContent: MUTATIONS[k].n + (n > 1 ? ' ×' + n : '') }), el('span', { className: MUTATIONS[k].up ? 'f' : 'h', textContent: MUTATIONS[k].d }))))] : []),
    ...(past.length ? [el('h3', { textContent: 'What you changed in the past' }), el('ul', { className: 'bent' }, ...past.map(c => el('li', {}, el('b', { textContent: c.n }), el('span', { className: 'f', textContent: c.up }), ...(c.down ? [el('span', { className: 'h', textContent: c.down })] : []))))] : []),
    el('div', { className: 'row' }, btn('Back', back, 'go')))
  dlg.oncancel = e => { e.preventDefault(); back() }
}
function meters(rows, col, unit) {
  const top = Math.max(...rows.map(r => r[1]))
  return el('div', { className: 'meters' }, ...rows.map(([n, v]) => { const i = el('i'); i.style.setProperty('--w', Math.max(1, v / top * 100) + '%'); i.style.setProperty('--c', col); return el('div', {}, el('span', { textContent: n }), i, el('em', { textContent: unit(v) })) }))
}
const most = o => Object.entries(o).sort((a, b) => b[1] - a[1])
function turning(h) {
  const r = h.rep, left = t => isW(h) ? `on turn ${Math.floor(t)}` : `with ${orbits(h.limit - t)} orbits left`
  if (h.k === 'dead') {
    const since = most(r.since), all = since.reduce((a, b) => a + b[1], 0), t = h.time - r.ok.t
    if (!since.length) return null
    return `You were last in good shape at ${r.ok.n}, ${left(r.ok.t)}. In the ${t <= 1 ? 'turn' : t + ' turns'} after that you lost ${Math.round(all)} health, ${since.length > 1 ? `most of it (${Math.round(since[0][1])}) to` : 'all of it to'} ${/^(the|your) /.test(since[0][0]) ? since[0][0] : 'the ' + since[0][0]}.`
  }
  if (h.k === 'burn') { const [n, t] = most(r.place)[0]; return `The clock beat you. ${n} took the most time, ${orbits(t)} orbits, and you spent ${orbits(r.idle)} orbits resting or waiting overall.` }
  return r.low.f < 1 ? `Your closest call was at ${r.low.n}, ${left(r.low.t)}: ${r.low.by} took you down to ${Math.max(1, Math.round(r.low.f * 100))}% health.` : 'Nothing ever laid a hand on you.'
}
function report(h, fresh) {
  const r = h.rep
  const W = isW(h), span = W ? v => Math.round(v) : orbits
  const head = { won: W ? 'All three warrants served' : 'You made it out', dead: 'You died', burn: 'Kestrel burned up' }[h.k]
  const text = { won: W ? 'Three things that should not exist no longer do. Somebody else can do the paperwork.' : 'Kestrel falls without you. Three pasts are missing something, and none of them will ever know why.', dead: `Killed by ${h.by} at ${h.n}.`, burn: 'The last orbit ended with you still aboard.' }[h.k]
  const sum = [['Level', h.xl], W ? ['Warrants', h.parts.length + ' of 3'] : ['Parts', h.parts.length + ' of 3'], W ? ['Turns', h.time] : ['Orbits left', orbits(Math.max(0, h.limit - h.time))], ['Beaten', h.kills], ['Slipped past', h.bypassed], ['Left in peace', h.spared]]
  const kids = [el('h2', { textContent: head }), el('p', { textContent: text }), el('div', { className: 'sum' }, ...sum.map(([a, b]) => el('div', {}, el('b', { textContent: b }), a)))]
  if (r) {
    const turn = turning(h), hurt = most(r.hurt).filter(x => x[1] >= 1), marks = r.marks
    if (r.late) kids.push(el('p', { textContent: 'This run began before reports existed, so the details below cover only the later part.' }))
    if (turn) kids.push(el('h3', { textContent: 'Turning point' }), el('p', { textContent: turn }))
    if (hurt.length) kids.push(el('h3', { textContent: 'Where your health went' }), meters([...hurt.slice(0, 5).map(([n, v]) => [cap(n), v]), ...(hurt.length > 5 ? [['Everything else', hurt.slice(5).reduce((a, b) => a + b[1], 0)]] : [])], 'var(--hp)', v => Math.round(v)))
    kids.push(el('h3', { textContent: W ? 'Where your turns went' : 'Where your orbits went' }), meters(most(r.place).filter((q, i) => !i || q[1] >= 20).slice(0, 8), 'var(--time)', span))
    if (r.idle >= 20) { const w = r.why || {}, parts = [[w.heal, 'healing before exploring'], [w.rest, 'resting with 5'], [w.air, 'waiting for bad air to clear'], [r.idle - (w.heal || 0) - (w.rest || 0) - (w.air || 0), 'skipping turns']].filter(q => q[0] >= 20).map(([t, n]) => `${span(t)} ${n}`); kids.push(el('p', { className: 'foot', textContent: `${span(r.idle)} of those ${W ? 'turns' : 'orbits'} went on standing still${r.why && parts.length ? ': ' + parts.join(', ') : ''}.` })) }
    if (marks.length) kids.push(el('h3', { textContent: 'Key moments' }), el('ul', { className: 'lines' }, ...marks.map(m => el('li', {}, el('time', { textContent: W ? `Turn ${Math.floor(m.t)}` : `${orbits(h.limit - m.t)} orbits left` }), m.m))))
    kids.push(el('h3', { textContent: 'Last moments' }), el('ul', { className: 'lines' }, ...h.last.map(m => el('li', { textContent: m }))))
  } else kids.push(el('p', { textContent: `Full reports are kept for your last ${REPORTS} runs.` }))
  const seeded = h.mode !== 'fixed'
  if (fresh) kids.push(el('p', { className: 'foot', textContent: !sharing() ? 'This run stays on this device. Settings can send runs to the run board.' : me ? `This run goes on the run board as ${me.name}.` : 'This run goes on the run board with no name on it. An account, from the title screen, puts your name on your runs.' }))
  kids.push(el('p', { className: 'foot', textContent: seeded ? `${line(h)}. ${CLASSES[h.cls].n}. Seed ${h.seed}.` : `Fixed timeline. ${CLASSES[h.cls].n}. The next run has exactly the same levels.` }))
  const row = [fresh ? btn('New run', () => { title(); dlg.close() }, 'go') : btn('Back', runs, 'go')]
  if (h.kit) row.push(btn('Inventory and character', () => sheet(h, () => report(h, fresh))))
  if (seeded) row.push(...[
    btn('Play this map again', () => { cls = h.cls; title(); useSeed(h.seed, W ? 'warrant' : 'shifting'); dlg.close(); $('#start').focus() }),
    btn('Copy map link', async e => {
      const b = e.currentTarget, url = `${location.origin}${location.pathname}#seed=${h.seed}`
      try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied' } catch { const i = el('input', { value: url, readOnly: true }); i.setAttribute('aria-label', 'Map link'); b.replaceWith(i); i.select() }
    })].slice(0, W ? 1 : 2))
  row.push(btn('Copy run log', async e => {
    const b = e.currentTarget, text = morgue(h)
    try { await navigator.clipboard.writeText(text); b.textContent = 'Run log copied' } catch { const i = el('textarea', { value: text, readOnly: true, rows: 6, className: 'morgue' }); i.setAttribute('aria-label', 'Run log'); b.replaceWith(i); i.select() }
  }), btn('Download run log', () => saveLog(h)))
  if (fresh) row.push(btn('Past runs', () => { title(); runs() }))
  kids.push(el('div', { className: 'row' }, ...row))
  show(!!fresh, ...kids)
}
function runs() {
  const list = store.get('history', []), all = store.get('record', { runs: 0, wins: 0 }), esc = list.filter(h => !isW(h)), wr = store.get('record-w', { runs: 0, wins: 0 })
  const rate = (w, n) => n ? Math.round(w / n * 100) + '%' : '0%'
  if (!list.length) return show(false, el('h2', { textContent: 'Past runs' }), el('p', { textContent: all.runs ? `You have ${all.runs} finished run${all.runs === 1 ? '' : 's'} and ${all.wins} escape${all.wins === 1 ? '' : 's'}, from before details were kept. Your next run will be listed here.` : 'Your finished runs will be listed here.' }), el('div', { className: 'row' }, btn('Close', shut, 'go')))
  const table = (name, groups) => {
    const rows = groups.map(([n, f]) => { const q = esc.filter(f); return [n, q.length, q.filter(h => h.k === 'won').length] }).filter(q => q[1])
    return el('table', {}, el('tr', {}, ...[name, 'Runs', 'Escapes', 'Rate'].map(t => el('th', { textContent: t }))), ...rows.map(([n, a, w]) => el('tr', {}, ...[n, a, w, rate(w, a)].map(t => el('td', { textContent: t })))))
  }
  const verdict = all.runs < 10 ? 'The game aims for 10%. Your rate means more after ten runs or so.' : `The game aims for 10%, so you are ${all.wins / all.runs > .13 ? 'beating the odds' : all.wins / all.runs < .07 ? 'behind the odds so far' : 'right on the odds'}.`
  const old = all.runs - esc.length
  show(false, el('h2', { textContent: 'Past runs' }),
    el('div', { className: 'sum' }, ...[['Runs', all.runs], ['Escapes', all.wins], ['Your win rate', rate(all.wins, all.runs)]].map(([a, b]) => el('div', {}, el('b', { textContent: b }), a))),
    el('p', { textContent: verdict + (old > 0 ? ` ${old} older run${old === 1 ? ' counts' : 's count'} in these totals but ${old === 1 ? 'is' : 'are'} not listed below.` : '') }),
    table('Class', Object.entries(CLASSES).map(([k, c]) => [c.n, h => h.cls === k])), el('h3'),
    table('Timeline', [['Fixed', h => h.mode === 'fixed'], ['Shifting', h => h.mode !== 'fixed' && !h.daily], ['Daily', h => h.daily]]),
    ...(wr.runs ? [el('h3', { textContent: 'Warrant, the boss mode' }), el('p', { textContent: `${wr.runs} run${wr.runs === 1 ? '' : 's'}, all three warrants served in ${wr.wins} (${rate(wr.wins, wr.runs)}). These are counted apart from the numbers above. This mode aims for about one run in four.` })] : []),
    el('h3', { textContent: `Latest ${Math.min(list.length, REPORTS)}` }),
    el('div', { className: 'opts' }, ...list.slice(0, REPORTS).map(h => { const c = CLASSES[h.cls]; return opt(icon(g => doll(g, 0, 0, 32, h.cls, c.gear[0], c.gear[2], c.gear[1])), h.k === 'won' ? outcome(h) : h.k === 'burn' ? 'Burned up with Kestrel' : `Killed by ${h.by}`, `${day(h.d)}. ${line(h)}. Level ${h.xl}, ${(isW(h) ? SERVED : PARTS)(h.parts.length).toLowerCase()}, ${h.n}.`, () => report(h)) })),
    el('div', { className: 'row' }, btn('Close', shut, 'go')))
}

// ---- the server: finished runs are kept there, and an account puts a name on yours
// Everything that comes back is shown with textContent, so a name or a log can never become markup.
const API = '/api/tenth-orbit'
let me = null, conf = { email_required: false, anon_run_days: 180 }
async function api(path, body) {
  let res, data = null
  try { res = await fetch(API + path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tenth-orbit' }, body: JSON.stringify(body) }) } catch { throw Object.assign(new Error('Could not reach the server. Check your connection and try again.'), { status: 0 }) }
  try { data = await res.json() } catch { /* not JSON: handled below */ }
  if (!res.ok || !data || typeof data !== 'object') throw Object.assign(new Error(data && typeof data.detail === 'string' ? data.detail : res.status === 429 ? 'Too many tries. Wait a while and try again.' : 'The server did not answer properly. Try again later.'), { status: res.ok ? 0 : res.status })
  return data
}
function signed_in(u) { me = u || null; $('#account').textContent = me ? `Account: ${me.name}` : 'Account' }
function who() { api('/me').then(d => { signed_in(d.user); send() }).catch(() => send()); api('/config').then(d => { conf = d }).catch(() => {}) }
const sharing = () => store.get('share', true)
// What the server keeps for one run. No device details, nothing about you beyond the run.
const wire = h => ({ rid: h.rid, cls: h.cls, mode: isW(h) ? 'warrant' : h.daily ? 'daily' : h.mode === 'fixed' ? 'fixed' : 'shifting', k: h.k, seed: String(h.seed).slice(0, 40), by: h.k === 'dead' ? String(h.by).slice(0, 80) : null, place: String(h.n).slice(0, 80), xl: h.xl, parts: h.parts, turns: h.time, kills: h.kills, build: h.build, log: morgue(h).slice(0, 64000) })
let sending = false
async function send() {   // runs that have not reached the server yet; a run that fails to send waits for next time
  if (sending) return
  if (!sharing()) return store.del('unsent')
  sending = true
  try {
    for (const rid of store.get('unsent', [])) {
      const h = store.get('history', []).find(q => q.rid === rid)
      let keep = false
      if (h && h.rep) try { await api('/runs', wire(h)) } catch (e) { keep = !e.status || e.status === 429 || e.status >= 500; if (keep) break }
      if (!keep) store.set('unsent', store.get('unsent', []).filter(q => q !== rid))
    }
  } finally { sending = false }
}
function field(label, props, note) {
  const i = el('input', props), l = el('label', { className: 'field' }, el('span', { textContent: label }), i, note ? el('small', { textContent: note }) : null)
  l.input = i
  return l
}
function form(head, intro, fields, go, action, back, more) {
  const say = el('p', { className: 'say' }), b = el('button', { textContent: go, className: 'go', type: 'submit' })
  say.setAttribute('role', 'status')
  const f = el('form', { className: 'form', onsubmit: async e => {
    e.preventDefault()
    if (b.disabled) return
    b.disabled = true; say.textContent = 'One moment.'
    try { await action(...fields.map(q => q.input.value)) } catch (err) { say.textContent = err.message; b.disabled = false }
  } }, ...fields, say, el('div', { className: 'row' }, b, el('button', { textContent: 'Back', type: 'button', onclick: back }), ...(more ? [el('button', { textContent: more[0], type: 'button', onclick: more[1] })] : [])))
  show(false, el('h2', { textContent: head }), ...intro.map(t => el('p', { textContent: t })), f)
  dlg.oncancel = e => { e.preventDefault(); back() }
  fields[0].input.focus()
}
const F = {
  name: () => field('Username', { name: 'username', autocomplete: 'username', maxLength: 20, required: true, autocapitalize: 'off', spellcheck: false }, '3 to 20 letters, digits, - or _. Everyone can see it.'),
  pw: (label, fresh) => field(label, { type: 'password', name: fresh ? 'new-password' : 'password', autocomplete: fresh ? 'new-password' : 'current-password', minLength: fresh ? 10 : 1, maxLength: 128, required: true }, fresh ? 'At least 10 characters. Use one you use nowhere else. There is no reset by email: if you lose it, your recovery code is the way back in.' : ''),
  email: () => field(conf.email_required ? 'Email' : 'Email (optional)', { type: 'email', name: 'email', autocomplete: 'email', maxLength: 254, required: !!conf.email_required }, 'Only the person who runs this site can see it, and only to help you back in if you lose your password. It is never shown to players and never put in a run log. You can remove it at any time.'),
}
function account(note) {
  if (!me) return show(false, el('h2', { textContent: 'Account' }),
    el('p', { textContent: 'You do not need one. An account puts a name on your runs on the run board, and keeps them together on any device. A username needs a password. An email address is optional.' }),
    el('p', { textContent: sharing() ? `Without an account your finished runs are still kept on the server, with no name on them, for ${conf.anon_run_days} days. You can turn that off in Settings.` : 'Your runs are not being sent to the server. You turned that off in Settings.' }),
    ...(note ? [el('p', { className: 'say', textContent: note })] : []),
    el('div', { className: 'row' }, btn('Create an account', signup, 'go'), btn('Log in', login), btn('Close', shut)))
  show(false, el('h2', { textContent: me.name }),
    el('div', { className: 'sum' }, ...[['Runs on the server', me.runs], ['Escapes', me.wins]].map(([a, b]) => el('div', {}, el('b', { textContent: b }), a))),
    el('p', { textContent: sharing() ? 'Runs you finish while logged in are kept under your name, where anyone can read them.' : 'Your runs are not being sent to the server. You turned that off in Settings.' }),
    ...(note ? [el('p', { className: 'say', textContent: note })] : []),
    el('div', { className: 'opts big' },
      opt(null, 'Your runs', 'The runs kept under your name.', () => board(me.name)),
      opt(null, 'Change password', 'Every other device is logged out.', password),
      opt(null, me.email ? 'Change or remove email' : 'Add an email address', me.email ? 'An address is on file. It is private.' : 'Optional. It is private.', email),
      opt(null, me.recovery ? 'New recovery code' : 'Get a recovery code', me.recovery ? 'Replaces the one you have. Use this if you lost it or someone saw it.' : 'You do not have one yet. It lets you set a new password if you lose yours.', recovery),
      opt(null, 'Log out', 'On this device only.', async () => { try { await api('/logout', {}) } catch { /* the cookie may already be gone */ } signed_in(null); account('You are logged out.') }),
      opt(null, 'Delete account', 'Removes your account and every run kept under it.', remove)),
    el('div', { className: 'row' }, btn('Close', shut, 'go')))
}
function signup() {
  const f = [F.name(), F.pw('Password', true), F.email()]
  form('Create an account', ['Pick a name for the run board.'], f, 'Create account', async (name, password, mail) => { const d = await api('/signup', { name: name.trim(), password, email: mail.trim() || null }); signed_in(d.user); keep(d.recovery_code, 'Your account is ready.') }, () => account())
}
function login() {
  form('Log in', [], [F.name(), F.pw('Password')], 'Log in', async (name, password) => { const d = await api('/login', { name: name.trim(), password }); signed_in(d.user); send(); account('You are logged in.') }, () => account(), ['Forgot password', forgot])
}
// The recovery code is shown once, here, and never again. The server keeps only its hash.
function keep(code, note) {
  const say = el('p', { className: 'say' }), box = el('output', { className: 'code', textContent: code, tabIndex: 0 })
  say.setAttribute('role', 'status')
  show(true, el('h2', { textContent: 'Save your recovery code' }), el('p', { textContent: note }), box,
    el('p', { textContent: 'If you ever lose your password, this code and your username let you set a new one. It is shown only this once, and it works one time: using it gives you a new code. Write it down or keep it in a password manager. Anyone who has it can take over the account.' }), say,
    el('div', { className: 'row' }, btn('Copy code', async () => { try { await navigator.clipboard.writeText(code); say.textContent = 'Code copied.' } catch { getSelection().selectAllChildren(box); say.textContent = 'Select the code and copy it.' } }, 'go'),
      btn('Download as a file', () => { const a = el('a', { href: URL.createObjectURL(new Blob([`The Tenth Orbit, https://dxedge.net/tenth-orbit/\nUsername: ${me ? me.name : ''}\nRecovery code: ${code}\n\nThis code and the username set a new password. It works once.\n`], { type: 'text/plain' })), download: 'tenth-orbit-recovery-code.txt' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); say.textContent = 'Saved to your downloads.' }),
      btn('I have saved it', () => account())))
}
function forgot() {
  form('Forgot password', ['Type your username, the recovery code you saved when you made the account, and a new password. Without the code, the person who runs this site can reset the account for you.'],
    [F.name(), field('Recovery code', { name: 'recovery-code', autocomplete: 'off', maxLength: 40, required: true, autocapitalize: 'characters', spellcheck: false }, 'Four groups of five. Dashes and capitals do not matter.'), F.pw('New password', true)], 'Set new password',
    async (name, code, new_password) => { const d = await api('/recover', { name: name.trim(), code, new_password }); signed_in(d.user); send(); keep(d.recovery_code, 'Your password is changed, and every other device is logged out. Your old code is used up. This is your new one.') }, login)
}
function recovery() {
  form(me.recovery ? 'New recovery code' : 'Get a recovery code', [me.recovery ? 'The code you have now stops working.' : 'A recovery code lets you set a new password if you lose yours.'], [F.pw('Your password')], 'Show my new code', async password => { const d = await api('/account/recovery', { password }); me.recovery = true; keep(d.recovery_code, 'This is your recovery code.') }, () => account())
}
function password() {
  form('Change password', ['Every other device is logged out.'], [F.pw('Current password'), F.pw('New password', true)], 'Change password', async (password, new_password) => { await api('/account/password', { password, new_password }); account('Your password is changed.') }, () => account())
}
function email() {
  const f = [F.pw('Your password'), F.email()]
  if (!conf.email_required) f[1].input.required = false
  form(me.email ? 'Change or remove email' : 'Add an email address', [me.email ? 'Type a new address, or leave it empty to remove the one on file.' : 'This is optional.'], f, 'Save', async (password, mail) => { const d = await api('/account/email', { password, email: mail.trim() || null }); me.email = d.email; account(d.email ? 'Your email address is saved.' : 'Your email address is removed.') }, () => account())
}
function remove() {
  form('Delete account', [`This removes the account ${me.name} and every run kept under it, for good. Runs saved on this device stay here.`], [F.pw('Your password')], 'Delete my account', async password => { await api('/account/delete', { password }); signed_in(null); account('Your account and its runs are deleted.') }, () => account())
}
// The run board: what everyone's runs came to, newest first.
async function board(name, kind = 'escape') {
  const W = kind === 'warrant', q = W ? 'mode=warrant' : '', won = W ? 'All three served' : 'Escapes'
  const tabs = el('div', { className: 'tabs' }, ...[['escape', 'Escape'], ['warrant', 'Warrant, the boss mode']].map(([k, t]) => { const b = btn(t, () => board(name, k)); b.setAttribute('aria-pressed', k === kind); return b }))
  show(false, el('h2', { textContent: name ? `Runs by ${name}` : 'Run board' }), el('p', { textContent: 'Loading.' }), el('div', { className: 'row' }, btn('Close', shut, 'go')))
  let d, top = { players: [] }
  try { d = await api('/runs?' + q + (name ? '&name=' + encodeURIComponent(name) : '')); if (!name) top = await api('/players?' + q) } catch (e) {
    return show(false, el('h2', { textContent: 'Run board' }), el('p', { textContent: e.message }), el('div', { className: 'row' }, btn('Close', shut, 'go')))
  }
  const rate = (w, n) => n ? Math.round(w / n * 100) + '%' : '0%'
  const kids = [el('h2', { textContent: name ? `Runs by ${name}` : 'Run board' }), tabs]
  if (!name) {
    kids.push(el('div', { className: 'sum' }, ...[['Runs', d.all], [won, d.wins], ['Win rate', rate(d.wins, d.all)]].map(([a, b]) => el('div', {}, el('b', { textContent: b }), a))),
      el('p', { textContent: 'Every finished run from every player, unless they turned that off. The game runs on each player’s own device, so nothing here is verified.' }))
    if (top.players.length) kids.push(el('h3', { textContent: 'Players' }), el('table', {}, el('tr', {}, ...['Player', 'Runs', won, 'Rate', W ? 'Most warrants' : 'Most parts'].map(t => el('th', { textContent: t }))),
      ...top.players.map(p => el('tr', {}, el('td', {}, el('button', { className: 'link', textContent: p.name, onclick: () => board(p.name, kind) })), ...[p.runs, p.wins, rate(p.wins, p.runs), p.parts].map(t => el('td', { textContent: t }))))))
    kids.push(el('h3', { textContent: `Latest ${d.runs.length}` }))
  }
  if (!d.runs.length) kids.push(el('p', { textContent: name ? 'No runs yet.' : 'No runs yet. Yours could be the first.' }))
  kids.push(el('div', { className: 'opts' }, ...d.runs.map(r => {
    const c = CLASSES[r.cls] || CLASSES.marine
    return opt(icon(g => doll(g, 0, 0, 32, CLASSES[r.cls] ? r.cls : 'marine', c.gear[0], c.gear[2], c.gear[1])), `${r.name || 'Anonymous'}: ${r.k === 'won' ? (W ? 'served all three warrants' : 'escaped') : r.k === 'burn' ? 'burned up with Kestrel' : `killed by ${r.by || 'something'}`}`,
      `${day(r.at * 1000)}. ${c.n}, ${r.mode}. Level ${r.xl}, ${(W ? SERVED : PARTS)(r.parts).toLowerCase()}, ${r.place || 'somewhere'}.`, () => serverLog(r, name, kind))
  })))
  kids.push(el('div', { className: 'row' }, ...(name ? [btn('All runs', () => board(null, kind), 'go'), btn('Close', shut)] : [btn('Close', shut, 'go')])))
  show(false, ...kids)
  if (name) dlg.oncancel = e => { e.preventDefault(); board(null, kind) }
}
async function serverLog(r, name, kind) {
  const back = () => board(name, kind), pre = el('pre', { className: 'runlog', textContent: 'Loading.', tabIndex: 0 })
  show(false, el('h2', { textContent: 'Run log' }), pre, el('div', { className: 'row' }, btn('Back', back, 'go'),
    btn('Copy run log', async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(pre.textContent); b.textContent = 'Run log copied' } catch { getSelection().selectAllChildren(pre) } })))
  dlg.oncancel = e => { e.preventDefault(); back() }
  try {
    const res = await fetch(`${API}/runs/${r.id}/log`, { credentials: 'same-origin' })
    if (!res.ok || !(res.headers.get('content-type') || '').startsWith('text/plain')) throw 0
    pre.textContent = await res.text()
  } catch { pre.textContent = 'That run log could not be loaded.' }
}
$('#account').onclick = () => account()
$('#board').onclick = () => board()

// ---- the codex: what you have learned about each creature, kept between runs
const KINDS = Object.keys(MON).filter(k => k !== 'turret')
function learn() {
  const t = G.tally
  if (!Object.keys(t).length) return
  G.tally = {}
  const book = store.get('codex', {})
  for (const [k, v] of Object.entries(t)) {
    const b = book[k] = book[k] || { at: v.at }
    for (const q of ['beat', 'hurt', 'killed', 'calm']) if (v[q]) b[q] = Math.round((b[q] || 0) + v[q])
  }
  store.set('codex', book)
}
function codex() {
  const book = store.get('codex', {}), met = KINDS.filter(k => book[k])
  const group = (d, t) => { const q = met.filter(k => MON[k].disp === d); return q.length ? [el('h3', { textContent: t }), el('div', { className: 'cards' }, ...q.map(k => el('button', { onclick: () => creature(k) }, icon(MON[k].t), el('span', { textContent: cap(MON[k].n) }))))] : [] }
  show(false, el('h2', { textContent: 'Codex' }),
    el('p', { textContent: met.length ? `You have met ${met.length} of ${KINDS.length} creatures. What you learn here stays with you between runs.` : `There are ${KINDS.length} creatures to meet. Each one is added here the first time you see it, and stays between runs.` }),
    ...group('h', 'Hostile'), ...group('n', 'Neutral'), ...group('f', 'Friendly'), el('div', { className: 'row' }, btn('Close', shut, 'go')))
}
function creature(k) {
  const d = MON[k], b = store.get('codex', {})[k], calmable = !d.elite && !d.boss
  const temper = d.disp === 'h' ? 'Hostile on sight.' : d.disp === 'f' ? 'Friendly unless you attack it.' : d.terr ? 'Neutral, but it turns on you if you linger within 2 tiles.' : 'Neutral. It fights only if you attack it.'
  const calm = d.disp === 'f' ? ({ heal: 'Walk into it and it heals you.', gift: 'Walk into it and it offers you one of three things.', guide: 'Walk into it and it marks your map.', join: 'Walk into it and it joins you.' }[d.role] || 'It is already on your side.')
    : !calmable ? 'Nothing. Fight it or slip past.'
    : d.disp === 'n' ? (d.terr ? 'Keep moving and give it room.' : 'Leave it alone.') + (d.life === 'beast' ? ' A ration makes it follow you.' : '')
    : d.life === 'beast' ? 'A ration, or the Xenobiologist’s Pacify.' : d.life === 'person' ? 'The Xenobiologist’s Pacify. It will not take rations.' : 'Nothing you carry. Fight it or slip past.'
  const how = [d.rng ? `Shoots from up to ${d.rng} tiles away.` : 'Has to get next to you.', d.sp > 11 ? 'Faster than you.' : d.sp < 9 ? 'Slower than you, so you can outrun it.' : '',
    { slow: 'Its hits can slow you.', poison: 'Its hits can poison you.', burn: 'Its hits can set you alight.', drain: 'Its hits can drain your energy.' }[d.hit] || '', d.pack ? 'Often comes in a group.' : '', d.calls ? 'Calls for help.' : '', d.ac >= 5 ? 'Heavily armored.' : ''].filter(Boolean).join(' ')
  const times = n => n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times'
  const past = [b.beat && `You have beaten it ${times(b.beat)}.`, b.calm && `You have dealt with it peacefully ${times(b.calm)}.`, b.hurt && `It has cost you ${b.hurt} health.`, b.killed && `It has killed you ${times(b.killed)}.`].filter(Boolean).join(' ')
  const facts = [['Temperament', temper], ['Mind', `${MINDS[d.mind].n}. ${MINDS[d.mind].d}`], [d.disp === 'f' ? 'What it does' : 'What calms it', calm], ['How it fights', how], ['First met', b.at + '.'], ['Your history', past || 'You have only seen it so far.']]
  show(false, el('div', { className: 'face' }, icon(d.t), el('div', {}, el('h2', { textContent: cap(d.n) }), el('p', { textContent: d.d }))),
    el('dl', { className: 'facts' }, ...facts.flatMap(([a, t]) => [el('dt', { textContent: a }), el('dd', { textContent: t })])),
    el('div', { className: 'row' }, btn('All creatures', codex, 'go'), btn('Close', shut)))
  dlg.oncancel = e => { e.preventDefault(); codex() }
}

atlas.onload = () => { title(); linked(); who() }
atlas.src = 'atlas.png'
document.fonts && document.fonts.ready.then(() => { if (!G) drawPoster() })
globalThis.TO_UI = { get game() { return G }, act }
})()
