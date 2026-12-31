// The Tenth Orbit: rules engine. No DOM, so node can play whole runs of it.
// The run lives in one plain object, S, that survives JSON. That is what makes
// saving and rewinding cheap: a rewind is just an older copy of S put back.
(() => {
'use strict'
const { TUNE, MON, GEAR, ITEM, CLASSES, PERKS, ERAS, AGES, KIN, MOMENTS, GASES, HACKS, MUTATIONS, CONDITIONS, FITTINGS, STATION, MAPS, VAULTS, RIGS, LOOKS, NAMES, SHOP, UPGRADES } = globalThis.TO_DATA

// Terrain codes
const T = { WALL: 0, FLOOR: 1, DOOR: 2, OPEN: 3, WATER: 4, LAVA: 5, TREE: 6, GLASS: 7, BLOCK: 8, VOID: 9, VAULT: 10 }
const PASS = [0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]    // walkable by the player
const OPAQUE = [1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]  // blocks sight
const AIRY = [0, 1, 0, 1, 1, 1, 1, 0, 0, 0, 0]    // gas can drift through
const SIGHT = 8
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]
const FIXED_SEED = TUNE.fixedSeed

// ---- random numbers -------------------------------------------------------
function mulberry(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function hash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return h >>> 0
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v
const freshMod = () => ({ hub: [], dock: [], warden: 1, launch: 0, calm: 0, echo: 1, danger: 0, regen: 1, stealth: 1, armor: 0, melee: 0, gun: 0 })
const freshReport = () => ({ hurt: {}, place: {}, idle: 0, ok: { t: 0, n: 'Kestrel, Deck 1' }, since: {}, low: { f: 1 }, marks: [] })
// 'a rime wolf' and 'an ember bat' are filed without the article.
const bare = by => by.replace(/^an? /, '')
// A seed as typed: a number stays that number, any other text becomes one.
const readSeed = text => { const s = text.trim(); return /^\d{1,10}$/.test(s) && +s > 0 && +s < 2 ** 32 ? +s : hash(s.toLowerCase()) || 1 }
const dailySeed = date => hash('daily/' + date) % 1e9 + 1
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
// A creature's name in a sentence. The named ones bring their own article.
const the = d => /^(the|your) /.test(d.n) ? d.n : 'the ' + d.n
const The = d => the(d)[0].toUpperCase() + the(d).slice(1)

// ---- level building -------------------------------------------------------
class Builder {
  constructor(w, h, rnd) {
    this.w = w; this.h = h; this.rnd = rnd
    this.g = new Array(w * h).fill(T.WALL)
    this.keep = new Uint8Array(w * h)
    this.feats = []; this.marks = []
  }
  at(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? T.WALL : this.g[y * this.w + x] }
  int(n) { return Math.floor(this.rnd() * n) }
  pick(a) { return a[this.int(a.length)] }
  inside(x, y) { return x > 0 && y > 0 && x < this.w - 1 && y < this.h - 1 }

  // Distance from one cell to every walkable cell.
  flood(start, pass = PASS) {
    const d = new Int32Array(this.w * this.h).fill(-1), q = [start]
    d[start] = 0
    for (let i = 0; i < q.length; i++) {
      const c = q[i], x = c % this.w, y = (c / this.w) | 0
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue
        const n = ny * this.w + nx
        if (d[n] < 0 && pass[this.g[n]]) { d[n] = d[c] + 1; q.push(n) }
      }
    }
    return d
  }

  cells(fill, steps) {
    for (let y = 1; y < this.h - 1; y++) for (let x = 1; x < this.w - 1; x++)
      this.g[y * this.w + x] = this.rnd() < fill ? T.WALL : T.FLOOR
    for (let s = 0; s < steps; s++) {
      const n = this.g.slice()
      for (let y = 1; y < this.h - 1; y++) for (let x = 1; x < this.w - 1; x++) {
        let c = 0
        for (const [dx, dy] of DIRS) if (this.at(x + dx, y + dy) === T.WALL) c++
        n[y * this.w + x] = c > 4 || (c === 4 && this.g[y * this.w + x] === T.WALL) ? T.WALL : T.FLOOR
      }
      this.g = n
    }
  }

  lakes(kind, count, size) {
    for (let i = 0; i < count; i++) {
      let x = 4 + this.int(this.w - 8), y = 4 + this.int(this.h - 8)
      for (let k = 0; k < size; k++) {
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]])
          if (this.inside(x + dx, y + dy) && !this.keep[(y + dy) * this.w + x + dx]) this.g[(y + dy) * this.w + x + dx] = kind
        const d = this.pick(DIRS)
        x = clamp(x + d[0], 2, this.w - 3); y = clamp(y + d[1], 2, this.h - 3)
      }
    }
  }

  rooms(tries, doors) {
    const rs = []
    for (let i = 0; i < tries; i++) {
      const w = 4 + this.int(7), h = 3 + this.int(4)
      const x = 2 + this.int(this.w - w - 4), y = 2 + this.int(this.h - h - 4)
      if (rs.some(r => x < r.x + r.w + 2 && x + w + 2 > r.x && y < r.y + r.h + 2 && y + h + 2 > r.y)) continue
      for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) this.g[b * this.w + a] = T.FLOOR
      rs.push({ x, y, w, h })
    }
    const mid = r => [r.x + (r.w >> 1), r.y + (r.h >> 1)]
    for (let i = 1; i < rs.length; i++) this.tunnel(mid(rs[i - 1]), mid(rs[i]))
    for (let i = 0; i < rs.length / 3; i++) this.tunnel(mid(this.pick(rs)), mid(this.pick(rs)))
    if (doors) for (let y = 2; y < this.h - 2; y++) for (let x = 2; x < this.w - 2; x++) {
      if (this.at(x, y) !== T.FLOOR || this.rnd() > .55) continue
      const v = this.at(x, y - 1) === T.WALL && this.at(x, y + 1) === T.WALL && this.at(x - 1, y) === T.FLOOR && this.at(x + 1, y) === T.FLOOR
      const h = this.at(x - 1, y) === T.WALL && this.at(x + 1, y) === T.WALL && this.at(x, y - 1) === T.FLOOR && this.at(x, y + 1) === T.FLOOR
      const mouth = DIRS.slice(4).some(([a, b]) => this.at(x + a, y + b) === T.FLOOR)
      if ((v || h) && mouth) this.g[y * this.w + x] = T.DOOR
    }
  }

  tunnel([x, y], [tx, ty]) {
    const across = this.rnd() < .5
    const dig = () => { const c = y * this.w + x; if (this.g[c] === T.WALL) this.g[c] = T.FLOOR }
    const goX = () => { while (x !== tx) { dig(); x += Math.sign(tx - x) } }
    const goY = () => { while (y !== ty) { dig(); y += Math.sign(ty - y) } }
    if (across) { goX(); goY() } else { goY(); goX() }
    dig()
  }

  // Put a hand-built room down. Its walls are protected from later digging.
  stamp(src, near) {
    const rows = src.split('\n').filter(r => r.length)
    const h = rows.length, w = Math.max(...rows.map(r => r.length))
    let best = null
    for (let i = 0; i < 60; i++) {
      const x = 2 + this.int(this.w - w - 4), y = 2 + this.int(this.h - h - 4)
      let hit = false
      for (let b = -1; b <= h && !hit; b++) for (let a = -1; a <= w; a++) if (this.keep[(y + b) * this.w + x + a]) { hit = true; break }
      if (hit) continue
      const score = near ? Math.hypot(x - near[0], y - near[1]) : 0
      if (!best || score < best.score) best = { x, y, score }
      if (!near) break
    }
    if (!best) return null
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) {
      const ch = rows[b][a]
      if (ch === undefined || ch === ' ') continue
      this.put(best.x + a, best.y + b, ch)
      this.keep[(best.y + b) * this.w + best.x + a] = 1
    }
    return best
  }

  put(x, y, ch) {
    const c = y * this.w + x
    const code = { '#': T.WALL, '=': T.GLASS, '+': T.DOOR, 'C': T.BLOCK, '~': T.WATER, 'T': T.TREE, ' ': T.VOID }[ch]
    this.g[c] = code === undefined ? T.FLOOR : code
    if (code === undefined && ch !== '.') this.marks.push({ x, y, ch })
  }

  // Join every pocket of floor to the main one, digging around kept rooms.
  connect() {
    for (let guard = 0; guard < 80; guard++) {
      const main = this.largest()
      let from = -1
      for (let i = 0; i < this.g.length; i++) if (PASS[this.g[i]] && main[i] < 0) { from = i; break }
      if (from < 0) return true
      const pocket = this.flood(from), prev = new Int32Array(this.g.length).fill(-2), q = []
      let size = 0, kept = false
      for (let i = 0; i < pocket.length; i++) if (pocket[i] >= 0) { size++; if (this.keep[i]) kept = true; prev[i] = -1; q.push(i) }
      if (size < 7 && !kept) { for (let i = 0; i < pocket.length; i++) if (pocket[i] >= 0) this.g[i] = T.WALL; continue }
      let end = -1
      for (let k = 0; k < q.length && end < 0; k++) {
        const c = q[k], x = c % this.w, y = (c / this.w) | 0
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1], n = ny * this.w + nx
          if (!this.inside(nx, ny) || prev[n] !== -2) continue
          if (main[n] >= 0) { prev[n] = c; end = n; break }
          if (this.keep[n]) continue
          prev[n] = c; q.push(n)
        }
      }
      if (end < 0) return false
      for (let c = prev[end]; c >= 0 && pocket[c] < 0; c = prev[c]) this.g[c] = T.FLOOR
    }
    return false
  }

  largest() {
    const seen = new Uint8Array(this.g.length)
    let best = null, size = -1
    for (let i = 0; i < this.g.length; i++) {
      if (seen[i] || !PASS[this.g[i]]) continue
      const d = this.flood(i)
      let n = 0
      for (let k = 0; k < d.length; k++) if (d[k] >= 0) { seen[k] = 1; n++ }
      if (n > size) { size = n; best = d }
    }
    return best
  }
}

// floor: the least open ground a level may have. far: the least walk from arrival to goal.
const DIMS = { w: 56, h: 32, floor: 330, far: 26 }

function parseMap(src) {
  const rows = src.split('\n').filter(r => r.trim().length)
  const w = Math.max(...rows.map(r => r.length)) + 2, h = rows.length + 2
  const b = new Builder(w, h, () => .5)
  b.g.fill(T.VOID)
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) b.put(x + 1, y + 1, r[x]) })
  // Seal any floor the drawing left open to space.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    if (b.at(x, y) === T.VOID && DIRS.some(([dx, dy]) => PASS[b.at(x + dx, y + dy)])) b.g[y * w + x] = T.WALL
  return b
}

// ---- station decks, laid out fresh for each seed ----------------------------
// Kestrel is rooms behind a hull. The deck is cut into rooms that share walls, a
// corner room or two is left off so the outline is ragged, and doors join the rest.
// hall: the one big room a deck is built around. far: the least walk from arrival to the way on.
const DECKS = {
  d1: { w: 44, h: 19, pools: 1, far: 30 },
  d2: { w: 40, h: 20, pools: 1, far: 30 },
  hub: { w: 38, h: 19, hall: 'gate', hw: 17, hh: 7, far: 10 },
  dock: { w: 46, h: 19, hall: 'bay', hw: 19, hh: 8, far: 22 },
}
function deck(name, rnd) {
  const src = MAPS[name], count = ch => src.split(ch).length - 1
  for (let tries = 0; tries < 80; tries++) { const b = layDeck(name, DECKS[name], count, rnd); if (b) return b }
  return parseMap(src)
}
function layDeck(name, plan, count, rnd) {
  const M = 2, b = new Builder(plan.w + 2 * M, plan.h + 2 * M, rnd), W = b.w
  b.g.fill(T.VOID)
  const R = { x0: M, y0: M, x1: M + plan.w - 1, y1: M + plan.h - 1 }
  const iw = r => r.x1 - r.x0 - 1, ih = r => r.y1 - r.y0 - 1, set = (x, y, t) => { b.g[y * W + x] = t }
  const mid = r => ({ x: (r.x0 + r.x1) >> 1, y: (r.y0 + r.y1) >> 1 })
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = b.int(i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }

  // Rooms: keep cutting a rectangle in two until the pieces are room sized.
  let rooms = []
  const cut = r => {
    const w = iw(r), h = ih(r), canX = w >= 7, canY = h >= 7
    if ((!canX && !canY) || (w <= 11 && h <= 6 && (Math.max(w, h) < 8 || b.rnd() > .4))) return rooms.push(r)
    if (canX && (!canY || w > h * 1.4 || b.rnd() < .5)) { const s = r.x0 + 4 + b.int(w - 6); cut({ ...r, x1: s }); cut({ ...r, x0: s }) }
    else { const s = r.y0 + 4 + b.int(h - 6); cut({ ...r, y1: s }); cut({ ...r, y0: s }) }
  }
  let hall = null
  if (plan.hall) {
    const x0 = plan.hall === 'gate' ? R.x0 + 6 + b.int(plan.w - plan.hw - 11) : b.rnd() < .5 ? R.x0 + 5 + b.int(4) : R.x1 - plan.hw - 4 - b.int(4)
    const y0 = R.y0 + 4 + b.int(plan.h - plan.hh - 7)
    hall = { x0, y0, x1: x0 + plan.hw - 1, y1: y0 + plan.hh - 1, hall: 1 }
    const strips = b.rnd() < .5
      ? [{ ...R, x1: hall.x0 }, { ...R, x0: hall.x1 }, { x0: hall.x0, x1: hall.x1, y0: R.y0, y1: hall.y0 }, { x0: hall.x0, x1: hall.x1, y0: hall.y1, y1: R.y1 }]
      : [{ ...R, y1: hall.y0 }, { ...R, y0: hall.y1 }, { y0: hall.y0, y1: hall.y1, x0: R.x0, x1: hall.x0 }, { y0: hall.y0, y1: hall.y1, x0: hall.x1, x1: R.x1 }]
    strips.forEach(cut)
  } else cut(R)

  // Leave a corner room or two off the hull. The gap is also where a vault can hide.
  const corners = shuffle(rooms.filter(r => (r.x0 === R.x0 || r.x1 === R.x1) && (r.y0 === R.y0 || r.y1 === R.y1)))
  const gone = corners.slice(0, 1 + (b.rnd() < .6 ? 1 : 0))
  rooms = rooms.filter(r => !gone.includes(r))
  if (hall) rooms.push(hall)
  for (const r of rooms) for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++)
    set(x, y, x === r.x0 || x === r.x1 || y === r.y0 || y === r.y1 ? T.WALL : T.FLOOR)

  // Doors: enough that every room is reached, and a few more so there is a way round.
  const edges = []
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    const p = rooms[i], q = rooms[j]
    if (p.x1 === q.x0 || q.x1 === p.x0) { const lo = Math.max(p.y0, q.y0) + 1, hi = Math.min(p.y1, q.y1) - 1; if (lo <= hi) edges.push({ i, j, x: p.x1 === q.x0 ? p.x1 : q.x1, lo, hi, up: 1 }) }
    if (p.y1 === q.y0 || q.y1 === p.y0) { const lo = Math.max(p.x0, q.x0) + 1, hi = Math.min(p.x1, q.x1) - 1; if (lo <= hi) edges.push({ i, j, y: p.y1 === q.y0 ? p.y1 : q.y1, lo, hi }) }
  }
  const group = rooms.map((_, i) => i), top = i => { while (group[i] !== i) i = group[i]; return i }
  let parts = rooms.length
  for (const e of shuffle(edges)) {
    const p = top(e.i), q = top(e.j)
    if (p === q && b.rnd() > .2) continue
    if (p !== q) { group[p] = q; parts-- }
    const len = e.hi - e.lo + 1, arch = len >= 5 && !rooms[e.i].hall && !rooms[e.j].hall && b.rnd() < .2, at = arch ? e.lo + 1 + b.int(len - 3) : e.lo + b.int(len)
    for (let k = 0; k < (arch ? 2 : 1); k++) e.up ? set(e.x, at + k, arch ? T.FLOOR : T.DOOR) : set(at + k, e.y, arch ? T.FLOOR : T.DOOR)
  }
  if (parts > 1) return null

  // Windows along the outer hull.
  for (const r of rooms) for (const [on, x, y, dx, dy, n] of [[r.y0 === R.y0, r.x0, r.y0, 1, 0, iw(r)], [r.y1 === R.y1, r.x0, r.y1, 1, 0, iw(r)], [r.x0 === R.x0, r.x0, r.y0, 0, 1, ih(r)], [r.x1 === R.x1, r.x1, r.y0, 0, 1, ih(r)]])
    if (on && b.rnd() < .45) for (let k = 1; k <= n; k++) if (b.at(x + dx * k, y + dy * k) === T.WALL) set(x + dx * k, y + dy * k, T.GLASS)

  // Where you arrive: one end of the deck, or well away from the big room.
  const plain = rooms.filter(r => !r.hall), side = b.rnd() < .5 ? R.x0 : R.x1, hm = hall && mid(hall)
  const rank = r => hall ? -Math.hypot(mid(r).x - hm.x, (mid(r).y - hm.y) * 2) : Math.abs(mid(r).x - side)
  const first = plain.slice().sort((p, q) => rank(p) - rank(q))[plan.hall === 'gate' ? b.int(Math.min(4, plain.length)) : b.int(2)]
  if (!first) return null
  const entry = mid(first), used = new Set(), key = (x, y) => y * W + x
  const mark = (x, y, ch) => { used.add(key(x, y)); b.marks.push({ x, y, ch }) }
  mark(entry.x, entry.y, '<')

  // Crates and coolant stand clear of the walls, so the way round a room is always open.
  if (hall) {
    const c = mid(hall)
    if (plan.hall === 'gate') {
      for (const [x, y] of [[hall.x0 + 3, c.y - 1], [hall.x1 - 3, c.y - 1], [hall.x0 + 3, c.y + 1], [hall.x1 - 3, c.y + 1]]) set(x, y, T.BLOCK)
      mark(c.x, c.y, 'G'); mark(c.x - 1, c.y + 2, 'c'); mark(c.x + 1, c.y + 2, 'a')
    } else { mark(c.x, hall.y0 + 2, 'W'); mark(c.x, hall.y0 + 5, 'S'); mark(c.x + 1, hall.y0 + 5, 'S') }
  }
  const pools = shuffle(plain.filter(r => r !== first && iw(r) >= 7 && ih(r) >= 4)).slice(0, plan.pools || 0)
  for (const r of pools) {
    const c = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }, rx = (iw(r) - 2) / 2, ry = (ih(r) - 2) / 2
    for (let y = r.y0 + 2; y <= r.y1 - 2; y++) for (let x = r.x0 + 2; x <= r.x1 - 2; x++)
      if (((x - c.x) / rx) ** 2 + ((y - c.y) / ry) ** 2 < .75 + b.rnd() * .35) set(x, y, T.WATER)
  }
  for (const r of plain) {
    if (r === first || pools.includes(r) || iw(r) < 4 || b.rnd() > .6) continue
    for (let n = 1 + b.int(2); n > 0; n--) {
      const [w, h] = b.pick([[1, 1], [2, 1], [2, 2], [3, 1], [1, 2]])
      if (w > iw(r) - 2 || h > ih(r) - 2) continue
      const x0 = r.x0 + 2 + b.int(iw(r) - 1 - w), y0 = r.y0 + 2 + b.int(ih(r) - 1 - h)
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, T.BLOCK)
    }
  }
  const d = b.flood(key(entry.x, entry.y))
  for (let i = 0; i < b.g.length; i++) if (b.g[i] === T.FLOOR && d[i] < 0) b.g[i] = T.BLOCK

  // The way on, as far from the arrival as the deck allows, and everything that lives here.
  const room = (x, y) => rooms.find(r => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1)
  const byDoor = (x, y) => DIRS.slice(0, 4).some(([dx, dy]) => b.at(x + dx, y + dy) === T.DOOR)
  const byWall = (x, y) => DIRS.slice(0, 4).some(([dx, dy]) => b.at(x + dx, y + dy) === T.WALL || b.at(x + dx, y + dy) === T.GLASS)
  const cells = []
  for (let y = R.y0; y <= R.y1; y++) for (let x = R.x0; x <= R.x1; x++) {
    const r = b.at(x, y) === T.FLOOR && d[key(x, y)] >= 0 && !byDoor(x, y) && room(x, y)
    if (r && !r.hall) cells.push({ x, y, r, d: d[key(x, y)] })
  }
  const open = c => !used.has(key(c.x, c.y))
  if (!plan.hall) {
    const ends = cells.filter(c => c.r !== first && c.d >= plan.far && byWall(c.x, c.y)).sort((p, q) => q.d - p.d)
    if (!ends.length) return null
    const out = ends[b.int(Math.min(8, ends.length))]
    mark(out.x, out.y, '>')
    const near = cells.filter(c => open(c) && c.r === out.r && cheb(c, out) >= 2)
    const node = near.length ? b.pick(near) : cells.filter(open).sort((p, q) => cheb(p, out) - cheb(q, out))[0]
    mark(node.x, node.y, 'N')
  }
  if (plan.hall === 'gate') {
    if (d[key(mid(hall).x, mid(hall).y)] < plan.far) return null
    // The hatch to the docking ring is set against the outer hull.
    const rim = cells.filter(c => c.r !== first && (c.x === R.x0 + 1 || c.x === R.x1 - 1 || c.y === R.y0 + 1 || c.y === R.y1 - 1))
    const pairs = rim.filter(c => rim.some(o => o.r === c.r && o.y === c.y && o.x === c.x + 1 && (c.y === R.y0 + 1 || c.y === R.y1 - 1)))
    if (!pairs.length) return null
    const h = b.pick(pairs)
    mark(h.x, h.y, 'H'); mark(h.x + 1, h.y, 'H')
  }
  if (plan.hall === 'bay') {
    if (d[key(mid(hall).x, hall.y0 + 2)] < plan.far) return null
    const pal = cells.filter(c => open(c) && c.r === first && cheb(c, entry) >= 2)
    if (!pal.length) return null
    const a = b.pick(pal); mark(a.x, a.y, 'a')
  }
  const scatter = (ch, n, gap, apart) => {
    for (let i = 0; i < n; i++) {
      const list = cells.filter(c => open(c) && cheb(c, entry) >= gap && (gap < 5 || c.r !== first) && b.marks.every(m => cheb(m, c) >= (m.ch === ch ? apart : 2)))
      if (list.length) { const c = b.pick(list); mark(c.x, c.y, ch) }
    }
  }
  scatter('m', count('m'), plan.hall === 'bay' ? 9 : 7, 5)
  scatter('n', count('n'), 5, 4); scatter('f', count('f'), 5, 4); scatter('i', count('i'), 3, 4)
  return b
}

