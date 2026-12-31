// The Tenth Orbit: every table the rules read. No logic lives here.
// Tiles are named after the Dungeon Crawl Stone Soup files they come from.
(() => {
'use strict'

// Balance numbers. test/tenth-orbit-sim.mjs plays full runs against these.
const TUNE = {
  orbits: 10,          // Kestrel burns up when the last orbit ends
  scatter: .05,        // a thrown item's chance, per tile of distance, to land one tile off
  salvage: 2,          // power cells from breaking down one piece of spare gear, the same as a duplicate find gives
  fixedSeed: 1019,     // the one world everybody shares in the fixed timeline
  orbitTurns: 400,
  rewindTurns: 8,      // how far one rewind reaches back
  rewinds: 2,          // charges at the start of a run
  monHp: 1.95, monDmg: 2.25, // global creature scaling
  regenTurns: 175,     // turns to heal from empty to full
  chargeTurns: 450,    // turns for energy to refill by itself
  chargeMap: 1.2,      // full charges to be had by exploring a whole level
  launchTurns: 14,     // how long the shuttle takes to unclamp
  mutateAt: 25,        // radiation it takes to change you once
}

// Creature brains, in the order they get harder to fool.
const MINDS = [
  { n: 'Instinct', d: 'Drifts about, forgets you at once.' },
  { n: 'Animal', d: 'Charges on sight, loses the trail quickly.' },
  { n: 'Hunter', d: 'Tracks you to where it last saw you and calls its pack.' },
  { n: 'Tactician', d: 'Keeps its range, opens doors, falls back when hurt.' },
  { n: 'Mastermind', d: 'Plans around you: calls help, closes gaps, cuts off exits.' },
]

// hp, dm and xp are multipliers on the danger curve, sp is speed (10 = yours).
// disp: h hostile, n neutral, f friendly. mind: index into MINDS.
// life: beast, person, machine or spirit. Beasts take rations, Pacify works on beasts and people.
const MON = {
  // Kestrel Station
  rat:      { n: 'vent roach', t: 'mon/animals/radroach', hp: .55, dm: .6, ev: 9, sp: 12, disp: 'h', mind: 1, life: 'beast', pack: 2, xp: .5, d: 'Raised on reactor heat and ration foil.' },
  ooze:     { n: 'coolant ooze', t: 'mon/amorphous/azure_jelly', hp: 1.5, dm: .8, ev: 1, sp: 6, disp: 'h', mind: 0, life: 'beast', hit: 'slow', xp: .8, d: 'Slow, cold and hungry. Its touch numbs you.' },
  clone:    { n: 'feral clone', t: 'mon/humanoids/humans/slave_freed', hp: 1, dm: 1, ev: 6, sp: 10, disp: 'h', mind: 2, life: 'person', door: 1, xp: 1, d: 'Woke in the vats with nobody to tell it anything.' },
  drone:    { n: 'repair drone', t: 'own/drone', hp: .7, dm: .6, ev: 10, sp: 10, disp: 'n', mind: 0, life: 'machine', fly: 1, xp: .6, d: 'Still patching a hull that is already lost.' },
  sentry:   { n: 'security orb', t: 'mon/nonliving/battlesphere', hp: .75, dm: .75, ev: 9, sp: 10, disp: 'h', mind: 3, life: 'machine', fly: 1, door: 1, rng: 6, col: '#e58cff', xp: 1.2, d: 'Fires on anything the Warden has not cleared.' },
  guard:    { n: 'station guard', t: 'own/guard', hp: 1.5, dm: 1.1, ev: 5, ac: 2, sp: 10, disp: 'n', mind: 3, life: 'person', door: 1, terr: 1, xp: 1.4, d: 'On shift. Does not like people standing too close.' },
  crew:     { n: 'stranded engineer', t: 'mon/humanoids/humans/human3', hp: .9, dm: .7, ev: 6, sp: 10, disp: 'f', mind: 0, life: 'person', door: 1, role: 'gift', xp: .8, d: 'Offers to split what they salvaged.' },
  medic:    { n: 'ship medic', t: 'own/medic', hp: .9, dm: .6, ev: 6, sp: 10, disp: 'f', mind: 0, life: 'person', door: 1, role: 'heal', xp: .8, d: 'Will patch you up, once.' },
  inspector:{ n: 'rogue inspector', t: 'mon/nonliving/rusted_inspector', hp: 1.5, dm: 1.15, ev: 6, ac: 2, sp: 10, disp: 'h', mind: 2, life: 'machine', door: 1, xp: 1.6, d: 'Has found you to be out of compliance.' },
  // Pale Moon
  wolf:     { n: 'rime wolf', t: 'mon/animals/wolf', hp: .8, dm: .8, ev: 9, sp: 13, disp: 'h', mind: 2, life: 'beast', pack: 3, xp: .9, d: 'Never alone.' },
  icebeast: { n: 'glacier crawler', t: 'mon/animals/ice_beast', hp: 1.5, dm: 1.1, ev: 4, ac: 2, sp: 9, disp: 'h', mind: 1, life: 'beast', hit: 'slow', xp: 1.3, d: 'Every blow slows the blood.' },
  frostw:   { n: 'cold signal', t: 'mon/nonliving/orb_of_winter', hp: .9, dm: .8, ev: 9, sp: 9, disp: 'h', mind: 3, life: 'spirit', fly: 1, rng: 6, col: '#8fd8ff', xp: 1.4, d: 'A distress call that learned to walk.' },
  yak:      { n: 'moon yak', t: 'mon/animals/yak', hp: 1.8, dm: 1.2, ev: 4, ac: 1, sp: 9, disp: 'n', mind: 1, life: 'beast', pack: 3, xp: .9, d: 'Grazes on lichen. Leave the herd be.' },
  sheep:    { n: 'dream sheep', t: 'mon/animals/dream_sheep', hp: .9, dm: .5, ev: 8, sp: 10, disp: 'f', mind: 0, life: 'beast', role: 'heal', xp: .6, d: 'Sleeping beside it mends things.' },
  bear:     { n: 'white bear', t: 'mon/animals/polar_bear', hp: 1.8, dm: 1.35, ev: 5, ac: 1, sp: 10, disp: 'n', mind: 1, life: 'beast', terr: 1, xp: 1.4, d: 'Tolerates visitors who keep moving.' },
  drake:    { n: 'rime drake', t: 'mon/dragons/rime_drake', hp: 2.2, dm: 1.2, ev: 8, ac: 2, sp: 11, disp: 'h', mind: 3, life: 'beast', fly: 1, rng: 4, col: '#bff0ff', elite: 1, xp: 2.6, d: 'Nests on whatever is warm. Today, your part.' },
  // The Verdant Shelf
  lizard:   { n: 'needle runner', t: 'mon/animals/frilled_lizard', hp: .7, dm: .75, ev: 11, sp: 14, disp: 'h', mind: 2, life: 'beast', pack: 3, xp: .8, d: 'Small, quick, and never by itself.' },
  stalker:  { n: 'ridge stalker', t: 'mon/animals/basilisk', hp: 1.6, dm: 1.25, ev: 6, ac: 2, sp: 10, disp: 'h', mind: 2, life: 'beast', xp: 1.6, d: 'Sixty million years from being a bird.' },
  spider:   { n: 'leap spider', t: 'mon/animals/jumping_spider', hp: .8, dm: .9, ev: 11, sp: 12, disp: 'h', mind: 1, life: 'beast', hit: 'poison', xp: 1.1, d: 'The bite keeps working after it lets go.' },
  hornet:   { n: 'amber hornet', t: 'mon/animals/hornet', hp: .6, dm: .9, ev: 13, sp: 14, disp: 'n', mind: 1, life: 'beast', fly: 1, terr: 1, pack: 2, hit: 'poison', xp: .9, d: 'Will let you pass if you do not dawdle.' },
  sauropod: { n: 'long-neck', t: 'mon/animals/seismosaurus', hp: 3.4, dm: 1.7, ev: 1, ac: 4, sp: 8, disp: 'n', mind: 1, life: 'beast', huge: 1, xp: 1.8, d: 'Enormous and entirely uninterested in you.' },
  turtle:   { n: 'shelf turtle', t: 'mon/animals/snapping_turtle', hp: 1.6, dm: 1.2, ev: 2, ac: 5, sp: 7, disp: 'n', mind: 0, life: 'beast', xp: .8, d: 'Minding its own business since the Triassic.' },
  quokka:   { n: 'quokka', t: 'mon/animals/quokka', hp: .9, dm: .7, ev: 11, sp: 11, disp: 'f', mind: 1, life: 'beast', role: 'join', xp: .6, d: 'Should not exist yet. Delighted to see you.' },
  thorn:    { n: 'thorn mother', t: 'mon/fungi_plants/thorn_hunter', hp: 2.4, dm: 1.2, ev: 3, ac: 3, sp: 9, disp: 'h', mind: 3, life: 'beast', rng: 4, col: '#7bd66a', hit: 'poison', elite: 1, xp: 2.6, d: 'Has grown right around the part you need.' },
  // Ochre Colony
  scorp:    { n: 'dune scorpion', t: 'mon/animals/scorpion', hp: 1, dm: .9, ev: 8, ac: 2, sp: 10, disp: 'h', mind: 1, life: 'beast', hit: 'poison', xp: 1.1, d: 'Buries itself where the sand is soft.' },
  raider:   { n: 'ochre raider', t: 'mon/humanoids/kobold_brigand', hp: .9, dm: .85, ev: 9, sp: 10, disp: 'h', mind: 3, life: 'person', door: 1, rng: 6, col: '#ffd27a', pack: 2, xp: 1.2, d: 'Shoots first. There is no second.' },
  blaster:  { n: 'claim jumper', t: 'mon/humanoids/kobold_blastminer', hp: 1.2, dm: 1.15, ev: 6, ac: 1, sp: 9, disp: 'h', mind: 3, life: 'person', door: 1, rng: 5, col: '#ff9a4a', xp: 1.6, d: 'Mining charges, poor judgement.' },
  roach:    { n: 'clockroach', t: 'mon/animals/clockroach', hp: .8, dm: .7, ev: 10, ac: 2, sp: 12, disp: 'n', mind: 0, life: 'beast', xp: .8, d: 'Lives slightly out of step with everyone.' },
  crab:     { n: 'sand crab', t: 'mon/animals/fire_crab', hp: 1.3, dm: 1.1, ev: 4, ac: 5, sp: 8, disp: 'n', mind: 1, life: 'beast', terr: 1, xp: 1, d: 'Its burrow is wherever it happens to be.' },
  colonist: { n: 'colonist', t: 'mon/humanoids/dwarf', hp: 1.3, dm: .8, ev: 5, ac: 2, sp: 10, disp: 'f', mind: 0, life: 'person', door: 1, role: 'gift', xp: .8, d: 'First generation. Shares, because out here you do.' },
  scout:    { n: 'colony scout', t: 'mon/humanoids/meteoran', hp: 1.2, dm: .9, ev: 9, sp: 10, disp: 'f', mind: 2, life: 'person', door: 1, role: 'guide', xp: .8, d: 'Knows every ridge and will mark your map.' },
  worm:     { n: 'dust wyrm', t: 'mon/dragons/mongrel_wurm', hp: 2.6, dm: 1.35, ev: 6, ac: 3, sp: 11, disp: 'h', mind: 2, life: 'beast', elite: 1, xp: 2.6, d: 'The colony was built on its nest.' },
  // Necropolis Moon
  mummy:    { n: 'shrouded one', t: 'mon/undead/jiangshi', hp: 1.4, dm: 1, ev: 3, ac: 2, sp: 7, disp: 'h', mind: 1, life: 'spirit', xp: 1, d: 'Slow. There are always more.' },
  scarab:   { n: 'grave ant', t: 'mon/undead/pharaoh_ant', hp: .6, dm: .8, ev: 11, ac: 2, sp: 13, disp: 'h', mind: 1, life: 'beast', fly: 1, pack: 3, hit: 'drain', xp: .8, d: 'Feeds on whatever charge your suit is carrying.' },
  skel:     { n: 'bone legionary', t: 'mon/undead/skeletal_warrior', hp: 1.3, dm: 1.2, ev: 6, ac: 4, sp: 10, disp: 'h', mind: 2, life: 'spirit', door: 1, xp: 1.6, d: 'Three thousand years on watch.' },
  wraith:   { n: 'pall', t: 'mon/undead/phantom', hp: 1, dm: 1, ev: 11, sp: 10, disp: 'h', mind: 3, life: 'spirit', fly: 1, hit: 'slow', xp: 1.4, d: 'Waits until you are tired.' },
  ushabti:  { n: 'tomb attendant', t: 'mon/nonliving/ushabti', hp: 1.7, dm: 1.2, ev: 4, ac: 5, sp: 9, disp: 'n', mind: 2, life: 'machine', terr: 1, xp: 1.4, d: 'Guards the peace of the place, not the place.' },
  soul:     { n: 'lamplight', t: 'mon/undead/lost_soul', hp: .8, dm: .5, ev: 12, sp: 11, disp: 'f', mind: 0, life: 'spirit', fly: 1, role: 'guide', xp: .6, d: 'Remembers the way out, if not its name.' },
  king:     { n: 'the Buried King', t: 'mon/undead/royal_mummy', hp: 2.5, dm: 1.2, ev: 5, ac: 3, sp: 9, disp: 'h', mind: 4, life: 'spirit', door: 1, rng: 5, col: '#ffe066', calls: 'mummy', elite: 1, xp: 2.8, d: 'Took one look at your fuel cell and called it a crown.' },
  // Cinder
  fbat:     { n: 'ember bat', t: 'mon/animals/fire_bat', hp: .6, dm: .75, ev: 13, sp: 15, disp: 'h', mind: 0, life: 'beast', fly: 1, hit: 'burn', pack: 2, xp: .8, d: 'Erratic, and on fire.' },
  hound:    { n: 'slag hound', t: 'mon/animals/hell_hound', hp: 1.1, dm: 1.05, ev: 9, sp: 13, disp: 'h', mind: 2, life: 'beast', pack: 2, hit: 'burn', xp: 1.3, d: 'Hunts by the sound of your cooling fan.' },
  garg:     { n: 'molten sentinel', t: 'mon/nonliving/blazeheart_golem', hp: 1.6, dm: 1.2, ev: 4, ac: 5, sp: 9, disp: 'h', mind: 2, life: 'machine', xp: 1.6, d: 'Cooled into the shape of something angry.' },
  efreet:   { n: 'plume rider', t: 'mon/demons/efreet', hp: 1.3, dm: 1, ev: 7, sp: 10, disp: 'h', mind: 3, life: 'spirit', fly: 1, rng: 6, col: '#ff7a3a', hit: 'burn', xp: 1.8, d: 'Throws the weather at you.' },
  snail:    { n: 'basalt slug', t: 'mon/animals/elephant_slug', hp: 2.2, dm: 1, ev: 1, ac: 6, sp: 5, disp: 'n', mind: 0, life: 'beast', hit: 'slow', xp: .8, d: 'In no hurry. The moon is young.' },
  shell:    { n: 'walking hill', t: 'mon/animals/mountainshell', hp: 3, dm: 1.5, ev: 1, ac: 7, sp: 7, disp: 'n', mind: 1, life: 'beast', huge: 1, terr: 1, xp: 1.6, d: 'Mistakes loiterers for parasites.' },
  salam:    { n: 'forge salamander', t: 'mon/demihumanoids/salamander_mystic', hp: 1.5, dm: 1.1, ev: 7, ac: 2, sp: 10, disp: 'f', mind: 2, life: 'person', door: 1, role: 'gift', xp: .8, d: 'Trades in things that survived the fire.' },
  tyrant:   { n: 'salamander tyrant', t: 'mon/demihumanoids/salamander_tyrant', hp: 2.4, dm: 1.25, ev: 7, ac: 3, sp: 10, disp: 'h', mind: 4, life: 'person', door: 1, rng: 5, col: '#ff5a2a', hit: 'burn', calls: 'hound', elite: 1, xp: 2.8, d: 'Claims the first fire, and everything near it.' },
  // Docking ring and anywhere time goes wrong
  keeper:   { n: 'peacekeeper', t: 'mon/nonliving/peacekeeper', hp: 1.3, dm: 1, ev: 6, ac: 4, sp: 11, disp: 'h', mind: 2, life: 'machine', door: 1, xp: 1.6, d: 'Keeps it by removing the other party.' },
  loader:   { n: 'cargo golem', t: 'mon/nonliving/iron_golem', hp: 2.1, dm: 1.4, ev: 2, ac: 7, sp: 7, disp: 'h', mind: 1, life: 'machine', xp: 1.8, d: 'Rated for forty tonnes.' },
  dockhand: { n: 'idle loader', t: 'mon/nonliving/walking_alembic', hp: 1.8, dm: 1.1, ev: 3, ac: 5, sp: 8, disp: 'n', mind: 0, life: 'machine', xp: 1, d: 'Waiting for a work order that will not come.' },
  echo:     { n: 'your echo', t: 'mon/nonliving/player_shadow', hp: 1.1, dm: .95, ev: 9, sp: 10, disp: 'h', mind: 2, life: 'spirit', door: 1, fly: 1, xp: 0, d: 'The you that stayed dead. It would like to trade places.' },
  warden:   { n: 'the Warden', t: 'mon/nonliving/platinum_paragon', hp: 4, dm: 1.25, ev: 7, ac: 5, sp: 10, disp: 'h', mind: 4, life: 'machine', door: 1, rng: 6, col: '#ffffff', calls: 'sentry', elite: 1, boss: 1, xp: 5, d: 'Kestrel’s caretaker. Its orders say nobody leaves.' },
  turret:   { n: 'your turret', t: 'own/turret', hp: 1.1, dm: .7, ev: 2, ac: 4, sp: 10, disp: 'f', mind: 0, life: 'machine', fixed: 1, rng: 6, col: '#8ff0ff', xp: 0, d: 'Bolted together in one breath.' },
  guardian: { n: 'the old hatchling', t: 'mon/fungi_plants/treant', hp: 3, dm: 1.25, ev: 3, ac: 5, sp: 9, disp: 'f', mind: 2, life: 'beast', role: 'join', huge: 1, xp: 0, d: 'You fed it once, sixty-six million years ago.' },
}

// slot w: melee, g: gun, s: suit. tier gates how deep they turn up.
const GEAR = {
  wrench:  { n: 'arc wrench', slot: 'w', t: 'own/wrench', pt: 'player/hand1/hammer', dmg: 8, acc: 1, tier: 0 },
  knife:   { n: 'combat knife', slot: 'w', t: 'item/weapon/dagger', pt: 'player/hand1/dagger', dmg: 7, acc: 3, stab: 1.4, tier: 0 },
  baton:   { n: 'stun baton', slot: 'w', t: 'own/baton', pt: 'player/hand1/club', dmg: 7, acc: 2, stun: .14, tier: 0 },
  mono:    { n: 'mono-edge', slot: 'w', t: 'item/weapon/short_sword2', pt: 'player/hand1/dagger3', dmg: 8, acc: 4, stab: 2, tier: 0 },
  cutlass: { n: 'hull cutlass', slot: 'w', t: 'item/weapon/falchion2', pt: 'player/hand1/falchion2', dmg: 12, acc: 2, tier: 1 },
  pike:    { n: 'breach pike', slot: 'w', t: 'item/weapon/partisan2', pt: 'player/hand1/partisan_2', dmg: 15, acc: 1, tier: 2 },
  plasma:  { n: 'plasma blade', slot: 'w', t: 'own/plasma', pt: 'player/hand1/double_sword2', dmg: 19, acc: 3, tier: 3 },
  maul:    { n: 'gravity maul', slot: 'w', t: 'item/weapon/mace_large2', pt: 'player/hand1/great_mace2', dmg: 24, acc: -1, stun: .12, tier: 3 },
  none:    { n: 'no gun', slot: 'g', dmg: 0, acc: 0, tier: -1 },
  pistol:  { n: 'rivet pistol', slot: 'g', t: 'own/pistol', pt: 'own/held_pistol', dmg: 8, acc: 2, tier: 0 },
  carbine: { n: 'pulse carbine', slot: 'g', t: 'own/carbine', pt: 'own/held_carbine', dmg: 11, acc: 2, tier: 1 },
  arc:     { n: 'arc thrower', slot: 'g', t: 'own/arc', pt: 'own/held_arc', dmg: 14, acc: 4, stun: .12, tier: 2 },
  coil:    { n: 'coilgun', slot: 'g', t: 'own/coil', pt: 'own/held_coil', dmg: 20, acc: 3, tier: 3 },
  jump:    { n: 'station jumpsuit', slot: 's', t: 'own/jumpsuit', pt: 'own/worn_jumpsuit', ac: 1, ev: 2, st: 1, tier: 0 },
  mesh:    { n: 'stealth mesh', slot: 's', t: 'item/armour/troll_leather_armour2', pt: 'player/body/mesh_black', ac: 3, ev: 3, st: 1.5, tier: 1 },
  padded:  { n: 'pressure suit', slot: 's', sealed: 1, t: 'own/pressure', pt: 'own/worn_pressure', ac: 4, ev: 1, st: .95, tier: 0 },
  plate:   { n: 'ceramic plate', slot: 's', t: 'own/ceramic', pt: 'player/body/bplate_metal1', ac: 7, ev: 0, st: .8, tier: 1 },
  exo:     { n: 'exo-frame', slot: 's', sealed: 1, t: 'item/armour/plate1', pt: 'player/body/half_plate3', ac: 11, ev: -2, st: .6, tier: 2 },
  phase:   { n: 'phase shell', slot: 's', sealed: 1, t: 'item/armour/quicksilver_dragon_armour', pt: 'player/body/dragonarm_quicksilver', ac: 13, ev: 2, st: .85, tier: 3 },
}

const ITEM = {
  stim:    { n: 'stim', t: 'own/stim', w: 26, key: 'q', d: 'Heals about half your health.' },
  blink:   { n: 'translocator', t: 'own/translocator', w: 12, key: 'r', d: 'Jumps you to the safest spot in sight.' },
  stasis:  { n: 'stasis charge', t: 'own/stasis', w: 10, key: 'V', d: 'Freezes every other creature in view for 5 turns.' },
  nade:    { n: 'frag charge', t: 'own/frag', w: 13, key: 'V', place: 1, d: 'Throw it up to 8 tiles. Heavy damage to that spot and everything beside it, you included. The farther the throw, the more likely it lands a tile off.' },
  cloak:   { n: 'cloak cell', t: 'own/cloak', w: 10, key: 'q', d: 'Unseen for 16 turns. Attacking ends it.' },
  scan:    { n: 'scanner pulse', t: 'own/scanner', w: 8, key: 'r', d: 'Maps the level and shows every creature on it.' },
  ration:  { n: 'ration', t: 'own/ration', w: 9, key: 'V', target: 1, d: 'Calms a hostile beast. A calm beast will follow you.' },
  chrono:  { n: 'chrono cell', t: 'own/chrono', w: 3, d: 'Adds one rewind.' },
  cells:   { n: 'power cells', t: 'own/cells', w: 22, d: 'Ammunition for guns.' },
  purge:   { n: 'iodine', t: 'own/purge', w: 0, key: 'q', d: 'Clears your radiation and undoes one mutation at random, good or bad.' },
  serum:   { n: 'gene serum', t: 'own/serum', w: 0, key: 'q', d: 'Rare. Undoes every bad mutation and leaves the good ones alone.' },
  lure:    { n: 'noisemaker', t: 'own/lure', w: 0, key: 'V', place: 1, d: 'Throw it up to 8 tiles. It draws hostile creatures to it for 8 turns, and territorial ones there will turn on them. A long throw can land a tile off.' },
  // Money, and the rounds only a vending unit sells. ammo: 1 can be loaded in place of power cells.
  coin:    { n: 'coins', t: 'own/coins', w: 0, d: 'Money. Vending units sell for it, and pay a little of it for what you do not need.' },
  hot:     { n: 'overcharged cells', t: 'own/hot', w: 0, ammo: 1, mult: 1.5, col: '#ffb14a', d: 'Ammunition. Every shot hits half again as hard.' },
  pierce:  { n: 'piercing rounds', t: 'own/pierce', w: 0, ammo: 1, pierce: 1, acc: 3, col: '#ffffff', d: 'Ammunition. Goes straight through armor, and is 3 points more accurate.' },
  shock:   { n: 'shock rounds', t: 'own/shock', w: 0, ammo: 1, stun: .4, col: '#d9a8ff', d: 'Ammunition. A hit has a 40% chance to stun for 2 turns. Bosses shrug that off.' },
}

// What things cost. A vending unit stands on Deck 3 and once in every past, and coins lie
// about on each level. Prices are steep on purpose: money is a slow reward.
const SHOP = {
  back: .2,            // what a unit pays for your things, as a share of its own price
  price: { stim: 45, blink: 60, stasis: 70, nade: 55, cloak: 60, scan: 35, ration: 20, chrono: 320, cells: 3, purge: 50, serum: 140, lure: 30, hot: 7, pierce: 8, shock: 8 },
  lot: { cells: 10, hot: 6, pierce: 6, shock: 6 },   // sold by the box
  gear: [35, 110, 220, 380],                          // by tier
  piles: 4, coin: [8, 10], deep: .3,                  // piles on a level, coins in one (least, spread), and how much more each point of danger adds
}
// Work a vending unit does on you and your kit. It stays with you whatever you carry.
// Each level costs its number times cost.
const UPGRADES = {
  bore:  { n: 'Overcharged coils', max: 5, cost: 90, d: '+2 gun damage.' },
  sight: { n: 'Smart sight', max: 3, cost: 70, d: '+2 gun accuracy.' },
  feed:  { n: 'Recycler feed', max: 2, cost: 120, d: 'One shot in four uses no ammunition.' },
  twin:  { n: 'Twin feed', max: 2, cost: 160, d: 'One shot in five fires twice.' },
  edge:  { n: 'Honed edge', max: 3, cost: 80, d: '+2 melee damage.' },
  weave: { n: 'Suit plating', max: 3, cost: 90, d: '+1 armor.' },
}

const CLASSES = {
  marine: { n: 'Marine', d: 'Tough, armored, and the only one who starts with a gun.', hp: 25, en: 7, st: .9, melee: 2, gun: 3, base: 'player/base/human_m', hair: 'player/hair/fem_black',
    gear: ['knife', 'pistol', 'padded'], items: { stim: 2, nade: 1, cells: 10 },
    ab: { n: 'Burst fire', c: 3, target: 1, d: 'Three quick shots at one target. Uses no cells.' },
    air: { n: 'Fuel canister', c: 3, target: 1, d: 'Bursts a cloud of fuel gas on a target. Any shot through it sets it off.' } },
  engineer: { n: 'Engineer', d: 'Builds help, and is the best at hacking.', hack: .2, hp: 25, en: 10, st: 1, melee: 3, gun: 2, base: 'player/base/dwarf_m', hair: 0,
    gear: ['wrench', 'none', 'padded'], items: { stim: 2, stasis: 1 },
    ab: { n: 'Deploy turret', c: 4, d: 'A turret fights beside you for 30 turns. Keep out of its line of fire.' },
    air: { n: 'Oxygen line', c: 4, d: 'Floods the air around you with oxygen. You heal and recharge much faster in it, and it clears CO2.' } },
  xeno: { n: 'Xenobiologist', d: 'Makes peace with what others shoot.', hp: 33, en: 12, st: 1.3, melee: 5, gun: 2, base: 'player/base/elf_f', hair: 'player/hair/fem_red',
    gear: ['baton', 'none', 'jump'], items: { stim: 3, ration: 3 },
    ab: { n: 'Pacify', c: 4, target: 1, d: 'Turns a hostile beast or person neutral. Works better when it is hurt.' },
    air: { n: 'CO2 flask', c: 4, target: 1, d: 'Breaks CO2 over a target. It chokes whatever breathes and can put beasts to sleep. Machines and spirits do not care.' } },
  ghost: { n: 'Infiltrator', d: 'Best at getting past everything unseen.', hack: .1, hp: 22, en: 10, st: 1.9, melee: 3, gun: 1, base: 'player/base/tengu_wingless_m', hair: 0,
    gear: ['mono', 'none', 'mesh'], items: { stim: 2, cloak: 2, lure: 1 },
    ab: { n: 'Phase step', c: 4, d: 'Slip up to 6 tiles away from danger and out of sight for 4 turns.' },
    air: { n: 'Vent the room', c: 4, d: 'Pulls the air out around you. Whatever breathes staggers, other gases are gone, and nothing hears you. You hold your breath for 8 turns.' } },
}

const PERKS = {
  tough:   { n: 'Reinforced', d: '+12 health.' },
  brawl:   { n: 'Close quarters', d: '+3 melee damage, +2 accuracy.' },
  aim:     { n: 'Marksman', d: '+3 gun damage, +2 accuracy.' },
  quick:   { n: 'Quickened', d: 'You act 8% faster.' },
  shadow:  { n: 'Soft step', d: 'Creatures notice you a third less often.' },
  medic:   { n: 'Field medic', d: 'Stims heal more and you recover 30% faster.' },
  envoy:   { n: 'Envoy', d: 'Neutral creatures never lose patience. Friends offer twice.' },
  cap:     { n: 'Capacitor', d: '+4 energy, and exploring and waiting both recharge it faster.' },
  plated:  { n: 'Plating', d: '+3 armor.' },
  dodge:   { n: 'Reflexes', d: '+3 evasion.' },
  chrono:  { n: 'Loose thread', d: '+1 rewind.' },
}

// What can be in the air. Amounts spread, thin out and mix; engine.js drift() has the rules.
const GASES = {
  fuel: { n: 'Fuel gas', d: 'Harmless until something lights it. Shots, blasts and anything on fire will.' },
  co2:  { n: 'CO2', d: 'Chokes whatever breathes, you included unless your suit is sealed. Can put beasts to sleep.' },
  o2:   { n: 'Oxygen', d: 'You heal and recharge faster in it. It clears CO2, and makes a fire worse.' },
  thin: { n: 'Thin air', d: 'Almost a vacuum. Whatever breathes staggers, and sound does not carry.' },
}

// What a terminal can do. base is the chance before your skill and the danger of the level.
const HACKS = {
  map:    { n: 'Read the deck plan', base: .9, d: 'Maps the level and shows every creature for a while.' },
  vault:  { n: 'Release the vault', base: .62, d: 'Opens the vault on this level, even if its own lock has jammed.' },
  stand:  { n: 'Stand down the machines', base: .5, d: 'Every hostile machine here turns neutral. The Warden does not take orders.' },
  co2:    { n: 'Flood the busiest room with CO2', base: .66, d: 'Goes to the biggest group of hostile creatures that breathe, wherever they are.' },
  o2:     { n: 'Flood this room with oxygen', base: .8, d: 'You heal and recharge faster while it lasts.' },
  decon:  { n: 'Run decontamination', base: .66, d: 'Clears your radiation.' },
  clamps: { n: 'Loosen the docking clamps', base: .45, d: 'The launch takes 4 turns less.' },
}

// What radiation does to you. up: 1 is a gain, 0 is a loss. Each stacks up to max.
const MUTATIONS = {
  hide:   { n: 'Plated skin', up: 1, max: 3, d: '+2 armor.' },
  claws:  { n: 'Bone claws', up: 1, max: 3, d: '+3 melee damage.' },
  legs:   { n: 'Long tendons', up: 1, max: 3, d: '+2 evasion.' },
  clot:   { n: 'Fast cells', up: 1, max: 2, d: 'You heal 30% faster.' },
  nerves: { n: 'Live nerves', up: 1, max: 2, d: '+3 energy.' },
  heat:   { n: 'Heat sight', up: 1, max: 2, d: 'You sense creatures through walls, up to 6 tiles away.' },
  lungs:  { n: 'Gill slits', up: 1, max: 1, d: 'Bad air cannot hurt you.' },
  bones:  { n: 'Hollow bones', up: 0, max: 3, d: '7 less health.' },
  glow:   { n: 'Faint glow', up: 0, max: 2, d: '25% less stealth.' },
  slow:   { n: 'Thin blood', up: 0, max: 2, d: 'You heal 20% slower.' },
  shake:  { n: 'Tremor', up: 0, max: 2, d: '2 less accuracy.' },
  soft:   { n: 'Soft shell', up: 0, max: 2, d: '2 less armor.' },
  drain:  { n: 'Leaky nerves', up: 0, max: 2, d: '2 less energy.' },
}

// What else a level holds, on top of its creatures and loot: terminals, tanks of
// gas, seeps that leak a gas (kind, how many) and radiation leaks.
const FITTINGS = {
  d1: { term: 1, tank: 1 }, d2: { term: 1, tank: 2, leak: 1, vault: 1 }, hub: { term: 1 }, dock: { term: 1, tank: 2, leak: 1 },
  'kestrel:1': { term: 1, tank: 1, vault: 1 }, 'kestrel:2': { term: 1, tank: 2, leak: 1, vault: 1 },
  ochre: { term: 1, tank: 2, seep: ['fuel', 1] }, pale: { leak: 1 }, tomb: { seep: ['co2', 2] }, verdant: { seep: ['o2', 2] }, cinder: { seep: ['fuel', 2], leak: 2 },
}

// Each run gives every past one of these, never the same one twice. The gate shows
// it before you choose. Engine.js weather() and the L.* names below apply it.
const CONDITIONS = {
  storm:  { n: 'Dust storm', as: { kestrel: 'Smoke in the vents', pale: 'Whiteout', verdant: 'Ground fog', cinder: 'Ashfall', tomb: 'Grave dust' }, set: { sight: 5 },
    up: 'Nobody sees past 5 tiles, so it is easy to slip by.', down: 'That includes you, and guns lose their reach.' },
  herds:  { n: 'Migration', as: { kestrel: 'Shift change', tomb: 'Procession' },
    up: 'Many more neutral creatures, all worth XP when you pass them.', down: 'Less room to move, and some of them are territorial.' },
  raid:   { n: 'Raid on the way',
    up: 'Take the part within 150 turns of reaching the second level and you also get a fine piece of gear.', down: 'Take longer and a second pack arrives.' },
  wreck:  { n: 'Fresh wreck',
    up: 'Three more finds on each level, one of them gear.', down: 'More hostile creatures came to pick it over.' },
  flare:  { n: 'Solar flare', set: { flare: 1 },
    up: 'Your energy comes back twice as fast.', down: 'Radiation builds up the whole time you are there.' },
  quiet:  { n: 'Dead of night',
    up: 'Every hostile creature starts asleep.', down: 'Except the one guarding the part, which has 30% more health.' },
  thick:  { n: 'Thick air', set: { lush: 1.6, quick: 1.12 },
    up: 'You heal 60% faster.', down: 'Everything else there is 12% faster.' },
  hunt:   { n: 'Hunting season', set: { fierce: 1.2, rich: 1.5 },
    up: 'Every creature is worth 50% more XP.', down: 'They hit 20% harder.' },
  slip:   { n: 'Time slip', set: { slip: .6 },
    up: 'Kestrel’s clock runs 40% slower while you are there.', down: 'An echo of you is already waiting on the second level.' },
}

// A past you can visit. spawn lists are [creature, weight].
const ERAS = {
  kestrel: { n: 'Kestrel, yesterday', when: '1 day ago', part: 'Nav core', pt: 'item/misc/runes/rune_vaults', style: 'station', d: 'The same decks you just walked, before the lights went out. The crew are still alive, and the guards are only doing their job.',
    look: 'clean', hue: '#7fb8ff', elite: 'inspector',
    spawn: { h: [['rat', 3], ['sentry', 3], ['ooze', 2], ['inspector', 1]], n: [['guard', 4], ['drone', 3]], f: [['crew', 3], ['medic', 2]] } },
  ochre: { n: 'Ochre Colony', when: '90 years ago', part: 'Drive coil', pt: 'item/misc/runes/rune_shoals', style: 'dunes', d: 'A dust moon with one struggling settlement, a raider problem, and something large under the sand.',
    look: 'sand', hue: '#e0b15a', elite: 'worm',
    spawn: { h: [['scorp', 4], ['raider', 3], ['blaster', 2]], n: [['roach', 3], ['crab', 3]], f: [['colonist', 3], ['scout', 2]] } },
  pale: { n: 'The Pale Moon', when: '400 years ago', part: 'Heat shield', pt: 'item/misc/runes/rune_cocytus', style: 'caves', d: 'Ice caves under a dead sky. Herds pass through. So do the wolves behind them.',
    look: 'ice', hue: '#9fdcff', elite: 'drake',
    spawn: { h: [['wolf', 3], ['icebeast', 3], ['frostw', 2]], n: [['yak', 3], ['bear', 2]], f: [['sheep', 3]] } },
  tomb: { n: 'Necropolis Moon', when: '3,000 years ago', part: 'Fuel cell', pt: 'item/misc/runes/rune_tomb', style: 'crypt', d: 'An empire buried its dead here and left instructions that they stay put. The instructions are fading.',
    look: 'tomb', hue: '#d8c06a', elite: 'king',
    spawn: { h: [['mummy', 3], ['scarab', 2], ['skel', 3], ['wraith', 2]], n: [['ushabti', 4]], f: [['soul', 3]] } },
  verdant: { n: 'The Verdant Shelf', when: '66 million years ago', part: 'Air recycler', pt: 'item/misc/runes/rune_swamp', style: 'jungle', d: 'Warm, wet and extremely alive. Most of it does not care about you. Some of it does.',
    look: 'jungle', hue: '#7bd66a', elite: 'thorn',
    spawn: { h: [['lizard', 3], ['stalker', 3], ['spider', 3]], n: [['sauropod', 2], ['turtle', 3], ['hornet', 2]], f: [['quokka', 3]] } },
  cinder: { n: 'Cinder', when: '2 billion years ago', part: 'Hull plate', pt: 'item/misc/runes/rune_gehenna', style: 'lava', d: 'The moon is still cooling. The first things to live here did not wait for it to finish.',
    look: 'lava', hue: '#ff7a3a', elite: 'tyrant',
    spawn: { h: [['fbat', 2], ['hound', 3], ['garg', 3], ['efreet', 2]], n: [['snail', 3], ['shell', 2]], f: [['salam', 3]] } },
}

// Who descends from whom. A deed in one past is remembered in every later one on the
// same line, and by the time you reach the docking ring, there too.
//   line   the creatures that belong to it, by past, oldest first
//   heir   one that meets you when they think well of you
//   heavy  what they send after you when they do not
//   hi, lo what you are told on arrival, and at the gate beforehand
const AGES = ['cinder', 'verdant', 'tomb', 'pale', 'ochre', 'kestrel', 'dock']
const KIN = {
  makers: { n: 'The makers', d: 'Forge salamanders on Cinder. Their craft built the tomb attendants, and in time the machines on Kestrel.',
    line: { cinder: ['salam'], tomb: ['ushabti'], kestrel: ['drone'], dock: ['dockhand'] },
    heir: { tomb: 'ushabti', kestrel: 'drone', dock: 'dockhand' }, heavy: { tomb: 'ushabti', kestrel: 'inspector', dock: 'loader' },
    hi: { tomb: 'The attendants know your hands. They let you pass, and one walks with you.', kestrel: 'The repair drones file you as a colleague. One falls in beside you.', dock: 'An idle loader has a work order after all, and it is you.' },
    lo: { tomb: 'The attendants were built to watch for you. They attack on sight.', kestrel: 'The repair drones carry an old fault with your name on it. They attack on sight.', dock: 'The loaders have been waiting for you, and not to help.' } },
  herd: { n: 'The old herd', d: 'The long-necks, turtles, hornets and quokkas of the Verdant Shelf, whose line runs to the yaks and bears of the Pale Moon and the crabs of Ochre.',
    line: { verdant: ['sauropod', 'turtle', 'hornet', 'quokka'], pale: ['yak', 'bear', 'sheep'], ochre: ['crab', 'roach'] },
    heir: { pale: 'yak', ochre: 'crab' }, heavy: { pale: 'bear', ochre: 'crab' },
    hi: { pale: 'The herd smells something old and kind on you. A yak falls in beside you.', ochre: 'Even the crabs seem to know you. One scuttles along beside you.' },
    lo: { pale: 'The herd smells something old on you, and lowers its heads. It attacks on sight.', ochre: 'Whatever you did, it is in their blood now. The crabs attack on sight.' } },
  people: { n: 'The settlers', d: 'The lamplights of the Necropolis were people once. Their line settled Ochre, and crewed Kestrel.',
    line: { tomb: ['soul'], ochre: ['colonist', 'scout'], kestrel: ['crew', 'medic', 'guard'], dock: [] },
    heir: { ochre: 'colonist', kestrel: 'medic', dock: 'medic' }, heavy: { ochre: 'raider', kestrel: 'guard', dock: 'clone' },
    hi: { ochre: 'There is a story here about you, and it is a good one. A colonist is waiting to share what they have.', kestrel: 'Your picture is on the crew room wall. The guards stand easy, and a medic is waiting.', dock: 'A medic waited behind for you. Somebody in their family swore you would come.' },
    lo: { ochre: 'There is a story here about you, and children hide from it. Nobody will help, and raiders have your description.', kestrel: 'Your picture is on the security desk. The crew will not help you, and the guards attack on sight.', dock: 'The clones were grown from people who hated you.' } },
}

// Moments you can change: one on the first level of each past, one on the second.
// Each offers two ways to change it, and either way the station gains and pays.
// e is what engine.js bend() applies to Kestrel and to you:
//   hub, dock   who and what turns up there     warden, launch, limit   the escape
//   rewinds, echo   what rewinding costs         danger   everything not yet built
//   mhp, men, regen, stealth, armor, melee, gun   you
// kin is who remembers it, and whether kindly: see KIN.
const MOMENTS = {
  kestrel: [
    { t: 'The night roster', d: 'A duty screen, still logged in. By tomorrow, everyone on it is dead.', picks: [
      { kin: ['people', 2], n: 'Warn the night shift', up: 'Two engineers live to meet you by the gate, with gear to share.', down: 'They breathed and burned for an extra day. Kestrel falls half an orbit sooner.', e: { hub: { mons: ['crew', 'crew'] }, limit: -200 } },
      { n: 'Unlock the armory', up: 'A crate of charges and cells waits by the gate.', down: 'Security noticed. Two more orbs patrol the docking ring.', e: { hub: { items: [['nade', 2], ['stasis', 1], ['cells', 16]] }, dock: ['sentry', 'sentry'] } }] },
    { t: 'The Warden’s update', d: 'Tomorrow’s orders for the Warden, waiting to be sent.', picks: [
      { kin: ['makers', -2], n: 'Cripple the Warden', up: 'It wakes with 40% less armor and health.', down: 'The fault spreads to the clamps. The launch takes 6 turns longer.', e: { warden: .6, launch: 6 } },
      { kin: ['makers', 2], n: 'Stand down the peacekeepers', up: 'None of them drop in during the launch.', down: 'The Warden takes on their work, and 25% more health.', e: { calm: 1, warden: 1.25 } }] }],
  ochre: [
    { t: 'A dry well', d: 'The settlement’s only well, down to mud.', picks: [
      { kin: ['people', 2], n: 'Share your water', up: 'The colony’s medicine survives to reach you: 7 more health.', down: 'Your suit runs lean from here on: 2 less energy.', e: { mhp: 7, men: -2 } },
      { n: 'Point them to the wyrm’s nest', up: 'They mine it for better clamps. The launch takes 5 turns less.', down: 'What they woke spread between the moons. Creatures you have yet to meet are tougher.', e: { launch: -5, danger: .35 } }] },
    { t: 'The raid', d: 'Tonight the raiders come for the colony. Nobody there knows yet.', picks: [
      { kin: ['people', 2], n: 'Warn the colony', up: 'Their descendants post a medic beside the gate.', down: 'The raiders moved on and had children too. Two of them hold the docking ring.', e: { hub: { mons: ['medic'] }, dock: ['raider', 'raider'] } },
      { kin: ['people', -2], n: 'Warn the raiders', up: 'They pay their debts. A crate of weapons waits by the gate.', down: 'The colony fell, and its medicine with it: 6 less health.', e: { hub: { items: [['gear', 3], ['nade', 2], ['cells', 12]] }, mhp: -6 } }] }],
  pale: [
    { t: 'Thin ice', d: 'A herd is walking onto ice that will not hold it.', picks: [
      { kin: ['herd', 2], n: 'Lead the herd away', up: 'One of their line will stand with you in the docking ring.', down: 'Where the herd lives, so do the wolves. Two of them wait there as well.', e: { pal: ['yak'], dock: ['wolf', 'wolf'] } },
      { kin: ['herd', -2], n: 'Keep quiet and let it break', up: 'You learn how silence works here: 30% more stealth.', down: 'The cold of it stays with you. You heal 15% slower.', e: { stealth: 1.3, regen: .85 } }] },
    { t: 'A deep crevasse', d: 'Nobody will look down here for four hundred years.', picks: [
      { n: 'Bury a supply cache', up: 'Stims, charges and cells wait by the gate, four centuries old.', down: 'Something froze beside it, and thawed on Kestrel.', e: { hub: { items: [['stim', 2], ['stasis', 1], ['nade', 1], ['cells', 12]], mons: ['icebeast'] } } },
      { n: 'Bury a running clock', up: 'It gathers four centuries of charge: one more rewind.', down: 'Something had to lose the time. Kestrel falls half an orbit sooner.', e: { rewinds: 1, limit: -200 } }] }],
  tomb: [
    { t: 'A cracked seal', d: 'Something behind the stone is breathing through the gap.', picks: [
      { kin: ['makers', 2], n: 'Seal it again', up: 'Less gets out. Two fewer enemies hold the docking ring.', down: 'It takes something from you to close it: 3 less health.', e: { fewer: 2, mhp: -3 } },
      { kin: ['makers', -2], n: 'Take what is inside', up: 'One piece of fine gear and a stim wait by the gate.', down: 'So does the legionary who came to collect.', e: { hub: { items: [['gear', 3], ['stim', 1]], mons: ['skel'] } } }] },
    { t: 'The wall of names', d: 'Every name here is one the dead are still listening for.', picks: [
      { kin: ['people', 2], n: 'Speak the names', up: 'The dead rest. Echoes of you will no longer hunt you.', down: 'Two of them followed your voice to the docking ring.', e: { echo: 0, dock: ['wraith', 'wraith'] } },
      { kin: ['people', -2], n: 'Carve your own name', up: 'You are expected, so you may return: one more rewind.', down: 'Echoes of you now hunt in pairs.', e: { rewinds: 1, echo: 2 } }] }],
  verdant: [
    { t: 'A strange seed', d: 'Nothing like it survives to your day. It could.', picks: [
      { kin: ['herd', 2], n: 'Plant it by the water', up: 'Its line ends up in Kestrel’s air. You heal 25% faster.', down: 'Its roots end up in the engines. Kestrel falls half an orbit sooner.', e: { regen: 1.25, limit: -200 } },
      { kin: ['herd', -2], n: 'Burn it', up: 'Kestrel stays bare. Two fewer enemies find cover in the docking ring.', down: 'Its medicine is never found. You heal 15% slower.', e: { fewer: 2, regen: .85 } }] },
    { t: 'The last hatchling', d: 'One of its nest is alive, and hungry.', picks: [
      { kin: ['herd', 2], n: 'Feed the hatchling', up: 'Something very old will wait in the docking ring, on your side.', down: 'Its forest came along. So did two leap spiders.', e: { pal: ['guardian'], dock: ['spider', 'spider'] } },
      { kin: ['herd', -2], n: 'Take its food', up: 'The strongest thing on this shelf is now you: 3 more melee damage.', down: 'You never quite shake the fever: 2 less energy.', e: { melee: 3, men: -2 } }] }],
  cinder: [
    { t: 'A flaw in the rock', d: 'The ore for Kestrel’s hull will come from this seam.', picks: [
      { kin: ['makers', -2], n: 'Fuse it shut', up: 'Every plate cast from it is stronger, your suit’s too: 2 more armor.', down: 'And heavier, and louder: 15% less stealth.', e: { armor: 2, stealth: .85 } },
      { kin: ['makers', 2], n: 'Split it wider', up: 'Richer ore makes better guns: 3 more gun damage.', down: 'It feeds the wildlife as well. Creatures you have yet to meet are tougher.', e: { gun: 3, danger: .35 } }] },
    { t: 'The great vent', d: 'This one plume decides how hard the moon will pull.', picks: [
      { n: 'Cool the vent', up: 'The moon pulls less. Kestrel gains one more orbit.', down: 'It never warms again, and neither do you. You heal 10% slower.', e: { limit: 400, regen: .9 } },
      { n: 'Stoke the vent', up: 'A strong field throws you clear. The launch takes 6 turns less.', down: 'It pulls on Kestrel too, which falls half an orbit sooner.', e: { launch: -6, limit: -200 } }] }],
}

const STATION = {
  d1: { n: 'Kestrel, Deck 1', sub: 'Crew quarters', look: 'station', spawn: { h: [['rat', 4], ['clone', 2], ['ooze', 2]], n: [['drone', 1]], f: [['crew', 1]] } },
  d2: { n: 'Kestrel, Deck 2', sub: 'Machine deck', look: 'station', spawn: { h: [['rat', 2], ['clone', 3], ['sentry', 2], ['ooze', 2]], n: [['drone', 1]], f: [['crew', 1], ['medic', 1]] } },
  hub: { n: 'Kestrel, Deck 3', sub: 'The Chronogate', look: 'station', spawn: { h: [['clone', 1], ['sentry', 1]], n: [['drone', 1]], f: [['crew', 1]] } },
  dock: { n: 'Kestrel, Docking Ring', sub: 'The only way off', look: 'station', spawn: { h: [['keeper', 3], ['sentry', 3], ['loader', 2]], n: [['dockhand', 1]], f: [['crew', 1]] } },
}

// Hand-built decks. The fixed timeline plays them as drawn. Every other run lays its own
// decks (engine.js deck()), and takes from these only how many of each thing a deck holds.
// # wall  = window  . floor  + door  C crate  ~ coolant  T planter
// < arrival  > lift  G gate  H docking hatch  S shuttle  N causal node  P part
// m hostile  n neutral  f friendly  i item  c cache spot  a ally spot  W Warden
const MAPS = {
  d1: `
             =======================
     #########.....i.....#.........########
  ####.......+...........+....m....#.....i####
  #..i#..C...#.....m.....#.........+.........#
  #...+......#.....C.....###+#######...CC....#####
  #####+######...........#....#....#.........+...=
  =...........#####+######.n..#.i..####+######...=
  =..<........+...............+....#.......m.#...=
  =...........#####+######....#....#.........+...=
  #####+#######..........#....######....C....#..i=
  #......#....+..C....m..+.........+.........#####
  #..CC..#.f..#..........#....m....#####+#####
  #..CC..#....#..........#.........#.........#
  #......###+####+########+######..#..i...m..#
  ##.m...#.......#....#.........#+##.........##
   ##....+...i...+....+...~~~...+............>=
    ######.......#.m..#..~~~~~..#....N.......##
         #########....#...~~~.i.#..........###
                 ##############==============`,
  d2: `
      =========            =============
   ####.......########  ####...........####
   #......C........+.####..m...CC...CC....#
   #.<.............#....+..................#
   #......C........#....#......CC...CC..i..#
   ####+############.i..#..................#
   =......#...~~~..###+#####+###########+###
   =..i...#..~~~~~...#...........#........#
   =......+...~~~....+.....n.....+...m....#
   =..m...#..........#...........#........#
   ####+######+#######..CCC..CCC.####+#####
   #.......#.......m.#...........#.......#
   #..C.C..#.........+...........#.f..i..#
   #.......+....C....#..CCC..CCC.#.......#
   #..C.C..#.........#...........####+####
   #...m...#####+#####.....m.....+.......####
   #.......#.........###+#########..........=
   ####+#### ..i...m......#.....#..N......>.=
   =......####...........+..i...+...........=
   =..i...+..............#......#........####
   ==================================#####`,
  hub: `
            ===================
        #####.................#####
     ####.......................  ####
     #.......#####+#####+#####.......#
   ###...m...#...............#...n...###
   #.........#..C.........C..#.........#
   #...i.....+.......G.......+.....i...#
   #.........#..C.........C..#.........#
   ###.......#......c.a......#...f...###
     #.......#####+#####+#####.......#
     ####..........................####
        ####....................####
     =======###+####....####+###=======
     =.............#....#.............=
     =..<..........+....+......m......=
     =.............#....#.............=
     =======########....########=======
                   #....#
                   #.HH.#
                   ######`,
  dock: `
                 ===============
          ########.............########
     ######.....i..............C..CC..######
   ###......CC......#######.......CC.......###
  ##..m.....CC......#.....#......m...........##
  #........................+..................#
  #...........####+####...#........####+####..#
  #..<........#..i....#...#........#....i..#..#
  #.....a.....#.......+...#...n....+...m...#..#
  #...........#...m...#...#........#.......#..#
  #...........#########...#........#########..#
  ##......................#...................#
   ##....CC......####+#####+######.......CC..##
    ###..CC......#...............#.......CC.##
      ##.....m...#.....W.........#...m.....##
       ####......+...............+......####
          ####...#......SS.......#...####
             #####...............#####
                 =================`,
}

// Small hand-built rooms stamped into generated levels.
const VAULTS = {
  part: [`
###+###
#.....#
#.....#
+..P..+
#.....#
#.....#
###+###`, `
  ##+##
 ##...##
##.....##
+...P...+
##.....##
 ##...##
  ##+##`, `
#########
#...#...#
#.#...#.#
+...P...+
#.#...#.#
#...#...#
#########`],
  node: [`
#####
#.N.#
#...+
#####`, `
#+###
#...#
#.N.#
#####`],
  camp: [`
.......
.T.f.T.
...i...
.T...T.
.......`, `
####+##
#i....#
#..f..#
#....i#
#######`],
  den: [`
###.###
#m...m#
#..i..#
#i...i#
#######`],
}

// How each place is drawn. [path, count] means path0 .. path(count-1).
const LOOKS = {
  station: { wall: ['dngn/wall/vaults-metal', 9], floor: ['dngn/floor/mesh', 4], block: ['dngn/vaults/enigmatic_dynamo', 'dngn/vaults/icy_conduit_0', 'dngn/vaults/alchemical_conduit_0'], tree: ['dngn/vaults/flower_pot_1'], door: 'clear', tint: '#0a1420', light: [150, 190, 255] },
  clean: { wall: ['dngn/wall/metal_wall_white', 3], floor: ['dngn/floor/metal_silver', 4], block: ['dngn/vaults/enigmatic_dynamo', 'dngn/vaults/storm_conduit_0'], tree: ['dngn/vaults/flower_pot_1'], door: 'clear', tint: '#0c1626', light: [215, 230, 255] },
  sand: { wall: ['dngn/wall/sandstone_wall', 10], floor: ['dngn/floor/sand', 8, 1], tree: ['dngn/trees/tree_dead1', 'dngn/trees/tree_dead2', 'dngn/trees/tree_dead3'], door: '', tint: '#2a1c0c', light: [255, 226, 170] },
  mine: { wall: ['dngn/wall/lab-rock', 4], floor: ['dngn/floor/pebble_brown', 9], tree: ['dngn/statues/crumbled_column_1', 'dngn/statues/crumbled_column_3'], door: '', tint: '#1c100a', light: [255, 200, 140] },
  ice: { wall: ['dngn/wall/rime_wall', 2], floor: ['dngn/floor/ice', 4], tree: ['dngn/trees/tree_petrified1', 'dngn/trees/tree_petrified2', 'dngn/trees/tree_petrified3'], door: 'clear', water: 'dngn/water/shoals_deep_water', tint: '#0c1c30', light: [190, 225, 255] },
  tomb: { wall: ['dngn/wall/catacombs', 16], floor: ['dngn/floor/tomb', 4], tree: ['dngn/statues/statue_ancient_hero', 'dngn/statues/crumbled_column_1', 'dngn/vaults/necropolis_gravestone_0'], door: '', tint: '#12100a', light: [235, 215, 150] },
  jungle: { wall: ['dngn/wall/lair', 8], floor: ['dngn/floor/grass/grass-dark', 6], tree: ['dngn/trees/mangrove1', 'dngn/trees/mangrove2', 'dngn/trees/mangrove3'], door: '', water: 'dngn/water/shoals_shallow_water', tint: '#08160a', light: [205, 255, 190] },
  lava: { wall: ['dngn/wall/volcanic_wall', 7], floor: ['dngn/floor/volcanic_floor', 7], tree: ['dngn/trees/tree_demonic1', 'dngn/trees/tree_demonic5'], door: '', tint: '#1c0604', light: [255, 185, 150] },
}
// Everything else the screen draws from the atlas.
const ART = {
  back: 'dngn/gateways/metal_stairs_up', next: 'dngn/gateways/metal_stairs_down', start: 'dngn/gateways/sealed_stairs_up',
  portal: 'dngn/gateways/starry_portal', rift: 'dngn/gateways/portal', hatchOpen: 'dngn/gateways/enter_vaults_open', hatchShut: 'dngn/gateways/enter_vaults_closed',
  gate: 'dngn/gateways/enter_zot_open', node: 'dngn/altars/cheibriados', dais: 'dngn/vaults/orb_dais', glass: 'dngn/wall/transparent_wall',
  lava: ['dngn/floor/lava_sea000', 10], water: ['dngn/water/shoals_deep_water', 12], pool: ['dngn/water/shoals_shallow_water', 12],
  doors: { '': ['dngn/doors/closed_door', 'dngn/doors/open_door'], clear: ['dngn/doors/closed_clear_door', 'dngn/doors/open_clear_door'] },
  legs: ['player/legs/pants_black', 'player/legs/pants_brown', 'player/legs/pants_darkgreen', 'player/legs/leg_armour03'], boots: 'player/boots/middle_gray',
  term: 'own/terminal', termOff: 'own/terminal_off', vault: 'own/vault', leak: 'own/leak', seep: 'own/seep', tank: { fuel: 'own/tank_fuel', co2: 'own/tank_co2', o2: 'own/tank_o2', open: 'own/tank_open' },
  air: { fuel: 'effect/cloud_yellow_smoke', co2: 'effect/cloud_grey_smoke', o2: 'effect/cloud_blue_smoke', thin: 'effect/cloud_magic_trail2' }, fire: ['effect/cloud_fire', 3],
  cloak: 'effect/cloud_magic_trail0', mines: 'dngn/vaults/assortment_of_trash0', shop: 'own/kiosk',
}

// The machinery that stands about on Kestrel. Which one a tile holds follows from its
// picture, and each kind shares one line on a deck, so it can be drawn on once there.
const RIGS = {
  'dngn/vaults/enigmatic_dynamo': { k: 'power', n: 'Power dynamo', d: 'Recharges your energy and gives you 4 power cells.', off: 'Drained. It has nothing left to give on this deck.' },
  'dngn/vaults/icy_conduit_0': { k: 'cold', n: 'Coolant line', d: 'Bursts, and freezes every hostile you can see within 6 tiles for 4 turns.', off: 'Empty. The coolant on this deck is gone.' },
  'dngn/vaults/alchemical_conduit_0': { k: 'life', n: 'Life support', d: 'Floods the air around you with oxygen. You heal and recharge in it, and it clears CO2.', off: 'Silent. The air on this deck is all you will get.' },
  'dngn/vaults/storm_conduit_0': { k: 'arc', n: 'Storm conduit', d: 'Discharges into every hostile you can see within 4 tiles.', off: 'Dark. It has already discharged.' },
}

const NAMES = ['Lagrange', 'Halley', 'Tycho', 'Vostok', 'Perigee', 'Soyuz', 'Umbra', 'Kepler', 'Zenith', 'Cassini']

globalThis.TO_DATA = { TUNE, MINDS, MON, GEAR, ITEM, CLASSES, PERKS, ERAS, AGES, KIN, MOMENTS, GASES, HACKS, MUTATIONS, CONDITIONS, FITTINGS, STATION, MAPS, VAULTS, RIGS, NAMES, LOOKS, ART, SHOP, UPGRADES }
})()
