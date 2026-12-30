// Renders frames from the wasm build to raw RGBA files, for checking the look.
import fs from 'fs';
const [,, wasmPath, outPrefix, seedArg] = process.argv;
const m = await WebAssembly.instantiate(fs.readFileSync(wasmPath), { env: {} });
const e = m.instance.exports;
if (e.__wasm_call_ctors) e.__wasm_call_ctors();
const W = 480, H = 300, ST = 1400, TEXB = 1376256, LM = 3300, OUT = 4096;
const st = e.blood_alloc(ST * 4, 16) >>> 0, tex = e.blood_alloc(TEXB, 16) >>> 0, lm = e.blood_alloc(LM * 4, 16) >>> 0;
const fb = e.blood_alloc(W * H * 4, 16) >>> 0, out = e.blood_alloc(OUT, 16) >>> 0;
new Int32Array(e.memory.buffer, lm, LM).fill(0);
let t0 = performance.now();
e.bh_textures(tex, TEXB);
console.log('textures ms', (performance.now() - t0).toFixed(0));
const text = n => new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, n));
console.log(text(e.bh_new(st, ST, Number(seedArg || 7), 0, 0, out, OUT)));
const S = () => new Int32Array(e.memory.buffer, st, ST);
const snap = name => {
  t0 = performance.now();
  for (let i = 0; i < 20; i++) e.bh_draw(st, ST, tex, TEXB, lm, LM, fb, W * H * 4, W, H, 1000, 1234);
  console.log(name, 'draw ms', ((performance.now() - t0) / 20).toFixed(2), 'pos', S()[1], S()[2], S()[3]);
  fs.writeFileSync(`${outPrefix}-${name}.rgba`, new Uint8Array(e.memory.buffer, fb, W * H * 4));
};
fs.writeFileSync(`${outPrefix}-tex.rgba`, new Uint8Array(e.memory.buffer, tex, TEXB));
const s = S(); let map = '';
for (let y = 0; y < s[20]; y++) { for (let x = 0; x < s[19]; x++) { const c = s[40 + y * 32 + x]; const t = c % 16, it = (c >> 4) % 16;
  map += (x === (s[1] >> 8) && y === (s[2] >> 8)) ? '@' : it ? 'mck'[it - 1] : '.#+_X>P?%'[t]; } map += '\n'; }
console.log(map);
for (let i = 0; i < s[21]; i++) { const b = 40 + 1024 + i * 12; console.log('mon', s[b], s[b + 1] >> 8, s[b + 2] >> 8); }
snap('a');
const script = (process.argv[5] || '').split(',').filter(Boolean);
let k = 0;
for (const step of script) { if (step.startsWith('look')) { const [, yaw, pitch] = step.split(':').map(Number); e.bh_look(st, ST, yaw, pitch); snap('s' + (k++)); continue; } if (step.startsWith('tp')) { const [, x, y, a] = step.split(':').map(Number); const m = S(); m[1] = m[4] = x * 256 + 128; m[2] = m[5] = y * 256 + 128; m[3] = m[6] = a; snap('s' + (k++)); continue; } const [btn, n] = step.split('x').map(Number); for (let i = 0; i < n; i++) { const len = e.bh_tick(st, ST, btn, 0, out, OUT); if (len) console.log(text(len).trim()); } snap('s' + (k++)); }
