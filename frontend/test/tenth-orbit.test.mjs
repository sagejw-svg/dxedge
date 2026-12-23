// Rules checks for The Tenth Orbit. Run: node --test frontend/test/tenth-orbit.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import '../public/tenth-orbit/data.js'
import '../public/tenth-orbit/engine.js'

const { Game, parseMap, generate, mulberry, PASS, cheb, readSeed, dailySeed } = globalThis.TO
const { MAPS, ERAS, MOMENTS, MON, ITEM, CLASSES, TUNE } = globalThis.TO_DATA
const start = (o = {}) => new Game({ mode: 'shifting', cls: 'marine', seed: 5, dice: 9, ...o })
const shape = g => JSON.stringify([g.L.g, g.L.feats, g.L.items, g.L.mons.map(m => [m.k, m.x, m.y, m.hp, m.asleep])])

test('every hand-built deck is fully reachable', () => {
  for (const [k, src] of Object.entries(MAPS)) {
    const b = parseMap(src), s = b.marks.find(m => m.ch === '<'), d = b.flood(s.y * b.w + s.x)
    b.g.forEach((t, i) => assert.ok(!PASS[t] || d[i] >= 0, k + ' has a sealed cell'))
  }
})

test('generated levels always connect arrival, exit, part and node', () => {
  for (const [k, e] of Object.entries(ERAS)) if (e.style !== 'station') for (const depth of [1, 2]) for (let s = 0; s < 25; s++) {
    const b = generate(e, depth, mulberry(s * 31 + depth)), a = b.marks.find(m => m.ch === '<'), d = b.flood(a.y * b.w + a.x)
    for (const m of b.marks) assert.ok(d[m.y * b.w + m.x] >= 0, `${k}:${depth} seed ${s} cannot reach ${m.ch}`)
    for (const need of depth === 1 ? ['>'] : ['P', 'N']) assert.ok(b.marks.some(m => m.ch === need), `${k}:${depth} has no ${need}`)
  }
})

test('the fixed timeline is identical every run, the shifting one is not', () => {
  const a = start({ mode: 'fixed', dice: 1 }), b = start({ mode: 'fixed', seed: 99, dice: 2, cls: 'xeno' })
  for (const key of ['d1', 'pale:1', 'pale:2', 'dock']) { a.enter(key, '<'); b.enter(key, '<'); assert.equal(shape(a), shape(b), key) }
  const c = start({ seed: 1 }), d = start({ seed: 2 })
  c.enter('pale:1', '<'); d.enter('pale:1', '<')
  assert.notEqual(shape(c), shape(d))
  c.enter('hub', '<'); d.enter('hub', '<')
  assert.deepEqual(c.L.g, d.L.g, 'the station keeps its layout')
})

test('killing, sneaking past and mixing the two all pay the same XP', () => {
  const run = kill => {
    const g = start()
    const foes = g.L.mons.filter(m => m.disp !== 'f')
    foes.slice(0, kill).forEach(m => { m.hp = 1; g.hurt(m, 99, 'You hit') })
    g.settle(g.L); g.settle(g.L)
    return g.p.xp
  }
  const n = start().L.mons.filter(m => m.disp !== 'f').length
  assert.ok(run(0) > 0)
  assert.equal(run(0), run(n))
  assert.equal(run(0), run(2))
})

test('killing a friend forfeits its share', () => {
  const g = start(), pool = g.L.pool, f = g.make('crew', g.p.x, g.p.y - 1, { native: 1 })
  g.L.pool += g.stats('crew', g.L.danger).xp
  g.provoke(f); f.hp = 1; g.hurt(f, 99, 'You hit')
  g.settle(g.L)
  assert.equal(g.p.xp, pool)
})

