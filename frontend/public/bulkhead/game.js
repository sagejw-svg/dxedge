// Page shell for Bulkhead. The game itself (rules, level building, textures and the
// first-person view) is written in Blood and compiled to bulkhead.wasm. This file
// only passes buttons in, copies pixels out, and fills in the words around the view.
'use strict';

const W = 480, H = 300, TICK = 1000 / 30;
const ST = 1400, TEXB = 1376256, LM = 3300, OUT = 4096, HEAD = 40, MAXW = 32;
const B = { FWD: 1, BACK: 2, TL: 4, TR: 8, SL: 16, SR: 32, STRIKE: 64, FIRE: 128, USE: 256, KIT: 512, FREE: 1024 };
const KEYS = {
  ArrowUp: B.FWD, KeyW: B.FWD, ArrowDown: B.BACK, KeyS: B.BACK, ArrowLeft: B.TL, ArrowRight: B.TR,
  KeyA: B.SL, KeyD: B.SR, KeyZ: B.SL, KeyC: B.SR, KeyQ: B.STRIKE, KeyF: B.FIRE,
};
// Looking follows OpenYAMM: keys turn at 1.75 and tilt at 1.25 radians a second, a drag
// turns 0.0045 radians for each pixel. Angles are 4096 to the full turn.
const RAD = 4096 / (2 * Math.PI), YAW_RATE = 1.75 * RAD, PITCH_RATE = 1.25 * RAD, DRAG = 0.0045 * RAD;
const LOOK = { PageDown: 1, KeyR: 1, Delete: 2, KeyV: 2 };
const SPEEDS = [['slow', 0.6], ['normal', 1], ['fast', 1.6]];
const ONCE = { KeyE: B.USE, Space: B.USE, KeyH: B.KIT };
const CLASSES = [
  ['Marine', '30 health. Strikes harder.'],
  ['Engineer', '14 energy. Recharges faster.'],
  ['Scout', 'Faster and harder to notice. 2 medkits, 22 health.'],
];
const SOUNDS = { hit: 'hit', die: 'die', ouch: 'ouch', pick: 'pick', shot: 'shot', alert: 'alert', level: 'level-up', door: 'beep', dead: 'die1', win: 'level', swing: 'throw' };

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('bulkhead.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bulkhead.' + k, JSON.stringify(v)); } catch { /* no storage here */ } },
};

let ex, st, tex, lm, fb, out, image, ctx, mapCtx, view3d = null, mouse = 0;
let held = 0, once = 0, waitHeld = false, live = false, running = false;
let lookHeld = 0, dragYaw = 0, dragPitch = 0, yawAcc = 0, pitchAcc = 0, centering = false, lookDirty = false;
let speed = Math.min(2, Math.max(0, store.get('turn', 1) | 0));
let acc = 0, last = 0, ticked = false, lastHurt = -99, soundOn = store.get('sound', true);
let world = { seed: 0, repeats: 0, cls: store.get('cls', 0) };
const logLines = [];
const audio = {};

const mem32 = () => new Int32Array(ex.memory.buffer, st, ST);
const text = n => new TextDecoder().decode(new Uint8Array(ex.memory.buffer, out, n));
const say = what => text(ex.bh_text(st, ST, what, out, OUT));

function play(name) {
  const file = SOUNDS[name];
  if (!soundOn || !file) return;
  const a = audio[file] || (audio[file] = new Audio('audio/' + file + '.mp3'));
  try { a.currentTime = 0; a.play().catch(() => {}); } catch { /* sound is optional */ }
}

function takeLog(n) {
  if (!n) return;
  for (const line of text(n).split('\n')) {
    if (!line) continue;
    if (line[0] === '@') { play(line.slice(1)); continue; }
    if (line === logLines[logLines.length - 1]) continue;
    logLines.push(line);
  }
  while (logLines.length > 5) logLines.shift();
  const box = $('log');
  box.replaceChildren(...logLines.map(l => { const d = document.createElement('div'); d.textContent = l; return d; }));
}

function setStat(id, label, value) {
  const el = $(id); el.textContent = label + ' ';
  const b = document.createElement('b'); b.textContent = value; el.append(b);
}

