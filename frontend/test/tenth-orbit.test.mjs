// Rules checks for The Tenth Orbit. Run: node --test frontend/test/tenth-orbit.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import '../public/tenth-orbit/data.js'
import '../public/tenth-orbit/engine.js'

const { Game, parseMap, generate, deck, DECKS, mulberry, hash, PASS, cheb, readSeed, dailySeed, T } = globalThis.TO
const { MAPS, ERAS, MOMENTS, MON, ITEM, GEAR, CLASSES, TUNE, HACKS, MUTATIONS, CONDITIONS, AGES, KIN, SHOP, UPGRADES } = globalThis.TO_DATA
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
  for (const key of ['d1', 'd2', 'hub', 'dock']) {
    c.enter(key, '<'); d.enter(key, '<'); a.enter(key, '<')
    assert.notDeepEqual(c.L.g, d.L.g, key + ' is laid out afresh for each seed')
    if (!a.L.vault) assert.deepEqual(a.L.g, parseMap(MAPS[key]).g, key + ' is the hand-built deck in the fixed timeline')   // a vault is cut into the hull afterwards
    assert.equal(a.L.w, parseMap(MAPS[key]).w)
    const again = start({ seed: 1, dice: 44, cls: 'xeno' }); again.enter(key, '<')
    assert.equal(shape(again), shape(c), key + ' is the same deck for the same seed')
  }
})

test('a generated deck is whole: every floor reached, everything it should hold, a real walk to the way on', () => {
  for (const [name, plan] of Object.entries(DECKS)) for (let s = 1; s <= 150; s++) {
    const b = deck(name, mulberry(hash(s + '/deck/' + name))), hand = parseMap(MAPS[name]), at = `${name} seed ${s}`
    assert.notDeepEqual(b.g, hand.g, at + ' fell back to the hand-built deck')
    const e = b.marks.find(m => m.ch === '<'), d = b.flood(e.y * b.w + e.x)
    b.g.forEach((t, i) => assert.ok(!PASS[t] || d[i] >= 0, at + ' has a sealed cell'))
    for (const ch of 'mnfi<>NGcaHSW') assert.equal(b.marks.filter(m => m.ch === ch).length, MAPS[name].split(ch).length - 1, `${at} holds the wrong number of ${ch}`)
    assert.equal(new Set(b.marks.map(m => m.y * b.w + m.x)).size, b.marks.length, at + ' puts two things on one tile')
    for (const m of b.marks) assert.equal(b.g[m.y * b.w + m.x], T.FLOOR, `${at} puts ${m.ch} off the floor`)
    const goal = b.marks.find(m => '>GW'.includes(m.ch))
    assert.ok(d[goal.y * b.w + goal.x] >= plan.far, at + ' has its goal too close to the arrival')
  }
})

test('the daily deck changes with the day, and Kestrel yesterday is the deck you walked today', () => {
  const day = d => start({ seed: dailySeed(d), daily: d })
  const a = day('2026-12-29'), b = day('2026-12-30'), a2 = day('2026-12-29')
  assert.notDeepEqual(a.L.g, b.L.g); assert.deepEqual(a.L.g, a2.L.g)
  const d1 = a.L.g.slice(), wall = t => t === T.WALL || t === T.GLASS
  a.enter('kestrel:1', '<')
  assert.equal(a.L.w * a.L.h, d1.length)
  assert.ok(a.L.g.filter((t, i) => wall(t) !== wall(d1[i])).length < 12, 'the walls of the past deck are the walls of the present one')
})