test('creatures are hostile, neutral or friendly, and neutrals turn only when provoked', () => {
  assert.deepEqual([...new Set(Object.values(MON).map(m => m.disp))].sort(), ['f', 'h', 'n'])
  for (const e of Object.values(ERAS)) for (const d of ['h', 'n', 'f']) for (const [k] of e.spawn[d]) assert.equal(MON[k].disp, d, k)
  const g = start({ seed: 3 })
  g.L.mons.length = 0
  g.p.mhp = g.p.hp = 500
  const yak = g.make('yak', g.p.x + 1, g.p.y), friend = g.make('yak', g.p.x + 2, g.p.y)
  for (let i = 0; i < 60; i++) g.wait()
  assert.equal(yak.disp, 'n')
  yak.x = g.p.x + 1; yak.y = g.p.y; friend.x = g.p.x + 2; friend.y = g.p.y
  g.attack(yak.id)
  assert.equal(yak.disp, 'h'); assert.equal(friend.disp, 'h', 'the herd minds')
})

test('a rewind undoes death once per charge and leaves an echo', () => {
  const g = start()
  g.L.mons.length = 0
  for (let i = 0; i < 12; i++) g.wait()
  const hp = g.p.hp, t = g.S.time
  g.begin(); g.wound(9999, 'a test'); assert.equal(g.S.over.k, 'dead')
  assert.ok(g.rewind())
  assert.equal(g.S.over, null); assert.equal(g.p.hp, hp); assert.ok(g.S.time < t)
  assert.equal(g.S.rewinds, TUNE.rewinds - 1)
  g.p.mhp = g.p.hp = 9999
  for (let i = 0; i < 40; i++) g.wait()
  assert.ok(g.L.mons.some(m => m.k === 'echo'))
  while (g.S.rewinds) { g.wait(); g.rewind() }
  g.wait(); assert.equal(g.rewind(), false)
})

test('changing the past changes the present', () => {
  const plain = start(), bent = start()
  for (const e of ['kestrel', 'verdant', 'pale', 'ochre']) {
    bent.enter(e + ':2', '<')
    const n = bent.L.feats.find(f => f.k === 'node')
    bent.p.x = n.x; bent.p.y = n.y; bent.L.mons.length = 0
    assert.equal(bent.interact(), false, 'a moment needs a choice')
    assert.ok(bent.interact(0)); assert.equal(bent.interact(1), false, 'and takes only one')
  }
  const boss = g => { g.enter('dock', '<'); return g.L.mons.find(m => m.k === 'warden').mhp }
  assert.ok(boss(bent) < boss(plain) * .65)
  assert.ok(bent.L.mons.some(m => m.k === 'guardian' && m.follow))
  bent.enter('hub', '<')
  assert.ok(bent.L.items.length >= 4 && bent.L.mons.some(m => m.k === 'medic'))
})

test('every past has two reachable moments, and every choice gives and takes', () => {
  const effects = new Set(['hub', 'dock', 'pal', 'fewer', 'warden', 'calm', 'launch', 'limit', 'rewinds', 'echo', 'danger', 'mhp', 'men', 'regen', 'stealth', 'armor', 'melee', 'gun'])
  for (const era of Object.keys(ERAS)) for (const depth of [1, 2]) for (const i of [0, 1]) for (const seed of [1, 2, 3]) {
    const g = start({ seed }), key = `${era}:${depth}`, c = MOMENTS[era][depth - 1].picks[i]
    assert.ok(c.up && c.down)
    for (const k of Object.keys(c.e)) assert.ok(effects.has(k), k)
    for (const [k] of (c.e.hub && c.e.hub.items || [])) assert.ok(k === 'gear' || ITEM[k], k)
    for (const k of [...(c.e.dock || []), ...(c.e.pal || []), ...(c.e.hub && c.e.hub.mons || [])]) assert.ok(MON[k], k)
    g.enter(key, '<'); g.L.mons.length = 0; g.L.seen.fill(1)
    const n = g.L.feats.find(f => f.k === 'node')
    assert.ok(n, `${key} seed ${seed} has no moment`)
    for (let t = 0; t < 300 && !(g.p.x === n.x && g.p.y === n.y); t++) assert.ok(g.travelStep(n.x, n.y))
    assert.ok(g.interact(i)); assert.deepEqual(g.S.changes, [`${key}:${i}`])
    const again = new Game({ save: g.save() })
    for (const q of [g, again]) { q.enter('hub', 'gate'); q.S.parts = ['a', 'b', 'c']; q.enter('dock', '<'); assert.equal(q.S.mod.hub.length + q.S.mod.dock.length, 0) }
    const plain = start({ seed }); plain.S.parts = ['a', 'b', 'c']; plain.enter('dock', '<')
    const count = q => q.L.mons.filter(m => m.disp === 'h').length
    assert.equal(count(g) - count(plain), (c.e.dock || []).length - (c.e.fewer || 0), key + i)
    assert.equal(shape(g), shape(again))
  }
})

