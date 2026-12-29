# Wall Murals' test scenes

Wall Murals ships a guided test as the Wall Murals Test Scenes compendium, with a panel that walks a GM through it. **Open test library** in the module's settings lists it. A release holds `index.js`, `panel/` and the compendium; the rest of this folder builds them.

- `scenes/`: the guided test in `test/scenes/murals-check-macro.js`, as compendium source. Generated: change the macro instead.
- `panel/`: a copy of the checks panel from foundry-test. Generated too.
- `index.js`: starts the panel. The other modules ship the panel too, and the newest copy in the world runs for all of them.
- `build-scenes.mjs` and `blank-documents.json`: write `scenes/` without Foundry.

The pictures are in `assets/checks/`, drawn by `tools/make-check-pictures.py`. foundry-test's `guided-test` skill has the whole setup, in `references/shipping.md`.

## Compendium in a copy of the repo

Close Foundry and run `npm run checks`. That compiles `packs/check-scenes`, which git ignores. `tools/release.mjs` compiles its own for a release.

## Rebuild

After a change to the macro, run one of these:

- `npm run checks -- --scenes` builds the scenes in a test Foundry of its own, so stop the shared one first (`npx foundry-test stop`). Prefer it: Foundry checks every document.
- `node checks/build-scenes.mjs` needs no Foundry. The scenes were first written this way.

A world that has imported the test keeps its old scenes: delete their folder there to import the new ones.