test('a run saved before decks were generated keeps the hand-built decks', () => {
  const g = start(); delete g.S.decks; delete g.S.levels.d2
  const old = new Game({ save: JSON.stringify(g.S) }); old.enter('d2', '<')
  assert.equal(old.L.w, parseMap(MAPS.d2).w)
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
    for (const q of [g, again]) { q.S.deeds = {}; q.enter('hub', 'gate'); q.S.parts = ['a', 'b', 'c']; q.enter('dock', '<'); assert.equal(q.S.mod.hub.length + q.S.mod.dock.length, 0) }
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

test('every vault is sealed, stocked and opens by hacking', () => {
  for (let seed = 1; seed <= 12; seed++) for (const e of ['d2', ...Object.keys(ERAS)]) {
    const g = start({ seed }), keys = e === 'd2' ? ['d2'] : [e + ':1', e + ':2'], found = keys.filter(k => { g.enter(k, '<'); return g.L.vault })
    assert.ok(found.length, `${e} seed ${seed} has no vault`)
    g.enter(found[0], '<')
    const v = g.L.vault, inside = i => i.x >= v.x0 && i.y >= v.y0 && i.x < v.x0 + v.w && i.y < v.y0 + v.h
    assert.equal(g.L.items.filter(inside).length, 3); assert.ok(!g.L.mons.some(inside))
    g.L.mons.length = 0; g.p.x = v.ox; g.p.y = v.oy; g.look()
    const goal = v.y0 * g.L.w + v.x0
    assert.equal(g.path(c => c === goal, 1, 0), null, 'closed means closed')
    assert.equal(g.move(v.x - v.ox, v.y - v.oy), false)
    g.rnd = () => 0
    assert.ok(g.crack()); assert.ok(g.path(c => c === goal, 1, 0))
  }
})

test('two mistakes lock a terminal and raise the alarm, and a terminal opens a jammed vault', () => {
  const g = start(); g.enter('d2', '<'); g.L.mons.length = 0
  const v = g.L.vault, f = g.L.feats.find(q => q.k === 'term')
  Object.assign(g.p, { x: v.ox, y: v.oy }); g.look(); g.rnd = () => .999
  g.crack(); assert.equal(g.L.mons.length, 0); g.crack(); assert.equal(v.bad, 2); assert.ok(g.L.mons.some(m => m.k === 'sentry'))
  assert.equal(g.crack(), false)
  g.L.mons.length = 0; Object.assign(g.p, { x: f.x, y: f.y }); g.rnd = () => 0
  assert.ok(g.jobs().every(j => j.odds > 0 && j.odds < 1 && HACKS[j.k]))
  assert.ok(g.hack('vault')); assert.equal(v.shut, 0); assert.ok(!g.jobs().some(j => j.k === 'vault'))
  g.rnd = () => .999; g.hack('map'); g.hack('map'); assert.equal(g.hack('map'), false)
})

test('gas spreads, stays behind a closed door, burns when shot, and spares the sealed', () => {
  const g = start({ cls: 'xeno' }), L = g.L; L.mons.length = 0; L.feats = []
  L.g.fill(T.WALL); for (let y = 2; y < 9; y++) for (let x = 2; x < 9; x++) L.g[y * L.w + x] = T.FLOOR
  L.g[5 * L.w + 9] = T.DOOR; L.g[5 * L.w + 10] = T.FLOOR
  Object.assign(g.p, { x: 5, y: 5, hp: 25 }); g.look()
  g.release('co2', 5, 5, 60); g.wait(); g.wait(); g.wait()
  assert.ok(g.gas('co2', { x: 7, y: 5 }) > 0); assert.equal(g.gas('co2', { x: 10, y: 5 }), 0); assert.ok(g.p.hp < 25, 'a jumpsuit does not help')
  g.p.s = 'padded'; const hp = g.p.hp; g.wait(); assert.ok(g.p.hp >= hp)
  g.release('o2', 5, 5, 300); g.wait(); assert.equal(g.gas('co2', g.p), 0, 'oxygen clears it')
  delete L.air; Object.assign(g.p, { x: 2, y: 2, g: 'pistol' }); g.p.items.cells = 1
  const m = g.make('mummy', 7, 7, { hp: 500, mhp: 500 }); g.look(); g.release('fuel', 7, 7, 9)
  assert.ok(g.fire(m.id)); assert.equal(g.gas('fuel', m), 0); assert.ok(g.fx.some(f => f.k === 'blaze')); assert.ok(m.hp < 494)
})

test('each class can change the air, for energy', () => {
  for (const cls of Object.keys(CLASSES)) {
    const g = start({ cls }); g.L.mons.length = 0
    const s = g.near(g.p.x + 3, g.p.y, 2), m = g.make('clone', s.x, s.y); g.look(); const en = g.p.en
    assert.ok(g.breathe(m.id), cls); assert.ok(Object.keys(g.L.air).length, cls); assert.ok(g.p.en < en)
  }
})

test('radiation mutates, iodine undoes it, and both survive a save', () => {
  const g = start(), hp = g.p.mhp, en = g.p.men
  g.dose(1000); assert.ok(Object.keys(g.p.mut).length > 3); assert.ok(g.p.rad < TUNE.mutateAt)
  for (const [k, n] of Object.entries(g.p.mut)) assert.ok(n <= MUTATIONS[k].max)
  const back = new Game({ mode: 'shifting', cls: 'marine', save: g.save() }); assert.deepEqual(back.p.mut, g.p.mut)
  for (const k of Object.keys(g.p.mut)) while (g.p.mut[k]) g.shift(k, -1)
  assert.equal(g.p.mhp, hp); assert.equal(g.p.men, en)
  g.shift('bones', 1); g.p.items.purge = 1; g.use('purge'); assert.equal(g.mut('bones'), 0)
})

test('iodine undoes one mutation at random, the serum only the bad ones', () => {
  const lost = new Set()
  for (let dice = 0; dice < 40; dice++) {
    const g = start({ dice }); g.L.mons.length = 0
    g.p.mut = {}; g.shift('bones', 1); const good = Object.keys(MUTATIONS).find(k => MUTATIONS[k].up); g.shift(good, 1)
    g.p.items.purge = 1; assert.ok(g.use('purge')); assert.equal(Object.keys(g.p.mut).filter(k => g.p.mut[k]).length, 1)
    lost.add(g.mut('bones') ? 'good' : 'bad')
  }
  assert.equal(lost.size, 2, 'it can take either kind')
  const g = start(); g.L.mons.length = 0; g.p.rad = 0; g.p.items.purge = g.p.items.serum = 1
  assert.ok(!g.use('purge')); assert.ok(!g.use('serum')); assert.equal(g.p.items.purge + g.p.items.serum, 2, 'neither is wasted')
  for (const k of Object.keys(MUTATIONS)) g.shift(k, 1)
  assert.ok(g.use('serum'))
  for (const k of Object.keys(MUTATIONS)) assert.equal(!!g.mut(k), !!MUTATIONS[k].up, k)
})

test('each past has its own condition, dealt by the seed', () => {
  const seen = new Set()
  for (let seed = 1; seed < 40; seed++) {
    const g = start({ seed }), deal = Object.keys(ERAS).map(e => g.condition(e))
    assert.equal(new Set(deal).size, deal.length); assert.deepEqual(deal, Object.keys(ERAS).map(e => start({ seed, dice: 3 }).condition(e)))
    deal.forEach(k => seen.add(k))
  }
  assert.deepEqual([...seen].sort(), Object.keys(CONDITIONS).sort())
})

test('every condition does what the gate says', () => {
  const visit = (k, key) => { const g = start(); g.condition = () => k; g.enter(key, '<'); return g }
  const count = (g, d) => g.L.mons.filter(m => m.disp === d).length
  for (const era of ['ochre', 'pale', 'verdant']) {
    const plain = visit(null, era + ':1')
    assert.ok(count(visit('herds', era + ':1'), 'n') > count(plain, 'n'))
    const w = visit('wreck', era + ':1'); assert.equal(w.L.items.length, plain.L.items.length + 3); assert.ok(count(w, 'h') > count(plain, 'h'))
    assert.ok(visit('quiet', era + ':1').L.mons.every(m => m.disp !== 'h' || m.asleep || MON[m.k].elite))
    assert.deepEqual(visit('storm', era + ':1').L.g, plain.L.g, 'the map itself does not move')
  }
  const s = visit('storm', 'ochre:1'); assert.ok(!s.sees({ x: s.p.x + 6, y: s.p.y }) && !s.sees({ x: s.p.x, y: s.p.y + 6 }))
  const f = visit('flare', 'pale:1'), r = f.p.rad; f.L.mons.length = 0; for (let i = 0; i < 10; i++) f.wait(); assert.ok(f.p.rad > r)
  const raid = visit('raid', 'pale:2'); assert.ok(raid.L.raid > 0); raid.L.mons.length = 0; raid.raid(); assert.ok(count(raid, 'h') > 0); assert.equal(raid.L.raid, 0)
  for (const k of Object.keys(CONDITIONS)) { const g = visit(k, 'cinder:2'), b = new Game({ save: g.save() }); assert.equal(b.L.cond, k); assert.ok(b.S.over || b.wait() !== undefined) }
})

test('a noisemaker pulls hostile creatures off you', () => {
  const g = start(), L = g.L
  L.mons.length = 0; L.g.fill(T.FLOOR); L.feats.length = 0; Object.assign(g.p, { x: 4, y: 4 }); g.p.items.lure = 1
  const m = g.make('mummy', 8, 9); g.look()
  assert.ok(!g.use('lure')); assert.ok(!g.lob('lure', 30, 30)); assert.equal(g.p.items.lure, 1)
  const far = cheb(m, { x: 10, y: 4 }); assert.ok(g.lob('lure', 10, 4)); assert.equal(g.p.items.lure, 0)
  for (let i = 0; i < 4; i++) g.wait()
  assert.ok(cheb(m, { x: 10, y: 4 }) < far); assert.ok(!m.aware)
  for (let i = 0; i < 12; i++) g.wait(); assert.ok(!g.lured(m), 'it wears off')
})

test('a line remembers you only in later pasts, and greets you by it', () => {
  for (const K of Object.values(KIN)) {
    for (const [e, list] of Object.entries(K.line)) { assert.ok(AGES.includes(e)); for (const k of list) assert.ok(MON[k] && MON[k].disp !== 'h', k) }
    for (const e of Object.keys(K.heir)) { assert.ok(K.line[e] && K.hi[e] && K.lo[e] && MON[K.heavy[e]], e); assert.ok(AGES.some(a => K.line[a] && AGES.indexOf(a) < AGES.indexOf(e))) }
  }
  for (const [f, K] of Object.entries(KIN)) for (const era of Object.keys(K.heir)) {
    const before = AGES.find(e => K.line[e]), keys = era === 'dock' ? ['dock'] : [era + ':1', era + ':2']
    const visit = (n, key) => { const g = start(); g.condition = () => null; g.S.deeds = n ? { [f]: { [before]: n } } : undefined; g.enter(key, '<'); return g }
    for (const key of keys) {
      const plain = visit(0, key), good = visit(3, key), bad = visit(-3, key), mine = (g, d) => g.L.mons.filter(m => K.line[era].includes(m.k) && m.disp === d).length
      assert.equal(shape(visit(1, key)), shape(plain), 'one small deed is not enough')
      assert.deepEqual(good.L.g, plain.L.g); assert.equal(plain.L.kin, undefined)
      assert.equal(mine(good, 'h') + mine(good, 'n'), 0); assert.equal(mine(bad, 'f'), 0)
      assert.equal(good.L.mons.length - plain.L.mons.length, key.endsWith(':2') ? 0 : 1, key); assert.equal(bad.L.mons.length - plain.L.mons.length, key.endsWith(':1') ? 0 : 2, key)
      assert.ok(good.S.log.some(l => l.m === K.hi[era])); assert.ok(bad.S.log.some(l => l.m === K.lo[era]))
      assert.equal(new Game({ save: bad.save() }).L.kin[f], -1)
    }
  }
  const g = start(); g.S.deeds = { people: { kestrel: 3 } }
  assert.equal(g.regard('people', 'ochre'), 0, 'the past cannot remember the future'); assert.equal(g.regard('people', 'dock'), 1)
})

test('talking is a kindness, killing is a wrong, and a creature that starts it is fair game', () => {
  const at = () => { const g = start(); g.condition = () => null; g.enter('verdant:1', '<'); g.L.mons.length = 0; g.S.deeds = {}; return g }
  const near = g => g.near(g.p.x, g.p.y, 1), sum = g => g.standing('herd', 'pale')
  let g = at(), s = near(g); g.talk(g.make('quokka', s.x, s.y)); assert.equal(sum(g), 1)
  g = at(); s = near(g); let m = g.make('turtle', s.x, s.y, { native: 1 }); g.provoke(m); assert.equal(sum(g), -1); g.hurt(m, 9999); assert.equal(sum(g), -3)
  g = at(); s = near(g); m = g.make('hornet', s.x, s.y, { native: 1, disp: 'h' }); g.hurt(m, 9999); assert.equal(sum(g), 0)
  g = at(); s = near(g); m = g.make('lizard', s.x, s.y, { native: 1 }); g.hurt(m, 9999); assert.deepEqual(g.S.deeds, {})
  g.p.items.ration = 1; g.look(); s = near(g); m = g.make('turtle', s.x, s.y); g.look(); assert.ok(g.use('ration', m.id)); assert.equal(sum(g), 1)
})

test('a run saved before any of this still loads and plays', () => {
  const g = start(), old = JSON.parse(g.save()); delete old.p.rad; delete old.p.mut; delete old.p.seal
  for (const L of Object.values(old.levels)) L.feats = L.feats.filter(f => !['term', 'tank', 'leak', 'seep'].includes(f.k))
  const b = new Game({ save: JSON.stringify(old) }); assert.ok(b.wait()); b.enter('d2', '<'); assert.ok(b.wait()); assert.ok(b.p.rad >= 0); assert.ok(Number.isFinite(b.ac() + b.stealth() + b.p.hp))
})

test('whole runs finish without getting stuck', async () => {
  const { playRun } = await import('./tenth-orbit-bot.mjs')
  for (const cls of Object.keys(CLASSES)) for (let i = 0; i < 3; i++) {
    const r = playRun(new Game({ mode: i ? 'shifting' : 'fixed', cls, seed: 40 + i, dice: i }), { route: i })
    assert.ok(['won', 'dead', 'burn'].includes(r.k), JSON.stringify(r))
  }
})

test('the machines on Kestrel work once each on a deck, and say what they are', () => {
  const g = start({ cls: 'engineer' }), L = g.L, kinds = new Set()
  g.L.mons = []
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const r = g.rig(x, y); if (r) { assert.ok(r.n && r.d, 'every machine has a name and a use'); kinds.add(r.k) } }
  assert.ok(kinds.has('power'), 'deck 1 has a dynamo')
  const at = k => { for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const r = g.rig(x, y), s = r && r.k === k && g.near(x, y, 1); if (s && cheb(s, r) <= 1) { g.p.x = s.x; g.p.y = s.y; g.look(); return r } } }
  at('power'); g.p.en = 1; const cells = g.p.items.cells || 0
  assert.ok(g.rigs().some(r => r.k === 'power' && !r.spent))
  assert.ok(g.operate('power')); assert.equal(g.p.en, g.p.men); assert.equal(g.p.items.cells, cells + 4)
  assert.ok(g.rigs().find(r => r.k === 'power').spent, 'it is drained'); g.p.en = 1; assert.equal(g.operate('power'), false, 'once per deck')
  if (at('cold')) {
    assert.equal(g.operate('cold'), false, 'nothing to freeze, so it is not wasted'); assert.ok(!g.rigs().find(r => r.k === 'cold').spent)
    const s = g.near(g.p.x, g.p.y, 3), m = g.make('clone', s.x, s.y); g.look()
    if (g.sees(m)) { assert.ok(g.operate('cold')); assert.ok(m.stun > 0, 'it freezes') }
  }
})

