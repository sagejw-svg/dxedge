// Plays many full runs and prints the win rate. Usage:
//   node test/tenth-orbit-sim.mjs 400
import '../public/tenth-orbit/data.js'
import '../public/tenth-orbit/engine.js'
const { playRun } = await import('./tenth-orbit-bot.mjs')
const N = +process.argv[2] || 200, off = +process.argv[3] || 0
const { TUNE, CLASSES } = globalThis.TO_DATA
for (const a of process.argv.slice(4)) { const [k, v] = a.split('='); TUNE[k] = +v }
let all = 0, wins = 0
const only = process.env.MODE ? [process.env.MODE] : ['shifting', 'fixed'], who = process.env.CLS ? process.env.CLS.split(',') : Object.keys(CLASSES)
for (const mode of only) for (const cls of who) {
  const at = {}, by = {}
  let w = 0, xl = 0, time = 0, stall = 0
  for (let i = 0; i < N; i++) {
    const g = new globalThis.TO.Game({ mode, cls, seed: 1000 + off + i, dice: 77 + off + i })
    const r = playRun(g, { route: off + i })
    if (!r.k) { stall++; at['STALL ' + r.at] = (at['STALL ' + r.at] || 0) + 1; continue }
    if (r.k === 'won') { w++; xl += r.xl; time += r.time } else { const key = r.k === 'burn' ? 'burn' : /:/.test(r.at) ? 'era' + (r.parts + 1) : r.at; at[key] = (at[key] || 0) + 1; by[r.by] = (by[r.by] || 0) + 1 }
  }
  all += N; wins += w
  console.log(mode.padEnd(9), cls.padEnd(9), (100 * w / N).toFixed(1) + '%', 'xl', (xl / w || 0).toFixed(1), 'time', (time / w || 0).toFixed(0), JSON.stringify(at), Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 4).map(e => e.join(' ')).join(', '))
}
console.log('overall', (100 * wins / all).toFixed(1) + '%', 'of', all)