function hud() {
  const s = mem32();
  $('deck').textContent = say(3);
  $('goal').textContent = say(0);
  $('ahead').textContent = say(2);
  $('useBtn').firstChild.textContent = say(1);
  $('hpBar').style.width = (100 * s[7] / s[8]) + '%';
  $('hpText').textContent = s[7] + '/' + s[8];
  $('enBar').style.width = (100 * s[9] / s[10]) + '%';
  $('enText').textContent = s[9] + '/' + s[10];
  setStat('lvl', say(4) + ', level', s[11]);
  setStat('kits', 'Medkits', s[16]);
  setStat('keys', 'Keycards', s[15]);
  setStat('points', 'Points', s[34] + (s[29] > 100 ? ' (x' + (s[29] / 100) + ')' : ''));
  if (s[22] !== lastHurt) {
    lastHurt = s[22];
    if (s[22] >= 0) { const h = $('hurt'); h.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => h.classList.remove('on'))); }
  }
  drawMap(s);
  if (s[18] !== 0 && running) endRun(s);
}

function drawMap(s) {
  const c = mapCtx, px = 4;
  c.clearRect(0, 0, 104, 104);
  for (let y = 0; y < s[20]; y++) for (let x = 0; x < s[19]; x++) {
    const v = s[HEAD + y * MAXW + x];
    if (v < 256) continue;
    const t = v % 16;
    // Floor, doors, the way out, things still worth using, and furniture.
    c.fillStyle = t === 0 ? '#3a4a58' : t === 2 ? '#c9a227' : t === 3 ? '#5a6a48' : t === 4 ? '#ff4a3a' : t === 5 || t === 6 ? '#4fe08a' : t === 7 || t === 10 || t === 12 || t === 14 ? '#5cc8ff' : t >= 9 ? '#25313c' : '#11161b';
    c.fillRect(x * px, y * px, px, px);
  }
  const ax = s[1] / 256 * px, ay = s[2] / 256 * px, a = s[3] / 4096 * Math.PI * 2;
  c.fillStyle = '#fff'; c.fillRect(ax - 1.5, ay - 1.5, 3, 3);
  c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax + Math.cos(a) * 6, ay + Math.sin(a) * 6); c.stroke();
}

function step() {
  const b = (held | once | mouse) & ~(B.TL | B.TR);
  const s = mem32();
  // In turn-based mode time also runs while you glide to a stop.
  if (!live && b === 0 && !waitHeld && s[36] === 0 && s[37] === 0) {
    if (lookDirty) { lookDirty = false; hud(); }
    return false;
  }
  once = 0; lookDirty = false;
  takeLog(ex.bh_tick(st, ST, b, 0, out, OUT));
  hud();
  return true;
}

// Turning and tilting the view happen every frame, outside of time, in both modes.
function look(dt) {
  const k = SPEEDS[speed][1];
  if (lookHeld || dragPitch) centering = false;
  yawAcc += dragYaw * k; pitchAcc += dragPitch * k; dragYaw = 0; dragPitch = 0;
  if (held & B.TL) yawAcc -= YAW_RATE * k * dt;
  if (held & B.TR) yawAcc += YAW_RATE * k * dt;
  if (lookHeld & 1) pitchAcc += PITCH_RATE * k * dt;
  if (lookHeld & 2) pitchAcc -= PITCH_RATE * k * dt;
  if (centering) {
    const p = mem32()[35];
    if (p === 0) centering = false;
    else pitchAcc = -Math.sign(p) * Math.max(1, Math.abs(p) * Math.min(1, dt * 8));
  }
  const yaw = Math.trunc(yawAcc), pitch = Math.trunc(pitchAcc);
  if (!yaw && !pitch) return;
  yawAcc -= yaw; pitchAcc -= pitch;
  ex.bh_look(st, ST, yaw, pitch);
  lookDirty = true;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!ex) return;
  const dt = Math.min(200, now - last); last = now;
  acc += dt;
  if (running) look(Math.min(dt, 50) / 1000);
  while (acc >= TICK) { acc -= TICK; ticked = running && step(); }
  const frac = ticked ? Math.round(1000 * acc / TICK) : 1000;
  if (view3d) {
    ex.bh_light(st, ST, lm, LM);
    view3d.draw(mem32(), new Int32Array(ex.memory.buffer, lm, LM), frac / 1000, now);
    return;
  }
  ex.bh_draw(st, ST, tex, TEXB, lm, LM, fb, W * H * 4, W, H, frac, now | 0);
  if (image.data.buffer !== ex.memory.buffer) image = new ImageData(new Uint8ClampedArray(ex.memory.buffer, fb, W * H * 4), W, H);
  ctx.putImageData(image, 0, 0);
}

function startRun(seed, repeats) {
  world.seed = seed; world.repeats = repeats;
  store.set('world', world);
  logLines.length = 0; lastHurt = -99;
  new Int32Array(ex.memory.buffer, lm, LM).fill(0);
  takeLog(ex.bh_new(st, ST, seed, world.cls, repeats, out, OUT));
  $('panel').hidden = true; running = true; held = 0; once = 0; lookHeld = 0; centering = false;
  $('world').textContent = 'World ' + seed + (repeats ? ', life ' + (repeats + 1) : '');
  hud();
}