test('energy comes back from new ground far more than from waiting', () => {
  const g = start({ cls: 'engineer' }); g.L.mons = []; g.p.hp = g.p.mhp = 500
  g.p.en = 0; for (let i = 0; i < 40; i++) g.wait()
  const still = g.p.en
  assert.ok(still < g.p.men * .15, 'waiting 40 turns restores little')
  g.p.en = 0; for (let i = 0; i < 40; i++) g.exploreStep()
  assert.ok(g.p.en > still * 3, `exploring restores more: ${g.p.en} against ${still}`)
  const seen = g.L.seen.slice(), en = g.p.en; g.reveal(); g.look()
  assert.ok(g.p.en - en < 1, 'a map from a terminal is not exploring')
})

test('every past has a rough difficulty, and it rises with each part you hold', () => {
  const g = start(), now = Object.keys(ERAS).map(k => g.risk(k))
  for (const v of now) assert.ok(v > 0 && Number.isFinite(v))
  assert.ok(g.risk('kestrel') < g.risk('cinder'), 'yesterday is gentler than the molten moon')
  g.S.parts.push('pale'); assert.ok(g.risk('cinder') > now[5])
})

test('a turret that fires through your square can hit you', () => {
  const g = start({ cls: 'engineer' }); g.L.mons = []
  // a clear row of five: turret, you, gap, gap, foe
  const L = g.L; let row = null
  for (let y = 0; y < L.h && !row; y++) for (let x = 0; x + 4 < L.w && !row; x++) if ([0, 1, 2, 3, 4].every(i => PASS[g.tile(x + i, y)] && !g.feat(x + i, y))) row = { x, y }
  g.p.x = row.x + 1; g.p.y = row.y
  const t = g.make('turret', row.x, row.y, { disp: 'f', aware: true }), foe = g.make('clone', row.x + 4, row.y, { aware: true }); g.look()
  assert.ok(g.between(t, foe)); assert.ok(!g.between(foe, { x: row.x + 4, y: row.y }))
  const hp = g.p.hp, fhp = foe.hp; g.rnd = () => 0; g.ally(t)
  assert.ok(g.p.hp < hp, 'the shot finds you'); assert.equal(foe.hp, fhp)
  g.p.y = row.y; g.p.x = row.x + 1; const hp2 = g.p.hp; g.rnd = () => .9; g.ally(t); assert.equal(g.p.hp, hp2, 'most shots pass')
})

