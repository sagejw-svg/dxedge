# Bulkhead

A first-person roguelike written in Blood (https://github.com/anomalyco/blood) and
served at /bulkhead/. Blood is pre-alpha and breaks between releases, so the
version is pinned to 0.0.19 and the built `bulkhead.wasm` is committed. The deploy
does not build it.

## Build

1. Install Blood 0.0.19: download `tools/install/install.sh` from the Blood
   repository, read it, then run `sh install.sh --version 0.0.19`.
2. Install Clang 19 and its linker. Clang 18 cannot read Blood's WebAssembly
   output. On Ubuntu 24.04: `apt-get install clang-19 lld-19`.
3. From this folder:

       export PATH="$HOME/.blood/bin:$PATH" BLOOD_CC=clang-19 BLOOD_WASM_LD=wasm-ld-19
       blood test
       blood build bulkhead --target wasm32-unknown-unknown --emit cdylib \
         -o ../frontend/public/bulkhead/bulkhead.wasm

4. `cd ../frontend && node --test test/bulkhead.test.mjs` checks the built file.

## Files

- `rules.blood`: the rules. Free movement, 30 ticks a second, creatures and moods.
- `levels.blood`: builds each deck from the world's number.
- `tex.blood`: makes the wall textures and photographs 3D shapes into sprites.
- `draw.blood`: the first-person view and its lighting.
- `web.blood`: the five functions the page calls.
- `rules_tests.blood`: tests, run by `blood test`.
- `tools/shot.mjs`: renders frames from the wasm in Node, for checking the look.

Blood has no global variables, so the page owns the memory and passes the game
state, textures, light map and screen buffer into every call.

## The view

`frontend/public/bulkhead/view.js` draws the view on the graphics card (WebGL 2). It reads
the game state, the light map (`bh_light`) and the pictures (`bh_textures`) that the Blood
code builds, and adds nothing to the rules. Where WebGL 2 is missing, the page falls back
to the software view in `draw.blood` (`bh_draw`).