function generate(era, depth, rnd, dims = DIMS) {
  for (let tries = 0; tries < 40; tries++) {
    const b = new Builder(dims.w, dims.h, rnd), style = era.style
    if (style === 'caves') { b.cells(.44, 4); b.lakes(T.WATER, 2, 26) }
    if (style === 'dunes') {
      if (depth === 1) b.cells(.38, 3)
      else { b.rooms(40, false); for (let i = 0; i < 9; i++) b.tunnel([3 + b.int(b.w - 6), 3 + b.int(b.h - 6)], [3 + b.int(b.w - 6), 3 + b.int(b.h - 6)]) }
    }
    if (style === 'crypt') b.rooms(70, true)
    if (style === 'jungle') {
      b.cells(.40, 3); b.lakes(T.WATER, 3, 34)
      for (let i = 0; i < b.g.length; i++) if (b.g[i] === T.FLOOR && b.rnd() < .09) b.g[i] = T.TREE
    }
    if (style === 'lava') { b.cells(.42, 4); b.lakes(T.LAVA, 5, 30) }

    const far = [b.rnd() < .5 ? 4 : b.w - 12, b.rnd() < .5 ? 3 : b.h - 10]
    if (depth === 2) { if (!b.stamp(b.pick(VAULTS.part), far)) continue; if (!b.stamp(b.pick(VAULTS.node))) continue }
    b.stamp(b.pick(VAULTS.camp))
    if (b.rnd() < .7) b.stamp(b.pick(VAULTS.den))
    if (!b.connect()) continue

    const floor = []
    for (let i = 0; i < b.g.length; i++) if (b.g[i] === T.FLOOR && !b.keep[i]) floor.push(i)
    if (floor.length < dims.floor) continue
    const goal = depth === 2 ? b.marks.find(m => m.ch === 'P') : null
    const from = goal ? goal.y * b.w + goal.x : b.pick(floor)
    const d = b.flood(from), order = floor.filter(i => d[i] > 0).sort((p, q) => d[q] - d[p])
    if (!order.length || d[order[0]] < dims.far) continue
    const start = order[b.int(6)]
    b.marks.push({ x: start % b.w, y: (start / b.w) | 0, ch: '<' })
    if (depth === 1) b.marks.push({ x: from % b.w, y: (from / b.w) | 0, ch: '>' })
    return b
  }
  throw new Error('no level after 40 tries')
}

// Which picture a tile gets. The screen uses it too, so what you see is what is there.
const grain = (x, y) => { let h = Math.imul(x * 374761393 + y * 668265263, 1274126177); h ^= h >>> 13; return (Math.imul(h, 1103515245) >>> 8) & 0xffff }
const TELL = {
  term: () => 'A terminal, still lit. Stand on it to hack it.', leak: () => 'A radiation leak. Standing near it will change you, one way or another.',
  tank: f => `A tank of ${GASES[f.gas].n === 'CO2' ? 'CO2' : GASES[f.gas].n.toLowerCase()}. Stand on it to open the valve, or shoot at something beside it.`,
  seep: f => ({ fuel: 'Fuel gas is leaking from a crack here. Mind your shots.', co2: 'Stale air is seeping out of the stone here. Do not breathe it.', o2: 'The plants here breathe out pure oxygen.' })[f.gas],
}

// ---- the game -------------------------------------------------------------
class Game {
  constructor(opts) {
    this.fx = []       // things the screen may animate, cleared by the reader
    this.past = []     // older copies of S, newest last
    this.keepPast = true
    this.tally = {}    // what this sitting taught you about each creature, cleared by the reader
    this.met = new Set()
    if (opts.save) {
      this.S = JSON.parse(opts.save)
      if (!this.S.rep) this.S.rep = { ...freshReport(), late: 1, ok: { t: this.S.time, n: this.L.n } }   // saved before reports existed
      if (!this.S.mod) this.migrate()
      if (!this.S.p.mut) { this.S.p.rad = 0; this.S.p.mut = {} }   // saved before radiation existed
      this.look(); return
    }
    const fixed = opts.mode === 'fixed', c = CLASSES[opts.cls]
    const seed = fixed ? TUNE.fixedSeed : (opts.seed >>> 0) || 1
    this.S = {
      v: 1, mode: opts.mode, cls: opts.cls, seed, decks: fixed ? 0 : 1,   // runs saved before decks were generated have no decks flag, and keep the old maps
      rng: ((opts.dice === undefined ? seed : opts.dice) ^ 0x5bd1e995) | 0, uid: 1,
      time: 0, limit: TUNE.orbits * TUNE.orbitTurns, log: [], levels: {}, at: null,
      parts: [], visited: [], changes: [], mod: freshMod(), paradox: 0, rewinds: TUNE.rewinds, over: null, prompt: null,
      stats: { kills: 0, bypassed: 0, spared: 0, talked: 0, rewinds: 0 }, launch: 0, rep: freshReport(), daily: opts.daily || null,
      p: { x: 0, y: 0, hp: c.hp, mhp: c.hp, en: c.en, men: c.en, xl: 1, xp: 0, w: c.gear[0], g: c.gear[1], s: c.gear[2],
        pack: [], items: { ...c.items }, perks: {}, owed: 0, cloak: 0, slow: 0, poison: 0, burn: 0, haste: 0, last: null, rad: 0, mut: {}, seal: 0 },
    }
    for (const k of [...c.gear.filter(q => q !== 'none'), ...Object.keys(c.items)]) this.letter(k)
    this.start()
  }
  // Where a new run opens. Another mode of play starts somewhere else: see warrant.js.
  start() {
    this.enter('d1', '<')
    this.say('The lights are out on Kestrel, and the orbit is going with them. Get off this station.', 'time')
    this.muse('start', 'The shuttle. If I can reach the docking ring before Kestrel burns, I am out. It is below Deck 3.')
  }