function button(label, primary, fn, tip) {
  const b = document.createElement('button');
  b.textContent = label; b.title = tip; if (primary) b.className = 'primary';
  b.addEventListener('click', fn); return b;
}

function showPanel(title, body, buttons, note) {
  $('panelTitle').textContent = title; $('panelText').textContent = body; $('panelNote').textContent = note || '';
  const cl = $('classes'); cl.replaceChildren();
  CLASSES.forEach(([name, tip], i) => {
    const b = document.createElement('button');
    b.textContent = name; const sm = document.createElement('small'); sm.textContent = tip; b.append(sm);
    b.title = name + ': ' + tip; if (i === world.cls) b.className = 'on';
    b.addEventListener('click', () => { world.cls = i; store.set('cls', i); [...cl.children].forEach((c, j) => c.classList.toggle('on', j === i)); });
    cl.append(b);
  });
  $('panelButtons').replaceChildren(...buttons);
  $('panel').hidden = false; running = false;
  if (document.pointerLockElement) document.exitPointerLock();
}

const newSeed = () => 1 + Math.floor(Math.random() * 99999);

function endRun(s) {
  const won = s[18] === 2, next = world.repeats + 1, mult = Math.pow(1.5, next);
  const best = Math.max(store.get('best', 0), s[34]); store.set('best', best);
  showPanel(won ? 'You escaped' : 'You died',
    (won ? 'The pod is clear of the station. ' : 'You fell on Deck ' + (s[0] + 1) + '. ') + s[34] + ' points. Best so far: ' + best + '.',
    [
      button('Be reborn in this world', true, () => startRun(world.seed, next), 'Start again from Deck 1 of the same world. Every deck is exactly as it was. Pick any character.'),
      button('New world', false, () => startRun(newSeed(), 0), 'Start on a station you have never seen. Points go back to x1.'),
    ],
    'Reborn in world ' + world.seed + ', your points count x' + mult.toFixed(2).replace(/\.?0+$/, '') + '. Points do nothing but dare you to go again.');
}

function setMode(v) {
  live = v;
  $('mode').textContent = live ? 'Live' : 'Turn-based';
  $('mode').classList.toggle('live', live);
  $('modeBtn').firstChild.textContent = live ? 'Turns' : 'Live';
}