test('a rest has a price, can stop part way, and the report says why you stood still', () => {
  const g = start(); g.L.mons = []
  g.p.hp = g.p.mhp * .25
  const full = g.mendCost(), part = g.mendCost(.6)
  assert.ok(Math.abs(full - .75 * TUNE.regenTurns) < 1); assert.ok(part > 0 && part < full); assert.equal(g.mendCost(.2), 0)
  const t = g.S.time; while (g.canMend(.6)) g.autoStep(.6)
  assert.ok(g.p.hp >= g.p.mhp * .6 && g.p.hp < g.p.mhp * .7, 'it stops at 60%'); assert.ok(Math.abs(g.S.time - t - part) <= 2, 'and costs what it said')
  assert.ok(Math.abs(g.S.rep.why.heal - (g.S.time - t)) < 1e-9)
  const { x, y } = g.p; g.autoStep(0); assert.ok(g.p.x !== x || g.p.y !== y, 'explore now does not wait')
  g.wait('rest'); g.wait(); assert.equal(g.S.rep.why.rest, 1); assert.ok(g.S.rep.idle > g.S.rep.why.heal + 1)
})

test('opening a door takes a turn of its own', () => {
  const g = start(); g.L.mons = []
  const L = g.L; let d = null
  for (let i = 0; i < L.g.length && !d; i++) if (L.g[i] === T.DOOR) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i % L.w - dx, y = ((i / L.w) | 0) - dy; if (g.tile(x, y) === T.FLOOR && !d) d = { x, y, dx, dy } }
  g.p.x = d.x; g.p.y = d.y; g.look()
  const t = g.S.time; assert.ok(g.move(d.dx, d.dy))
  assert.deepEqual([g.p.x, g.p.y], [d.x, d.y], 'you have not moved yet'); assert.equal(g.tile(d.x + d.dx, d.y + d.dy), T.OPEN); assert.ok(g.S.time > t)
  assert.ok(g.move(d.dx, d.dy)); assert.deepEqual([g.p.x, g.p.y], [d.x + d.dx, d.y + d.dy])
})