  // Runs saved when a changed past was all gain keep that bargain.
  migrate() {
    const S = this.S, had = S.fxs || {}, hub = S.levels.hub, give = { kestrel: { warden: .6 }, tomb: { echo: 0 }, ...(hub && hub.nurse ? {} : { ochre: { hub: { mons: ['medic'] } } }), ...(hub && hub.cached ? {} : { pale: { hub: MOMENTS.pale[1].picks[0].e.hub } }), verdant: { pal: ['guardian'] } }
    S.mod = freshMod(); S.changes = []
    for (const e of Object.keys(ERAS)) if (had[e]) { S.changes.push(`${e}:2:0:old`); if (give[e] && !(S.levels.dock && (e === 'kestrel' || e === 'verdant'))) this.bend(e === 'pale' ? { hub: { items: give.pale.hub.items } } : give[e]) }
    delete S.fxs
  }
  // -- small helpers
  rnd() {
    let a = this.S.rng = (this.S.rng + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  int(n) { return Math.floor(this.rnd() * n) }
  pick(a) { return a[this.int(a.length)] }
  // What you say to yourself, each thing once a run. This is how you learn what the run is for.
  muse(k, m) { const said = this.S.said = this.S.said || {}; if (said[k]) return; said[k] = 1; this.say(m, 'me') }
  // What to do next, in one line. It is always on screen.
  goal() {
    const S = this.S, L = this.L, era = this.era(), n = S.parts.length
    if (S.launch) return 'Stay by the shuttle until it launches.'
    if (S.at === 'dock') return 'Reach the shuttle and launch it.'
    if (S.at === 'hub') return n >= 3 ? 'You have three parts. Open the docking hatch.' : `Use the Chronogate. ${n ? `Bring back ${3 - n} more ${n === 2 ? 'part' : 'parts'}` : 'Bring back 3 parts'} to fly the shuttle.`
    if (!era) return 'Find the stairs down. The Chronogate is on Deck 3.'
    if (L.taken) return `You have the ${ERAS[era].part}. Take the rift back to Kestrel.`
    return L.feats.some(f => f.k === 'part') ? `Take the ${ERAS[era].part}. It is guarded.` : `Find the way onward. The ${ERAS[era].part} is on the next level.`
  }
  say(m, k) { const l = this.S.log; l.push({ m, k: k || '', t: Math.floor(this.S.time) }); if (l.length > 300) l.splice(0, l.length - 300) }
  // -- the run report and the codex. Neither changes a rule or rolls a die.
  note(m, what, n = 1) { const t = this.tally[m.k] = this.tally[m.k] || { at: this.L.n }; t[what] = (t[what] || 0) + n }
  spend(turns) { const at = this.S.rep.place; turns *= this.L.slip || 1; this.S.time += turns; at[this.L.n] = (at[this.L.n] || 0) + turns }
  // Run totals for the log: how many of what.
  count(what, name, by = 1) { const n = this.S.rep.n = this.S.rep.n || {}, w = n[what] = n[what] || {}; w[name] = (w[name] || 0) + by }
  mark(m) { this.S.rep.marks.push({ t: Math.floor(this.S.time), m }) }
  get L() { return this.S.levels[this.S.at] }
  get p() { return this.S.p }
  get cls() { return CLASSES[this.S.cls] }
  def(m) { return MON[m.k] }
  tile(x, y) { const L = this.L; return x < 0 || y < 0 || x >= L.w || y >= L.h ? T.VOID : L.g[y * L.w + x] }
  mon(x, y) { return this.L.mons.find(m => m.x === x && m.y === y) }
  byId(id) { return this.L.mons.find(m => m.id === id) }
  feat(x, y) { return this.L.feats.find(f => f.x === x && f.y === y) }
  perk(k) { return this.p.perks[k] || 0 }
  mut(k) { return this.p.mut[k] || 0 }
  up(k) { return (this.p.up && this.p.up[k]) || 0 }
  coins() { return this.p.items.coin || 0 }
  sees(o) { return !!this.vis[o.y * this.L.w + o.x] }
  era() { const m = /^(\w+):/.exec(this.S.at); return m ? m[1] : null }
  orbit() { return Math.min(TUNE.orbits, Math.floor(this.S.time / TUNE.orbitTurns) + 1) }

  // -- your numbers
  ac() { return GEAR[this.p.s].ac + this.up('weave') + this.S.mod.armor + 3 * this.perk('plated') + 2 * (this.mut('hide') - this.mut('soft')) + Math.floor(this.p.xl / 4) }
  ev() { return 7 + GEAR[this.p.s].ev + 3 * this.perk('dodge') + 2 * this.mut('legs') + Math.floor(this.p.xl / 3) }
  stealth() { return this.cls.st * GEAR[this.p.s].st * this.S.mod.stealth * (1 + .5 * this.perk('shadow')) * .75 ** this.mut('glow') }
  meleeDmg() { return GEAR[this.p.w].dmg + 2 * this.up('edge') + this.cls.melee + this.S.mod.melee + this.p.xl * .55 + 3 * (this.perk('brawl') + this.mut('claws')) }
  gunDmg() { return GEAR[this.p.g].dmg + 2 * this.up('bore') + this.cls.gun + this.S.mod.gun + this.p.xl * .45 + 3 * this.perk('aim') }
  hitMelee() { return 11 + GEAR[this.p.w].acc + this.p.xl * .8 + 2 * (this.perk('brawl') - this.mut('shake')) }
  hitGun() { return 11 + GEAR[this.p.g].acc + 2 * this.up('sight') + this.p.xl * .8 + 2 * (this.perk('aim') - this.mut('shake')) }
  odds(acc, ev) { return clamp(.72 + (acc - 10 - ev * .55 - 2) * .035, .15, .96) }
  need(xl) { return Math.round(16 * xl * (xl + 1.4) / 2) }

  // ---- levels
  danger(key) {
    if (key === 'd1') return 1
    if (key === 'd2') return 2.1
    if (key === 'hub') return 2.4
    if (key === 'dock') return 9 + this.S.mod.danger
    return 2.7 + this.S.mod.danger + this.S.parts.length * 1.8 + (key.endsWith(':2') ? .8 : 0)
  }

  // A rough guess at how a past compares with you as you are now: what lives there and
  // how hard it hits, against your health, weapon and suit. 0 is the gentlest, 3 the worst.
  risk(era) {
    const e = ERAS[era], lv = this.danger(era + ':1'), p = this.p
    const size = k => { const s = this.stats(k, lv), d = MON[k]; return s.dmg * s.hp * (d.sp || 10) / 10 * (d.rng ? 1.3 : 1) * (d.pack ? 1.5 : 1) }
    const all = e.spawn.h.reduce((n, [, w]) => n + w, 0), foe = e.spawn.h.reduce((n, [k, w]) => n + size(k) * w, 0) / all + .3 * size(e.elite)
    const you = p.mhp * Math.max(this.meleeDmg(), p.g === 'none' ? 0 : this.gunDmg()) * (1 + GEAR[p.s].ac * .05)
    let r = foe / you * ({ hunt: 1.2, raid: 1.1, wreck: 1.1, slip: 1.1, thick: 1.05, herds: 1.05, storm: .95, quiet: .8 }[this.condition(era)] || 1)
    for (const f of Object.keys(KIN)) { const v = this.regard(f, era); r *= v > 0 ? .92 : v < 0 ? 1.12 : 1 }
    return r
  }

  stats(k, danger) {
    const d = MON[k], lv = danger
    return {
      hp: Math.max(3, Math.round(d.hp * (7 + 5.4 * lv) * TUNE.monHp)), dmg: d.dm * (4.2 + 1.75 * lv) * TUNE.monDmg * (this.L.fierce || 1),
      ac: Math.round((d.ac || 0) + lv * .35), ev: d.ev + lv * .35, acc: 11 + lv * .95, xp: Math.max(d.xp ? 1 : 0, Math.round(d.xp * (3 + 2.3 * lv) * (this.L.rich || 1))),
    }
  }

  make(k, x, y, extra) {
    const d = MON[k], s = this.stats(k, this.L.danger)
    const m = { id: this.S.uid++, k, x, y, hp: s.hp, mhp: s.hp, disp: d.disp, e: 0, aware: false, asleep: false, lx: -1, ly: -1, lost: 0, irk: 0, ...extra }
    this.L.mons.push(m)
    return m
  }

  build(key) {
    const S = this.S, [name, depthText] = key.split(':'), depth = +depthText || 0
    const era = depth ? ERAS[name] : null
    const rnd = mulberry(hash(S.seed + '/' + key))
    const handmade = !era || era.style === 'station'
    // The fixed timeline keeps the hand-built decks. Every other run lays its own, from a
    // seed stream of their own, and Kestrel's past is the same deck you walked today.
    const plan = era ? 'd' + depth : name
    const b = !handmade ? generate(era, depth, rnd) : S.decks ? deck(plan, mulberry(hash(S.seed + '/deck/' + plan))) : parseMap(MAPS[plan])
    const info = era || STATION[name]
    const L = {
      key, n: era ? era.n : info.n, sub: era ? (depth === 1 ? 'Arrival, ' : 'The ' + era.part + ', ') + era.when : info.sub,
      w: b.w, h: b.h, g: b.g, seen: new Array(b.w * b.h).fill(0), feats: [], items: [], mons: [],
      look: era && !(depth === 2 && era.style === 'dunes') ? era.look : era ? 'mine' : info.look,
      danger: this.danger(key), paid: false, pool: 0, got: 0, born: S.time,
    }
    const cond = era && this.condition(name)
    if (cond) { L.cond = cond; Object.assign(L, CONDITIONS[cond].set) }
    S.levels[key] = L
    const here = S.at
    S.at = key
    const int = n => Math.floor(rnd() * n)
    const roll = list => { let r = rnd() * list.reduce((a, c) => a + c[1], 0); for (const c of list) if ((r -= c[1]) < 0) return c[0]; return list[0][0] }
    const taken = new Set()
    const free = (x, y) => !taken.has(y * L.w + x) && L.g[y * L.w + x] === T.FLOOR
    const claim = (x, y) => taken.add(y * L.w + x)
    const entry = b.marks.find(m => m.ch === '<')
    claim(entry.x, entry.y)

    const native = (k, x, y) => {
      const d = MON[k], n = d.pack ? 1 + int(d.pack) : 1
      let placed = 0
      for (let r = 0; r < 3 && placed < n; r++) for (const [dx, dy] of [[0, 0], ...DIRS]) {
        const a = x + dx * r, c = y + dy * r
        if (placed >= n || a < 0 || c < 0 || a >= L.w || c >= L.h || !free(a, c)) continue
        claim(a, c); placed++
        const m = this.make(k, a, c, { native: 1, asleep: d.disp === 'h' && rnd() < .5 })
        L.pool += this.stats(k, L.danger).xp
        m.hx = a; m.hy = c
      }
    }
    const loot = (x, y) => {
      const r = rnd(), deep = L.danger / 9
      let it
      if (r < .24) {
        const top = clamp(Math.floor(deep * 3.4 + rnd() * 1.3), 1, 3)
        it = { gear: this.rollGear(rnd, top) }
      } else {
        const k = roll(Object.entries(ITEM).map(([id, v]) => [id, v.w]))
        it = { k, n: k === 'cells' ? 5 + int(5) : 1 }
      }
      claim(x, y); L.items.push({ x, y, ...it })
    }

    for (const m of b.marks) {
      const { x, y, ch } = m
      if (ch === '<') L.feats.push({ x, y, k: key === 'd1' ? 'start' : 'back' })
      if (ch === '>') { L.feats.push(era && depth === 2 ? { x, y, k: 'part' } : { x, y, k: 'next' }); claim(x, y) }
      if (ch === 'P') { L.feats.push({ x, y, k: 'part' }); claim(x, y) }
      if (ch === 'G') { L.feats.push({ x, y, k: 'gate' }); claim(x, y) }
      if (ch === 'H') { L.feats.push({ x, y, k: 'hatch' }); claim(x, y) }
      if (ch === 'S') { L.feats.push({ x, y, k: 'shuttle' }); claim(x, y) }
      if (ch === 'N' && era && depth === 2) { L.feats.push({ x, y, k: 'node' }); claim(x, y) }
      if (ch === 'c') { L.cache = { x, y } }
      if (ch === 'a') { L.ally = { x, y } }
    }
    for (const m of b.marks) {
      const { x, y, ch } = m
      if (!free(x, y)) continue
      if (ch === 'm') native(roll(info.spawn.h), x, y)
      if (ch === 'n') native(roll(info.spawn.n), x, y)
      if (ch === 'f') native(roll(info.spawn.f), x, y)
      if (ch === 'i') loot(x, y)
      if (ch === 'W') native('warden', x, y)
    }
    if (era) {
      const goal = L.feats.find(f => f.k === 'part')
      if (goal) for (const [dx, dy] of DIRS) if (free(goal.x + dx, goal.y + dy)) { native(era.elite, goal.x + dx, goal.y + dy); break }
    }
    if (!handmade) {
      const spots = []
      for (let i = 0; i < L.g.length; i++) if (L.g[i] === T.FLOOR) spots.push({ x: i % L.w, y: (i / L.w) | 0 })
      const place = (n, fn, gap) => {
        for (let i = 0, t = 0; i < n && t < 400; t++) {
          const s = spots[int(spots.length)]
          if (!free(s.x, s.y) || cheb(s, entry) < gap) continue
          fn(s); i++
        }
      }
      place(6 + int(2), s => native(roll(info.spawn.h), s.x, s.y), 9)
      place(3 + int(2), s => native(roll(info.spawn.n), s.x, s.y), 5)
      place(1, s => native(roll(info.spawn.f), s.x, s.y), 5)
      place(5 + int(3), s => loot(s.x, s.y), 3)
    }
    // Whoever you are, there is a gun to find on Deck 2.
    if (key === 'd2') {
      const r = mulberry(hash(S.seed + '/locker')), spots = []
      for (let i = 0; i < L.g.length; i++) { const s = { x: i % L.w, y: (i / L.w) | 0 }; if (free(s.x, s.y) && cheb(s, entry) >= 5 && cheb(s, entry) <= 14) spots.push(s) }
      const s = spots[Math.floor(r() * spots.length)]
      claim(s.x, s.y); L.items.push({ ...s, gear: 'pistol' })
    }
    // The first level of a past has a moment too, somewhere out of the way. It rolls
    // its own dice, so it moves nothing else on a map people already know.
    if (era && depth === 1) {
      const r = mulberry(hash(S.seed + '/moment/' + key)), d = new Builder(L.w, L.h, r)
      d.g = L.g
      const reach = d.flood(entry.y * L.w + entry.x), spots = []
      for (let i = 0; i < L.g.length; i++) if (reach[i] >= 14 && free(i % L.w, (i / L.w) | 0)) spots.push(i)
      if (spots.length) { const i = spots[Math.floor(r() * spots.length)]; L.feats.push({ x: i % L.w, y: (i / L.w) | 0, k: 'node' }) }
    }
    if (key === 'dock' && S.mod.warden !== 1) { const w = L.mons.find(m => m.k === 'warden'); w.hp = w.mhp = Math.round(w.mhp * S.mod.warden); w.weak = S.mod.warden < 1 ? 1 : 0 }
    this.furnish(L, key, entry, free, claim)
    if (cond) this.weather(cond, L, key, info, { entry, free, native, loot, roll })
    this.kinfolk(L, era ? name : key, depth, entry, free, claim)
    S.at = here
    return L
  }

  // ---- those who remember you
  // How a line feels about you by the time of a given past. Only what you did before it counts.
  standing(f, era) {
    const did = (this.S.deeds || {})[f] || {}, now = AGES.indexOf(era)
    return AGES.reduce((a, e, i) => a + (i < now && did[e] || 0), 0)
  }
  // 1 if they welcome you there, -1 if they want you gone, 0 if you are nobody to them.
  regard(f, era) { const s = KIN[f].line[era] ? this.standing(f, era) : 0; return s >= 2 ? 1 : s <= -2 ? -1 : 0 }
  lineOf(m) { const e = this.era() || this.S.at; return Object.keys(KIN).find(f => (KIN[f].line[e] || []).includes(m.k)) }
  deed(f, n) {
    const S = this.S, era = this.era(), later = era && f && KIN[f].line[era] && AGES.slice(AGES.indexOf(era) + 1).some(e => KIN[f].line[e])
    if (!later) return
    const all = S.deeds = S.deeds || {}, mine = all[f] = all[f] || {}, was = mine[era] || 0
    mine[era] = clamp(was + n, -3, 3)
    if (mine[era] !== was) this.say(`${KIN[f].n} will remember that${n > 0 ? ', kindly' : ''}.`, n > 0 ? 'good' : 'bad')
  }
  // Their descendants on a new level. Rolls its own dice and runs last, so a level where
  // nobody knows you is the one the seed always gave.
  kinfolk(L, era, depth, entry, free, claim) {
    const r = mulberry(hash(this.S.seed + '/kin/' + L.key)), first = depth === 1 || era === 'dock', last = depth === 2 || era === 'dock'
    const put = (k, ok, more) => {
      const list = []
      for (let i = 0; i < L.g.length; i++) { const s = { x: i % L.w, y: (i / L.w) | 0 }; if (free(s.x, s.y) && !this.mon(s.x, s.y) && !L.feats.some(q => q.x === s.x && q.y === s.y) && ok(reach[i])) list.push(s) }
      if (!list.length) return
      const s = list[Math.floor(r() * list.length)]
      claim(s.x, s.y)
      return this.make(k, s.x, s.y, more)
    }
    const b = new Builder(L.w, L.h, r); b.g = L.g
    const reach = b.flood(entry.y * L.w + entry.x)
    for (const [f, K] of Object.entries(KIN)) {
      const mood = this.regard(f, era)
      if (!mood) continue
      L.kin = { ...L.kin, [f]: mood }
      for (const m of L.mons) if (K.line[era].includes(m.k)) {
        const d = this.def(m).disp
        if (mood > 0) { m.disp = 'f'; m.kin = 1 } else if (d === 'n') { m.disp = 'h'; m.asleep = r() < .3 } else { m.disp = 'n'; m.used = 1 }
      }
      const role = MON[K.heir[era]].role
      if (mood > 0 && first) put(K.heir[era], q => q > 0 && q < 4, { disp: 'f', kin: 1, ...(role ? { stay: 1 } : { follow: 1, used: 1 }) })
      if (mood < 0 && last) for (let i = 0; i < 2; i++) { const m = put(K.heavy[era], q => q >= 10, { native: 1, disp: 'h', asleep: r() < .3 }); if (m) { m.hx = m.x; m.hy = m.y; L.pool += this.stats(m.k, L.danger).xp } }
    }
  }

  // Which condition a past has this run: six dealt from the pack, by seed.
  condition(era) {
    if (!this.deal || this.deal.seed !== this.S.seed) {
      const r = mulberry(hash(this.S.seed + '/conditions')), pack = Object.keys(CONDITIONS)
      for (let i = pack.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[pack[i], pack[j]] = [pack[j], pack[i]] }
      this.deal = { seed: this.S.seed, of: Object.fromEntries(Object.keys(ERAS).map((e, i) => [e, pack[i]])) }
    }
    return this.deal.of[era]
  }
  condName(era, k = this.condition(era)) { const c = CONDITIONS[k]; return c.as && c.as[era] || c.n }
  // The part of a condition that changes who and what is there. Runs last, so the
  // level under it is the one the seed always gave.
  weather(k, L, key, info, { entry, free, native, loot, roll }) {
    const r = mulberry(hash(this.S.seed + '/weather/' + key)), b = new Builder(L.w, L.h, r), deep = key.endsWith(':2'), spots = []
    b.g = L.g
    const reach = b.flood(entry.y * L.w + entry.x)
    for (let i = 0; i < L.g.length; i++) if (reach[i] >= 8) spots.push({ x: i % L.w, y: (i / L.w) | 0 })
    const place = (n, fn) => { for (let t = 0; n > 0 && t < 300; t++) { const s = b.pick(spots); if (!free(s.x, s.y) || L.items.some(q => q.x === s.x && q.y === s.y)) continue; fn(s); n-- } }
    if (k === 'herds') place(5, s => native(roll(info.spawn.n), s.x, s.y))
    if (k === 'wreck') {
      place(2, s => loot(s.x, s.y))
      place(1, s => L.items.push({ ...s, gear: this.rollGear(r, clamp(Math.floor(L.danger / 9 * 3.4 + r() * 1.3), 1, 3)) }))
      place(2, s => native(roll(info.spawn.h), s.x, s.y))
    }
    if (k === 'quiet') for (const m of L.mons) if (m.disp === 'h') { if (this.def(m).elite) { m.asleep = false; m.hp = m.mhp = Math.round(m.mhp * 1.3) } else m.asleep = true }
    if (k === 'raid' && deep) L.raid = L.born + 150
    if (k === 'slip' && deep) { L.echo = 1; L.echoAt = L.born + 30 }
  }
  // The raiders you were warned about, once the time is up.
  raid() {
    const L = this.L, f = L.feats.find(q => q.k === 'back'), list = ERAS[this.era()].spawn.h
    L.raid = 0
    for (let i = 0; i < 3; i++) { const s = this.near(f.x, f.y, 5); if (s) this.make(this.pick(list)[0], s.x, s.y, { aware: true, lost: -30, lx: this.p.x, ly: this.p.y }) }
    this.say('Time is up. A second pack comes in behind you.', 'bad')
  }

  // Terminals, vaults, tanks, seeps and leaks. They roll their own dice, so the
  // maps people already know keep their shape, creatures and loot.
  furnish(L, key, entry, free, claim, plan = FITTINGS[key] || FITTINGS[key.split(':')[0]]) {
    const era = key.split(':')[0]
    if (!plan) return
    const r = mulberry(hash(this.S.seed + '/fittings/' + key)), b = new Builder(L.w, L.h, r)
    b.g = L.g
    const reach = b.flood(entry.y * L.w + entry.x), at = (x, y) => L.g[y * L.w + x], wall = (x, y) => at(x, y) === T.WALL
    // Beside a wall, off the beaten track, never in a doorway.
    const spot = (gap, nook) => {
      const list = []
      for (let i = 0; i < L.g.length; i++) {
        const x = i % L.w, y = (i / L.w) | 0
        if (reach[i] < gap || !free(x, y) || L.items.some(t => t.x === x && t.y === y)) continue
        const solid = DIRS.slice(0, 4).filter(([dx, dy]) => wall(x + dx, y + dy)).length
        if (DIRS.some(([dx, dy]) => at(x + dx, y + dy) === T.DOOR) || (nook && (solid !== 1 && solid !== 2)) || (wall(x - 1, y) && wall(x + 1, y)) || (wall(x, y - 1) && wall(x, y + 1))) continue
        list.push({ x, y })
      }
      if (!list.length) return null
      const s = b.pick(list)
      claim(s.x, s.y)
      return s
    }
    const put = (n, gap, nook, make) => { for (let i = 0; i < (n || 0); i++) { const s = spot(gap, nook); if (s) L.feats.push({ ...s, ...make() }) } }
    // Outside Kestrel there is one vault to each past, on one of its two levels.
    const depth = +key.split(':')[1] || 0
    if (plan.vault || (depth && !FITTINGS[key] && hash(this.S.seed + '/vault/' + era) % 2 + 1 === depth)) this.addVault(L, b, reach, free, claim, r)
    put(plan.term, key === 'hub' || key === 'dock' ? 4 : 8, 1, () => ({ k: 'term', did: {}, bad: 0 }))
    put(plan.tank, 6, 1, () => ({ k: 'tank', gas: b.pick(['fuel', 'co2', 'o2']) }))
    put(plan.leak, 9, 1, () => ({ k: 'leak' }))
    if (plan.seep) put(plan.seep[1], 9, 0, () => ({ k: 'seep', gas: plan.seep[0] }))
    if (key === 'd2' || depth === 1) { const s = spot(6, 0); if (s) L.items.push({ ...s, k: 'lure', n: 1 }) }
  }
  // A small sealed room cut into solid rock or hull, with a door that has to be hacked.
  addVault(L, b, reach, free, claim, r) {
    for (const [w, h] of [[3, 3], [3, 2], [2, 3], [2, 2]]) {
      const fits = []
      for (let y = 0; y + h + 2 <= L.h; y++) for (let x = 0; x + w + 2 <= L.w; x++) {
        let ok = true
        for (let q = 0; q < h + 2 && ok; q++) for (let p = 0; p < w + 2; p++) { const t = L.g[(y + q) * L.w + x + p]; if (t !== T.WALL && t !== T.VOID) { ok = false; break } }
        if (!ok) continue
        const doors = []
        for (let p = 1; p <= w; p++) doors.push([x + p, y, 0, -1], [x + p, y + h + 1, 0, 1])
        for (let q = 1; q <= h; q++) doors.push([x, y + q, -1, 0], [x + w + 1, y + q, 1, 0])
        for (const [dx, dy, ax, ay] of doors) { const i = (dy + ay) * L.w + dx + ax; if (dx + ax > 0 && dy + ay > 0 && dx + ax < L.w && dy + ay < L.h && L.g[i] === T.FLOOR && reach[i] >= 8 && free(dx + ax, dy + ay)) fits.push({ x: dx, y: dy, ox: dx + ax, oy: dy + ay, x0: x + 1, y0: y + 1, w, h }) }
      }
      if (!fits.length) continue
      const v = b.pick(fits), top = clamp(Math.floor(L.danger / 9 * 3.4 + r() * 1.3) + 1, 1, 3), spots = []
      for (let q = -1; q <= v.h; q++) for (let p = -1; p <= v.w; p++) {
        const i = (v.y0 + q) * L.w + v.x0 + p, inner = p >= 0 && q >= 0 && p < v.w && q < v.h
        L.g[i] = inner ? T.FLOOR : T.WALL
        if (inner) { claim(v.x0 + p, v.y0 + q); spots.push({ x: v.x0 + p, y: v.y0 + q }) }
      }
      L.g[v.y * L.w + v.x] = T.VAULT
      claim(v.ox, v.oy)
      L.vault = { ...v, shut: 1, bad: 0 }
      const stock = [{ gear: this.rollGear(r, top) }, r() < .12 ? { k: 'chrono', n: 1 } : { k: b.pick(['nade', 'stasis', 'blink', 'cloak']), n: 1 }, { k: (v => v < .08 ? 'serum' : v < .5 ? 'purge' : 'stim')(r()), n: 1 }]
      for (const it of stock) { const s = spots.splice(b.int(spots.length), 1)[0]; L.items.push({ ...s, ...it }) }
      return
    }
  }
  sealed(x, y) { const v = this.L.vault; return !!(v && v.shut && x >= v.x0 && y >= v.y0 && x < v.x0 + v.w && y < v.y0 + v.h) }

  rollGear(rnd, top) {
    const list = Object.keys(GEAR).filter(k => GEAR[k].tier <= top && GEAR[k].tier >= top - 1 && GEAR[k].tier > 0)
    return list[Math.floor(rnd() * list.length)]
  }

  // -- changing the past. The bill arrives on Kestrel: some of it at once, some when you get there.
  moment() { const m = /^(\w+):([12])$/.exec(this.S.at); return m ? MOMENTS[m[1]][m[2] - 1] : null }
  bend(e) {
    const S = this.S, p = this.p, M = S.mod, ring = S.levels.dock
    for (const k of ['launch', 'danger', 'melee', 'gun', 'armor']) M[k] += e[k] || 0
    for (const k of ['regen', 'stealth', 'warden']) M[k] *= e[k] || 1
    if (e.calm) M.calm = 1
    if (e.echo !== undefined) M.echo = e.echo
    S.rewinds += e.rewinds || 0
    S.limit += e.limit || 0
    if (e.mhp) { p.mhp = Math.max(8, p.mhp + e.mhp); p.hp = clamp(p.hp + Math.max(0, e.mhp), 1, p.mhp) }
    if (e.men) { p.men = Math.max(3, p.men + e.men); p.en = clamp(p.en + Math.max(0, e.men), 0, p.men) }
    if (e.hub) M.hub.push(e.hub)
    if (e.dock || e.pal || e.fewer) M.dock.push({ mons: e.dock, pal: e.pal, fewer: e.fewer })
    if (ring && e.warden) { const w = ring.mons.find(m => m.k === 'warden'); if (w) { w.mhp = Math.round(w.mhp * e.warden); w.hp = Math.min(w.mhp, Math.round(w.hp * e.warden)); w.weak = M.warden < 1 ? 1 : 0 } }
  }
  // Whoever and whatever your changes sent ahead takes its place, once, when you arrive.
  arrivals(key) {
    const L = this.L, S = this.S, list = S.mod[key]
    if (!list || !list.length) return
    const rnd = mulberry(hash(S.seed + '/bent/' + key + S.changes.join())), entry = L.feats.find(f => f.k === 'back')
    const empty = (x, y) => this.tile(x, y) === T.FLOOR && !this.sealed(x, y) && !this.mon(x, y) && !this.feat(x, y) && !L.items.some(t => t.x === x && t.y === y) && !(x === this.p.x && y === this.p.y)
    const by = c => { for (let r = 1; r < 7; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && empty(c.x + dx, c.y + dy)) return { x: c.x + dx, y: c.y + dy }; return null }
    const far = () => { for (let t = 0; t < 500; t++) { const s = { x: Math.floor(rnd() * L.w), y: Math.floor(rnd() * L.h) }; if (empty(s.x, s.y) && cheb(s, entry) >= 12) return s } return null }
    const join = (k, s, more) => { if (!s) return; const m = this.make(k, s.x, s.y, { native: 1, hx: s.x, hy: s.y, ...more }); L.pool += this.stats(k, L.danger).xp; L.paid = false; return m }
    for (const c of list) {
      for (const [k, n] of (c.items || [])) { const s = by(L.cache); if (s) L.items.push(k === 'gear' ? { ...s, gear: this.rollGear(rnd, n) } : { ...s, k, n }) }
      for (const k of (c.pal || [])) { const s = by(L.ally); if (s) this.make(k, s.x, s.y, { follow: 1, disp: 'f', used: 1 }) }
      for (const k of (c.mons || [])) if (key === 'hub') join(k, by(MON[k].disp === 'h' ? L.cache : L.ally), { stay: 1, asleep: MON[k].disp === 'h' }); else join(k, far())
      for (let n = c.fewer || 0; n > 0; n--) {
        const q = L.mons.filter(m => m.native && m.disp === 'h' && !this.def(m).boss)
        if (!q.length) break
        const m = q[Math.floor(rnd() * q.length)]
        L.mons.splice(L.mons.indexOf(m), 1); L.pool -= this.stats(m.k, L.danger).xp
      }
    }
    S.mod[key] = []
    if (key === 'hub') this.say('Things have changed here. Someone, or something, has been waiting by the gate for you.', 'time')
  }

  enter(key, via) {
    const S = this.S, p = this.p
    const pals = S.at ? this.L.mons.filter(m => m.follow && cheb(m, p) <= 3 && !m.fixedPal) : []
    if (S.at) this.L.mons = this.L.mons.filter(m => !pals.includes(m) && m.k !== 'turret')
    if (!S.levels[key]) this.build(key)
    S.at = key
    const L = this.L
    if (key === 'hub') { for (let i = 0; i < L.g.length; i++) if (L.g[i] !== T.VOID) L.seen[i] = L.seen[i] || 2 }   // the deck plan is on the wall
    let f = via === '<' ? L.feats.find(q => q.k === 'back' || q.k === 'start') : L.feats.find(q => q.k === via)
    p.x = f.x; p.y = f.y
    const block = this.mon(p.x, p.y)
    if (block) this.shove(block)
    for (const m of pals) { m.x = -9; const s = this.near(p.x, p.y, 3); if (s) { m.x = s.x; m.y = s.y; L.mons.push(m) } }
    for (const m of L.mons) if (!m.follow) { m.aware = false; m.lost = 0 }
    this.arrivals(key)
    this.trade(key)
    this.past = []
    this.look()
    if (S.paradox && S.mod.echo && !L.echo && key !== 'hub') { L.echo = 1; L.echoAt = S.time + 45 }
    if (L.kin && !L.greeted) { L.greeted = 1; const at = this.era() || key; for (const [f, v] of Object.entries(L.kin)) this.say(KIN[f][v > 0 ? 'hi' : 'lo'][at], v > 0 ? 'good' : 'bad') }
    if (L.raid && !L.taken && !L.raidTold) { L.raidTold = 1; this.found(`A raid lands here in ${Math.max(0, Math.ceil(L.raid - S.time))} turns. Take the part before then and you win a fine piece of gear. The count is under the level name.`) }
    const road = S.rep.path = S.rep.path || []; if (road.length < 80) road.push({ t: Math.floor(S.time), n: `${L.n}, ${L.sub}` })
    const n = S.parts.length, era = this.era()
    if (key === 'd2') this.muse('d2', 'A maintenance board by the stairs: SHUTTLE GROUNDED. Nav core, drive coil, heat shield, all stripped for spares years ago. It will not fly like that.')
    if (key === 'hub' && n < 3) this.muse('hub', 'The Chronogate is still running. The parts are gone now, but they existed once. I can go back and take them. Any three and the shuttle flies.')
    if (key === 'hub' && n >= 3) this.muse('hatch', 'Three parts. The docking hatch will open for me now.')
    if (key === 'dock') this.muse('dock', 'There is the shuttle. Fit the parts, then hold on until it launches.')
    if (era && !L.taken && key.endsWith(':1')) this.muse('at:' + era, `${ERAS[era].when[0].toUpperCase() + ERAS[era].when.slice(1)}. The ${ERAS[era].part} is somewhere deeper in. Find it and get out.`)
    this.fx.push({ k: 'level' })
  }

  near(x, y, r) {
    for (let d = 1; d <= r; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue
      const a = x + dx, b = y + dy
      if (PASS[this.tile(a, b)] && !this.sealed(a, b) && !this.mon(a, b) && !(this.p.x === a && this.p.y === b)) return { x: a, y: b }
    }
    return null
  }
  shove(m) { const s = this.near(m.x, m.y, 5); if (s) { m.x = s.x; m.y = s.y } }

  // Energy comes back a little with time, and mostly from ground you have not seen before.
  charge(part) { const p = this.p; p.en = Math.min(p.men, p.en + part * p.men * (1 + .35 * this.perk('cap')) * (this.L.flare ? 2 : 1)) }

  // ---- sight: symmetric enough shadowcasting, radius 8
  look() {
    const L = this.L, { x: px, y: py } = this.p, R = L.sight || SIGHT
    const vis = this.vis = new Uint8Array(L.w * L.h)
    let fresh = 0
    const light = (x, y) => { const i = y * L.w + x; vis[i] = 1; if (L.seen[i] !== 1) { L.seen[i] = 1; if (PASS[L.g[i]]) fresh++ } }   // 2 is known from a map, 1 is seen for yourself
    light(px, py)
    const cast = (row, s0, s1, xx, xy, yx, yy) => {
      if (s0 < s1) return
      let next = s0
      for (let i = row; i <= R; i++) {
        let blocked = false
        for (let dx = -i, dy = -i; dx <= 0; dx++) {
          const l = (dx - .5) / (dy + .5), r = (dx + .5) / (dy - .5)
          if (s0 < r) continue
          if (s1 > l) break
          const x = px + dx * xx + dy * xy, y = py + dx * yx + dy * yy
          if (x < 0 || y < 0 || x >= L.w || y >= L.h) continue
          if (dx * dx + dy * dy <= R * R + 4) light(x, y)
          const op = OPAQUE[L.g[y * L.w + x]]
          if (blocked) { if (op) next = r; else { blocked = false; s0 = next } }
          else if (op && i < R) { blocked = true; cast(i + 1, s0, l, xx, xy, yx, yy); next = r }
        }
        if (blocked) break
      }
    }
    for (const [a, b, c, d] of [[1, 0, 0, 1], [0, 1, 1, 0], [0, -1, 1, 0], [-1, 0, 0, 1], [-1, 0, 0, -1], [0, -1, -1, 0], [0, 1, -1, 0], [1, 0, 0, -1]]) cast(1, 1, 0, a, b, c, d)
    if (fresh) this.charge(TUNE.chargeMap * fresh / (L.ground = L.ground || L.g.filter(t => PASS[t]).length))
    this.dist = null
    for (const f of L.feats) if (TELL[f.k] && !f.saw && this.sees(f)) { f.saw = 1; this.found(TELL[f.k](f)) }
    if (L.vault && L.vault.shut && !L.vault.saw && this.sees(L.vault)) { L.vault.saw = 1; this.found('A vault door. Stand beside it and hack the lock.') }
    for (const m of L.mons) if (!this.met.has(m.k) && this.sees(m)) { this.met.add(m.k); this.note(m, 'met') }
  }

  // Something new to know about. The screen stops running and shows it.
  found(t) { this.news = t; this.say(t, 'item') }

  // Are you standing on the line from one cell to another?
  between(a, b) {
    const n = cheb(a, b)
    for (let i = 1; i < n; i++) if (Math.round(a.x + (b.x - a.x) * i / n) === this.p.x && Math.round(a.y + (b.y - a.y) * i / n) === this.p.y) return true
    return false
  }

  // Clear shot between two cells.
  clear(a, b) {
    const n = cheb(a, b)
    for (let i = 1; i < n; i++) {
      const t = this.tile(Math.round(a.x + (b.x - a.x) * i / n), Math.round(a.y + (b.y - a.y) * i / n))
      if (t === T.WALL || t === T.DOOR || t === T.TREE || t === T.GLASS || t === T.BLOCK || t === T.VOID || t === T.VAULT) return false
    }
    return true
  }

  // Steps to a goal for walkers. kind: 0 no doors, 1 opens doors, 2 flies as well.
  field(goal, kind, limit = 60) {
    const L = this.L, d = new Int16Array(L.w * L.h).fill(-1), q = [goal.y * L.w + goal.x]
    d[q[0]] = 0
    for (let i = 0; i < q.length; i++) {
      const c = q[i]
      if (d[c] >= limit) break
      const x = c % L.w, y = (c / L.w) | 0
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= L.w || ny >= L.h) continue
        const n = ny * L.w + nx
        if (d[n] < 0 && this.walk(L.g[n], kind)) { d[n] = d[c] + 1; q.push(n) }
      }
    }
    return d
  }
  walk(t, kind) { return t === T.FLOOR || t === T.OPEN || (t === T.DOOR && kind >= 1) || ((t === T.WATER || t === T.LAVA) && kind >= 2) }
  kind(m) { const d = this.def(m); return d.fly ? (d.door ? 2 : 3) : d.door ? 1 : 0 }
  toPlayer(kind) {
    this.dist = this.dist || {}
    return this.dist[kind] || (this.dist[kind] = kind === 3 ? this.fieldFly(this.p) : this.field(this.p, kind))
  }
  fieldFly(goal) {   // flies, cannot open doors
    const keep = this.walk
    this.walk = t => t === T.FLOOR || t === T.OPEN || t === T.WATER || t === T.LAVA
    const f = this.field(goal, 3)
    this.walk = keep
    return f
  }

