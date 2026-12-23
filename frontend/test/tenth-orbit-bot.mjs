// A steady, careful player for The Tenth Orbit. It only uses moves a person
// has, sees only what is on screen, and never peeks at unseen creatures.
const { cheb, T } = globalThis.TO
const { GEAR, ITEM, ERAS, CLASSES } = globalThis.TO_DATA

const PERK_ORDER = {
  marine: ['aim', 'tough', 'plated', 'medic', 'chrono', 'dodge', 'quick', 'cap', 'shadow', 'brawl', 'envoy'],
  engineer: ['tough', 'plated', 'cap', 'brawl', 'medic', 'chrono', 'quick', 'dodge', 'aim', 'shadow', 'envoy'],
  xeno: ['tough', 'cap', 'plated', 'chrono', 'medic', 'dodge', 'quick', 'shadow', 'brawl', 'aim', 'envoy'],
  ghost: ['tough', 'brawl', 'shadow', 'dodge', 'chrono', 'plated', 'quick', 'medic', 'cap', 'aim', 'envoy'],
}

export function playRun(game, opt = {}) {
  const S = () => game.S
  let guard = 0, stuck = 0, nodeTry = {}
  const want = opt.eras || Object.keys(ERAS)
  if (!opt.eras) for (let i = want.length - 1, h = globalThis.TO.hash('route' + (opt.route || 0)); i > 0; i--, h = Math.imul(h, 48271) >>> 0) { const j = h % (i + 1);[want[i], want[j]] = [want[j], want[i]] }
  const near = (k, r) => game.L.feats.find(f => f.k === k && (!r || cheb(f, game.p) <= r))
  const known = f => f && game.L.seen[f.y * game.L.w + f.x]
  const go = f => (game.p.x === f.x && game.p.y === f.y) ? game.interact(f.k === 'node' ? choice() : undefined) : game.travelStep(f.x, f.y)
  // Which way to bend a moment: always the first, always the second, or by a fixed coin per run.
  const choice = () => opt.bend === 'a' ? 0 : opt.bend === 'b' ? 1 : globalThis.TO.hash('bend' + (opt.route || 0) + S().at) >> 4 & 1
  const val = k => { const g = GEAR[k]; return g.slot === 's' ? g.ac * 1.3 + g.ev + g.st : g.dmg + g.acc }

  while (guard++ < 14000) {
    const s = S()
    if (s.over) {
      if (s.over.k === 'dead' && game.canRewind()) { game.rewind(); continue }
      break
    }
    const p = game.p, turn = s.time
    if (s.prompt) { const g = s.prompt.opts.findIndex(o => o.gear && val(o.gear) > val(p[GEAR[o.gear].slot]) + 2); game.choose(g >= 0 ? g : 0); continue }
    if (p.owed) { const c = game.perkChoices(); game.takePerk(PERK_ORDER[s.cls].find(k => c.includes(k))); continue }
    const foes = game.threats(), hot = foes.filter(m => m.aware), f = game.nearest(), hp = p.hp / p.mhp
    const load = hot.reduce((a, m) => a + game.stats(m.k, game.L.danger).dmg * (m.stun ? .2 : 1), 0)

    if (hot.length) {
      // Trouble: spend something.
      if (hp < .45 && p.items.stim) { game.use('stim'); continue }
      if (hp < .5 && hot.length >= 2 && p.items.stasis && !hot.some(m => m.stun)) { game.use('stasis'); continue }
      if (hp < .35 && p.items.blink) { game.use('blink'); continue }
      if (hp < .35 && p.items.cloak && !p.cloak) { game.use('cloak'); continue }
      if (s.cls === 'ghost' && hp < .5 && p.en >= 4) { game.ability(); continue }
      const boom = foes.find(m => cheb(m, p) > 1 && game.clear(p, m) && (game.def(m).elite || foes.filter(o => cheb(o, m) <= 1).length >= 2))
      if (boom && p.items.nade) { game.use('nade', boom.id); continue }
      if (s.cls === 'engineer' && p.en >= 5 && load > p.hp * .2 && !game.L.mons.some(m => m.k === 'turret')) { if (game.ability()) continue }
      if (s.cls === 'xeno' && p.en >= 4) {
        const c = hot.filter(m => !game.def(m).elite && ['beast', 'person'].includes(game.def(m).life) && game.clear(p, m))[0]
        if (c && game.ability(c.id)) continue
      }
      if (p.items.ration) { const b = hot.find(m => game.def(m).life === 'beast' && !game.def(m).elite && cheb(m, p) <= 4); if (b && load > p.hp * .25) { game.use('ration', b.id); continue } }
      if (s.launch) { const sh = near('shuttle'); if (cheb(sh, p) > 1 && game.travelStep(sh.x, sh.y)) continue }
      const shot = hot.filter(m => game.clear(p, m)).sort((a, b) => cheb(a, p) - cheb(b, p))[0]
      if (s.cls === 'marine' && shot && p.en >= 3 && game.ability(shot.id)) continue
      if (shot && cheb(shot, p) > 1 && p.items.cells > 0 && game.fire(shot.id)) continue
      const adj = hot.filter(m => cheb(m, p) <= 1).sort((a, b) => a.hp - b.hp)[0]
      if (adj) { game.attack(adj.id); continue }
      // Out of reach: rush shooters, wait for the rest.
      if (game.def(f).rng) { if (game.travelStep(f.x, f.y)) continue }
      if (stuck++ < 40) { game.wait(); continue }
    } else stuck = 0

    // Sleeping or unaware hostiles: stab if alone and weak, otherwise leave them.
    if (f && !hot.length) {
      const st = game.stats(f.k, game.L.danger)
      if (!game.def(f).elite && foes.length <= 2 && st.dmg * 5 < p.hp && cheb(f, p) <= 6) {
        if (cheb(f, p) <= 1) { game.attack(f.id); continue }
        if (game.travelStep(f.x, f.y)) continue
      }
    }
    // Upgrade gear when it is quiet.
    if (!foes.length) {
      const up = p.pack.find(k => val(k) > val(p[GEAR[k].slot]) + 1)
      if (up) { game.equip(up); continue }
      if (s.limit - turn > 900 && hp < 1 && !s.launch) { game.wait(); continue }
      if (hp < .4 && p.items.stim > 1) { game.use('stim'); continue }
    }
    // Friends worth talking to.
    const pal = game.L.mons.find(m => m.disp === 'f' && game.def(m).role && !m.used && !m.follow && game.sees(m) && (game.def(m).role !== 'heal' || hp < .6))
    if (pal && !hot.length && stuck < 200) { stuck++; if (game.travelStep(pal.x, pal.y)) continue }

    const at = s.at, hurry = s.limit - turn < (3 - s.parts.length) * 900 + 500
    const explore = !hurry && !foes.length && game.L.born + (at === 'dock' ? 0 : opt.linger || 330) > turn
    if (at === 'hub') {
      if (explore && game.exploreStep()) continue
      if (s.parts.length >= 3) { const h = near('hatch'); if (go(h)) continue; break }
      const g = near('gate')
      if (p.x === g.x && p.y === g.y) { const e = want.find(k => !s.parts.includes(k)); game.interact(e); continue }
      if (known(g) ? go(g) : game.exploreStep()) continue
      if (go(g)) continue
      break
    }
    if (at === 'dock') {
      const sh = near('shuttle')
      if (s.launch) { if (cheb(sh, p) > 1) { if (game.travelStep(sh.x, sh.y)) continue } game.wait(); continue }
      if (known(sh) ? go(sh) : game.exploreStep()) continue
      game.wait(); if (stuck++ > 300) break
      continue
    }
    const era = game.era()
    if (era && opt.bend !== 'none' && !game.L.taken && !hurry && !hot.length) {
      const n = near('node')
      if (known(n) && !n.done && !(nodeTry[at] > 160)) { nodeTry[at] = (nodeTry[at] || 0) + 1; if (go(n)) continue }
    }
    if (era && at.endsWith(':2')) {
      const part = near('part')
      if (game.L.taken) { if (go(near('back'))) continue; if (stuck++ > 400) break; game.wait(); continue }
      if (known(part) && !explore) { if (go(part)) continue }
      if (game.exploreStep()) continue
      if (known(part) && go(part)) continue
      if (stuck++ > 400) break
      game.wait(); continue
    }
    const next = near('next')
    if (explore && game.exploreStep()) continue
    if (known(next) && go(next)) continue
    if (game.exploreStep()) continue
    if (go(next)) continue
    if (stuck++ > 400) break
    game.wait()
  }
  return { ...S().over, guard, parts: S().parts.length, xl: game.p.xl, time: Math.round(S().time), at: S().at }
}