test('spare gear can be salvaged for power cells, and worn gear cannot', () => {
  const g = start(), p = g.p
  p.pack.push('cutlass'); const cells = p.items.cells || 0, t = g.S.time
  assert.ok(!g.salvage(p.w), 'not what is in your hand'); assert.ok(!g.salvage('plasma'), 'not what you do not have')
  assert.ok(g.salvage('cutlass'))
  assert.equal(p.items.cells, cells + TUNE.salvage); assert.ok(!p.pack.includes('cutlass')); assert.ok(g.S.time > t, 'it takes a turn')
  assert.ok(!g.salvage('cutlass'))
})

test('you choose where a frag charge goes, and a long throw can land a tile off', () => {
  const field = (seed) => { const g = start({ dice: seed }), L = g.L; L.mons.length = 0; L.g.fill(T.FLOOR); L.feats.length = 0; L.items.length = 0; Object.assign(g.p, { x: 4, y: 4 }); g.p.items.nade = 1; g.look(); return g }
  const g = field(9)
  assert.equal(g.scatter(5, 4), 0); assert.ok(Math.abs(g.scatter(10, 4) - 5 * TUNE.scatter) < 1e-9); assert.ok(g.scatter(12, 4) <= .4)
  assert.ok(!g.lob('nade', 40, 40)); assert.equal(g.p.items.nade, 1)
  // An empty tile is a fine place to aim.
  const m = g.make('mummy', 8, 4), hp = m.hp; g.look()
  assert.ok(g.lob('nade', 7, 4)); assert.equal(g.p.items.nade, 0); assert.ok(m.hp < hp || !g.L.mons.includes(m), 'the blast reaches the next tile')
  // Next to you it always lands where you aim, and catches you too.
  const near = field(3), was = near.p.hp; near.lob('nade', 5, 4); assert.ok(near.p.hp < was)
  // Over many long throws some land wide, most do not, and never more than a tile off.
  let wide = 0
  for (let i = 0; i < 200; i++) {
    const q = field(100 + i); q.lob('nade', 10, 4)
    const boom = q.fx.find(f => f.k === 'boom'); assert.ok(cheb(boom, { x: 10, y: 4 }) <= 1)
    wide += cheb(boom, { x: 10, y: 4 })
  }
  assert.ok(wide > 30 && wide < 90, `about 25% of 6 tile throws go wide, got ${wide} of 200`)
  // Thrown at a creature, it is the same throw at its tile.
  const old = field(5), t = old.make('mummy', 6, 4); old.look(); assert.ok(old.use('nade', t.id)); assert.equal(old.p.items.nade, 0)
})

