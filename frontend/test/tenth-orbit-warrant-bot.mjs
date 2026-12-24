// A steady, careful player for Warrant, the boss mode of The Tenth Orbit. Like the escape
// bot, it only uses moves a person has and sees only what is on screen.
const { cheb, PASS, DIRS } = globalThis.TO
const { GEAR, CLASSES, MUTATIONS } = globalThis.TO_DATA
const { WT } = globalThis.TO.WARRANT

const PERKS = {
  marine: ['aim', 'tough', 'plated', 'medic', 'dodge', 'quick', 'chrono', 'cap', 'brawl', 'shadow', 'envoy'],
  engineer: ['tough', 'plated', 'cap', 'brawl', 'medic', 'aim', 'quick', 'dodge', 'chrono', 'shadow', 'envoy'],
  xeno: ['tough', 'aim', 'plated', 'cap', 'medic', 'dodge', 'quick', 'chrono', 'brawl', 'shadow', 'envoy'],
  ghost: ['tough', 'brawl', 'dodge', 'plated', 'quick', 'medic', 'aim', 'chrono', 'cap', 'shadow', 'envoy'],
}
const TROPHIES = ['targeting', 'plating', 'escort', 'seal', 'rites', 'hourglass', 'heart', 'stride', 'ember']
const ROOMS = ['armory', 'medbay', 'vault', 'hot']

