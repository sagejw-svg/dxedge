// Checks the committed Bulkhead build (public/bulkhead/bulkhead.wasm), which is
// compiled from the Blood source in /bulkhead. The rules have their own tests in
// Blood (bulkhead/rules_tests.blood); these make sure the file the site serves
// loads, plays and draws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const W = 480, H = 300, ST = 1400, TEXB = 1376256, LM = 3300, OUT = 4096, HEAD = 40, MAXW = 32;
const bytes = readFileSync(new URL('../public/bulkhead/bulkhead.wasm', import.meta.url));

async function load() {
  const ex = (await WebAssembly.instantiate(bytes, { env: {} })).instance.exports;
  if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
  const grab = n => ex.blood_alloc(n, 16) >>> 0;
  const g = { ex, st: grab(ST * 4), tex: grab(TEXB), lm: grab(LM * 4), fb: grab(W * H * 4), out: grab(OUT) };
  new Int32Array(ex.memory.buffer, g.lm, LM).fill(0);
  g.state = () => new Int32Array(ex.memory.buffer, g.st, ST);
  g.text = n => new TextDecoder().decode(new Uint8Array(ex.memory.buffer, g.out, n));
  g.start = (seed, cls = 0, repeats = 0) => g.text(ex.bh_new(g.st, ST, seed, cls, repeats, g.out, OUT));
  g.tick = (buttons, spin = 0) => g.text(ex.bh_tick(g.st, ST, buttons, spin, g.out, OUT));
  g.grid = () => Array.from(g.state().slice(HEAD, HEAD + MAXW * MAXW), c => c % 256).join(',');
  return g;
}

test('the page script and the build agree on the functions', async () => {
  const g = await load();
  for (const name of ['bh_textures', 'bh_new', 'bh_tick', 'bh_look', 'bh_light', 'bh_draw', 'bh_text', 'blood_alloc', 'memory']) {
    assert.ok(g.ex[name], name + ' is exported');
  }
});

test('a run starts, and the same world number builds the same decks', async () => {
  const g = await load();
  assert.match(g.start(4242), /I wake in a cryo pod/);
  const s = g.state();
  assert.equal(s[0], 0, 'starts on deck 1');
  assert.equal(s[7], 30, 'the marine has 30 health');
  assert.equal(s[18], 0, 'the run is not over');
  const first = g.grid();
  g.start(4242, 2, 1);
  assert.equal(g.grid(), first, 'reborn into the same world');
  assert.equal(g.state()[29], 150, 'points count 1.5 times on the second life');
  g.start(4243);
  assert.notEqual(g.grid(), first, 'another number is another world');
});

test('walking moves you, looking is free, and the words come back', async () => {
  const g = await load();
  g.start(7);
  const before = Array.from(g.state().slice(1, 4));
  for (let i = 0; i < 10; i++) g.tick(1);
  const s = g.state();
  assert.ok(s[1] !== before[0] || s[2] !== before[1], 'moved');
  assert.equal(s[13], 10, 'ten ticks of time passed');
  for (let i = 0; i < 10; i++) g.tick(4 | 1024);
  assert.equal(g.state()[13], 10, 'turning to look costs no time');
  assert.notEqual(g.state()[3], before[2], 'turned');
  assert.match(g.text(g.ex.bh_text(g.st, ST, 0, g.out, OUT)), /^Goal: /);
  assert.match(g.text(g.ex.bh_text(g.st, ST, 2, g.out, OUT)), /^Ahead: /);
});

test('the view draws a lit picture', async () => {
  const g = await load();
  g.ex.bh_textures(g.tex, TEXB);
  g.start(7);
  g.ex.bh_draw(g.st, ST, g.tex, TEXB, g.lm, LM, g.fb, W * H * 4, W, H, 1000, 0);
  const px = new Uint8Array(g.ex.memory.buffer, g.fb, W * H * 4);
  let lit = 0, opaque = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i] + px[i + 1] + px[i + 2] > 60) lit++;
    if (px[i + 3] === 255) opaque++;
  }
  assert.equal(opaque, W * H, 'every pixel is drawn');
  assert.ok(lit > W * H / 4, 'the room is not dark');
});

test('looking around and up and down costs no time, and still draws', async () => {
  const g = await load();
  g.start(7);
  g.ex.bh_textures(g.tex, TEXB);
  const a = g.state()[3];
  assert.equal(g.ex.bh_look(g.st, ST, 100, 50), 50, 'tilted up');
  assert.equal(g.state()[3], (a + 100) % 4096, 'turned');
  assert.equal(g.state()[13], 0, 'no time passed');
  assert.equal(g.ex.bh_look(g.st, ST, 0, 9000), 1000, 'stops at the top');
  g.ex.bh_draw(g.st, ST, g.tex, TEXB, g.lm, LM, g.fb, W * H * 4, W, H, 1000, 0);
  assert.equal(g.ex.bh_look(g.st, ST, 0, -9000), -1000, 'stops at the bottom');
  g.ex.bh_draw(g.st, ST, g.tex, TEXB, g.lm, LM, g.fb, W * H * 4, W, H, 1000, 0);
  const px = new Uint8Array(g.ex.memory.buffer, g.fb, W * H * 4);
  let lit = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 0) lit++;
  assert.ok(lit > W * H / 2, 'most of the screen is drawn');
});

test('walking eases in and glides out, and the light map is there for the 3D view', async () => {
  const g = await load();
  g.start(7);
  const x = g.state()[1], y = g.state()[2];
  g.tick(1);
  const first = Math.abs(g.state()[1] - x) + Math.abs(g.state()[2] - y);
  assert.ok(first > 0 && first < 20, 'the first step is short');
  for (let i = 0; i < 8; i++) g.tick(1);
  assert.ok(g.state()[36] !== 0 || g.state()[37] !== 0, 'moving');
  for (let i = 0; i < 6; i++) g.tick(0);
  assert.equal(g.state()[36], 0); assert.equal(g.state()[37], 0);
  const hash = g.ex.bh_light(g.st, ST, g.lm, LM);
  const lm = new Int32Array(g.ex.memory.buffer, g.lm, LM);
  assert.equal(lm[0], hash);
  assert.ok(lm.slice(1).some(v => v > 0), 'some corner of the deck is lit');
});

test('the 3D view script is in step with the page', () => {
  const dir = new URL('../public/bulkhead/', import.meta.url);
  const html = readFileSync(new URL('index.html', dir), 'utf8');
  assert.ok(html.indexOf('view.js') < html.indexOf('game.js') && html.includes('view.js'), 'view.js loads before game.js');
  const view = readFileSync(new URL('view.js', dir), 'utf8');
  assert.match(view, /const BH_VIEW/);
  assert.doesNotThrow(() => new Function(view));
});