// ---- money
const atShop = (o = {}) => { const g = start(o); g.enter('hub', '<'); const f = g.L.feats.find(q => q.k === 'shop'); Object.assign(g.p, { x: f.x, y: f.y }); g.look(); return [g, f] }

test('coins lie on every level but the last, and a vending unit stands on Deck 3 and once in each past', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const g = start({ seed, cls: 'engineer' }), coins = () => g.L.items.filter(i => i.k === 'coin'), unit = () => g.L.feats.filter(f => f.k === 'shop')
    assert.ok(coins().length >= 3, 'Deck 1 has coins'); assert.equal(unit().length, 0)
    g.enter('hub', '<'); assert.equal(unit().length, 1); assert.ok(unit()[0].stock.length > 5)
    for (const e of Object.keys(ERAS)) {
      let n = 0
      for (const d of [1, 2]) { g.enter(`${e}:${d}`, '<'); n += unit().length; assert.ok(coins().length >= 3, `${e}:${d} seed ${seed} has coins`); for (const c of coins()) assert.ok(c.n > 0 && g.L.g[c.y * g.L.w + c.x] === T.FLOOR && !g.sealed(c.x, c.y)) }
      assert.equal(n, 1, `${e} seed ${seed} has one unit`)
    }
    g.enter('dock', '<'); assert.equal(coins().length + unit().length, 0)
  }
  // Coming back does not lay them out again.
  const g = start(); const n = g.L.items.length; g.enter('d2', '<'); g.enter('d1', 'next'); assert.equal(g.L.items.length, n)
})