test('changes made before they had a price are kept as they were', () => {
  const old = JSON.parse(start().save()), limit = old.limit
  delete old.mod; delete old.changes; old.fxs = { kestrel: 1, cinder: 1, tomb: 1, pale: 1 }
  const g = new Game({ save: JSON.stringify(old) })
  assert.equal(g.S.mod.warden, .6); assert.equal(g.S.mod.launch, 0); assert.equal(g.S.mod.echo, 0); assert.equal(g.S.limit, limit)
  g.enter('hub', '<'); assert.ok(!g.L.mons.some(m => m.k === 'icebeast'))
})

test('three parts, a hatch and a launch win the run; the clock loses it', () => {
  const g = start()
  g.S.parts = ['pale', 'tomb', 'ochre']; g.enter('hub', 'hatch')
  assert.ok(g.interact()); assert.equal(g.S.at, 'dock')
  g.L.mons.length = 0; g.p.mhp = g.p.hp = 99999
  const s = g.L.feats.find(f => f.k === 'shuttle')
  g.p.x = s.x; g.p.y = s.y; g.interact()
  for (let i = 0; i < 40 && !g.S.over; i++) g.wait()
  assert.equal(g.S.over.k, 'won')
  const late = start(); late.S.time = late.S.limit - 1; late.L.mons.length = 0; late.wait(); late.wait()
  assert.equal(late.S.over.k, 'burn')
})

test('a saved run loads and plays on the same', () => {
  const a = start({ cls: 'ghost' })
  for (let i = 0; i < 30; i++) a.exploreStep()
  const b = new Game({ save: a.save() })
  for (let i = 0; i < 30; i++) { a.wait(); b.wait() }
  assert.equal(a.save(), b.save())
})

test('the explore key heals first, but not when hunted, launching or nearly out of time', () => {
  const g = start()
  g.L.mons.length = 0
  g.p.hp = g.p.mhp / 2
  const x = g.p.x, y = g.p.y
  for (let i = 0; i < 400 && g.p.hp < g.p.mhp; i++) { assert.ok(g.autoStep()); assert.deepEqual([g.p.x, g.p.y], [x, y]) }
  assert.equal(g.p.hp, g.p.mhp)
  g.autoStep()
  assert.notDeepEqual([g.p.x, g.p.y], [x, y])

  g.p.hp = g.p.mhp / 2
  assert.ok(g.canMend())
  g.S.launch = 5; assert.ok(!g.canMend()); g.S.launch = 0
  const time = g.S.time
  g.S.time = g.S.limit - TUNE.orbitTurns; assert.ok(!g.canMend()); g.S.time = time
  const near = g.near(g.p.x, g.p.y, 2), m = g.make('keeper', near.x, near.y, { aware: true })
  assert.ok(g.sees(m)); assert.ok(!g.canMend())
  m.aware = false; assert.ok(g.canMend())
})

