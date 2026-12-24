// Plays many full Warrant runs and prints the win rate. Usage:
//   node test/tenth-orbit-warrant-sim.mjs 200 [seed offset] [monDmg=2.1 ...]
import '../public/tenth-orbit/data.js'
import '../public/tenth-orbit/engine.js'
import '../public/tenth-orbit/warrant.js'
const { playWarrant } = await import('./tenth-orbit-warrant-bot.mjs')
const N = +process.argv[2] || 200, off = +process.argv[3] || 0
const { CLASSES } = globalThis.TO_DATA, { WT } = globalThis.TO.WARRANT
for (const a of process.argv.slice(4)) { const [k, v] = a.split('='); WT[k] = +v }
let all = 0, wins = 0
const who = process.env.CLS ? process.env.CLS.split(',') : Object.keys(CLASSES), fell = {}
for (const cls of who) {
  const at = {}, by = {}
  let w = 0, xl = 0, time = 0, stall = 0
  for (let i = 0; i < N; i++) {
    const g = new globalThis.TO.Warrant({ mode: 'warrant', cls, seed: 5000 + off + i, dice: 91 + off + i })
    const r = playWarrant(g, process.env.NODODGE ? { dodge: false } : {})
    if (!r.k) { if (process.env.SHOW) console.log('stall', cls, 5000 + off + i, r.at, g.S.at, r.guard); stall++; at['STALL ' + r.at] = (at['STALL ' + r.at] || 0) + 1; continue }
    if (r.k === 'won') { w++; xl += r.xl; time += r.time } else { at[r.at] = (at[r.at] || 0) + 1; by[r.by] = (by[r.by] || 0) + 1; if (/boss/.test(r.at)) fell[r.boss] = (fell[r.boss] || 0) + 1 }
  }
  all += N; wins += w
  console.log(cls.padEnd(9), (100 * w / N).toFixed(1) + '%', 'xl', (xl / w || 0).toFixed(1), 'time', (time / w || 0).toFixed(0), JSON.stringify(at), Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5).map(e => e.join(' ')).join(', '))
}
console.log('overall', (100 * wins / all).toFixed(1) + '%', 'of', all, 'deaths at each boss', JSON.stringify(fell))