test('walking over coins picks them up, and they are not ammunition', () => {
  const g = start(), c = g.L.items.find(i => i.k === 'coin')
  Object.assign(g.p, { x: c.x, y: c.y }); g.pickup()
  assert.equal(g.coins(), c.n); assert.equal(g.round(), 'cells'); assert.equal(g.worth('coin'), 0)
})

test('a vending unit sells for coins, takes no time, and will not sell what you cannot afford', () => {
  const [g, f] = atShop(), p = g.p, t = g.S.time
  const i = f.stock.findIndex(o => o.k === 'stim'), stims = p.items.stim || 0
  assert.ok(!g.buy(i), 'no coins yet'); assert.equal(p.items.stim || 0, stims)
  p.items.coin = 1000
  assert.ok(g.buy(i)); assert.equal(p.items.stim, stims + 1); assert.equal(p.items.coin, 1000 - SHOP.price.stim); assert.equal(g.S.time, t)
  const left = f.stock[i].n; for (let q = 0; q < left; q++) assert.ok(g.buy(i)); assert.ok(!g.buy(i), 'sold out')
  const c = f.stock.findIndex(o => o.k === 'cells'), cells = p.items.cells || 0
  assert.ok(g.buy(c)); assert.equal(p.items.cells, cells + SHOP.lot.cells, 'cells come by the box')
  const gi = f.stock.findIndex(o => o.gear), k = f.stock[gi].gear, was = p.items.coin
  assert.ok(g.buy(gi)); assert.ok(p.pack.includes(k)); assert.equal(p.items.coin, was - SHOP.gear[GEAR[k].tier])
  f.stock[gi].n = 1; assert.ok(!g.buy(gi), 'never a second one, which would only be stripped for cells'); assert.equal(p.items.coin, was - SHOP.gear[GEAR[k].tier])
  // Away from the unit nothing trades.
  p.x++; assert.ok(!g.buy(c)); assert.ok(!g.sell('stim')); assert.ok(!g.upgrade('bore'))
})

test('a vending unit pays a fifth of its price, and never for what you have on', () => {
  const [g] = atShop(), p = g.p
  p.pack.push('cutlass'); p.items.stim = 2
  assert.ok(g.sell('cutlass')); assert.equal(g.coins(), Math.floor(SHOP.gear[1] * SHOP.back)); assert.ok(!p.pack.includes('cutlass'))
  assert.ok(!g.sell('cutlass')); assert.ok(!g.sell(p.w), 'not what is in your hand'); assert.ok(!g.sell('cells'), 'cells are worth too little')
  const was = g.coins(); assert.ok(g.sell('stim')); assert.equal(p.items.stim, 1); assert.equal(g.coins(), was + Math.floor(SHOP.price.stim * SHOP.back))
  // Buying and selling back always loses money.
  for (const k of Object.keys(SHOP.price)) assert.ok(g.worth(k) < SHOP.price[k])
})

test('upgrades cost more each level, stop at their limit, and change your numbers', () => {
  const [g] = atShop(), p = g.p
  p.items.coin = 5000
  const dmg = g.gunDmg(), acc = g.hitGun(), melee = g.meleeDmg(), ac = g.ac()
  assert.equal(g.upCost('bore'), UPGRADES.bore.cost)
  assert.ok(g.upgrade('bore')); assert.equal(p.items.coin, 5000 - UPGRADES.bore.cost); assert.equal(g.upCost('bore'), 2 * UPGRADES.bore.cost); assert.equal(g.gunDmg(), dmg + 2)
  for (let i = 1; i < UPGRADES.bore.max; i++) assert.ok(g.upgrade('bore'))
  assert.ok(!g.upgrade('bore'), 'at its limit'); assert.equal(g.gunDmg(), dmg + 2 * UPGRADES.bore.max)
  assert.ok(g.upgrade('sight') && g.upgrade('edge') && g.upgrade('weave'))
  assert.equal(g.hitGun(), acc + 2); assert.equal(g.meleeDmg(), melee + 2); assert.equal(g.ac(), ac + 1)
  p.items.coin = 0; assert.ok(!g.upgrade('feed'))
  // They stay with you when the gun changes.
  p.g = 'carbine'; assert.ok(Math.abs(g.gunDmg() - (dmg + 2 * UPGRADES.bore.max + GEAR.carbine.dmg - GEAR.pistol.dmg)) < 1e-9)
})