test('the run report adds up and rewinds with the run', () => {
  const g = start()
  const total = o => Object.values(o).reduce((a, b) => a + b, 0)
  g.L.mons.length = 0
  for (let i = 0; i < 5; i++) g.wait()
  g.exploreStep()
  assert.ok(Math.abs(total(g.S.rep.place) - g.S.time) < 1e-6)
  assert.ok(Math.abs(g.S.rep.idle - 5) < 1e-6)
  const m = g.make('wolf', -5, -5)
  g.wound(4, 'a rime wolf', m); g.wound(2, 'burns')
  assert.deepEqual(g.S.rep.hurt, { 'rime wolf': 4, burns: 2 })
  g.L.mons.length = 0; g.p.poison = 5
  g.wound(999, 'a rime wolf', m)
  assert.equal(g.S.over.k, 'dead')
  assert.equal(total(g.S.rep.hurt), g.p.mhp)       // overkill is not counted
  assert.equal(g.tally.wolf.killed, 1)
  assert.ok(g.rewind())
  assert.equal(total(g.S.rep.hurt), 0)
  assert.equal(g.S.rep.marks.at(-1).m, 'Rewound time')
  assert.equal(g.tally.wolf.killed, 1)             // you remember what the run forgot
})

test('a save from before reports existed still loads', () => {
  const old = JSON.parse(start().save()); delete old.rep; delete old.daily
  const g = new Game({ save: JSON.stringify(old) })
  assert.ok(g.wait()); assert.equal(g.S.rep.late, 1)
})

test('seeds: typed numbers stay, words work, a day has one map', () => {
  assert.equal(readSeed(' 123 '), 123)
  assert.equal(readSeed('4294967295'), 4294967295)
  assert.equal(readSeed('Kestrel'), readSeed('kestrel '))
  assert.notEqual(readSeed('kestrel'), readSeed('warden'))
  const map = seed => { const g = start({ seed, dice: seed + 3 }); g.enter('pale:1', '<'); return shape(g) }
  assert.equal(map(readSeed('kestrel')), map(readSeed(String(readSeed('kestrel')))))
  assert.equal(dailySeed('2026-12-23'), dailySeed('2026-12-23'))
  assert.notEqual(dailySeed('2026-12-23'), dailySeed('2026-12-24'))
})

test('an item keeps its letter through swaps and picking up more', () => {
  const g = start(), knife = g.p.w, at = g.letter(knife)
  assert.equal(at, 'a')
  g.take({ gear: 'wrench' }); const b = g.letter('wrench')
  assert.notEqual(b, at)
  assert.ok(g.equip('wrench'))
  assert.equal(g.letter(knife), at); assert.equal(g.letter('wrench'), b)
  assert.equal(new Set(Object.values(g.p.let)).size, Object.keys(g.p.let).length)
})

test('only the marine starts armed, and everyone can find a gun on Deck 2', () => {
  for (const cls of Object.keys(CLASSES)) {
    const g = start({ cls })
    assert.equal(g.p.g, cls === 'marine' ? 'pistol' : 'none')
    g.enter('d2', '<')
    const it = g.L.items.find(i => i.gear === 'pistol'); assert.ok(it)
    if (cls === 'marine') continue
    const m = g.make('rat', g.p.x + 1, g.p.y); g.look()
    assert.equal(g.fire(m.id), false)
    g.L.mons.length = 0; g.take(it); g.p.items.cells = 3
    assert.ok(g.equip('pistol')); assert.ok(!g.p.pack.includes('none'))
  }
})

test('every tile the game names is in the atlas', async () => {
  await import('../public/tenth-orbit/atlas.js')
  const { GEAR, ITEM } = globalThis.TO_DATA, has = globalThis.TO_ATLAS.index
  for (const set of [MON, GEAR, ITEM]) for (const [k, v] of Object.entries(set)) for (const t of [v.t, v.pt]) if (t) assert.ok(t in has, k + ' ' + t)
})

test('whole runs finish without getting stuck', async () => {
  const { playRun } = await import('./tenth-orbit-bot.mjs')
  for (const cls of Object.keys(CLASSES)) for (let i = 0; i < 3; i++) {
    const r = playRun(new Game({ mode: i ? 'shifting' : 'fixed', cls, seed: 40 + i, dice: i }), { route: i })
    assert.ok(['won', 'dead', 'burn'].includes(r.k), JSON.stringify(r))
  }
})
