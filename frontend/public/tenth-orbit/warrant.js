// The Tenth Orbit: Warrant, the boss mode. Three acts, each two short levels and a boss.
// Its tables and its rules live here, on top of the engine. Nothing in this file runs in
// an escape run, and it rolls its own seed streams, so the maps people know do not move.
(() => {
'use strict'
const { Game, parseMap, generate, T, PASS, DIRS, cheb, mulberry, hash, the, The } = globalThis.TO
const { TUNE, MON, ITEM, ERAS, CONDITIONS } = globalThis.TO_DATA
const clamp = (v, a, b) => v < a ? a : v > b ? b : v

// Balance numbers for this mode only. test/tenth-orbit-warrant-sim.mjs plays full runs against these.
const WT = {
  monHp: 1.6, monDmg: 1.7,                    // creature scaling, set apart from the escape game's
  dims: { w: 40, h: 24, floor: 170, far: 18 }, // a short level
  danger: [[1, 1.8, 2.6], [3.4, 4.2, 5], [5.8, 6.6, 7.6]],   // by act, then first level, second level, boss
  grace: 210,        // turns on a level before the alert first steps up
  alertTurns: 70,    // turns for each step after that
  alertMax: 5,
  cells: 16,         // power cells issued with the warrant
  // and what each class is issued on top, to even out a mode that is all fighting
  kit: { marine: {}, engineer: {}, xeno: { stasis: 1, stim: 1, nade: 1 }, ghost: { cloak: 2, stim: 1, blink: 1 } },
  mend: .5,          // share of your health a served warrant gives back
}

// What is behind a door. One is offered with each route.
const ROOM = {
  plain:  { n: 'Service way', d: 'Nothing out of the ordinary.' },
  armory: { n: 'Armory', d: 'A better weapon or suit than this place usually gives, 8 power cells and a frag charge.' },
  medbay: { n: 'Field medic', d: 'A medic who will heal you fully, once, and two stims.' },
  vault:  { n: 'Vault', d: 'A locked vault with three finds in it, and a terminal that can open it.' },
  hot:    { n: 'Hot zone', d: 'Half again as many hostiles, all awake. Every creature is worth 50% more XP, and there is more to find.' },
}
// The conditions a route can carry. Most are the escape game's, as they stand.
const COND = {
  storm: {}, flare: {}, thick: {}, hunt: {}, herds: {},
  quiet: { down: 'The alert climbs twice as fast there.', set: { loud: 2 } },
}

// What a boss leaves behind. You keep one of its three.
const TROPHY = {
  targeting: { n: 'Targeting core', d: 'Your guns do 3 more damage and are 4 points more accurate.' },
  escort:    { n: 'Escort protocol', d: 'A security orb fights beside you. A new one joins you on every level.' },
  plating:   { n: 'Lockdown plating', d: '+4 armor, and nothing can slow you.' },
  seal:      { n: 'Royal seal', d: 'Once on each level, a blow that would kill you leaves you on 1 health instead.' },
  rites:     { n: 'Burial rites', d: 'Every hostile that dies heals you for 6% of your health.' },
  hourglass: { n: 'Grave hourglass', d: 'Two more rewinds.' },
  ember:     { n: 'Ember blood', d: 'Fire does half damage to you and never keeps burning. +4 melee damage.' },
  stride:    { n: 'Tyrant’s stride', d: 'You act 16% faster.' },
  heart:     { n: 'Molten heart', d: '+15 health and +4 energy.' },
}

// The marked squares each kind of attack leaves, in words, for the screen.
const MARK = {
  lane:  { n: 'Firing lane', d: 'The Warden fires down every marked square when the count runs out. Step out of the lane.' },
  wave:  { n: 'Shockwave', d: 'The Buried King strikes every marked square when the count runs out. Get clear of him.' },
  raise: { n: 'Stirring grave', d: 'One of the shrouded dead climbs out when the count runs out. Stand on the grave and break its seal to stop it.' },
  charge: { n: 'Charge', d: 'The tyrant runs this line when the count runs out. Step aside. If it ends at a wall, he is stunned.' },
  erupt: { n: 'Eruption', d: 'Fire bursts from every marked square when the count runs out, and the ground keeps burning.' },
}

// Arenas. The marks of the hand-built decks, and: B boss, X the way out once it is dead,
// g grave, F fuel tank, O oxygen tank. In Cinder, ~ is lava.
const BOSS = {
  warden: {
    // Its decks use the crypt builder: rooms, corridors and doors are what a station is.
    era: 'kestrel', land: 'Kestrel, Cargo Decks', hall: 'Kestrel, Docking Ring', look: 'station', style: 'crypt', hue: '#bfe0ff',
    spawn: { h: [['rat', 2], ['clone', 3], ['sentry', 3], ['keeper', 2], ['loader', 1]], n: [['drone', 2], ['dockhand', 2]], f: [['crew', 2], ['medic', 1]] },
    hp: 6.5, adds: 'sentry', fit: { term: 1, tank: 2 }, trophies: ['targeting', 'escort', 'plating'],
    hail: 'The Warden turns to face you. NOBODY LEAVES, it says, to nobody in particular.',
    turn: ['The Warden seals the ring. Blast doors drop across every side room it can spare.', 'The Warden stops aiming and starts sweeping. Its lanes cross now.'],
    brief: 'Kestrel’s caretaker. It marks a firing lane before it shoots down it, and calls security orbs.',
    arena: `
        ===========
    #####.........#####
  ###.................###
  #.....C.........C.....#
###..........B..........###
#i.+.....F.......F.....+.i#
###.....................###
  #....##.........##....#
  #....##....X....##....#
  #.....................#
  #..C......O......C....#
  ###.................###
    #####....<....#####
        ===========`,
  },
  king: {
    era: 'tomb', land: 'Necropolis Moon', hall: 'The Royal Vault', look: 'tomb', style: 'crypt', hue: '#ffe066',
    spawn: ERAS.tomb.spawn, hp: 4, adds: 'mummy', fit: { term: 1, seep: ['co2', 1] }, trophies: ['seal', 'rites', 'hourglass'],
    hail: 'The Buried King rises from his seat. He has waited three thousand years for someone to be angry at.',
    turn: ['The Buried King calls two names at a time now.', 'The Buried King drops the ceremony. The graves answer faster.'],
    brief: 'He raises the shrouded dead from the graves around his vault, and strikes the ground around himself.',
    arena: `
    ###############
  ###.g....B....g.###
  #.................#
###..T...........T..###
#.....................#
#.g.......X.........g.#
#.....................#
###..T...........T..###
  #.................#
  ###.g....<....g.###
    ###############`,
  },
  tyrant: {
    era: 'cinder', land: 'Cinder', hall: 'The First Fire', look: 'lava', style: 'lava', hue: '#ff7a3a',
    spawn: ERAS.cinder.spawn, hp: 6, adds: 'hound', fit: { tank: 1, seep: ['fuel', 1] }, trophies: ['ember', 'stride', 'heart'],
    hail: 'The salamander tyrant uncoils from the fire. Everything near it is his, and now that includes you.',
    turn: ['The tyrant’s scales split and glow. The ground burns where he runs.', 'The tyrant roars, and the floor answers. Fire is coming up through it.'],
    brief: 'He charges in a straight line and leaves the ground burning. Bait him into a wall.',
    arena: `
   #################
 ###...~~.....~~...###
 #.....~~..B..~~.....#
 #...................#
##..T.............T..##
#.........X...........#
#..~~.............~~..#
#..~~....T...T....~~..#
##...................##
 #....F.........F....#
 ###......<.......###
   ###############`,
  },
}
for (const [k, B] of Object.entries(BOSS)) B.def = { ...MON[k], boss: 1, elite: 1 }

class Warrant extends Game {
  start() {
    const S = this.S, p = this.p, chain = Object.keys(BOSS), r = mulberry(hash(S.seed + '/warrant'))
    for (let i = chain.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[chain[i], chain[j]] = [chain[j], chain[i]] }
    S.limit = 1e9   // nothing burns up here
    S.w = { chain, act: 0, stage: 0, alert: 0, tro: [], plans: {}, n: 0 }
    // Everyone is armed for this.
    if (p.g === 'none') { p.g = 'pistol'; this.letter('pistol') }
    for (const [k, n] of Object.entries({ cells: WT.cells, ...WT.kit[S.cls] })) { p.items[k] = (p.items[k] || 0) + n; this.letter(k) }
    this.enter(this.plan('level', 'plain', null), '<')
    this.say(`Three warrants, three things that should not exist. ${The(MON[chain[0]])}, then ${the(MON[chain[1]])}, then ${the(MON[chain[2]])}.`, 'time')
    this.muse('start', 'Two levels, then the one I came for. Three times over. Nobody said to hurry, but they will notice if I do not.')
  }

  // -- small helpers
  get w() { return this.S.w }
  get boss() { return this.L.mons.find(m => m.boss) || null }
  tro(k) { return this.w.tro.includes(k) ? 1 : 0 }
  def(m) { return m.boss ? BOSS[m.k].def : MON[m.k] }
  // Cells that will be hit, and how many of your moves away that is.
  warned() { const out = new Map(); for (const t of this.L.tele || []) for (const i of t.cells) out.set(i, { ...t, left: Math.max(1, Math.ceil(t.at - this.S.time)) }); return out }
  // Turns until the alert next steps up on this level. Arenas are outside the count.
  calm() {
    const L = this.L, spent = this.S.time - L.born, step = WT.alertTurns / (L.loud || 1)
    return L.kind !== 'level' ? Infinity : spent < WT.grace ? WT.grace - spent : step - (spent - WT.grace) % step
  }
  // How far along the alert is toward its next step, 0 to 1.
  heat() {
    const L = this.L, spent = this.S.time - L.born, step = WT.alertTurns / (L.loud || 1)
    return L.kind !== 'level' ? 0 : spent < WT.grace ? spent / WT.grace : (spent - WT.grace) % step / step
  }
  burning(c) { const f = this.L.fire; return !!(f && f[c.y * this.L.w + c.x] > this.S.time) }

  // -- your numbers, with what the trophies add
  ac() { return super.ac() + 4 * this.tro('plating') }
  gunDmg() { return super.gunDmg() + 3 * this.tro('targeting') }
  hitGun() { return super.hitGun() + 4 * this.tro('targeting') }
  meleeDmg() { return super.meleeDmg() + 4 * this.tro('ember') }

  // This mode's own creature scaling.
  stats(k, danger) {
    const s = super.stats(k, danger)
    s.hp = Math.max(3, Math.round(s.hp / TUNE.monHp * WT.monHp)); s.dmg = s.dmg / TUNE.monDmg * WT.monDmg
    return s
  }
  danger(key) { const q = this.w.plans[key]; return WT.danger[q.act][q.stage] }

  goal() {
    const L = this.L, w = this.w, d = BOSS[w.chain[Math.min(w.act, w.chain.length - 1)]].def
    if (L.kind === 'arena') return this.boss ? `Serve the warrant. Bring down ${the(d)}.` : 'The warrant is served. Take the way out.'
    return `Find the way onward. ${The(d)} is ${w.stage ? 'on the next level' : 'two levels on'}.`
  }
  clock() {}   // no orbits here: the alert is the clock
  deed() {}    // and no later past for anyone to remember you in

  // ---- the run: which level comes next
  plan(kind, room, cond) {
    const w = this.w, boss = w.chain[w.act], key = `${BOSS[boss].era}:w${++w.n}`
    w.plans[key] = { boss, act: w.act, stage: w.stage, kind, room, cond }
    return key
  }
  // The doors you are offered: a different room behind each, and sometimes a condition.
  routes() {
    const w = this.w, r = mulberry(hash(this.S.seed + '/routes/' + w.n)), rooms = ['armory', 'medbay', 'vault', 'hot'], conds = Object.keys(COND)
    const out = []
    for (let n = w.act || w.stage === 2 ? 3 : 2; n > 0; n--) out.push({ room: rooms.splice(Math.floor(r() * rooms.length), 1)[0], cond: r() < .55 ? conds.splice(Math.floor(r() * conds.length), 1)[0] : null })
    return out
  }
  // A route in words, for the screen.
  routeText(o) {
    const c = o.cond && { ...CONDITIONS[o.cond], ...COND[o.cond] }, w = this.w, after = w.stage === 2 ? w.chain[w.act + 1] : w.chain[w.act]
    return { ...ROOM[o.room], place: BOSS[after].land, cond: c ? { n: c.as && c.as[BOSS[after].era] || c.n, up: c.up, down: c.down } : null }
  }
  onward() {
    const S = this.S, w = this.w
    this.settle(this.L)
    if (w.stage === 1) { w.stage = 2; this.enter(this.plan('arena', 'plain', null), '<'); return this.after(5) }
    S.prompt = { k: 'route', opts: this.routes() }
    return true
  }
  choose(i) {
    const S = this.S, q = S.prompt, w = this.w
    if (!q || !q.opts[i]) return false
    if (q.k === 'route') {
      S.prompt = null
      if (w.stage === 2) { w.act++; w.stage = 0 } else w.stage = 1
      this.enter(this.plan('level', q.opts[i].room, q.opts[i].cond), '<')
      return this.after(5)
    }
    if (q.k === 'trophy') { S.prompt = null; return this.award(q.opts[i]) }
    return super.choose(i)
  }
  award(k) {
    const p = this.p
    this.w.tro.push(k)
    if (k === 'hourglass') this.S.rewinds += 2
    if (k === 'stride') p.perks.quick = (p.perks.quick || 0) + 2
    if (k === 'heart') { p.mhp += 15; p.hp += 15; p.men += 4; p.en += 4 }
    if (k === 'escort') this.escort()
    this.mark(`Took a trophy: ${TROPHY[k].n.toLowerCase()}`)
    this.say(`${TROPHY[k].n}. ${TROPHY[k].d}`, 'good')
    return true
  }
  escort() {
    if (!this.tro('escort') || this.L.mons.some(m => m.k === 'sentry' && m.follow)) return
    const s = this.near(this.p.x, this.p.y, 3)
    if (s) this.make('sentry', s.x, s.y, { disp: 'f', follow: 1, used: 1 })
  }

  // ---- levels
  build(key) {
    const S = this.S, q = this.w.plans[key], B = BOSS[q.boss], arena = q.kind === 'arena'
    const rnd = mulberry(hash(S.seed + '/warrant/' + key)), int = n => Math.floor(rnd() * n)
    const b = arena ? parseMap(B.arena) : generate({ style: B.style }, 1, rnd, WT.dims)
    if (arena && B.look === 'lava') for (let i = 0; i < b.g.length; i++) if (b.g[i] === T.WATER) b.g[i] = T.LAVA
    const name = The(B.def), cond = q.cond && { ...CONDITIONS[q.cond], ...COND[q.cond] }
    const L = {
      key, kind: q.kind, n: arena ? B.hall : B.land, sub: `Act ${q.act + 1} of 3. ${arena ? 'The warrant' : `${name} is ${q.stage ? 'next' : 'two levels on'}`}`,
      w: b.w, h: b.h, g: b.g, seen: new Array(b.w * b.h).fill(0), feats: [], items: [], mons: [], tele: [],
      look: B.look, danger: this.danger(key), paid: false, pool: 0, got: 0, born: S.time,
    }
    if (cond) { L.cond = q.cond; Object.assign(L, cond.set) }
    if (q.room === 'hot') L.rich = (L.rich || 1) * 1.5
    S.levels[key] = L
    const here = S.at
    S.at = key
    const roll = list => { let r = rnd() * list.reduce((a, c) => a + c[1], 0); for (const c of list) if ((r -= c[1]) < 0) return c[0]; return list[0][0] }
    const taken = new Set(), free = (x, y) => !taken.has(y * L.w + x) && L.g[y * L.w + x] === T.FLOOR, claim = (x, y) => taken.add(y * L.w + x)
    const entry = b.marks.find(m => m.ch === '<')
    claim(entry.x, entry.y)
    const awake = q.room === 'hot', asleep = q.cond === 'quiet'
    const native = (k, x, y) => {
      const d = MON[k], n = d.pack ? 1 + int(d.pack) : 1
      let placed = 0
      for (let r = 0; r < 3 && placed < n; r++) for (const [dx, dy] of [[0, 0], ...DIRS]) {
        const a = x + dx * r, c = y + dy * r
        if (placed >= n || a < 0 || c < 0 || a >= L.w || c >= L.h || !free(a, c)) continue
        claim(a, c); placed++
        this.make(k, a, c, { native: 1, hx: a, hy: c, asleep: d.disp === 'h' && !awake && (asleep || rnd() < .5) })
        L.pool += this.stats(k, L.danger).xp
      }
    }
    const top = more => clamp(Math.floor(L.danger / 9 * 3.4 + rnd() * 1.3) + more, 1, 3)
    const loot = (x, y) => {
      let it
      if (rnd() < .24) it = { gear: this.rollGear(rnd, top(0)) }
      else { const k = roll(Object.entries(ITEM).map(([id, v]) => [id, v.w])); it = { k, n: k === 'cells' ? 5 + int(5) : 1 } }
      claim(x, y); L.items.push({ x, y, ...it })
    }
    for (const { x, y, ch } of b.marks) {
      if (ch === '<') L.feats.push({ x, y, k: 'start' })
      if (ch === '>') { L.feats.push({ x, y, k: 'next' }); claim(x, y) }
      if (ch === 'X') { L.exit = { x, y }; claim(x, y) }
      if (ch === 'g') { L.feats.push({ x, y, k: 'grave' }); claim(x, y) }
      if (ch === 'F' || ch === 'O') { L.feats.push({ x, y, k: 'tank', gas: ch === 'F' ? 'fuel' : 'o2' }); claim(x, y) }
    }
    for (const { x, y, ch } of b.marks) {
      if (!free(x, y)) continue
      if (ch === 'm') native(roll(B.spawn.h), x, y)
      if (ch === 'n') native(roll(B.spawn.n), x, y)
      if (ch === 'f') native(roll(B.spawn.f), x, y)
      if (ch === 'i') loot(x, y)
      if (ch === 'B') {
        claim(x, y)
        const m = this.make(q.boss, x, y, { native: 1, boss: 1, ph: 0, hx: x, hy: y })
        m.hp = m.mhp = Math.round(m.mhp / MON[q.boss].hp * B.hp)
        L.pool += this.stats(q.boss, L.danger).xp
        // The alert you raised on the way is already in the room.
        for (let n = Math.min(3, this.w.alert); n > 0; n--) { const s = this.near(x, y, 4); if (s && free(s.x, s.y)) { claim(s.x, s.y); this.make(B.adds, s.x, s.y, { called: m.id }) } }
      }
    }
    if (!arena) {
      const d = b.flood(entry.y * L.w + entry.x), spots = []
      for (let i = 0; i < L.g.length; i++) if (L.g[i] === T.FLOOR && d[i] >= 0) spots.push({ x: i % L.w, y: (i / L.w) | 0, d: d[i] })
      const place = (n, fn, gap) => { for (let i = 0, t = 0; i < n && t < 400; t++) { const s = spots[int(spots.length)]; if (!free(s.x, s.y) || s.d < gap) continue; fn(s); i++ } }
      const beside = (c, fn) => { for (const [dx, dy] of DIRS) if (free(c.x + dx, c.y + dy)) return fn(c.x + dx, c.y + dy) }
      place(Math.round((4 + int(2) + this.w.alert) * (awake ? 1.5 : 1)), s => native(roll(B.spawn.h), s.x, s.y), 8)
      place(q.cond === 'herds' ? 5 : 2, s => native(roll(B.spawn.n), s.x, s.y), 5)
      place(1, s => native(roll(B.spawn.f), s.x, s.y), 5)
      place(4 + (awake ? 2 : 0), s => loot(s.x, s.y), 3)
      if (q.room === 'armory') place(1, s => {
        claim(s.x, s.y); L.items.push({ ...s, gear: this.rollGear(rnd, top(1)) })
        beside(s, (x, y) => { claim(x, y); L.items.push({ x, y, k: 'cells', n: 8 }) }); beside(s, (x, y) => { claim(x, y); L.items.push({ x, y, k: 'nade', n: 1 }) })
      }, 10)
      if (q.room === 'medbay') place(1, s => {
        claim(s.x, s.y); this.make('medic', s.x, s.y, { native: 1, hx: s.x, hy: s.y, stay: 1 }); L.pool += this.stats('medic', L.danger).xp
        beside(s, (x, y) => { claim(x, y); L.items.push({ x, y, k: 'stim', n: 2 }) })
      }, 10)
      this.furnish(L, key, entry, free, claim, { ...B.fit, ...(q.room === 'vault' ? { vault: 1, term: 1 } : {}) })
    }
    S.at = here
    return L
  }

  enter(key, via) {
    super.enter(key, via)
    const L = this.L, w = this.w
    this.escort()
    if (L.hailed) return
    L.hailed = 1
    if (L.kind === 'arena') this.muse('hall:' + L.key, `${L.n}. ${BOSS[w.chain[w.act]].brief}`)
    else if (L.cond) { const c = { ...CONDITIONS[L.cond], ...COND[L.cond] }; this.say(`${this.condName(this.era(), L.cond)}. ${c.up} ${c.down}`, 'time') }
  }

  interact(arg) {
    const f = this.feat(this.p.x, this.p.y), S = this.S
    if (!f || S.over || S.prompt) return false
    if (f.k === 'next') return this.onward()
    if (f.k === 'grave') {
      if (f.done || !this.begin()) return false
      f.done = 1
      const i = f.y * this.L.w + f.x
      for (const t of this.L.tele) if (t.k === 'raise') t.cells = t.cells.filter(c => c !== i)
      this.say('You break the seal. Nothing will climb out of this one.', 'good')
      this.fx.push({ k: 'hit', x: f.x, y: f.y, c: '#fff' })
      return this.end()
    }
    return super.interact(arg)
  }

  // ---- hurting and being hurt
  hurt(m, dmg, verb, byPal) {
    const foe = m.disp === 'h'
    super.hurt(m, dmg, verb, byPal)
    if (m.hp > 0) return
    if (foe && this.tro('rites') && !this.S.over) this.heal(Math.ceil(this.p.mhp * .06))
    if (m.boss) this.served(m)
  }
  wound(n, by, m) {
    const p = this.p, L = this.L
    if (this.tro('ember') && /burn/.test(by)) n = Math.ceil(n / 2)
    if (this.tro('seal') && !L.spared && n >= p.hp && p.hp > 0 && !this.S.over) { L.spared = 1; n = Math.max(0, Math.ceil(p.hp) - 1); this.say('The royal seal on your chest cracks. You should be dead.', 'time') }
    if (n > 0) super.wound(n, by, m)
  }
  finish(k, by) {
    if (k !== 'won') return super.finish(k, by)
    const S = this.S
    if (S.over) return
    S.over = { k, by, turn: Math.floor(S.time), at: S.at }
    this.say('The last warrant is served. Three things that should not exist no longer do.', 'time')
  }
  // The boss is down: the room goes quiet, and you take something of it with you.
  served(m) {
    const S = this.S, L = this.L, w = this.w, B = BOSS[m.k], p = this.p
    L.tele = []
    L.mons = L.mons.filter(o => o.called !== m.id)
    for (const i of L.locked || []) L.g[i] = T.OPEN
    S.parts.push(B.era)
    w.alert = Math.max(0, w.alert - 2)
    this.mark(`Served the warrant on ${the(B.def)}`)
    this.fx.push({ k: 'flash', c: B.hue })
    if (S.parts.length >= w.chain.length) return this.finish('won')
    this.heal(p.mhp * WT.mend); p.poison = p.burn = p.slow = 0
    L.feats.push({ ...L.exit, k: 'next' })
    this.say(`The warrant on ${the(B.def)} is served. Whatever it called falls with it, and a way out opens in the middle of the room.`, 'time')
    S.prompt = { k: 'trophy', boss: m.k, opts: [...B.trophies] }
  }

  // ---- end of your turn: the alert climbs, marked squares come due, fire burns
  end() {
    const r = super.end()
    if (!this.S.over) this.tick()
    return r
  }
  tick() {
    const S = this.S, L = this.L, w = this.w, p = this.p
    if (this.tro('plating')) p.slow = 0
    if (this.tro('ember')) p.burn = 0
    if (L.kind === 'level') {
      const spent = S.time - L.born, rung = spent < WT.grace ? 0 : Math.floor((spent - WT.grace) / (WT.alertTurns / (L.loud || 1))) + 1
      if (rung > (L.rung || 0)) { L.rung = rung; this.alert() }
    }
    for (const t of L.tele.slice()) {
      const m = this.byId(t.by)
      if (!m || m.stun > 0 || !t.cells.length) { L.tele.splice(L.tele.indexOf(t), 1); if (m && m.stun > 0) this.say(`${The(this.def(m))} loses the moment.`, 'good'); continue }
      if (S.time < t.at) continue
      L.tele.splice(L.tele.indexOf(t), 1)
      this.due(t, m)
      if (S.over) return
    }
    const fire = L.fire
    if (!fire) return
    for (const k of Object.keys(fire)) if (fire[k] <= S.time) delete fire[k]
    if (!Object.keys(fire).length) { delete L.fire; return }
    if (L.air && L.air.fuel) for (const k of Object.keys(fire)) if (this.ignite(k % L.w, (k / L.w) | 0)) break
    if (S.over) return
    if (this.burning(p)) { this.wound(2 + Math.floor(L.danger / 2), 'burning ground'); p.burn = Math.max(p.burn, 2) }
    for (const o of L.mons.slice()) if (!o.boss && !this.def(o).fly && this.def(o).hit !== 'burn' && this.burning(o)) this.hurt(o, 2 + Math.floor(L.danger), 0, 3)
  }
  // One step up. The next level is reinforced, and a patrol comes in behind you now.
  alert() {
    const w = this.w, L = this.L, f = L.feats.find(q => q.k === 'start'), list = BOSS[this.w.chain[w.act]].spawn.h
    const top = w.alert >= WT.alertMax, s = this.near(f.x, f.y, 4)
    if (!top) w.alert++
    if (s) this.make(this.pick(list)[0], s.x, s.y, { aware: true, lost: -30, lx: this.p.x, ly: this.p.y })
    this.say(top ? 'Another patrol comes in behind you. The alert cannot go any higher.' : `Alert ${w.alert}. They know someone is here. A patrol comes in behind you, and the next level will be reinforced.`, 'bad')
    this.fx.push({ k: 'alert', x: this.p.x, y: this.p.y })
  }

  // ---- bosses
  think(m) {
    if (!m.boss) return super.think(m)
    if (m.stun > 0) { m.stun--; return }
    const B = BOSS[m.k], p = this.p, gap = cheb(m, p), sight = this.sees(m) && !(p.cloak > 0 && gap > 1)
    if (!m.aware) {   // not yet, or you have slipped out of its sight
      if (!sight || (m.hailed && this.rnd() > .45 / this.stealth())) return
      m.aware = true; m.lx = p.x; m.ly = p.y
      this.fx.push({ k: 'alert', x: m.x, y: m.y })
      if (!m.hailed) { m.hailed = 1; this.say(B.hail, 'bad') }
      return
    }
    const ph = m.hp > m.mhp * .66 ? 0 : m.hp > m.mhp * .33 ? 1 : 2
    if (ph > m.ph) {
      m.ph = ph
      this.say(B.turn[ph - 1], 'bad'); this.fx.push({ k: 'flash', c: B.hue })
      if (m.k === 'warden' && ph === 1) this.lockdown(m)
    }
    if (this.L.tele.some(t => t.by === m.id && t.k !== 'raise')) return   // winding up
    return this[m.k](m, ph, gap, sight)
  }
  // Mark squares now, hit them after that many of your moves.
  warn(m, k, cells, moves, dmg, line, more) {
    const S = this.S
    this.L.tele.push({ by: m.id, k, cells, at: S.time + moves - .25, dmg, ...more })
    this.say(line, 'bad')
    if (!this.w.taught) { this.w.taught = 1; this.found('Marked squares are hit when the count on them runs out. Each move you make takes one off the count. Freezing or stunning the boss cancels them.') }
  }
  // Squares in a straight line from one cell through another, as far as a shot or a runner gets.
  ray(a, b, len, walk) {
    const n = cheb(a, b), L = this.L, out = []
    for (let i = 1; i <= len; i++) {
      const x = Math.round(a.x + (b.x - a.x) * i / n), y = Math.round(a.y + (b.y - a.y) * i / n), t = this.tile(x, y)
      if (!(t === T.FLOOR || t === T.OPEN || (!walk && (t === T.WATER || t === T.LAVA)))) break
      out.push(y * L.w + x)
    }
    return out
  }
  round(c, r) {
    const L = this.L, out = []
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const x = c.x + dx, y = c.y + dy; if ((dx || dy) && PASS[this.tile(x, y)]) out.push(y * L.w + x) }
    return out
  }
  // Help, on a timer, up to a limit.
  summon(m, k, every, max) {
    m.call = (m.call === undefined ? every : m.call) - 1
    if (m.call > 0) return false
    if (this.L.mons.filter(o => o.called === m.id).length >= max) { m.call = 4; return false }
    const s = this.near(m.x, m.y, 3)
    if (!s) return false
    m.call = every
    this.make(k, s.x, s.y, { aware: true, lx: this.p.x, ly: this.p.y, called: m.id })
    this.say(`${The(this.def(m))} calls, and a ${MON[k].n} answers.`, 'bad')
    return true
  }
  // The squares come due.
  due(t, m) {
    const L = this.L, p = this.p, d = this.def(m), at = i => ({ x: i % L.w, y: (i / L.w) | 0 }), mine = t.cells.includes(p.y * L.w + p.x)
    const strike = by => { const n = Math.max(1, this.roll(t.dmg) - Math.floor(this.rnd() * (this.ac() + 1))); this.say(`${by[0].toUpperCase() + by.slice(1)} catches you for ${n}.`, 'hurt'); this.wound(n, by, m) }
    const others = () => { for (const o of L.mons.slice()) if (o !== m && t.cells.includes(o.y * L.w + o.x)) this.hurt(o, this.roll(t.dmg), 0, 3) }
    if (t.k === 'raise') {
      for (const i of t.cells) {
        const c = at(i), f = this.feat(c.x, c.y), s = this.mon(c.x, c.y) || (p.x === c.x && p.y === c.y) ? this.near(c.x, c.y, 2) : c
        if (!f || f.done || !s) continue
        f.done = 2
        this.make(BOSS.king.adds, s.x, s.y, { aware: true, lx: p.x, ly: p.y, called: m.id })
        if (this.sees(c)) this.say(`A ${MON[BOSS.king.adds].n} climbs out of the grave.`, 'bad')
      }
      return
    }
    if (t.k === 'lane') {
      const end = at(t.cells[t.cells.length - 1])
      this.fx.push({ k: 'shot', x: m.x, y: m.y, tx: end.x, ty: end.y, c: '#ffffff' })
      this.spark(m, end)
      for (const f of L.feats) if (f.k === 'tank' && !f.open && t.cells.some(i => cheb(at(i), f) <= 1) && this.rnd() < .5) this.burst(f)
      if (this.S.over) return
      others()
      if (mine) strike('the Warden’s firing lane')
      return
    }
    if (t.k === 'wave' || t.k === 'erupt') {
      this.fx.push({ k: t.k === 'wave' ? 'boom' : 'blaze', x: m.x, y: m.y, cells: t.cells })
      others()
      if (t.k === 'erupt') { const fire = L.fire = L.fire || {}; for (const i of t.cells) fire[i] = this.S.time + 5 }
      if (mine) { strike(t.k === 'wave' ? 'the Buried King’s shockwave' : 'the eruption'); if (t.k === 'erupt') p.burn = Math.max(p.burn, 3) }
      return
    }
    if (t.k === 'charge') {
      const from = { x: m.x, y: m.y }, path = []
      let hit = false, stopped = false
      for (const i of t.cells) {
        const c = at(i)
        if (p.x === c.x && p.y === c.y) { hit = true; break }
        const o = this.mon(c.x, c.y)
        if (o) { this.hurt(o, this.roll(t.dmg), 0, 3); if (o.hp > 0) { stopped = true; break } }
        m.x = c.x; m.y = c.y; path.push(i)
      }
      this.fx.push({ k: 'blink', x: from.x, y: from.y, tx: m.x, ty: m.y })
      if (m.ph >= 1) { const fire = L.fire = L.fire || {}; for (const i of path) fire[i] = this.S.time + 6 }
      if (hit) { strike('the tyrant’s charge'); p.burn = Math.max(p.burn, 3) }
      else if (t.wall && !stopped) { m.stun = 2; this.say('The tyrant hits the wall at full speed, and reels.', 'good'); this.fx.push({ k: 'boom', x: m.x, y: m.y }) }
      else this.say(`${The(d)} thunders past you.`)
    }
  }

  // The Warden: keeps its range, marks a lane and fires down it, calls orbs.
  warden(m, ph, gap, sight) {
    const p = this.p, L = this.L, s = this.stats(m.k, L.danger)
    if (this.summon(m, 'sentry', [14, 12, 9][ph], 3)) return
    if (!sight) return this.chase(m)
    m.cd = (m.cd === undefined ? 3 : m.cd) - 1
    if (m.cd <= 0 && gap >= 2 && this.clear(m, p)) {
      m.cd = [5, 4, 3][ph]
      const cells = this.ray(m, p, 14)
      if (ph === 2) {   // and a second lane across the first, through where you stand
        const dx = Math.sign(p.x - m.x), dy = Math.sign(p.y - m.y)
        for (const side of [1, -1]) cells.push(...this.ray(p, { x: p.x - dy * side, y: p.y + dx * side }, 3))
      }
      return this.warn(m, 'lane', [...new Set(cells)], 1, s.dmg * 1.7, ph === 2 ? 'The Warden marks two lanes that cross where you stand.' : 'The Warden marks a firing lane.')
    }
    if (gap <= 1) return this.bite(m)
    if (gap <= 6 && this.clear(m, p)) { if (this.rnd() < .55) this.spit(m); return }
    this.chase(m)
  }
  // Blast doors: every door that can drop without cutting you off from the Warden.
  lockdown(m) {
    const L = this.L, p = this.p, doors = []
    for (let i = 0; i < L.g.length; i++) if ((L.g[i] === T.DOOR || L.g[i] === T.OPEN) && !this.mon(i % L.w, (i / L.w) | 0) && !(p.x === i % L.w && p.y === (i / L.w) | 0)) doors.push(i)
    L.locked = []
    for (const i of doors) {
      const was = L.g[i]
      L.g[i] = T.VAULT
      const reach = this.field(p, 1, 200)
      if (DIRS.some(([dx, dy]) => reach[(m.y + dy) * L.w + m.x + dx] >= 0)) L.locked.push(i); else L.g[i] = was
    }
  }
  // The Buried King: slow, raises the dead from the graves, strikes the ground around himself.
  king(m, ph, gap, sight) {
    const p = this.p, L = this.L, s = this.stats(m.k, L.danger)
    const graves = L.feats.filter(f => f.k === 'grave' && !f.done && !L.tele.some(t => t.k === 'raise' && t.cells.includes(f.y * L.w + f.x)))
    m.call = (m.call === undefined ? 5 : m.call) - 1
    if (m.call <= 0 && graves.length && L.mons.filter(o => o.called === m.id).length < 3) {
      m.call = [11, 9, 7][ph]
      const cells = []
      for (let n = ph ? 2 : 1; n > 0 && graves.length; n--) { const f = graves.splice(this.int(graves.length), 1)[0]; cells.push(f.y * L.w + f.x) }
      return this.warn(m, 'raise', cells, 2, 0, cells.length > 1 ? 'The Buried King calls two names. Two graves stir.' : 'The Buried King calls a name. A grave stirs.')
    }
    if (!sight) return this.chase(m)
    m.cd = (m.cd === undefined ? 3 : m.cd) - 1
    if (m.cd <= 0 && gap <= 2) {
      m.cd = [6, 5, 4][ph]
      return this.warn(m, 'wave', this.round(m, 2), 2, s.dmg * 1.7, 'The Buried King raises his sceptre. Get two squares clear of him.')
    }
    if (gap <= 1) return this.bite(m)
    if (gap <= 5 && this.clear(m, p) && this.rnd() < .25) return this.spit(m)
    this.chase(m)
  }
  // The salamander tyrant: charges in a line, leaves fire, and can be made to hit a wall.
  tyrant(m, ph, gap, sight) {
    const p = this.p, L = this.L, s = this.stats(m.k, L.danger)
    if (ph >= 1 && this.summon(m, 'hound', [0, 16, 12][ph], 2)) return
    if (!sight) return this.chase(m)
    if (ph === 2) {
      m.cd2 = (m.cd2 === undefined ? 2 : m.cd2) - 1
      if (m.cd2 <= 0) {
        m.cd2 = 7
        const cells = new Set()
        for (let n = 0; n < 3; n++) { const c = { x: p.x + this.int(5) - 2, y: p.y + this.int(5) - 2 }; if (PASS[this.tile(c.x, c.y)]) cells.add(c.y * L.w + c.x); for (const [dx, dy] of DIRS.slice(0, 4)) if (PASS[this.tile(c.x + dx, c.y + dy)]) cells.add((c.y + dy) * L.w + c.x + dx) }
        if (cells.size) return this.warn(m, 'erupt', [...cells], 2, s.dmg * 1.4, 'The floor glows in patches. Fire is about to come up through it.')
      }
    }
    m.cd = (m.cd === undefined ? 3 : m.cd) - 1
    if (m.cd <= 0 && gap >= 2 && this.clear(m, p)) {
      m.cd = [5, 4, 4][ph]
      const cells = this.ray(m, p, 10, 1)
      if (cells.length >= gap) return this.warn(m, 'charge', cells, 1, s.dmg * 2, 'The tyrant lowers his head and digs in. He is about to charge.', { wall: cells.length < 10 })
    }
    if (gap <= 1) return this.bite(m)
    if (gap <= 5 && this.clear(m, p) && this.rnd() < .3) return this.spit(m)
    this.chase(m)
  }
}

// Which rules a run plays by. A saved run remembers.
const open = o => new ((o.save ? JSON.parse(o.save).mode : o.mode) === 'warrant' ? Warrant : Game)(o)
Object.assign(globalThis.TO, { Warrant, open, WARRANT: { WT, BOSS, ROOM, COND, TROPHY, MARK } })
})()