test('the Deck 3 unit restocks when a part comes back', () => {
  const [g, f] = atShop()
  g.p.items.coin = 1000
  const i = f.stock.findIndex(o => o.k === 'stim'); while (f.stock[i].n) g.buy(i)
  g.enter('d2', 'next'); g.enter('hub', '<'); assert.equal(f.stock[i].n, 0, 'not just for leaving')
  g.S.parts.push('pale'); g.enter('d2', 'next'); g.enter('hub', '<')
  assert.ok(g.L.feats.find(q => q.k === 'shop').stock.find(o => o.k === 'stim').n > 0)
})

test('special rounds load themselves, are used before cells, and do what they say', () => {
  const field = k => { const g = start({ dice: 3 }), L = g.L; L.mons.length = 0; L.g.fill(T.FLOOR); L.feats.length = 0; L.items.length = 0; Object.assign(g.p, { x: 4, y: 4 }); g.take({ k, n: 2 }); g.p.hp = g.p.mhp = 1e7; const m = g.make('garg', 7, 4, { aware: true }); m.hp = m.mhp = 99999; g.look(); return [g, m] }
  const [g, m] = field('hot'), p = g.p, cells = p.items.cells
  assert.equal(g.round(), 'hot'); assert.equal(g.shots(), 2)
  g.fire(m.id); g.fire(m.id); assert.equal(p.items.hot, 0); assert.equal(p.items.cells, cells, 'cells untouched')
  assert.equal(g.round(), 'cells'); g.fire(m.id); assert.equal(p.items.cells, cells - 1)
  // You can go back to plain cells, and to the rounds again.
  g.take({ k: 'shock', n: 3 }); assert.equal(g.round(), 'shock'); assert.ok(g.load('cells')); assert.equal(g.round(), 'cells'); assert.ok(g.load('shock')); assert.ok(!g.load('stim')); assert.ok(!g.load('pierce'), 'none to load')
  // With no cells left the gun takes whatever rounds there are.
  p.items.cells = 0; g.load('cells'); assert.equal(g.round(), 'shock')
  // Overcharged cells hit half again as hard, piercing rounds ignore armor, shock rounds stun.
  const avg = (k, n = 300) => { const [g, m] = field(k); g.p.items[k] = n; g.p.items.cells = n; if (k === 'cells') g.load('cells'); let stuns = 0; for (let i = 0; i < n; i++) { m.stun = 0; g.fire(m.id); stuns += m.stun > 0 } return [(99999 - m.hp) / n, stuns / n] }
  const [plain] = avg('cells'), [hot] = avg('hot'), [pierce] = avg('pierce'), [, stun] = avg('shock')
  assert.ok(hot > plain * 1.3, `hot ${hot} against ${plain}`); assert.ok(pierce > plain * 1.1, `pierce ${pierce} against ${plain}`); assert.ok(stun > .2 && stun < .5, `stun ${stun}`)
})

test('the recycler and the twin feed save rounds and fire twice', () => {
  const g = start({ dice: 4 }), L = g.L, p = g.p; L.mons.length = 0; L.g.fill(T.FLOOR); L.feats.length = 0; L.items.length = 0; Object.assign(p, { x: 4, y: 4 })
  const m = g.make('garg', 7, 4, { aware: true }); m.hp = m.mhp = 999999; p.hp = p.mhp = 1e7; g.look()
  p.items.cells = 400; p.up = { feed: 2, twin: 2 }
  for (let i = 0; i < 400 && p.items.cells; i++) g.fire(m.id)
  assert.ok(p.items.cells > 140 && p.items.cells < 260, `half the shots should be free, ${p.items.cells} left`)
  assert.ok(g.S.log.some(l => /twin feed/.test(l.m)))
})

test('a run saved before money existed still loads, and gets coins on its next level', () => {
  const g = start(); delete g.p.items.coin; delete g.L.mart; g.L.items = g.L.items.filter(i => i.k !== 'coin')
  const h = new Game({ save: g.save() })
  assert.equal(h.coins(), 0); assert.equal(h.up('bore'), 0); assert.equal(h.round(), 'cells')
  h.enter('d2', '<'); assert.ok(h.L.items.some(i => i.k === 'coin'))
})
