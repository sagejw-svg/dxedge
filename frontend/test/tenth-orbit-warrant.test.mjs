// Rules checks for Warrant, the boss mode. Run: node --test frontend/test/tenth-orbit-warrant.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import '../public/tenth-orbit/data.js'
import '../public/tenth-orbit/engine.js'
import '../public/tenth-orbit/warrant.js'
import { playWarrant } from './tenth-orbit-warrant-bot.mjs'

const { Game, Warrant, open, parseMap, PASS, cheb, T } = globalThis.TO
const { WT, BOSS, TROPHY, ROOM, MARK } = globalThis.TO.WARRANT
const { CLASSES, MON, CONDITIONS } = globalThis.TO_DATA
const start = (o = {}) => new Warrant({ mode: 'warrant', cls: 'marine', seed: 5, dice: 9, ...o })
const shape = g => JSON.stringify([g.L.g, g.L.feats, g.L.items, g.L.mons.map(m => [m.k, m.x, m.y, m.hp, m.asleep])])
// Walk a run forward by force: stand on the way onward and use it, taking the first choice offered.
const onward = g => { const e = g.L.feats.find(f => f.k === 'next'); g.p.x = e.x; g.p.y = e.y; g.interact(); if (g.S.prompt) g.choose(0) }
const toArena = g => { while (g.L.kind !== 'arena') onward(g); return g }
const flood = L => {
  const s = L.feats.find(f => f.k === 'start'), d = new Int32Array(L.g.length).fill(-1), q = [s.y * L.w + s.x]
  d[q[0]] = 0
  for (let n = 0; n < q.length; n++) { const i = q[n], x = i % L.w, y = (i / L.w) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, b = y + dy, j = b * L.w + a; if (a < 0 || b < 0 || a >= L.w || b >= L.h || d[j] >= 0 || !(PASS[L.g[j]] || L.g[j] === T.VAULT)) continue; d[j] = d[i] + 1; q.push(j) } }
  return d
}

test('every boss room is fully reachable and has what its fight needs', () => {
  for (const [k, B] of Object.entries(BOSS)) {
    const b = parseMap(B.arena), s = b.marks.find(m => m.ch === '<'), d = b.flood(s.y * b.w + s.x)
    b.g.forEach((t, i) => assert.ok(!PASS[t] || d[i] >= 0, k + ' has a sealed cell'))
    for (const ch of ['<', 'B', 'X']) assert.equal(b.marks.filter(m => m.ch === ch).length, 1, `${k} needs exactly one ${ch}`)
    assert.ok(MON[k] && MON[B.adds], k + ' and what it calls are real creatures')
    assert.equal(B.trophies.length, 3)
    for (const t of B.trophies) assert.ok(TROPHY[t].n && TROPHY[t].d, t)
  }
  assert.ok(BOSS.king.arena.split('g').length - 1 >= 4, 'the King needs graves to raise from')
})

test('every short level can be crossed, whatever is behind the door', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const g = start({ seed, cls: Object.keys(CLASSES)[seed % 4] })
    for (let n = 0; n < 9 && !g.S.over; n++) {
      const L = g.L
      if (L.kind === 'arena') { g.hurt(g.boss, 1e6, 'You hit'); if (g.S.over) break; g.choose(seed % 3) }
      const e = g.L.feats.find(f => f.k === 'next'), d = flood(g.L)
      assert.ok(e && d[e.y * L.w + e.x] >= 0, `seed ${seed} ${g.S.at}: no way onward`)
      for (const it of L.items) assert.ok(d[it.y * L.w + it.x] >= 0, `seed ${seed} ${g.S.at}: a find is sealed in`)
      g.p.x = e.x; g.p.y = e.y; g.interact()
      if (g.S.prompt) { assert.equal(g.S.prompt.k, 'route'); for (const o of g.S.prompt.opts) { const t = g.routeText(o); assert.ok(ROOM[o.room] && t.n && t.d && t.place); if (o.cond) assert.ok(CONDITIONS[o.cond] && t.cond.n && t.cond.down) } g.choose(seed % g.S.prompt.opts.length) }
    }
    assert.equal(g.S.over && g.S.over.k, 'won', `seed ${seed} did not end in a win`)
    assert.equal(g.S.parts.length, 3); assert.equal(g.w.tro.length, 2)
  }
})

test('the same seed gives the same run, and the bosses come in a seeded order', () => {
  const a = start({ seed: 31 }), b = start({ seed: 31, dice: 123 })
  assert.equal(shape(a), shape(b)); assert.deepEqual(a.w.chain, b.w.chain)
  toArena(a); toArena(b); assert.equal(shape(a), shape(b))
  const orders = new Set(); for (let s = 1; s <= 40; s++) orders.add(start({ seed: s }).w.chain[0])
  assert.equal(orders.size, 3, 'each boss should open some runs')
})

test('this mode leaves the escape game alone', () => {
  const plain = new Game({ mode: 'shifting', cls: 'ghost', seed: 5, dice: 9 }), viaOpen = open({ mode: 'shifting', cls: 'ghost', seed: 5, dice: 9 })
  assert.ok(!(viaOpen instanceof Warrant)); assert.equal(shape(plain), shape(viaOpen))
  assert.equal(plain.S.w, undefined); assert.equal(plain.p.g, 'none', 'only this mode arms everyone')
  const w = open({ mode: 'warrant', cls: 'ghost', seed: 5, dice: 9 })
  assert.ok(w instanceof Warrant); assert.notEqual(w.p.g, 'none'); assert.ok(w.p.items.cells >= WT.cells)
})