export function playWarrant(game, opt = {}) {
  const S = () => game.S
  let guard = 0, stuck = 0, tries = {}
  const cell = c => c.y * game.L.w + c.x
  const near = k => game.L.feats.find(f => f.k === k)
  const known = f => f && game.L.seen[cell(f)]
  const val = k => { const g = GEAR[k]; return g.slot === 's' ? g.ac * 1.3 + g.ev + g.st : g.dmg * (S().cls === 'ghost' && g.stab ? 1.5 : 1) + g.acc }
  const open = c => PASS[game.tile(c.x, c.y)] && !game.mon(c.x, c.y)
  // The first step toward the nearest square that is not about to be hit, within the moves left.
  const dodge = (bad, moves) => {
    const p = game.p, seen = new Set([cell(p)])
    let edge = [{ ...p, first: null }]
    for (let n = 0; n < moves; n++) {
      const next = []
      for (const c of edge) for (const [dx, dy] of DIRS) {
        const q = { x: c.x + dx, y: c.y + dy }
        if (seen.has(cell(q)) || !open(q) || game.burning(q)) continue
        seen.add(cell(q)); q.first = c.first || q
        if (!bad.has(cell(q))) return q.first
        next.push(q)
      }
      edge = next
    }
    return null
  }

  while (guard++ < 9000) {
    const s = S()
    if (s.over) { if (s.over.k === 'dead' && game.canRewind()) { game.rewind(); continue } break }
    const p = game.p, L = game.L, w = s.w
    if (s.prompt) {
      const q = s.prompt
      if (q.k === 'route') {
        const hp = p.hp / p.mhp, want = opt.rooms || (hp < .5 ? ['medbay', ...ROOMS] : ROOMS)
        const i = q.opts.map((o, i) => [want.indexOf(o.room) + (o.cond === 'hunt' || o.cond === 'storm' ? .5 : 0), i]).sort((a, b) => a[0] - b[0])[0][1]
        game.choose(i)
      } else if (q.k === 'trophy') game.choose(Math.max(0, q.opts.indexOf((opt.trophies || TROPHIES).find(k => q.opts.includes(k)))))
      else { const g = q.opts.findIndex(o => o.gear && val(o.gear) > val(p[GEAR[o.gear].slot]) + 2); game.choose(g >= 0 ? g : 0) }
      continue
    }
    if (p.owed) { const c = game.perkChoices(); game.takePerk(PERKS[s.cls].find(k => c.includes(k))); continue }
    const foes = game.threats(), hot = foes.filter(m => m.aware), f = game.nearest(), hp = p.hp / p.mhp, boss = game.boss
    const load = hot.reduce((a, m) => a + game.stats(m.k, L.danger).dmg * (m.stun ? .2 : 1), 0)

    // Marked squares and burning ground come first.
    if (opt.dodge !== false) {
      const marks = game.warned(), mine = marks.get(cell(p))
      if (mine && mine.k !== 'raise') {
        const bad = new Set([...marks].filter(([, t]) => t.k !== 'raise').map(([i]) => i)), to = dodge(bad, mine.left)
        if (to && game.move(to.x - p.x, to.y - p.y)) continue
      } else if (game.burning(p)) {
        const to = dodge(new Set(), 2)
        if (to && game.move(to.x - p.x, to.y - p.y)) continue
      }
      // A grave about to open, close enough to reach in time.
      const here = game.feat(p.x, p.y)
      if (here && here.k === 'grave' && !here.done && (hp > .35 || marks.has(cell(here)))) { if (game.interact()) continue }
      // Graves that have not opened yet are worth a turn each while the King is not on top of you.
      const grave = !mine && boss && L.feats.filter(f => f.k === 'grave' && !f.done && cheb(f, p) <= 5).sort((a, b) => cheb(a, p) - cheb(b, p))[0]
      if (grave && hp > .35 && cheb(boss, p) >= 2 && !hot.some(m => !m.boss && cheb(m, p) <= 1) && game.travelStep(grave.x, grave.y)) continue
      const stir = [...marks].filter(([, t]) => t.k === 'raise').map(([i, t]) => ({ x: i % L.w, y: (i / L.w) | 0, left: t.left })).find(c => cheb(c, p) < c.left)
      if (stir && hp > .35 && game.travelStep(stir.x, stir.y)) continue
    }
    if (!game.safeAir() && game.foul(cell(p))) {
      const bad = c => game.gas('co2', c) + game.gas('thin', c)
      const out = DIRS.map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy })).filter(open).sort((a, b) => bad(a) - bad(b))[0]
      if (out && bad(out) < bad(p) && game.move(out.x - p.x, out.y - p.y)) continue
    }
    if (hot.length) {
      if (hp < .45 && p.items.stim) { game.use('stim'); continue }
      // An infiltrator does not trade blows with a boss: out of sight, back in, one good stab.
      if (s.cls === 'ghost' && boss && boss.aware && !p.cloak && !boss.stun && hot.filter(m => !m.boss && cheb(m, p) <= 1).length === 0) {
        if (p.items.cloak) { game.use('cloak'); continue }
      }
      if (hp < .5 && p.items.stasis && !hot.some(m => m.stun) && (hot.length >= 2 || boss)) { game.use('stasis'); continue }
      const rig = game.rigs().find(r => !r.spent && (r.k === 'life' ? hp < .5 : r.k !== 'power'))
      if (rig && hot.some(m => cheb(m, p) <= 4) && game.operate(rig.k)) continue
      if (hp < .3 && p.items.blink) { game.use('blink'); continue }
      if (hp < .3 && p.items.cloak && !p.cloak && !boss) { game.use('cloak'); continue }
      if (p.en >= CLASSES[s.cls].air.c && !L.air) {
        const far = hot.filter(m => cheb(m, p) >= 3 && game.clear(p, m)), crowd = m => hot.filter(o => cheb(o, m) <= 2).length
        const t = far.find(m => (crowd(m) >= 2 || game.def(m).elite) && (s.cls !== 'xeno' || game.breathes(m)))
        if (s.cls === 'marine' && t && p.items.cells > 0 && game.breathe(t.id)) continue
        if (s.cls === 'xeno' && t && game.breathe(t.id)) continue
        if (s.cls === 'engineer' && hp < .55 && game.breathe()) continue
        if (s.cls === 'ghost' && hp < .7 && hot.filter(m => cheb(m, p) <= 2 && game.breathes(m)).length >= 2 && game.breathe()) continue
      }
      if (s.cls === 'ghost' && hp < .45 && p.en >= 4) { game.ability(); continue }
      const boom = foes.find(m => cheb(m, p) > 1 && game.clear(p, m) && (game.def(m).elite || foes.filter(o => cheb(o, m) <= 1).length >= 2))
      if (boom && p.items.nade && game.use('nade', boom.id)) continue
      if (s.cls === 'engineer' && p.en >= 4 && load > p.hp * .2 && !L.mons.some(m => m.k === 'turret')) { if (game.ability()) continue }
      if (s.cls === 'xeno' && p.en >= 4) {
        const c = hot.filter(m => !game.def(m).elite && ['beast', 'person'].includes(game.def(m).life) && game.clear(p, m))[0]
        if (c && game.ability(c.id)) continue
      }
      if (p.items.ration) { const b = hot.find(m => game.def(m).life === 'beast' && !game.def(m).elite && cheb(m, p) <= 4); if (b && load > p.hp * .25) { game.use('ration', b.id); continue } }
      // Small things first when they are in reach, the boss when they are not.
      const order = (a, b) => (a.boss ? 1 : 0) - (b.boss ? 1 : 0) || cheb(a, p) - cheb(b, p)
      const shot = hot.filter(m => game.clear(p, m)).sort(order)[0]
      if (s.cls === 'marine' && shot && p.en >= 3 && p.items.cells > 0 && game.ability(shot.id)) continue
      if (shot && cheb(shot, p) > 1 && p.items.cells > 0 && game.fire(shot.id)) continue
      const adj = hot.filter(m => cheb(m, p) <= 1).sort((a, b) => (a.boss ? 1 : 0) - (b.boss ? 1 : 0) || a.hp - b.hp)[0]
      if (adj) { game.attack(adj.id); continue }
      const t = hot.sort(order)[0]
      if ((game.def(t).rng || t.boss || !(p.items.cells > 0)) && game.travelStep(t.x, t.y)) continue
      if (stuck++ < 40) { game.wait(); continue }
    } else stuck = 0

    if (f && !hot.length) {
      const st = game.stats(f.k, L.danger)
      if (!game.def(f).elite && foes.length <= 2 && st.dmg * 5 < p.hp && cheb(f, p) <= 6) {
        if (cheb(f, p) <= 1) { game.attack(f.id); continue }
        if (game.travelStep(f.x, f.y)) continue
      }
    }
    const spent = s.time - L.born, calm = L.kind === 'arena' ? !boss || !boss.aware : spent < WT.grace - 80
    if (!foes.length) {
      const up = p.pack.find(k => val(k) > val(p[GEAR[k].slot]) + 1)
      if (up) { game.equip(up); continue }
      const junk = p.g !== 'none' && p.pack.find(k => val(k) <= val(p[GEAR[k].slot]))
      if (junk && game.salvage(junk)) continue
      if (hp < .4 && p.items.stim > 1) { game.use('stim'); continue }
      if (hp < 1 && (calm || hp < .4) && game.canMend()) { game.wait('heal'); continue }
    }
    if (!foes.length && p.en < p.men * .5 && game.rigs().some(r => r.k === 'power' && !r.spent) && game.operate('power')) continue
    const bad = Object.keys(p.mut).filter(k => !MUTATIONS[k].up).length
    if (!foes.length && bad && p.items.serum) { game.use('serum'); continue }
    if (!foes.length && hp > .7 && spent < WT.grace) {
      const v = L.vault, tm = near('term')
      if (v && v.shut && v.bad < 2 && L.seen[v.y * L.w + v.x] && !(tries['v' + s.at] > 120)) {
        tries['v' + s.at] = (tries['v' + s.at] || 0) + 1
        if (p.x === v.ox && p.y === v.oy ? game.crack() : game.travelStep(v.ox, v.oy)) continue
      }
      if (known(tm) && tm.bad < 1 && !tm.left && !(tries['t' + s.at] > 120)) {
        tries['t' + s.at] = (tries['t' + s.at] || 0) + 1
        if (p.x === tm.x && p.y === tm.y) {
          const jobs = game.jobs(), job = ['vault', 'stand', 'co2'].map(k => jobs.find(j => j.k === k)).find(j => j && j.odds > .4)
          if (job) { game.hack(job.k); continue }
          tm.left = 1
        } else if (game.travelStep(tm.x, tm.y)) continue
      }
    }
    const pal = L.mons.find(m => m.disp === 'f' && game.def(m).role && !m.used && !m.follow && game.sees(m) && (game.def(m).role !== 'heal' || hp < .7))
    if (pal && !hot.length && stuck < 200) { stuck++; if (game.travelStep(pal.x, pal.y)) continue }

    // Look around while nobody has noticed, then move on.
    const next = near('next'), explore = !foes.length && spent < (opt.linger || WT.grace - 20)
    if (L.kind === 'arena' && boss) { if (cheb(boss, p) <= 1 ? game.attack(boss.id) : game.travelStep(boss.x, boss.y)) continue; if (stuck++ > 300) break; game.wait(); continue }
    if (explore && game.exploreStep()) continue
    if (known(next)) { if (p.x === next.x && p.y === next.y ? game.interact() : game.travelStep(next.x, next.y)) continue }
    if (game.exploreStep()) continue
    // Something that will not move is standing in the only way through: squeeze past it.
    const block = L.mons.filter(m => m.disp !== 'h' && game.sees(m) && !game.def(m).huge && !game.def(m).fixed).sort((a, b) => cheb(a, p) - cheb(b, p))[stuck % 3]
    if (block && stuck++ < 400 && game.travelStep(block.x, block.y)) continue
    if (stuck++ > 400) break
    game.wait()
  }
  return { ...S().over, guard, served: S().parts.length, xl: game.p.xl, time: Math.round(S().time), at: game.L.kind === 'arena' ? 'boss ' + (S().w.act + 1) : 'act ' + (S().w.act + 1), boss: S().w.chain[Math.min(2, S().w.act)], alert: S().w.alert, tro: S().w.tro }
}