function wire() {
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey) return;
    if (KEYS[e.code]) { held |= KEYS[e.code]; e.preventDefault(); }
    else if (LOOK[e.code]) { lookHeld |= LOOK[e.code]; e.preventDefault(); }
    else if (e.code === 'End' || e.code === 'KeyG') { centering = true; e.preventDefault(); }
    else if (ONCE[e.code]) { if (!e.repeat) once |= ONCE[e.code]; e.preventDefault(); }
    else if (e.code === 'KeyX' || e.code === 'Period') { waitHeld = true; e.preventDefault(); }
    else if (e.code === 'Enter' && running) { setMode(!live); e.preventDefault(); }
  });
  addEventListener('keyup', e => {
    if (KEYS[e.code]) held &= ~KEYS[e.code];
    if (LOOK[e.code]) lookHeld &= ~LOOK[e.code];
    if (e.code === 'KeyX' || e.code === 'Period') waitHeld = false;
  });
  addEventListener('blur', () => { held = 0; lookHeld = 0; mouse = 0; waitHeld = false; });
  for (const btn of document.querySelectorAll('.pad button')) {
    const bit = Number(btn.dataset.b || 0), one = Number(btn.dataset.once || 0), wait = btn.dataset.wait;
    const down = e => { e.preventDefault(); btn.classList.add('held'); if (bit) held |= bit; if (one) once |= one; if (wait) waitHeld = true; };
    const up = () => { btn.classList.remove('held'); if (bit) held &= ~bit; if (wait) waitHeld = false; };
    btn.addEventListener('pointerdown', down);
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(ev, up);
    btn.addEventListener('contextmenu', e => e.preventDefault());
  }
  $('modeBtn').addEventListener('click', () => setMode(!live));
  $('soundBtn').addEventListener('click', () => { soundOn = !soundOn; store.set('sound', soundOn); $('soundBtn').textContent = 'Sound: ' + (soundOn ? 'on' : 'off'); });
  $('soundBtn').textContent = 'Sound: ' + (soundOn ? 'on' : 'off');
  $('helpBtn').addEventListener('click', () => {
    const wasRunning = running;
    showPanel('How to play',
      'Reach the lift on each deck, then the escape pod on Deck 5. Not everything is hostile: some creatures ignore you and some help. You get full experience for a deck when you leave it, even if you slip past everything. Dying sends you back to Deck 1.',
      [button('Back', true, () => { $('panel').hidden = true; running = wasRunning; }, 'Close this and carry on.')],
      'W and S walk, A and D sidestep, the arrow keys walk and turn. Click the view to look with the mouse (Esc frees it); then the left button fires and the right button strikes. On a phone, drag the view to look. Q strike, F fire, E use, H medkit, X wait, Enter switches turn-based and live. R and V look up and down, G looks level. Looking never costs time.');
    $('classes').replaceChildren();
  });
  // On a computer a click on the view captures the mouse: it stays in the window and
  // moving it looks around. Esc lets it go. On a phone, drag the view instead.
  const view = $('screen'); let drag = null;
  const locked = () => document.pointerLockElement === view;
  view.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') {
      e.preventDefault();
      if (!locked()) { if (running && view.requestPointerLock) { const p = view.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } }
      else if (e.button === 0) mouse |= B.FIRE;
      else if (e.button === 2) mouse |= B.STRIKE;
      return;
    }
    drag = [e.clientX, e.clientY]; view.setPointerCapture(e.pointerId);
  });
  view.addEventListener('pointermove', e => {
    if (locked()) { dragYaw += e.movementX * DRAG; dragPitch -= e.movementY * DRAG; return; }
    if (!drag) return;
    dragYaw += (e.clientX - drag[0]) * DRAG; dragPitch -= (e.clientY - drag[1]) * DRAG;
    drag = [e.clientX, e.clientY];
  });
  for (const ev of ['pointerup', 'pointercancel']) view.addEventListener(ev, e => {
    drag = null;
    if (e.button === 0) mouse &= ~B.FIRE; else if (e.button === 2) mouse &= ~B.STRIKE; else mouse = 0;
  });
  view.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerlockchange', () => {
    mouse = 0;
    $('view').classList.toggle('locked', locked());
    $('hint').textContent = locked() ? 'Esc frees the mouse' : 'Click the view to look with the mouse';
  });
  const showSpeed = () => { $('turnBtn').textContent = 'Turn speed: ' + SPEEDS[speed][0]; };
  $('turnBtn').addEventListener('click', () => { speed = (speed + 1) % SPEEDS.length; store.set('turn', speed); showSpeed(); });
  showSpeed();
  $('levelBtn').addEventListener('click', () => { centering = true; });
}

async function boot() {
  mapCtx = $('map').getContext('2d');
  const bytes = await (await fetch('bulkhead.wasm')).arrayBuffer();
  ex = (await WebAssembly.instantiate(bytes, { env: {} })).instance.exports;
  if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
  const grab = n => ex.blood_alloc(n, 16) >>> 0;
  st = grab(ST * 4); tex = grab(TEXB); lm = grab(LM * 4); fb = grab(W * H * 4); out = grab(OUT);
  new Int32Array(ex.memory.buffer, lm, LM).fill(0);
  ex.bh_textures(tex, TEXB);
  // The graphics card draws the view. Without one, the Blood software view takes over.
  try { view3d = ex.bh_light ? BH_VIEW.make($('screen'), () => ex.memory, tex) : null; } catch (err) { console.warn('3D view unavailable:', err.message); view3d = null; }
  if (!view3d) {
    const old = $('screen'), plain = old.cloneNode(false);
    plain.width = W; plain.height = H; old.replaceWith(plain);
    ctx = plain.getContext('2d');
    image = new ImageData(new Uint8ClampedArray(ex.memory.buffer, fb, W * H * 4), W, H);
  }
  wire(); setMode(false);
  const saved = store.get('world', null);
  // A link ending in ?world=1234 starts in that world.
  const asked = Number(new URLSearchParams(location.search).get('world')) | 0;
  const seed = asked > 0 && asked < 100000 ? asked : newSeed();
  takeLog(ex.bh_new(st, ST, seed, world.cls, 0, out, OUT)); hud();
  const buttons = [button('Start in a new world', true, () => startRun(seed, 0), 'Begin on Deck 1 of a freshly built station.')];
  if (saved && saved.seed) buttons.push(button('Return to world ' + saved.seed, false, () => startRun(saved.seed, saved.repeats + 1), 'Play the last world again from Deck 1. Every deck is exactly as it was, and points count 1.5 times more.'));
  showPanel('Bulkhead', 'The station is breaking up. Walk five decks to the escape pod. Pick who you are.', buttons,
    'Turn-based: the world moves only while you move or act. Every world is built from its number, so the same world can be played again.');
  last = performance.now(); requestAnimationFrame(frame);
}

boot().catch(err => { $('goal').textContent = 'The game could not start: ' + err.message; });