test('a saved run comes back as the same run', () => {
  const g = toArena(start({ seed: 12 }))
  const back = open({ save: JSON.stringify(g.S) })
  assert.ok(back instanceof Warrant); assert.equal(shape(back), shape(g)); assert.equal(back.goal(), g.goal()); assert.ok(back.boss)
})

test('the alert waits, then climbs, and holds still in a boss room', () => {
  const g = start({ seed: 8 })
  g.L.mons = []; g.p.mhp = g.p.hp = 9999
  assert.equal(g.calm(), WT.grace)
  while (g.S.time - g.L.born < WT.grace - 2) g.wait()
  assert.equal(g.w.alert, 0)
  for (let i = 0; i < 4; i++) g.wait()
  assert.equal(g.w.alert, 1); assert.ok(g.L.mons.some(m => m.aware), 'a patrol comes in')
  g.L.mons = []
  for (let i = 0; i < WT.alertTurns + 2; i++) { g.L.mons = []; g.wait() }
  assert.equal(g.w.alert, 2)
  toArena(g)
  const at = g.w.alert; g.L.mons = g.L.mons.filter(m => m.boss); g.boss.asleep = true; g.boss.stun = 999
  for (let i = 0; i < WT.grace + WT.alertTurns; i++) g.wait()
  assert.equal(g.w.alert, at); assert.equal(g.calm(), Infinity)
})

test('a boss marks squares before it hits them, and stunning it calls that off', () => {
  for (const k of Object.keys(BOSS)) {
    let g, seed = 0
    do g = start({ seed: ++seed }); while (g.w.chain[0] !== k)
    toArena(g)
    const b = g.boss; b.aware = true; g.p.mhp = 99999
    let n = 0
    while (!g.L.tele.length && n++ < 80) { g.p.hp = g.p.mhp; if (cheb(b, g.p) < 4) { const s = g.near(b.x, b.y + 5, 1) || g.near(b.x, b.y - 5, 1); g.p.x = s.x; g.p.y = s.y } g.wait() }
    assert.ok(g.L.tele.length, `${k} never marked a square`)
    const t = g.L.tele[0], w = g.warned()
    assert.ok(MARK[t.k], `${t.k} has no words for the screen`); assert.ok(t.cells.length); assert.ok(t.at > g.S.time, 'the count must not start at zero')
    for (const i of t.cells) assert.ok(w.get(i).left >= 1)
    b.stun = 3; g.wait()
    assert.equal(g.L.tele.filter(q => q.by === b.id).length, 0, `${k} kept its marks while stunned`)
  }
})

test('serving a warrant heals you, opens the way out and offers three trophies', () => {
  const g = toArena(start({ seed: 3 })), k = g.boss.k
  assert.ok(!g.L.feats.some(f => f.k === 'next'), 'no way out while the boss lives')
  g.p.hp = 1
  g.hurt(g.boss, 1e6, 'You hit')
  assert.ok(g.p.hp >= g.p.mhp * WT.mend); assert.ok(g.L.feats.some(f => f.k === 'next')); assert.equal(g.L.tele.length, 0)
  assert.deepEqual(g.S.prompt, { k: 'trophy', boss: k, opts: BOSS[k].trophies })
  assert.equal(g.interact(), false, 'choose first')
  g.choose(1); assert.deepEqual(g.w.tro, [BOSS[k].trophies[1]]); assert.equal(g.S.prompt, null)
})

test('each trophy does what it says', () => {
  const base = () => start({ seed: 4 })
  let g = base(); const mhp = g.p.mhp, men = g.p.men; g.award('heart'); assert.equal(g.p.mhp, mhp + 15); assert.equal(g.p.men, men + 4)
  g = base(); const rw = g.S.rewinds; g.award('hourglass'); assert.equal(g.S.rewinds, rw + 2)
  g = base(); const ac = g.ac(); g.award('plating'); assert.equal(g.ac(), ac + 4)
  g = base(); const gd = g.gunDmg(), hit = g.hitGun(); g.award('targeting'); assert.equal(g.gunDmg(), gd + 3); assert.equal(g.hitGun(), hit + 4)
  g = base(); const md = g.meleeDmg(); g.award('ember'); assert.equal(g.meleeDmg(), md + 4)
  g = base(); g.award('escort'); assert.ok(g.L.mons.some(m => m.k === 'sentry' && m.disp === 'f' && m.follow))
  g = base(); g.award('seal'); g.wound(g.p.hp + 50, 'a test'); assert.ok(g.p.hp >= 1 && !g.S.over, 'the seal saves you once'); g.wound(g.p.hp + 50, 'a test'); assert.ok(g.S.over)
})

test('the bot finishes its runs one way or the other', () => {
  for (let i = 0; i < 8; i++) { const r = playWarrant(start({ seed: 900 + i, dice: i, cls: Object.keys(CLASSES)[i % 4] })); assert.ok(r.k === 'won' || r.k === 'dead', `seed ${900 + i} stalled at ${r.at}`) }
})

test('the boss mode has no coins and no vending units', () => {
  const g = start()
  assert.ok(!g.L.items.some(i => i.k === 'coin')); assert.ok(!g.L.feats.some(f => f.k === 'shop')); assert.equal(g.coins(), 0)
})