  // ---- doing things. Every action returns true when it used your turn.
  begin() {
    if (this.S.over || this.S.prompt) return false
    if (this.keepPast) {
      this.past.push(JSON.stringify({ ...this.S, levels: { [this.S.at]: this.L } }))
      if (this.past.length > TUNE.rewindTurns + 1) this.past.shift()
    }
    return true
  }
  cancel() { if (this.keepPast) this.past.pop(); return false }

  move(dx, dy) {
    if (!this.begin()) return false
    const p = this.p, x = p.x + dx, y = p.y + dy, m = this.mon(x, y), t = this.tile(x, y)
    if (m) {
      const d = this.def(m)
      if (m.disp === 'h') { this.strike(m); return this.end() }
      if (m.disp === 'f' && d.role && !m.used && !m.follow) { this.talk(m); return this.end() }
      if (d.huge || d.fixed || m.stun) { this.say(`${The(d)} is not going to move for you.`); return this.cancel() }
      m.x = p.x; m.y = p.y   // squeeze past
      if (d.terr) m.irk += 1
    } else if (!PASS[t]) return this.cancel()
    // Opening a door is its own turn. You step through on the next one.
    if (t === T.DOOR) { this.L.g[y * this.L.w + x] = T.OPEN; this.noise(3); return this.end() }
    p.x = x; p.y = y
    this.pickup()
    return this.end()
  }
  // Standing still. The report remembers why: 'heal' before exploring, 'rest' with 5, 'air' for bad air to clear.
  wait(why) {
    if (!this.begin()) return false
    const t = this.S.time, rep = this.S.rep; this.end()
    rep.idle += this.S.time - t
    if (why) { rep.why = rep.why || {}; rep.why[why] = (rep.why[why] || 0) + this.S.time - t }
    return true
  }

  attack(id) {   // on purpose, whoever it is
    const m = this.byId(id)
    if (!m || cheb(m, this.p) > 1 || !this.begin()) return false
    this.strike(m)
    return this.end()
  }

