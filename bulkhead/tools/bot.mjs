// A plain test player for Bulkhead. It walks to the way out, fetches a key when the way
// is locked, fights what attacks it and patches itself up. It is not clever, so its win
// rate is a floor for what a person can do.  Run: node tools/bot.mjs <wasm> [runs] [class]
import fs from 'fs';
const [,, wasmPath, runsArg, clsArg] = process.argv;
const ex = (await WebAssembly.instantiate(fs.readFileSync(wasmPath), { env: {} })).instance.exports;
if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
const ST = 1400, OUT = 4096, HEAD = 40, MAXW = 32, GRID = 1024, U = 256;
const st = ex.blood_alloc(ST * 4, 16) >>> 0, out = ex.blood_alloc(OUT, 16) >>> 0;
const S = () => new Int32Array(ex.memory.buffer, st, ST);
const B = { FWD: 1, BACK: 2, SL: 16, SR: 32, STRIKE: 64, FIRE: 128, USE: 256, KIT: 512 };
const open = t => t === 0 || t === 3 || t === 5 || t === 6;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function run(seed, cls) {
  ex.bh_new(st, ST, seed, cls, 0, out, OUT);
  let s = S(), stuck = 0, lastPos = 0, usedKits = 0, ticks = 0, dodge = 0;
  const tile = (x, y) => (x < 0 || y < 0 || x >= 32 || y >= 32) ? 1 : s[HEAD + y * MAXW + x] % 16;
  const item = (x, y) => (s[HEAD + y * MAXW + x] >> 4) % 16;
  const mons = () => { const m = []; for (let i = 0; i < s[21]; i++) { const b = HEAD + GRID + i * 12; m.push({ kind: s[b], x: s[b + 1], y: s[b + 2], hp: s[b + 5], mood: s[b + 6], awake: s[b + 7], used: s[b + 8] }); } return m; };
  const clear = (x0, y0, x1, y1) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 60); for (let i = 1; i < n; i++) { const t = tile(Math.floor((x0 + (x1 - x0) * i / n) / U), Math.floor((y0 + (y1 - y0) * i / n) / U)); if (t === 1 || t === 8 || t === 2 || t === 4) return false; } return true; };
  const face = (tx, ty) => { const want = Math.round(Math.atan2(ty - s[2], tx - s[1]) / (2 * Math.PI) * 4096); let d = ((want - s[3] + 6144) % 4096) - 2048; ex.bh_look(st, ST, d, -s[35]); };
  // Shortest way over the squares, through doors, and through locks once a key is held.
  const path = goal => {
    const from = new Int32Array(GRID).fill(-1), q = [(s[2] >> 8) * MAXW + (s[1] >> 8)];
    from[q[0]] = q[0];
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      if (goal(c % MAXW, (c / MAXW) | 0)) { let p = c; const way = []; while (from[p] !== p) { way.push(p); p = from[p]; } return way.reverse(); }
      for (const [dx, dy] of DIRS) {
        const nx = c % MAXW + dx, ny = ((c / MAXW) | 0) + dy, t = tile(nx, ny), n = ny * MAXW + nx;
        if (from[n] >= 0 || !(open(t) || t === 2 || (t === 4 && s[15] > 0))) continue;
        from[n] = c; q.push(n);
      }
    }
    return null;
  };
  while (ticks < 40000) {
    s = S();
    if (s[18] !== 0) break;
    let b = 0;
    const ms = mons();
    // Fight the nearest hostile thing that has noticed me and that I can see.
    let foe = null, fd = 1e9;
    for (const m of ms) { if (m.hp <= 0 || m.mood !== 0 || !m.awake) continue; const d = Math.hypot(m.x - s[1], m.y - s[2]); if (d < fd && d < 6 * U && clear(s[1], s[2], m.x, m.y)) { fd = d; foe = m; } }
    if (s[7] * 100 < s[8] * 45 && s[16] > 0) { b |= B.KIT; usedKits++; }
    if (foe) {
      face(foe.x, foe.y);
      if (fd <= 320) b |= B.STRIKE;
      else if (s[9] >= 3 && fd > 400) b |= B.FIRE;
      else {
        // Out of energy: close in along the squares, so furniture and corners do not snag me.
        const way = path((x, y) => x === (foe.x >> 8) && y === (foe.y >> 8));
        if (way && way.length > 1) face((way[0] % MAXW) * U + 128, ((way[0] / MAXW) | 0) * U + 128);
        b |= B.FWD;
      }
    } else {
      const locked = (() => { for (let i = 0; i < GRID; i++) if (s[HEAD + i] % 16 === 4) return true; return false; })();
      let way = null, talk = null;
      if (locked && s[15] === 0) {
        way = path((x, y) => item(x, y) === 3);
        if (!way) { const giver = ms.find(m => m.kind === 8 && m.hp > 0 && !m.used); if (giver) { talk = giver; way = path((x, y) => Math.abs(x - (giver.x >> 8)) + Math.abs(y - (giver.y >> 8)) <= 1); } }
      }
      if (!way) way = path((x, y) => tile(x, y) === 5 || tile(x, y) === 6);
      if (!way) { // nothing reachable: wander to unseen ground
        way = path((x, y) => s[HEAD + y * MAXW + x] < 256);
      }
      if (talk && way && way.length === 0) { face(talk.x, talk.y); b |= B.USE; }
      else if (way && way.length) {
        const n = way[0], nx = n % MAXW, ny = (n / MAXW) | 0, t = tile(nx, ny);
        face(nx * U + 128, ny * U + 128);
        if (t === 2 || t === 4) b |= B.USE; else b |= B.FWD;
      }
      // Hurt and a med station in reach: use it.
      if (s[7] * 100 < s[8] * 60) for (const [dx, dy] of DIRS) if (tile((s[1] >> 8) + dx, (s[2] >> 8) + dy) === 7) { face(((s[1] >> 8) + dx) * U + 128, ((s[2] >> 8) + dy) * U + 128); b = B.USE; }
    }
    const pos = s[1] * 65536 + s[2];
    if (pos === lastPos && (b & B.FWD)) stuck++; else stuck = 0;
    lastPos = pos;
    if (stuck > 20) { dodge = 12; stuck = 0; }
    if (dodge > 0) { dodge--; b = (ticks % 40 < 20 ? B.SL : B.SR) | B.STRIKE; }
    ex.bh_tick(st, ST, b, 0, out, OUT);
    ticks++;
  }
  s = S();
  return { won: s[18] === 2, dead: s[18] === 1, deck: s[0] + 1, ticks, hp: s[7], kits: s[16], points: s[34], level: s[11] };
}

const runs = Number(runsArg || 200), cls = Number(clsArg || 0);
let won = 0, timeouts = 0; const died = [0, 0, 0, 0, 0, 0]; let tt = 0;
for (let i = 1; i <= runs; i++) { const r = run(1000 + i * 7, cls); if (r.won) { won++; tt += r.ticks; } else if (r.dead) died[r.deck]++; else timeouts++; }
console.log(`class ${cls}: won ${won} of ${runs} (${(100 * won / runs).toFixed(0)}%), died on decks 1-5: ${died.slice(1).join(' ')}, stuck ${timeouts}, mean winning run ${(tt / Math.max(1, won) / 30 / 60).toFixed(1)} min of game time`);
