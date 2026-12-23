#!/usr/bin/env python3
"""Pack the Dungeon Crawl Stone Soup tiles that /tenth-orbit/ uses into one atlas.

Needs node, Pillow and two checkouts:
  git clone --depth 1 https://github.com/crawl/crawl
  git clone --depth 1 https://github.com/crawl/tiles
Run:  python3 scripts/build_tenth_orbit_tiles.py <crawl checkout> <tiles checkout>

The tiles are CC0 apart from the ones named in TILES_UNDER_UNKNOWN_LICENSE.md.
This stops with an error if the game asks for one of those. Names under own/
are original sprites from tenth_orbit_art.py.
"""
import json
import os
import re
import subprocess
import sys

from PIL import Image

from tenth_orbit_art import sprites

GAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'frontend', 'public', 'tenth-orbit')
SRC = os.path.join(sys.argv[1], 'crawl-ref', 'source', 'rltiles')
LIST = """
import(process.argv[1]).then(() => {
  const D = globalThis.TO_DATA, out = new Set()
  const add = v => { if (typeof v === 'string' && /^(mon|item|dngn|player|effect|own)\\//.test(v)) out.add(v) }
  const run = v => { if (/\\//.test(v[0])) for (let i = 0; i < v[1]; i++) out.add(v[0] + (i + (v[2] || 0))) }
  const walk = v => {
    if (Array.isArray(v)) { if (typeof v[1] === 'number') return run(v); return v.forEach(walk) }
    if (v && typeof v === 'object') return Object.values(v).forEach(walk)
    add(v)
  }
  for (const l of Object.values(D.LOOKS)) { const { water: w, ...r } = l; walk(r) }
  for (const k of ['MON', 'GEAR', 'ITEM', 'CLASSES', 'ERAS', 'ART']) walk(D[k])
  console.log(JSON.stringify([...out].sort()))
})
"""


def main():
    names = json.loads(subprocess.check_output(['node', '-e', LIST, os.path.abspath(os.path.join(GAME, 'data.js'))]))
    text = open(os.path.join(sys.argv[2], 'TILES_UNDER_UNKNOWN_LICENSE.md'), encoding='utf-8').read()
    unknown = set(re.findall(r'([\w.+-]+\.png)', text))
    bad = [n for n in names if n.split('/')[-1] + '.png' in unknown]
    if bad:
        sys.exit('unclear license: ' + ', '.join(bad))
    cols = 24
    sheet = Image.new('RGBA', (cols * 32, -(-len(names) // cols) * 32))
    index, own = {}, sprites()
    missing = [n for n in names if n.startswith('own/') and n not in own]
    if missing:
        sys.exit('not drawn yet: ' + ', '.join(missing))
    for i, n in enumerate(names):
        im = own[n] if n in own else Image.open(os.path.join(SRC, n + '.png')).convert('RGBA')
        cell = Image.new('RGBA', (32, 32))
        cell.paste(im, ((32 - im.width) // 2, 32 - im.height))
        sheet.paste(cell, (i % cols * 32, i // cols * 32))
        index[n] = i
        if im.width > 32 or im.height > 32:
            print('cropped', n, im.size)
    sheet.save(os.path.join(GAME, 'atlas.png'), optimize=True)
    with open(os.path.join(GAME, 'atlas.js'), 'w', encoding='utf-8') as f:
        f.write('// Made by scripts/build_tenth_orbit_tiles.py. Tile name to cell number, %d to a row.\n' % cols)
        f.write('globalThis.TO_ATLAS = { cols: %d, index: %s }\n' % (cols, json.dumps(index, indent=0).replace('\n', '')))
    print(len(names), 'tiles', sheet.size, os.path.getsize(os.path.join(GAME, 'atlas.png')), 'bytes')


main()