  // Close every open door beside you that nothing is standing in.
  closeDoor() {
    const p = this.p, L = this.L, open = DIRS.map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy })).filter(c => this.tile(c.x, c.y) === T.OPEN && !this.mon(c.x, c.y) && !L.items.some(t => t.x === c.x && t.y === c.y))
    if (!open.length) { this.say('No open door beside you.'); return false }
    if (!this.begin()) return false
    for (const c of open) { const i = c.y * L.w + c.x; L.g[i] = T.DOOR; for (const a of Object.values(L.air || {})) delete a[i] }
    this.say('You pull the door shut.')
    return this.end()
  }

  // ---- hacking
  hackOdds(base) { return clamp(base + (this.cls.hack || 0) + this.p.xl * .015 - this.L.danger * .02, .1, .95) }
  // What the terminal under your feet offers right now.
  jobs() {
    const f = this.feat(this.p.x, this.p.y), L = this.L, S = this.S
    if (!f || f.k !== 'term') return []
    const can = { vault: !!(L.vault && L.vault.shut), stand: L.mons.some(m => m.disp === 'h' && this.def(m).life === 'machine' && !this.def(m).boss), co2: L.mons.some(m => m.disp === 'h' && this.breathes(m)), decon: this.p.rad >= 1, clamps: S.at === 'dock' && !S.launch }
    return Object.keys(HACKS).filter(k => !f.did[k] && (can[k] === undefined || can[k])).map(k => ({ k, ...HACKS[k], odds: this.hackOdds(HACKS[k].base) }))
  }
  // Three turns of standing still. Being hit in that time costs you the attempt.
  typing() {
    const hp = this.p.hp
    let low = hp
    for (let i = 0; i < 3 && !this.S.over; i++) { this.end(); if (this.p.hp < low - .01) { this.say('You are hit, and lose your place.', 'bad'); return false } low = this.p.hp }
    return !this.S.over
  }
  hack(k) {
    const f = this.feat(this.p.x, this.p.y), job = this.jobs().find(j => j.k === k), L = this.L, S = this.S
    if (!job || f.bad >= 2 || !this.begin()) return false
    if (!this.typing()) return true
    if (this.rnd() >= job.odds) {
      f.bad++
      if (f.bad >= 2) { this.say('The terminal locks you out and calls for help.', 'bad'); this.alarm() } else this.say('Access refused. One more mistake will raise the alarm.', 'bad')
      return true
    }
    f.did[k] = 1
    this.mark(`Hacked a terminal: ${job.n.toLowerCase()}`)
    if (k === 'map') { this.reveal(); this.say('The deck plan opens up. You can see everyone on it.', 'good') }
    if (k === 'vault') this.unseal()
    if (k === 'stand') { for (const m of L.mons) if (m.disp === 'h' && this.def(m).life === 'machine' && !this.def(m).boss) { m.disp = 'n'; m.aware = false; m.irk = -60 } this.say('Every machine on this deck stands down.', 'good') }
    if (k === 'co2') {
      const list = L.mons.filter(m => m.disp === 'h' && this.breathes(m)), crowd = m => list.filter(o => cheb(o, m) <= 4).length
      const m = list.sort((a, b) => crowd(b) - crowd(a))[0]
      this.release('co2', m.x, m.y, 75); L.scan = Math.max(L.scan || 0, S.time + 12)
      this.say(`Vents open over ${the(this.def(m))}. The air there turns bad.`, 'good')
    }
    if (k === 'o2') { this.release('o2', this.p.x, this.p.y, 60); this.say('Oxygen pours out of the ceiling.', 'good') }
    if (k === 'decon') { this.p.rad = 0; this.say('A cold spray, and the counter on your sleeve goes quiet.', 'good') }
    if (k === 'clamps') { S.mod.launch -= 4; this.say('Half the clamps let go. The launch will take 4 turns less.', 'good') }
    this.look()
    return true
  }
  // The lock on the vault door itself.
  vaultOdds() { return this.hackOdds(.58) }
  // ---- machinery
  rig(x, y) {
    if (this.tile(x, y) !== T.BLOCK) return null
    const list = (LOOKS[this.L.look] || {}).block || LOOKS.station.block, r = RIGS[list[grain(x, y) % list.length]]
    return { ...r, x, y, spent: !!(this.L.spent || {})[r.k] }
  }
  // The machines you could reach from here, one of each kind, live ones first.
  rigs() {
    const out = []
    for (const [dx, dy] of DIRS) { const r = this.rig(this.p.x + dx, this.p.y + dy); if (r && !out.some(o => o.k === r.k)) out.push(r) }
    return out.sort((a, b) => a.spent - b.spent)
  }
  operate(k) {
    const r = this.rigs().find(o => o.k === k), p = this.p, L = this.L
    if (!r || r.spent) return false
    const range = k === 'cold' ? 6 : 4, foes = k === 'cold' || k === 'arc' ? L.mons.filter(m => m.disp === 'h' && this.sees(m) && cheb(m, p) <= range) : null
    if (foes && !foes.length) { this.say('Nothing hostile is close enough. Save it for when something is.'); return false }
    if (k === 'power' && p.en >= p.men && !this.wantCells()) { this.say('You are fully charged. Save it for later.'); return false }
    if (!this.begin()) return false
    L.spent = { ...L.spent, [k]: 1 }
    if (k === 'power') { p.en = p.men; p.items.cells = (p.items.cells || 0) + 4; this.letter('cells'); this.say('The dynamo spins down into your suit. You are fully charged, with 4 cells to spare.', 'good') }
    if (k === 'cold') { for (const m of foes) { m.stun = this.def(m).boss ? 2 : 4; m.asleep = false } this.fx.push({ k: 'flash', c: '#9fdcff' }); this.say('The line bursts. Everything hostile in sight freezes solid.', 'good') }
    if (k === 'life') { L.mine = this.S.time; this.release('o2', p.x, p.y, 45); this.say('Clean air roars out of the vents.', 'good') }
    if (k === 'arc') { this.noise(10); for (const m of foes) { this.fx.push({ k: 'shot', x: r.x, y: r.y, tx: m.x, ty: m.y, c: '#bfe0ff' }); this.hurt(m, 8 + this.roll(6 + L.danger * 2.5), 'The arc hits') } }
    return this.end()
  }
  wantCells() { return this.p.g !== 'none' && (this.p.items.cells || 0) < 12 }

  atVault() { const v = this.L.vault; return v && v.shut && Math.abs(v.x - this.p.x) + Math.abs(v.y - this.p.y) === 1 ? v : null }
  crack() {
    const v = this.atVault()
    if (!v || v.bad >= 2 || !this.begin()) return false
    if (!this.typing()) return true
    if (this.rnd() < this.vaultOdds()) this.unseal()
    else if (++v.bad >= 2) { this.say(`The lock jams and an alarm goes off.${this.L.feats.some(f => f.k === 'term' && f.bad < 2) ? ' Only a terminal can open it now.' : ''}`, 'bad'); this.alarm() }
    else this.say('The lock holds. One more mistake will raise the alarm.', 'bad')
    this.look()
    return true
  }
  unseal() { const L = this.L, v = L.vault; v.shut = 0; L.g[v.y * L.w + v.x] = T.OPEN; this.mark('Opened a vault'); this.say('The bolts draw back. The vault is open.', 'good'); this.fx.push({ k: 'pick' }) }
  alarm() {
    const f = this.L.feats.find(q => q.k === 'back' || q.k === 'start'), n = this.L.danger > 5 ? 2 : 1
    for (let i = 0; i < n; i++) { const s = this.near(f.x, f.y, 4); if (s) this.make('sentry', s.x, s.y, { aware: true, lost: -30, lx: this.p.x, ly: this.p.y }) }
    this.noise(12)
    this.say(n > 1 ? 'Two security orbs are on their way.' : 'A security orb is on its way.', 'bad')
  }
  reveal() {
    const L = this.L
    for (let i = 0; i < L.g.length; i++) if (L.g[i] !== T.WALL && L.g[i] !== T.VOID) { L.seen[i] = L.seen[i] || 2; for (const [dx, dy] of DIRS) { const n = i + dx + dy * L.w; if (n >= 0 && n < L.g.length) L.seen[n] = L.seen[n] || 2 } }
    L.scan = this.S.time + 60
  }

  // ---- the air. L.air[gas][cell] is how much of it is there.
  breathes(m) { const l = this.def(m).life; return l === 'beast' || l === 'person' }
  safeAir() { return !!(GEAR[this.p.s].sealed || this.mut('lungs') || this.p.seal > 0) }
  gas(k, c) { const a = this.L.air && this.L.air[k]; return a && a[c.y * this.L.w + c.x] || 0 }
  release(k, x, y, n) { const L = this.L, air = L.air = L.air || {}, a = air[k] = air[k] || {}, i = y * L.w + x; a[i] = (a[i] || 0) + n }
  drift(cost) {
    const L = this.L, S = this.S, beat = Math.floor(S.time / 14)
    if (L.beat !== beat) { L.beat = beat; for (const f of L.feats) if (f.k === 'seep' && cheb(f, this.p) <= 16) this.release(f.gas, f.x, f.y, 16) }
    const air = L.air
    if (!air) return
    const keep = { fuel: .96, co2: .95, o2: .95, thin: .88 }
    for (const k of Object.keys(air)) {
      const a = air[k], next = {}
      for (const key in a) {
        const i = +key, n = a[key]
        let left = n
        for (const d of [1, -1, L.w, -L.w]) { const j = i + d; if (!AIRY[L.g[j]]) continue; const b = a[j] || 0; if (b < n) { const f = (n - b) * .2; left -= f; next[j] = (next[j] || 0) + f } }
        next[i] = (next[i] || 0) + left
      }
      for (const i in next) if ((next[i] *= keep[k]) < .5) delete next[i]
      air[k] = next
    }
    const { fuel, co2, o2, thin } = air
    if (o2 && co2) for (const i in o2) if (co2[i]) { const m = Math.min(o2[i], co2[i]); if ((o2[i] -= m) < .5) delete o2[i]; if ((co2[i] -= m) < .5) delete co2[i] }
    if (thin) for (const a of [fuel, co2, o2]) if (a) for (const i in thin) if (a[i] && (a[i] *= .3) < .5) delete a[i]
    for (const k of Object.keys(air)) if (!Object.keys(air[k]).length) delete air[k]
    if (!Object.keys(air).length) { delete L.air; return }
    if (fuel) { const i = Object.keys(fuel).find(q => fuel[q] >= 1 && L.g[q] === T.LAVA); if (i) this.ignite(i % L.w, (i / L.w) | 0) }
    if (this.p.burn > 0) this.ignite(this.p.x, this.p.y)
    if (S.over) return
    for (const m of L.mons.slice()) {
      if (m.follow || !this.breathes(m)) continue
      const bad = this.gas('co2', m) >= 2, none = this.gas('thin', m) >= 2
      if (!bad && !none) continue
      if (m.disp !== 'h' && L.mine > S.time - 40) this.provoke(m)
      if (none && this.rnd() < .5 && !this.def(m).boss) m.stun = Math.max(m.stun || 0, 1)
      if (bad && this.def(m).life === 'beast' && !this.def(m).elite && m.disp === 'h' && this.rnd() < .12) { m.asleep = true; m.aware = false; m.lost = 0; if (this.sees(m)) this.say(`${The(this.def(m))} slumps over, asleep.`, 'good') }
      if (m.disp === 'h') this.hurt(m, Math.max(1, Math.round(m.mhp * (bad ? .045 : .02) * cost)), 0, 2)
    }
    const p = this.p
    if (!this.safeAir() && (this.gas('co2', p) >= 2 || this.gas('thin', p) >= 2)) this.wound(1 + Math.floor(L.danger / 4), 'bad air')
    if (S.over) return
    if (this.gas('o2', p) >= 2) { p.hp = Math.min(p.mhp, p.hp + cost * p.mhp * .02); p.en = Math.min(p.men, p.en + cost * p.men / 90) }
  }
  // Light the gas in one cell and everything joined to it. mine: you did it.
  ignite(x, y, mine) {
    const L = this.L, fuel = L.air && L.air.fuel, o2 = L.air && L.air.o2, i = y * L.w + x
    if (!fuel || !(fuel[i] >= 1)) return false
    const fire = new Set([i]), q = [i]
    let rich = false
    for (const c of q) { if (o2 && o2[c] >= 1) rich = true; for (const [dx, dy] of DIRS) { const n = c + dx + dy * L.w; if (!fire.has(n) && fuel[n] >= 1) { fire.add(n); q.push(n) } } }
    for (const c of fire) { delete fuel[c]; if (o2) delete o2[c] }
    this.fx.push({ k: 'blaze', x, y, cells: [...fire] })
    this.say(rich ? 'The gas goes up in white fire.' : 'The gas goes up.', 'bad')
    this.noise(14)
    const hot = rich ? 1.5 : 1
    for (const m of L.mons.slice()) {
      if (!fire.has(m.y * L.w + m.x) || m.follow || m.k === 'turret') continue
      if (mine) this.provoke(m)
      this.hurt(m, Math.round((6 + this.roll(7 + L.danger * 2.6)) * hot), 'The fire hits')
    }
    if (fire.has(this.p.y * L.w + this.p.x)) { this.wound(Math.round((4 + this.int(6) + L.danger / 2) * hot), 'burning gas'); this.p.burn = Math.max(this.p.burn, 2) }
    for (const f of L.feats) if (f.k === 'tank' && !f.open && f.gas === 'fuel' && fire.has(f.y * L.w + f.x)) this.burst(f, mine)
    return true
  }
  burst(f, mine) {
    f.open = 1
    this.release(f.gas, f.x, f.y, 50)
    if (mine) this.L.mine = this.S.time
    this.say(`The ${GASES[f.gas].n === 'CO2' ? 'CO2' : GASES[f.gas].n.toLowerCase()} tank bursts.`, 'bad')
    if (f.gas === 'fuel') this.spill(f, mine)
  }
  // A burst tank fills its corner at once, then burns.
  spill(f, mine) { for (const [dx, dy] of DIRS) if (AIRY[this.tile(f.x + dx, f.y + dy)]) this.release('fuel', f.x + dx, f.y + dy, 3); this.ignite(f.x, f.y, mine) }
  // A shot lights any fuel gas it crosses.
  spark(a, b, mine) {
    if (!this.L.air || !this.L.air.fuel) return
    const n = Math.max(1, cheb(a, b))
    for (let i = 0; i <= n; i++) if (this.ignite(Math.round(a.x + (b.x - a.x) * i / n), Math.round(a.y + (b.y - a.y) * i / n), mine)) return
  }

  // ---- radiation
  dose(n) {
    const p = this.p
    if (this.S.over || n <= 0) return
    p.rad += n * (GEAR[p.s].sealed ? .75 : 1)
    while (p.rad >= TUNE.mutateAt) { p.rad -= TUNE.mutateAt; this.mutate() }
  }
  mutate() {
    const p = this.p, up = this.rnd() < .5 ? 1 : 0, list = Object.keys(MUTATIONS).filter(k => MUTATIONS[k].up === up && this.mut(k) < MUTATIONS[k].max)
    if (!list.length) return
    const k = this.pick(list), d = MUTATIONS[k]
    this.shift(k, 1)
    this.mark(`Mutated: ${d.n.toLowerCase()}`)
    this.say(`The radiation changes you. ${d.n}: ${d.d}`, up ? 'good' : 'bad')
    this.fx.push({ k: 'flash', c: '#9dff5a' })
  }
  shift(k, n) {
    const p = this.p
    if (!(p.mut[k] = (p.mut[k] || 0) + n)) delete p.mut[k]
    if (k === 'bones') { p.mhp = Math.max(8, p.mhp - 7 * n); p.hp = Math.min(p.hp, p.mhp) }
    const e = { nerves: 3, drain: -2 }[k]
    if (e) { p.men = Math.max(3, p.men + e * n); p.en = Math.min(p.en, p.men) }
  }
  senses(m) { return this.mut('heat') > 0 && cheb(m, this.p) <= 6 * this.mut('heat') }

  fire(id) {
    const m = this.byId(id), p = this.p
    if (!m || !this.sees(m) || !this.clear(p, m)) { this.say('No clear shot.'); return false }
    if (p.g === 'none') { this.say('You have no gun yet.'); return false }
    const a = this.round()
    if (!(p.items[a] > 0)) { this.say('No power cells left.', 'bad'); return false }
    if (!this.begin()) return false
    if (this.up('feed') && this.rnd() < .25 * this.up('feed')) this.say('The recycler catches the spent round.', 'item'); else p.items[a]--
    this.count('used', 'shot fired')
    if (a !== 'cells' && !p.items[a]) this.say(`That was the last of the ${ITEM[a].n}.`, 'item')
    this.shoot(m, 1, a)
    if (this.up('twin') && m.hp > 0 && !this.S.over && this.rnd() < .2 * this.up('twin')) { this.say('The twin feed fires again.', 'item'); this.shoot(m, 1, a) }
    this.noise(9)
    return this.end()
  }
  // What the gun fires next: the rounds you loaded while they last, then plain cells, then whatever is left.
  round() { const p = this.p, has = k => p.items[k] > 0; return p.ammo && has(p.ammo) ? p.ammo : has('cells') ? 'cells' : Object.keys(ITEM).find(k => ITEM[k].ammo && has(k)) || 'cells' }
  shots() { return this.p.items[this.round()] || 0 }
  // Choose what to load. It takes no time, and 'cells' goes back to plain power cells.
  load(k) {
    const p = this.p
    if (k !== 'cells' && !(ITEM[k] && ITEM[k].ammo && p.items[k] > 0)) return false
    if (k === 'cells') delete p.ammo; else p.ammo = k
    this.say(`You load the ${ITEM[k].n}.`, 'item')
    return true
  }
  shoot(m, mult, round) {
    const p = this.p, g = GEAR[p.g], a = (round && ITEM[round]) || {}
    this.fx.push({ k: 'shot', x: p.x, y: p.y, tx: m.x, ty: m.y, c: a.col || '#9ff3ff' })
    this.provoke(m)
    this.spark(p, m, 1)
    const tank = this.L.feats.find(f => f.k === 'tank' && !f.open && cheb(f, m) <= 1)
    if (tank && this.rnd() < .5) this.burst(tank, 1)
    if (!(m.hp > 0) || this.S.over) return
    if (this.rnd() > this.odds(this.hitGun() + (a.acc || 0) - (cheb(m, p) > 6 ? 2 : 0), this.stats(m.k, this.L.danger).ev) && !m.asleep) { this.say(`Your shot misses ${the(this.def(m))}.`); return }
    this.hurt(m, this.roll(this.gunDmg() * mult * (a.mult || 1) * (m.asleep ? 1.5 : 1)), 'You shoot', 0, a.pierce)
    if (g.stun && this.rnd() < g.stun && m.hp > 0 && !this.def(m).boss) m.stun = 2
    if (a.stun && m.hp > 0 && !this.def(m).boss && this.rnd() < a.stun) { m.stun = 2; this.say(`${The(this.def(m))} is stunned.`, 'good') }
  }
  roll(max) { return 1 + Math.floor(max * (.35 + .65 * (this.rnd() + this.rnd()) / 2 * 1.25)) }

  strike(m) {
    const p = this.p, w = GEAR[p.w], quiet = m.disp !== 'f' && (!m.aware || m.stun)
    this.provoke(m)
    this.noise(4)
    this.fx.push({ k: 'hit', x: m.x, y: m.y, c: '#fff' })
    if (!quiet && this.rnd() > this.odds(this.hitMelee(), this.stats(m.k, this.L.danger).ev)) { this.say(`You miss ${the(this.def(m))}.`); return }
    let mult = 1
    if (quiet) mult = (m.asleep ? 2 : 1.5) * (w.stab || 1)
    this.hurt(m, this.roll(this.meleeDmg() * mult), quiet ? 'You catch out' : 'You hit')
    if (w.stun && this.rnd() < w.stun && m.hp > 0 && !this.def(m).boss) { m.stun = 2; this.say(`${The(this.def(m))} is stunned.`, 'good') }
  }

  provoke(m) {
    this.p.cloak = 0
    m.asleep = false; m.aware = true; m.lx = this.p.x; m.ly = this.p.y; m.lost = 0
    if (m.disp === 'h') return
    m.follow = 0
    const old = this.lineOf(m)
    for (const o of this.L.mons) if (o === m || (o.k === m.k && o.disp !== 'h' && cheb(o, m) <= 8)) { o.disp = 'h'; o.wronged = 1; o.aware = true; o.asleep = false; o.follow = 0; o.lx = this.p.x; o.ly = this.p.y }
    this.say(`${The(this.def(m))} was not your enemy. It is now.`, 'bad')
    this.deed(old, -1)
  }

  hurt(m, dmg, verb, byPal, pierce) {
    const d = this.def(m), s = this.stats(m.k, this.L.danger)
    const ac = pierce ? 0 : m.weak ? s.ac * .6 : s.ac
    dmg = Math.max(1, dmg - Math.floor(this.rnd() * (ac + 1)))
    m.hp -= dmg
    const seen = byPal !== 2 || this.sees(m)
    if (seen) this.fx.push({ k: 'num', x: m.x, y: m.y, n: dmg, c: '#ffe9a8' })
    if (m.hp > 0) { if (verb) this.say(`${verb} ${the(d)} for ${dmg}.`); return }
    this.L.mons.splice(this.L.mons.indexOf(m), 1)
    if (seen) this.fx.push({ k: 'die', x: m.x, y: m.y, tile: d.t })
    this.S.stats.kills++
    if (!m.follow && m.k !== 'turret') this.count('killed', d.n)
    if (m.follow || m.k === 'turret') { this.say(`${The(d)} is destroyed.`, 'bad'); return }
    this.note(m, 'beat')
    if (byPal === 3) this.say(`${The(d)} is dead, and you did not have to touch it.`, 'good')
    else this.say(`${byPal === 2 ? 'The bad air finishes' : byPal ? 'Your ally finishes' : 'You finish'} ${the(d)}.`, 'good')
    if (d.boss && this.S.at === 'dock') this.say('The docking ring goes quiet. The shuttle is yours.', 'time')
    if (m.wronged) this.deed(this.lineOf(m), -2)
    if (m.native) {
      if (MON[m.k].disp === 'f' || m.kin === 1) { this.L.pool -= s.xp; this.say('There is no credit for killing a friend.', 'bad') }
      else { this.L.got += s.xp; this.gain(s.xp) }
    }
  }

  noise(r) {
    if (this.gas('thin', this.p) >= 1) return   // no air, no sound
    for (const m of this.L.mons) {
      if (m.disp !== 'h' || m.aware) continue
      const d = cheb(m, this.p)
      if (d <= r && this.rnd() < .55 / Math.max(1, this.stealth() * .8) && this.toPlayer(2)[m.y * this.L.w + m.x] <= r * 1.6) { m.asleep = false; this.notice(m) }
    }
  }
  notice(m) {
    if (m.aware) return
    m.aware = true; m.asleep = false; m.lx = this.p.x; m.ly = this.p.y; m.lost = 0
    if (this.sees(m)) this.fx.push({ k: 'alert', x: m.x, y: m.y })
    if (this.def(m).mind >= 2) for (const o of this.L.mons) if (o.k === m.k && o.disp === 'h' && !o.aware && cheb(o, m) <= 6) this.notice(o)
  }

  // ---- experience. Every creature is worth the same whether you beat it or slip by.
  gain(n) {
    const p = this.p
    p.xp += n
    while (p.xl < 20 && p.xp >= this.need(p.xl)) {
      p.xl++
      const up = 5 + (this.S.cls === 'marine' ? 1 : 0)
      p.mhp += up; p.hp += up
      if (p.xl % 3 === 0) { p.men++; p.en++ }
      if (p.xl % 2 === 0) p.owed++
      this.say(`You are now level ${p.xl}.`, 'good')
      this.fx.push({ k: 'level-up' })
    }
  }
  settle(L) {
    if (L.paid) return
    L.paid = true
    const rest = Math.max(0, L.pool - L.got), left = L.mons.filter(m => m.native).length
    const calm = L.mons.filter(m => m.native && m.disp !== 'h').length
    if (!rest) return
    this.S.stats.bypassed += left - calm; this.S.stats.spared += calm
    for (const m of L.mons) if (m.native) this.count(m.disp !== 'h' ? 'spared' : 'passed', this.def(m).n)
    L.got = L.pool
    this.say(`Level cleared. ${left} creature${left === 1 ? '' : 's'} left behind you, full credit: +${rest} XP.`, 'good')
    this.gain(rest)
  }

  // ---- money. Coins lie about on every level but the last, and a vending unit stands on
  // Deck 3 and once in each past. Both are laid out the first time you arrive, with their
  // own dice, so nothing else on a map people know moves, and a run saved before this
  // existed gets them on its next level. The boss mode has neither.
  trade(key) {
    const L = this.L, S = this.S, p = this.p
    if (S.w || key === 'dock') return
    const era = this.era(), depth = +key.split(':')[1] || 0
    if (!L.mart) {
      L.mart = 1
      const r = mulberry(hash(S.seed + '/trade/' + key)), b = new Builder(L.w, L.h, r), entry = L.feats.find(f => f.k === 'back' || f.k === 'start')
      b.g = L.g
      const reach = b.flood(entry.y * L.w + entry.x), at = (x, y) => this.tile(x, y), wall = (x, y) => at(x, y) === T.WALL
      const empty = (x, y) => at(x, y) === T.FLOOR && !this.sealed(x, y) && !this.mon(x, y) && !this.feat(x, y) && !L.items.some(t => t.x === x && t.y === y) && !(x === p.x && y === p.y)
      const spots = (gap, nook) => {
        const list = []
        for (let i = 0; i < L.g.length; i++) {
          const x = i % L.w, y = (i / L.w) | 0
          if (reach[i] < gap || !empty(x, y)) continue
          const solid = DIRS.slice(0, 4).filter(([dx, dy]) => wall(x + dx, y + dy)).length
          if (nook && (solid < 1 || solid > 2 || DIRS.some(([dx, dy]) => at(x + dx, y + dy) === T.DOOR) || (wall(x - 1, y) && wall(x + 1, y)) || (wall(x, y - 1) && wall(x, y + 1)))) continue
          list.push({ x, y })
        }
        return list
      }
      if (key === 'hub' || (era && hash(S.seed + '/unit/' + era) % 2 + 1 === depth)) {
        const gap = key === 'hub' ? 4 : 8, list = spots(gap, 1), s = b.pick(list.length ? list : spots(gap, 0))
        if (s) L.feats.push({ ...s, k: 'shop', gen: -1, stock: [] })
      }
      for (let n = key === 'hub' ? 2 : SHOP.piles; n > 0; n--) {
        const list = spots(5, 0), s = list.length && b.pick(list)
        if (s) L.items.push({ ...s, k: 'coin', n: Math.round((SHOP.coin[0] + b.int(SHOP.coin[1])) * (1 + L.danger * SHOP.deep)) })
      }
    }
    const f = L.feats.find(q => q.k === 'shop')
    if (f && f.gen !== S.parts.length) { if (f.gen >= 0) this.say('The vending unit has restocked.', 'item'); this.restock(f, key) }
  }
  // What a unit holds. The one on Deck 3 fills up again each time you bring a part back.
  restock(f, key) {
    const n = this.S.parts.length, r = mulberry(hash(this.S.seed + '/stock/' + key + '/' + n)), hub = key === 'hub'
    const some = (list, q) => { const l = [...list], out = []; while (q-- > 0 && l.length) out.push(l.splice(Math.floor(r() * l.length), 1)[0]); return out }
    const top = clamp(hub ? 1 + n : Math.floor(this.L.danger / 9 * 3.4) + 2, 1, 3), rounds = Object.keys(ITEM).filter(k => ITEM[k].ammo)
    const gear = some(Object.keys(GEAR).filter(k => GEAR[k].tier <= top && GEAR[k].tier >= top - 1 && GEAR[k].tier > 0), hub ? 3 : 2)
    f.stock = [{ k: 'stim', n: hub ? 3 : 1 }, { k: 'cells', n: hub ? 4 : 2 }, ...(hub ? rounds : some(rounds, 2)).map(k => ({ k, n: 2 })), ...(hub ? [{ k: 'nade', n: 2 }] : []),
      ...some(['blink', 'stasis', 'cloak', 'scan', 'lure', 'ration', 'purge', ...(hub ? [] : ['nade'])], hub ? 3 : 2).map(k => ({ k, n: 1 })),
      ...(r() < (hub ? .15 : .25) ? [{ k: 'serum', n: 1 }] : []), ...(r() < (hub ? .4 : .2) ? [{ k: 'chrono', n: 1 }] : []), ...gear.map(k => ({ gear: k, n: 1 }))]
    f.gen = n
  }
  shop() { const f = this.feat(this.p.x, this.p.y); return f && f.k === 'shop' && !this.S.over && !this.S.prompt ? f : null }
  has(k) { const p = this.p; return p.pack.includes(k) || [p.w, p.g, p.s].includes(k) }
  // What a unit asks for one line of its stock, and what it pays for one thing of yours.
  cost(o) { return o.gear ? SHOP.gear[GEAR[o.gear].tier] : SHOP.price[o.k] * (SHOP.lot[o.k] || 1) }
  worth(k) { return k === 'coin' ? 0 : Math.floor((GEAR[k] ? SHOP.gear[Math.max(0, GEAR[k].tier)] : SHOP.price[k] || 0) * SHOP.back) }
  pay(n) { if (this.coins() < n) { this.say(`That costs ${n} coins. You have ${this.coins()}.`, 'bad'); return false } this.p.items.coin -= n; this.count('coins', 'spent', n); return true }
  // Trading takes no time. A rewind that reaches back past it undoes it with everything else.
  buy(i) {
    const f = this.shop(), o = f && f.stock[i]
    if (!o || !(o.n > 0)) return false
    if (o.gear && this.has(o.gear)) { this.say(`You already have ${/^[aeiou]/.test(GEAR[o.gear].n) ? 'an' : 'a'} ${GEAR[o.gear].n}.`); return false }
    if (!this.pay(this.cost(o))) return false
    o.n--
    this.take(o.gear ? { gear: o.gear } : { k: o.k, n: SHOP.lot[o.k] || 1 })
    this.fx.push({ k: 'pick' })
    return true
  }
  sell(k) {
    const p = this.p, w = this.worth(k), i = p.pack.indexOf(k)
    if (!this.shop() || !w || (GEAR[k] ? i < 0 : !(p.items[k] > 0))) return false
    if (GEAR[k]) p.pack.splice(i, 1); else p.items[k]--
    p.items.coin = this.coins() + w; this.letter('coin'); this.count('coins', 'from sales', w)
    this.say(`The unit takes the ${(GEAR[k] || ITEM[k]).n} and pays out ${w} ${w === 1 ? 'coin' : 'coins'}.`, 'item')
    this.fx.push({ k: 'pick' })
    return true
  }
  upCost(k) { return UPGRADES[k].cost * (this.up(k) + 1) }
  upgrade(k) {
    const u = UPGRADES[k], p = this.p
    if (!this.shop() || !u || this.up(k) >= u.max || !this.pay(this.upCost(k))) return false
    p.up = p.up || {}; p.up[k] = this.up(k) + 1
    this.count('used', 'upgrade fitted'); this.mark(`Fitted ${u.n.toLowerCase()}, level ${p.up[k]}`)
    this.say(`The unit goes to work. ${u.n}, level ${p.up[k]}: ${u.d}`, 'good')
    this.fx.push({ k: 'level-up' })
    return true
  }

  // ---- things on the floor
  pickup() {
    const L = this.L, p = this.p, i = L.items.findIndex(t => t.x === p.x && t.y === p.y)
    if (i < 0) return
    const it = L.items.splice(i, 1)[0]
    this.take(it)
    this.fx.push({ k: 'pick' })
  }
  take(it) {
    const p = this.p
    if (it.gear) {
      const g = GEAR[it.gear]
      if (p.pack.includes(it.gear) || [p.w, p.g, p.s].includes(it.gear)) { p.items.cells = (p.items.cells || 0) + TUNE.salvage; this.say(`Spare ${g.n}, stripped for ${TUNE.salvage} power cells.`); return }
      p.pack.push(it.gear)
      this.say(`${this.letter(it.gear)} - ${g.n}. Press e to equip it, or salvage it from your inventory.`, 'item')
    } else if (it.k === 'chrono') { this.S.rewinds++; this.say('A chrono cell. One more rewind.', 'time') }
    else if (it.k === 'coin') { p.items.coin = this.coins() + it.n; this.letter('coin'); this.count('coins', 'found', it.n); this.say(`${it.n} coins. You have ${p.items.coin}.`, 'item') }
    else {
      // Special rounds go straight into the gun, unless another kind is in it.
      if (ITEM[it.k].ammo && !(p.ammo && p.items[p.ammo] > 0)) p.ammo = it.k
      p.items[it.k] = (p.items[it.k] || 0) + it.n; this.say(`${this.letter(it.k)} - ${ITEM[it.k].n}${p.items[it.k] > 1 ? `, you now have ${p.items[it.k]}` : ''}.`, 'item') }
  }
  // Every item keeps the letter it was first given, even after you use up the last one.
  letter(k) {
    const own = this.p.let = this.p.let || {}
    if (!own[k]) { const used = new Set(Object.values(own)); own[k] = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(c => !used.has(c)) }
    return own[k]
  }
  equip(k) {
    const p = this.p, i = p.pack.indexOf(k), slot = GEAR[k] && GEAR[k].slot
    if (i < 0 || !this.begin()) return false
    if (p[slot] === 'none') p.pack.splice(i, 1); else p.pack[i] = p[slot]
    p[slot] = k
    this.say(`You ready the ${GEAR[k].n}.`)
    if (slot === 's') { this.end(); if (!this.S.over) this.end(); return true }
    return this.end()
  }

  // Break a piece of spare gear down for power cells. It takes a turn, and the gear is gone for good.
  salvage(k) {
    const p = this.p, i = p.pack.indexOf(k)
    if (i < 0 || !GEAR[k] || !this.begin()) return false
    p.pack.splice(i, 1)
    p.items.cells = (p.items.cells || 0) + TUNE.salvage
    this.letter('cells'); this.count('used', 'gear salvaged')
    this.say(`You break the ${GEAR[k].n} down for ${TUNE.salvage} power cells.`, 'item')
    return this.end()
  }

  use(k, id) {
    const p = this.p, S = this.S
    if (!(p.items[k] > 0) || k === 'cells') return false
    let m = id ? this.byId(id) : null
    if (ITEM[k].target && (!m || !this.sees(m))) { this.say('Pick a target in sight first.'); return false }
    if (k === 'ration' && (this.def(m).life !== 'beast' || this.def(m).elite || m.follow || cheb(m, p) > 5)) { this.say(m.follow ? 'It is already with you.' : 'It is not interested, or too far away.'); return false }
    if (k === 'nade') { if (!m || !this.sees(m)) { this.say('Pick a target in sight first.'); return false } return this.lob('nade', m.x, m.y) }   // at a creature: the same throw as at its tile
    if (k === 'purge' && !(p.rad >= 1) && !Object.keys(p.mut).length) { this.say('You have no radiation or mutations to clear.'); return false }
    if (k === 'serum' && !Object.keys(p.mut).some(q => !MUTATIONS[q].up)) { this.say('You have no bad mutations to undo.'); return false }
    if (ITEM[k].place) return false   // thrown at a spot: see lob()
    if (!this.begin()) return false
    p.items[k]--; this.count('used', ITEM[k].n)
    if (k === 'stim') { this.heal(p.mhp * (.5 + .15 * this.perk('medic')) + 6); p.poison = p.burn = 0; this.say('The stim floods in. You feel much better.', 'good') }
    if (k === 'blink') this.blink(99)
    if (k === 'stasis') {
      for (const o of this.L.mons) if (this.sees(o) && !o.follow) o.stun = this.def(o).boss ? 2 : 5
      this.say('The air sets like glass. Everything but you stops.', 'time'); this.fx.push({ k: 'flash', c: '#7fd8ff' })
    }
    if (k === 'cloak') { p.cloak = 16; for (const o of this.L.mons) if (o.disp === 'h') { o.aware = false; o.lost = 0 }; this.say('You fade out.', 'good') }
    if (k === 'scan') { this.reveal(); this.say('The level draws itself on your visor.', 'good') }
    if (k === 'purge') {
      const had = Object.keys(p.mut), k = had.length ? this.pick(had) : null
      p.rad = 0
      if (k) this.shift(k, -1)
      this.say(k ? `Bitter, but it works. ${MUTATIONS[k].n} fades.` : 'Bitter, but it works. Your radiation is gone.', k && MUTATIONS[k].up ? 'bad' : 'good')
    }
    if (k === 'serum') {
      for (const q of Object.keys(p.mut)) if (!MUTATIONS[q].up) this.shift(q, -p.mut[q])
      this.say('Your body remembers what it was. Every bad mutation is gone.', 'good')
    }
    if (k === 'ration') {
      this.note(m, 'calm')
      if (m.disp === 'h') { m.disp = 'n'; m.aware = false; m.irk = -30; this.say(`${The(this.def(m))} eats and loses interest in you.`, 'good') }
      else { m.disp = 'f'; m.follow = 1; m.used = 1; this.say(`${The(this.def(m))} decides to come with you.`, 'good'); this.deed(this.lineOf(m), 1) }
    }
    return this.end()
  }
  // Throw something at a spot instead of a creature.
  canLob(x, y, k) { return cheb({ x, y }, this.p) <= SIGHT && this.sees({ x, y }) && PASS[this.tile(x, y)] && (k === 'nade' || this.tile(x, y) !== T.DOOR) && this.clear(this.p, { x, y }) }   // a noisemaker will not sit in a doorway, a frag charge does not care
  // The chance that a throw to this tile lands one tile off. Next to you it never does.
  scatter(x, y) { return Math.min(.4, Math.max(0, cheb({ x, y }, this.p) - 1) * TUNE.scatter) }
  lob(k, x, y) {
    const p = this.p, L = this.L
    if (!(p.items[k] > 0) || !this.canLob(x, y, k)) { this.say('You cannot throw it there.'); return false }
    if (!this.begin()) return false
    p.items[k]--; this.count('used', ITEM[k].n)
    // You choose the spot. Whether it lands there is another matter: the longer the throw, the likelier it ends a tile off.
    const wide = this.rnd() < this.scatter(x, y), near = wide ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([a, b]) => ({ x: x + a, y: y + b })).filter(c => PASS[this.tile(c.x, c.y)] && this.tile(c.x, c.y) !== T.DOOR && this.clear({ x, y }, c)) : []
    if (near.length) { ({ x, y } = this.pick(near)); this.say(`The ${ITEM[k].n} bounces wide.`, 'bad') }
    this.fx.push({ k: 'shot', s: 'throw', x: p.x, y: p.y, tx: x, ty: y, c: k === 'nade' ? '#ff9a4d' : '#ffd34a' })
    if (k === 'nade') {
      const at = { x, y }
      this.fx.push({ k: 'boom', x, y }); this.noise(14)
      for (const o of L.mons.filter(o => cheb(o, at) <= 1)) { if (o.follow) continue; this.provoke(o); this.hurt(o, 9 + this.roll(8 + L.danger * 3.2), 'The blast hits') }
      if (cheb(p, at) <= 1) this.wound(4 + this.int(6), 'your own frag charge')
      if (!this.S.over) { this.ignite(x, y, 1); for (const f of L.feats) if (f.k === 'tank' && !f.open && cheb(f, at) <= 1) this.burst(f, 1) }
      return this.end()
    }
    L.lure = { x, y, until: this.S.time + 8 }
    let n = 0
    for (const m of L.mons) if (this.lured(m)) { m.asleep = false; m.aware = false; m.lost = 0; m.irk = Math.max(m.irk, 0); n += this.sees(m) }
    this.say(n ? 'It lands shrieking, and heads turn toward it.' : 'It lands shrieking.', 'good')
    return this.end()
  }
  // Is this creature busy with a noisemaker? Not if you are right beside it, and masterminds know better.
  lured(m) {
    const q = this.L.lure, d = this.def(m)
    return !!q && m.disp === 'h' && d.mind < 4 && !d.elite && cheb(m, q) <= 12 && !(m.aware && cheb(m, this.p) <= 1)
  }
  heal(n) { const p = this.p; n = Math.round(Math.min(n, p.mhp - p.hp)); p.hp += n; if (n > 0) this.fx.push({ k: 'num', x: p.x, y: p.y, n: '+' + n, c: '#9dffb0' }) }

  // Move to the visible floor cell furthest from anything hostile.
  blink(range) {
    const L = this.L, p = this.p, foes = L.mons.filter(m => m.disp === 'h' && this.sees(m))
    let best = null, score = -1
    for (let y = Math.max(0, p.y - SIGHT); y <= Math.min(L.h - 1, p.y + SIGHT); y++) for (let x = Math.max(0, p.x - SIGHT); x <= Math.min(L.w - 1, p.x + SIGHT); x++) {
      const c = { x, y }
      if (!this.sees(c) || !PASS[this.tile(x, y)] || this.mon(x, y) || cheb(c, p) > range || cheb(c, p) < 2) continue
      const s = Math.min(99, ...foes.map(f => cheb(f, c) + (this.clear(f, c) ? 0 : 2))) + this.rnd()
      if (s > score) { score = s; best = c }
    }
    if (!best) { this.say('Nowhere to go.'); return }
    this.fx.push({ k: 'blink', x: p.x, y: p.y, tx: best.x, ty: best.y })
    p.x = best.x; p.y = best.y
    this.say('Space folds. You are somewhere else.', 'time')
    this.pickup()
  }

  ability(id) {
    const p = this.p, ab = this.cls.ab, m = id ? this.byId(id) : null
    if (p.en < ab.c) { this.say(`${ab.n} needs ${ab.c} energy.`); return false }
    if (ab.target && (!m || !this.sees(m) || !this.clear(p, m))) { this.say('Pick a target in clear sight first.'); return false }
    if (this.S.cls === 'xeno' && (m.disp !== 'h' || this.def(m).elite || !['beast', 'person'].includes(this.def(m).life))) { this.say('Pacify will not work on that.'); return false }
    const spot = this.S.cls === 'engineer' ? this.near(p.x, p.y, 2) : 1
    if (!spot || !this.begin()) return false
    p.en -= ab.c; this.count('used', ab.n)
    if (this.S.cls === 'marine') { for (let i = 0; i < 3 && m.hp > 0; i++) this.shoot(m, .8); this.noise(10) }
    if (this.S.cls === 'engineer') { this.make('turret', spot.x, spot.y, { disp: 'f', used: 1, until: this.S.time + 30, aware: true }); this.say('The turret unfolds and starts tracking.', 'good') }
    if (this.S.cls === 'xeno') {
      const chance = clamp(.5 + (1 - m.hp / m.mhp) * .5 + p.xl * .015 - this.L.danger * .02, .2, .95)
      this.fx.push({ k: 'shot', x: p.x, y: p.y, tx: m.x, ty: m.y, c: '#a8ffb8' })
      if (this.rnd() < chance) { this.note(m, 'calm'); m.disp = 'n'; m.aware = false; m.asleep = false; m.irk = -40; this.say(`${The(this.def(m))} settles. It no longer wants you dead.`, 'good') }
      else { this.notice(m); this.say(`${The(this.def(m))} shakes it off.`, 'bad') }
    }
    if (this.S.cls === 'ghost') { this.blink(6); p.cloak = Math.max(p.cloak, 4); for (const o of this.L.mons) if (o.disp === 'h' && cheb(o, p) > 1) o.aware = false }
    return this.end()
  }

  // The second ability: what each class does to the air.
  breathe(id) {
    const p = this.p, ab = this.cls.air, m = id ? this.byId(id) : null, c = this.S.cls
    if (p.en < ab.c) { this.say(`${ab.n} needs ${ab.c} energy.`); return false }
    if (ab.target && (!m || !this.sees(m) || !this.clear(p, m))) { this.say('Pick a target in clear sight first.'); return false }
    if (!this.begin()) return false
    p.en -= ab.c; this.count('used', ab.n)
    this.L.mine = this.S.time
    if (ab.target) { this.fx.push({ k: 'shot', x: p.x, y: p.y, tx: m.x, ty: m.y, c: '#e8e2c8' }); if (m.disp !== 'h') this.provoke(m) }
    if (c === 'marine') { this.release('fuel', m.x, m.y, 26); for (const [dx, dy] of DIRS) if (AIRY[this.tile(m.x + dx, m.y + dy)]) this.release('fuel', m.x + dx, m.y + dy, 2); this.say('The canister bursts. One shot will light it.', 'good') }
    if (c === 'engineer') { this.release('o2', p.x, p.y, 45); this.say('You open the line. The air turns sharp and clean.', 'good') }
    if (c === 'xeno') { this.release('co2', m.x, m.y, 42); this.say(`The flask breaks over ${the(this.def(m))}.${this.breathes(m) ? '' : ' It does not breathe.'}`, this.breathes(m) ? 'good' : 'bad') }
    if (c === 'ghost') { p.seal = 8; this.release('thin', p.x, p.y, 60); this.say('The room empties of air. Nothing makes a sound.', 'good') }
    return this.end()
  }

  // ---- talking
  talk(m) {
    const d = this.def(m), S = this.S
    S.stats.talked++
    this.note(m, 'calm')
    if (!m.gave) this.deed(this.lineOf(m), 1)
    m.gave = (m.gave || 0) + 1
    m.used = m.gave > this.perk('envoy') ? 1 : 0
    if (d.role === 'heal') { this.heal(this.p.mhp); this.p.poison = this.p.burn = 0; this.p.en = this.p.men; this.say(`${The(d)} sees to your wounds. You feel whole again.`, 'good') }
    if (d.role === 'guide') {
      const L = this.L
      for (let i = 0; i < L.g.length; i++) if (L.g[i] !== T.VOID) L.seen[i] = L.seen[i] || 2
      L.scan = S.time + 40
      this.say(`${The(d)} marks everything it knows on your map.`, 'good')
    }
    if (d.role === 'join') { m.follow = 1; m.used = 1; this.say(`${The(d)} falls in beside you.`, 'good') }
    if (d.role === 'gift') {
      const opts = [], pool = ['stim', 'stasis', 'nade', 'blink', 'cloak', 'cells', 'ration', 'scan']
      while (opts.length < 2) { const k = this.pick(pool); if (!opts.some(o => o.k === k)) opts.push({ k, n: k === 'cells' ? 12 : k === 'stim' ? 2 : 1 }) }
      opts.push({ gear: this.rollGear(() => this.rnd(), clamp(Math.floor(this.L.danger / 2.6), 1, 3)) })
      S.prompt = { k: 'gift', who: d.n, opts }
    }
  }
  choose(i) {
    const S = this.S, q = S.prompt
    if (!q || !q.opts[i]) return false
    S.prompt = null
    this.take(q.opts[i])
    return true
  }
  perkChoices() {
    const all = Object.keys(PERKS), r = mulberry(hash(this.S.seed + 'perk' + (this.p.xl * 7 + this.p.owed + Object.values(this.p.perks).reduce((a, b) => a + b, 0) * 31)))
    const out = []
    while (out.length < 3) { const k = all[Math.floor(r() * all.length)]; if (!out.includes(k) && !(k === 'envoy' && this.perk(k)) && !(this.perk(k) >= 3)) out.push(k) }
    return out
  }
  takePerk(k) {
    const p = this.p
    if (!p.owed || !this.perkChoices().includes(k)) return false
    p.owed--
    p.perks[k] = (p.perks[k] || 0) + 1
    if (k === 'tough') { p.mhp += 12; p.hp += 12 }
    if (k === 'cap') { p.men += 4; p.en += 4 }
    if (k === 'chrono') this.S.rewinds++
    this.say(`${PERKS[k].n}. ${PERKS[k].d}`, 'good')
    return true
  }

  // ---- gates, lifts and the way out
  interact(arg) {
    const f = this.feat(this.p.x, this.p.y), S = this.S
    if (!f || S.over || S.prompt) return false
    if (f.k === 'next') {
      this.settle(this.L)
      const at = S.at
      this.enter(at === 'd1' ? 'd2' : at === 'd2' ? 'hub' : this.era() + ':2', '<')
      return this.after(5)
    }
    if (f.k === 'back') {
      const at = S.at
      if (at === 'd2') { this.enter('d1', 'next'); return this.after(5) }
      if (at === 'hub') { this.enter('d2', 'next'); return this.after(5) }
      if (at === 'dock') { this.enter('hub', 'hatch'); return this.after(5) }
      if (at.endsWith(':1')) { this.enter('hub', 'gate'); this.dose(5); this.say('The gate lets you go. Kestrel again.', 'time'); return this.after(5) }
      if (this.L.taken) { this.settle(this.L); this.enter('hub', 'gate'); this.dose(5); this.say(`The rift drops you back on Kestrel with the ${ERAS[S.parts[S.parts.length - 1]].part}.`, 'time'); return this.after(5) }
      this.enter(this.era() + ':1', 'next'); return this.after(5)
    }
    if (f.k === 'term') return this.hack(arg)
    if (f.k === 'tank') {
      if (f.open || !this.begin()) return false
      f.open = 1
      this.L.mine = S.time
      this.release(f.gas, f.x, f.y, 50)
      this.say(`You open the valve. ${GASES[f.gas].d}`, 'item')
      return this.end()
    }
    if (f.k === 'gate') {
      if (!arg || !ERAS[arg] || S.parts.includes(arg)) return false
      this.settle(this.L)
      if (!S.visited.includes(arg)) S.visited.push(arg)
      this.enter(arg + ':1', '<')
      this.dose(5)
      this.say(`${ERAS[arg].when}. ${ERAS[arg].d}`, 'time')
      if (this.L.cond) this.say(`${this.condName(arg, this.L.cond)}. ${CONDITIONS[this.L.cond].up} ${CONDITIONS[this.L.cond].down}`, 'time')
      return this.after(5)
    }
    if (f.k === 'part') {
      if (this.L.taken) return false
      if (!this.begin()) return false
      const e = this.era()
      this.L.taken = 1; S.parts.push(e)
      this.mark(`Took the ${ERAS[e].part} from ${ERAS[e].n}`)
      this.say(`You have the ${ERAS[e].part}. The way you came in tears open: get back to the rift.`, 'time')
      this.say(S.parts.length >= 3 ? 'That is three. Back to Kestrel, then down to the docking ring.' : `That is ${S.parts.length}. ${3 - S.parts.length} more and the shuttle flies.`, 'me')
      if (this.L.raid) { this.L.raid = 0; this.say('You beat the raid here, and they left something behind.', 'good'); this.take({ gear: this.rollGear(() => this.rnd(), clamp(Math.floor(this.L.danger / 9 * 3.4) + 1, 2, 3)) }) }
      for (const m of this.L.mons) {
        if (m.disp === 'h' && cheb(m, this.p) <= 12) { m.asleep = false; this.notice(m) }
        if (!m.kin && (m.k === 'ushabti' || m.k === 'guard')) { if (cheb(m, this.p) <= 8) { m.disp = 'h'; m.aware = true } }
      }
      this.fx.push({ k: 'flash', c: ERAS[e].hue })
      return this.end()
    }
    if (f.k === 'node') {
      const e = this.era()
      const q = this.moment(), c = q && q.picks[arg]
      if (f.done || !c) return false
      if (!this.begin()) return false
      f.done = 1
      S.changes.push(`${S.at}:${arg}`)
      this.mark(`${c.n} (${ERAS[e].n})`)
      this.bend(c.e)
      this.say(`${c.n}. ${c.up}`, 'time'); this.say(c.down, 'bad')
      if (c.kin) this.deed(...c.kin)
      this.fx.push({ k: 'flash', c: ERAS[e].hue })
      return this.end()
    }
    if (f.k === 'hatch') {
      if (S.parts.length < 3) { this.say(`The docking hatch needs three parts. You have ${S.parts.length}.`, 'time'); return false }
      this.settle(this.L)
      this.enter('dock', '<')
      this.say('Three parts from three pasts. The shuttle is across the ring, and the Warden is awake enough to mind.', 'time')
      return this.after(5)
    }
    if (f.k === 'shuttle') {
      if (S.launch) return false
      if (!this.begin()) return false
      S.launch = Math.max(5, TUNE.launchTurns + S.mod.launch)
      this.say(`The parts lock in. Launch in ${S.launch}. Stay by the shuttle.`, 'time')
      for (const m of this.L.mons) if (m.disp === 'h') { m.asleep = false; m.aware = true; m.lx = this.p.x; m.ly = this.p.y; m.lost = -40 }
      this.noise(30)
      return this.end()
    }
    return false
  }
  after(turns) { this.spend(turns); this.look(); this.clock(); return true }

  // ---- rewind
  canRewind() { return this.S.rewinds > 0 && this.past.length > 0 && !(this.S.over && this.S.over.k !== 'dead') }
  rewind() {
    if (!this.canRewind()) return false
    const old = JSON.parse(this.past[0]), now = this.S
    old.levels = { ...now.levels, ...old.levels }
    old.rng = (now.rng ^ 0x9e3779b9) | 0     // the past is open again, so the dice are new
    old.rewinds = now.rewinds - 1
    old.paradox = now.paradox + 1
    old.stats = { ...old.stats, rewinds: now.stats.rewinds + 1 }
    this.S = old
    this.mark('Rewound time')
    this.past = []
    this.look()
    this.say('Time snaps back. Something noticed the seam.', 'time')
    this.dose(8)
    if (old.mod.echo) { this.L.echo = 1; this.L.echoAt = old.time + 25 }
    this.fx.push({ k: 'rewind' })
    return true
  }

  // ---- damage to you
  wound(n, by, m) {
    const p = this.p, r = this.S.rep, who = bare(by)
    if (this.S.over) return
    const lost = Math.min(n, p.hp)
    p.hp -= n
    r.hurt[who] = (r.hurt[who] || 0) + lost; r.since[who] = (r.since[who] || 0) + lost
    if (p.hp / p.mhp < r.low.f) r.low = { f: Math.max(0, p.hp / p.mhp), t: Math.floor(this.S.time), n: this.L.n, by }
    if (m) this.note(m, 'hurt', lost)
    if (m && p.hp <= 0) this.note(m, 'killed')
    this.fx.push({ k: 'num', x: p.x, y: p.y, n, c: '#ff8a7a' }, { k: 'ouch', n })
    if (p.hp <= 0) { p.hp = 0; this.finish('dead', by) }
  }
  finish(k, by) {
    const S = this.S
    if (S.over) return
    S.over = { k, by, turn: Math.floor(S.time), at: S.at }
    if (k === 'dead') this.say(`You die, killed by ${by}.`, 'bad')
    if (k === 'burn') this.say('Kestrel meets the atmosphere. So do you.', 'bad')
    if (k === 'won') this.say('The clamps let go. Kestrel falls away behind you, and you are out.', 'time')
  }

  // ---- end of your turn: time passes and everyone else moves
  end() {
    const S = this.S, p = this.p
    let cost = 1 - .08 * this.perk('quick')
    if (p.slow > 0) cost *= 1.4
    this.spend(cost)
    if (p.cloak > 0) p.cloak = Math.max(0, p.cloak - cost)
    if (p.slow > 0) p.slow = Math.max(0, p.slow - cost)
    if (p.poison > 0) { p.poison = Math.max(0, p.poison - cost); if (p.hp > 1) this.wound(1 + Math.floor(this.L.danger / 4), 'venom') }
    if (p.burn > 0) { p.burn = Math.max(0, p.burn - cost); this.wound(1 + Math.floor(this.L.danger / 3.5), 'burns') }
    if (p.seal > 0) p.seal = Math.max(0, p.seal - cost)
    if (S.over) return true
    this.dist = null
    this.look()
    this.drift(cost)
    if (this.L.flare) this.dose(.09 * cost)
    if (this.L.lure && S.time > this.L.lure.until) { this.L.lure = null; this.say('The noisemaker runs down.') }
    if (this.L.raid && !this.L.taken) { const n = Math.ceil(this.L.raid - S.time), was = Math.ceil(this.L.raid - S.time + cost); for (const at of [50, 20]) if (n <= at && was > at) this.say(`The raid is ${at} turns away.`, 'bad') }
    if (this.L.raid && !this.L.taken && S.time > this.L.raid) this.raid()
    for (const f of this.L.feats) if (f.k === 'leak' && cheb(f, p) <= 2 && this.clear(f, p)) {
      if (!f.told) { f.told = 1; this.found('The leak is dosing you with radiation. There is nothing here to use. Step 3 tiles away, or stay and see what you become.') }
      this.dose((cheb(f, p) <= 1 ? 1.5 : .8) * cost)
    }
    if (S.over) return true
    for (const m of this.L.mons.slice()) {
      if (S.over) break
      if (m.hp <= 0) continue
      if (m.until && S.time > m.until) { this.L.mons.splice(this.L.mons.indexOf(m), 1); this.say('Your turret runs dry and folds up.'); continue }
      m.e += cost * this.def(m).sp / 10 * (this.L.quick || 1)
      while (m.e >= 1 && m.hp > 0 && !S.over) { m.e -= 1; this.think(m) }
    }
    if (S.over) return true
    p.hp = Math.min(p.mhp, p.hp + (p.poison > 0 ? 0 : cost * p.mhp / TUNE.regenTurns * this.S.mod.regen * (1 + .3 * this.perk('medic') + .3 * this.mut('clot')) * .8 ** this.mut('slow') * (this.L.lush || 1)))
    if (p.hp >= p.mhp * .8) { S.rep.ok = { t: Math.floor(S.time), n: this.L.n }; S.rep.since = {} }
    this.charge(cost / TUNE.chargeTurns)
    const L = this.L
    if (L.echo === 1 && S.time > L.echoAt) {
      L.echo = 2
      const back = L.feats.find(f => f.k === 'back' || f.k === 'start')
      const spot = this.near(back.x, back.y, 4)
      for (let n = 0; spot && n < S.mod.echo; n++) { const c = n ? this.near(spot.x, spot.y, 4) : spot; if (!c) break; const m = this.make('echo', c.x, c.y, { aware: true, lost: -200, lx: p.x, ly: p.y }); this.say(this.sees(m) ? 'You step out of nothing, wearing your own face.' : 'Somewhere on this level, you hear your own footsteps.', 'bad') }
    }
    if (S.launch && S.at === 'dock') this.countdown()
    this.clock()
    return true
  }
  countdown() {
    const S = this.S, near = this.L.feats.some(f => f.k === 'shuttle' && cheb(f, this.p) <= 2)
    if (!near) { if (!S.held) this.say('The launch sequence holds. Get back to the shuttle.', 'bad'); S.held = 1; return }
    S.held = 0
    S.launch--
    if (S.launch <= 0) { this.finish('won'); return }
    if (S.launch % 5 === 0) {
      this.say(`Launch in ${S.launch}.`, 'time')
      const f = this.pick(this.L.feats.filter(q => q.k === 'shuttle')), s = this.near(f.x + (this.rnd() < .5 ? -6 : 6), f.y - 1, 4)
      if (s && !S.mod.calm) { this.make('keeper', s.x, s.y, { aware: true, lost: -40, lx: this.p.x, ly: this.p.y }); this.say('A peacekeeper drops from the ceiling rail.', 'bad') }
    }
  }
  clock() {
    const S = this.S, o = Math.floor(S.time / TUNE.orbitTurns)
    if (S.time >= S.limit) { this.finish('burn', 'the atmosphere'); return }
    if (o > (S.toll || 0)) {
      S.toll = o
      const left = Math.ceil((S.limit - S.time) / TUNE.orbitTurns)
      this.say(left === 1 ? 'Last orbit. The hull is singing.' : `Another orbit gone. ${left} left.`, left < 3 ? 'bad' : 'time')
      this.say(`Focus. ${this.goal()}`, 'me')
    }
  }

  // ---- creature minds
  think(m) {
    const d = this.def(m), p = this.p
    if (m.stun > 0) { m.stun--; return }
    if (d.fixed || (m.follow && m.disp === 'f')) return this.ally(m)
    if (m.disp === 'n') return this.graze(m)
    if (m.disp === 'f') { if (!m.stay && this.rnd() < .25) this.wander(m, 3); return }

    if (this.lured(m)) {
      const rival = this.L.mons.find(o => o.disp === 'n' && this.def(o).terr && o.vs === m.id && cheb(o, m) <= 1)
      if (rival) return this.bitePal(m, rival)
      if (cheb(m, this.L.lure) > 1) { m.aware = false; const f = this.lureField(this.kind(m)); return f[m.y * this.L.w + m.x] < 0 ? this.toward(m, this.L.lure) : this.follow(m, f) }
      return
    }

    const gap = cheb(m, p), sight = this.sees(m) && !(p.cloak > 0 && gap > 1)
    if (!m.aware) {
      if (sight && gap <= SIGHT) {
        const base = (m.asleep ? .05 : .26) * (1.35 - gap / 10) / this.stealth()
        if (this.rnd() < base) { this.notice(m); return }
      }
      if (!m.asleep && this.rnd() < .5) this.wander(m, 7)
      return
    }
    // Allies in reach are fair game.
    const pal = this.L.mons.find(o => o.disp === 'f' && (o.follow || o.k === 'turret') && cheb(o, m) <= 1)
    if (pal && (gap > 1 || this.rnd() < .4)) return this.bitePal(m, pal)

    if (sight) { m.lx = p.x; m.ly = p.y; m.lost = Math.min(m.lost, 0) } else m.lost++
    const memory = [2, 6, 22, 26, 60][d.mind]
    if (m.lost > memory) { m.aware = false; m.lost = 0; return }

    const hurt = m.hp / m.mhp
    if (d.mind === 0) { if (hurt < .3 && gap < 5) return this.away(m); if (gap <= 1 && sight) return this.bite(m); return this.rnd() < .65 && sight ? this.chase(m) : this.wander(m, 9) }
    if (d.mind === 3 && hurt < .28 && !m.rallied && gap > 1) { if (this.rnd() < .02) m.rallied = 1; if (this.away(m)) { m.hp = Math.min(m.mhp, m.hp + m.mhp * .015); return } }
    if (d.mind === 4) {
      m.cd = (m.cd || 6) - 1
      if (d.calls && m.cd <= 0 && sight && this.L.mons.filter(o => o.k === d.calls && cheb(o, m) < 12).length < 3) {
        m.cd = d.boss ? 12 : 16
        const s = this.near(m.x, m.y, 3)
        if (s) { this.make(d.calls, s.x, s.y, { aware: true, lx: p.x, ly: p.y }); this.say(`${The(d)} calls, and a ${MON[d.calls].n} answers.`, 'bad'); return }
      }
      if (d.boss && gap > 3 && sight && m.cd % 6 === 3) {   // close the gap
        const s = this.near(p.x, p.y, 1)
        if (s) { this.fx.push({ k: 'blink', x: m.x, y: m.y, tx: s.x, ty: s.y }); m.x = s.x; m.y = s.y; this.say('The Warden crosses the room without using it.', 'bad'); return }
      }
    }
    if (gap <= 1 && sight) { if (d.rng && d.mind === 3 && this.rnd() < .3 && this.away(m)) return; return this.bite(m) }
    if (d.rng && sight && gap <= d.rng && this.clear(m, p) && this.rnd() < (d.mind === 4 ? .45 : .6)) return this.spit(m)
    if (d.rng && d.mind === 3 && sight && gap < 3 && this.rnd() < .4 && this.away(m)) return
    this.chase(m)
  }

  lureField(kind) {
    const q = this.L.lure, key = `${q.x},${q.y},${kind}`
    this.dist = this.dist || {}
    return this.dist[key] || (this.dist[key] = kind === 3 ? this.fieldFly(q) : this.field(q, kind))
  }

  graze(m) {
    const d = this.def(m), gap = cheb(m, this.p)
    if (d.terr && this.L.lure) {   // whoever comes to the noise is standing too close
      const foe = this.L.mons.filter(o => o.disp === 'h' && cheb(o, m) <= 3).sort((a, b) => cheb(a, m) - cheb(b, m))[0]
      if (foe) {
        if (m.vs !== foe.id && this.sees(m)) this.say(`${The(d)} turns on ${the(this.def(foe))}.`, 'good')
        m.vs = foe.id
        if (cheb(foe, m) <= 1) return this.bitePal(m, foe); return this.toward(m, foe)
      }
    }
    if (d.terr && !this.perk('envoy') && this.sees(m) && !this.p.cloak) {
      if (gap <= 2) m.irk += gap <= 1 ? 1.5 : 1; else m.irk = Math.max(Math.min(m.irk, 0), m.irk - .5)
      if (m.irk >= 3 && !m.warned) { m.warned = 1; this.say(`${The(d)} is watching you. Back away.`, 'bad'); this.fx.push({ k: 'alert', x: m.x, y: m.y, c: '#ffd24a' }) }
      if (m.irk >= 9) { m.disp = 'h'; m.aware = true; m.lx = this.p.x; m.ly = this.p.y; this.say(`${The(d)} has had enough of you.`, 'bad'); return }
      if (gap <= 3) return
    }
    if (this.rnd() < .22) this.wander(m, 5)
  }

  ally(m) {
    const d = this.def(m), foes = this.L.mons.filter(o => o.disp === 'h' && this.sees(o) && (o.aware || cheb(o, this.p) <= 3))
    foes.sort((a, b) => cheb(a, m) - cheb(b, m))
    const f = foes[0]
    if (f) {
      const g = cheb(f, m), s = this.stats(m.k, this.L.danger)
      if (g <= 1 || (d.rng && g <= d.rng && this.clear(m, f))) {
        if (g > 1) this.fx.push({ k: 'shot', x: m.x, y: m.y, tx: f.x, ty: f.y, c: d.col })
        // A shot that crosses your square can find you instead.
        if (g > 1 && this.between(m, f) && this.rnd() < .2) { this.say(`${The(d)} fires through you. Stand clear of its line.`, 'bad'); this.wound(Math.max(1, Math.round(this.roll(s.dmg) * .3)), m.k === 'turret' ? 'your own turret' : 'a stray shot'); return }
        if (this.rnd() < this.odds(s.acc, this.stats(f.k, this.L.danger).ev)) { f.asleep = false; f.aware = true; if (g > 1) this.spark(m, f); if (f.hp > 0) this.hurt(f, this.roll(s.dmg), 0, 1) }
        return
      }
      if (!d.fixed && g <= 7) return this.toward(m, f)
    }
    if (d.fixed) return
    const gap = cheb(m, this.p)
    if (gap > 2) this.chase(m); else if (m.hp < m.mhp && this.rnd() < .3) m.hp++
  }

  bitePal(m, pal) {
    const s = this.stats(m.k, this.L.danger)
    if (this.rnd() > this.odds(s.acc, this.stats(pal.k, this.L.danger).ev)) return
    this.hurt(pal, this.roll(s.dmg), 0, 3)
  }

  bite(m) {
    const d = this.def(m), s = this.stats(m.k, this.L.danger)
    this.fx.push({ k: 'lunge', id: m.id, x: this.p.x, y: this.p.y })
    this.land(m, d, s, s.dmg, 'hits')
  }
  spit(m) {
    const d = this.def(m), s = this.stats(m.k, this.L.danger)
    this.fx.push({ k: 'shot', x: m.x, y: m.y, tx: this.p.x, ty: this.p.y, c: d.col })
    this.spark(m, this.p)
    if (!this.S.over && m.hp > 0) this.land(m, d, s, s.dmg * .8, 'shoots')
  }
  land(m, d, s, max, verb) {
    const name = The(d)
    if (this.rnd() > this.odds(s.acc, this.ev())) { this.say(`${name} misses you.`); return }
    const n = Math.max(0, this.roll(max) - Math.floor(this.rnd() * (this.ac() + 1)))
    if (!n) { this.say(`${name} ${verb} you. Your suit takes it.`); return }
    this.say(`${name} ${verb} you for ${n}.`, 'hurt')
    const p = this.p
    if (d.hit && this.rnd() < .35) {
      if (d.hit === 'slow') p.slow = Math.max(p.slow, 4)
      if (d.hit === 'poison') p.poison = Math.min(10, p.poison + 4)
      if (d.hit === 'burn') { p.burn = Math.max(p.burn, 3); this.ignite(p.x, p.y) }
      if (d.hit === 'drain') p.en = Math.max(0, p.en - 2)
    }
    if (!this.S.over) this.wound(n, /^(the|your) /.test(d.n) ? d.n : (/^[aeiou]/.test(d.n) ? 'an ' : 'a ') + d.n, m)
  }

  // -- moving creatures
  open(m, x, y) {
    const t = this.tile(x, y), k = this.kind(m)
    if (t === T.DOOR ? !(k === 1 || k === 2) : (t === T.WATER || t === T.LAVA) ? k < 2 : !(t === T.FLOOR || t === T.OPEN)) return false
    return !this.mon(x, y) && !(this.p.x === x && this.p.y === y)
  }
  step(m, x, y) {
    if (this.tile(x, y) === T.DOOR) this.L.g[y * this.L.w + x] = T.OPEN
    m.x = x; m.y = y
    return true
  }
  wander(m, leash) {
    const d = this.pick(DIRS), x = m.x + d[0], y = m.y + d[1]
    if (this.tile(x, y) === T.DOOR) return
    if (m.hx !== undefined && Math.max(Math.abs(x - m.hx), Math.abs(y - m.hy)) > leash) return
    if (this.open(m, x, y)) this.step(m, x, y)
  }
  chase(m) {
    const mind = this.def(m).mind, L = this.L
    if (mind === 1 && !this.sees(m) && m.lx >= 0) return this.toward(m, { x: m.lx, y: m.ly })
    if (mind === 0) return this.toward(m, this.p)
    const f = this.toPlayer(this.kind(m))
    return this.follow(m, f)
  }
  follow(m, f) {
    const L = this.L
    let best = f[m.y * L.w + m.x], to = null
    if (best < 0) return this.toward(m, this.p)
    for (const [dx, dy] of DIRS) {
      const v = f[(m.y + dy) * L.w + m.x + dx]
      if (v === undefined || v < 0 || v > best || !this.open(m, m.x + dx, m.y + dy)) continue
      if (v < best || (!to && this.rnd() < .5)) { best = v; to = [m.x + dx, m.y + dy] }   // equal steps let a pack fan out
    }
    return to ? this.step(m, to[0], to[1]) : false
  }
  toward(m, o) {
    let best = Math.hypot(m.x - o.x, m.y - o.y), to = null
    for (const [dx, dy] of DIRS) {
      const v = Math.hypot(m.x + dx - o.x, m.y + dy - o.y)
      if (v < best && this.open(m, m.x + dx, m.y + dy)) { best = v; to = [m.x + dx, m.y + dy] }
    }
    return to ? this.step(m, to[0], to[1]) : false
  }
  away(m) {
    const p = this.p
    let best = Math.hypot(m.x - p.x, m.y - p.y), to = null
    for (const [dx, dy] of DIRS) {
      const v = Math.hypot(m.x + dx - p.x, m.y + dy - p.y)
      if (v > best && this.open(m, m.x + dx, m.y + dy)) { best = v; to = [m.x + dx, m.y + dy] }
    }
    return to ? this.step(m, to[0], to[1]) : false
  }

  // ---- walking helpers for the screen and the test player
  threats() { return this.L.mons.filter(m => m.disp === 'h' && this.sees(m)) }
  nearest() { return this.threats().sort((a, b) => cheb(a, this.p) - cheb(b, this.p))[0] || null }

  // First step of the shortest known path to the nearest cell that passes `want`.
  // It keeps clear of bad air and radiation where it can, and walks past a leak if it must.
  route(want, unknown) { return this.path(want, unknown, 2) || this.path(want, unknown, 1) || this.path(want, unknown, 0) }
  foul(i) { const a = this.L.air; return !!(a && !this.safeAir() && ((a.co2 && a.co2[i] >= 1.5) || (a.thin && a.thin[i] >= 1.5))) }
  path(want, unknown, care) {
    const L = this.L, p = this.p, from = p.y * L.w + p.x, prev = new Int32Array(L.w * L.h).fill(-2), q = [from]
    prev[from] = -1
    const leaks = care > 1 ? L.feats.filter(f => (f.k === 'leak' || f.k === 'seep') && L.seen[f.y * L.w + f.x]) : [], air = care > 0 && !this.foul(from)
    if (care > 0 && !leaks.length && !L.air) care = 0
    const blocked = new Set(L.mons.filter(m => (this.sees(m) || L.scan > this.S.time) && (this.def(m).huge || this.def(m).fixed || (this.def(m).terr && m.disp === 'n') || (this.def(m).role && !m.used && m.disp === 'f'))).map(m => m.y * L.w + m.x))
    for (let i = 0; i < q.length; i++) {
      const c = q[i]
      if (c !== from && want(c)) { let s = c; while (prev[s] !== from) s = prev[s]; return { x: s % L.w, y: (s / L.w) | 0, goal: c, len: i } }
      const x = c % L.w, y = (c / L.w) | 0
      for (const [dx, dy] of DIRS) {
        const n = (y + dy) * L.w + x + dx
        if (x + dx < 0 || y + dy < 0 || x + dx >= L.w || y + dy >= L.h || prev[n] !== -2) continue
        if (!PASS[L.g[n]] || (!L.seen[n] && !unknown)) continue
        if (blocked.has(n) && !want(n)) continue
        if (care && ((air && this.foul(n)) || leaks.some(f => cheb(f, { x: x + dx, y: y + dy }) <= 1))) continue
        prev[n] = c; q.push(n)
      }
    }
    return null
  }
  frontier(c) {
    const L = this.L, x = c % L.w, y = (c / L.w) | 0
    for (const [dx, dy] of DIRS) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < L.w && b < L.h && !L.seen[b * L.w + a] && L.g[b * L.w + a] !== T.VOID) return true }
    return false
  }
  exploreStep() {
    const L = this.L, loot = new Set(L.items.filter(i => L.seen[i.y * L.w + i.x]).map(i => i.y * L.w + i.x))
    const want = c => loot.has(c) || this.frontier(c), clean = this.path(want, 0, 2) || this.path(want, 0, 1), r = clean || this.path(want, 0, 0)
    if (!r) return false
    if (!clean && !this.threats().length) return this.wait('air')   // let the bad air clear first
    return this.move(r.x - this.p.x, r.y - this.p.y)
  }
  // Hurt, with nothing hunting you and time to spare. Rest never eats the last orbit.
  canMend(to = 1) {
    const S = this.S, p = this.p
    if (p.hp >= p.mhp * to || S.launch || this.threats().some(m => m.aware)) return false
    return S.limit - S.time - this.mendCost(to) > TUNE.orbitTurns
  }
  // Turns of standing still to heal up to that share of your health.
  mendCost(to = 1) {
    const p = this.p, rate = this.S.mod.regen * (1 + .3 * this.perk('medic') + .3 * this.mut('clot')) * .8 ** this.mut('slow') * (this.L.lush || 1)
    return Math.max(0, p.mhp * to - p.hp) / p.mhp * TUNE.regenTurns / rate
  }
  // What the explore key does: heal up first, as far as asked, then look around.
  autoStep(to = 1) { return to > 0 && this.canMend(to) ? this.wait('heal') : this.exploreStep() }
  travelStep(x, y) {
    const goal = y * this.L.w + x
    const r = this.route(c => c === goal)
    if (!r) return false
    return this.move(r.x - this.p.x, r.y - this.p.y)
  }
  save() { return JSON.stringify(this.S) }
}

globalThis.TO = { the, The, grain, AIRY, Game, Builder, parseMap, generate, deck, DECKS, T, PASS, OPAQUE, DIRS, SIGHT, cheb, mulberry, hash, readSeed, dailySeed, bare, FIXED_SEED, NAMES }
})()
