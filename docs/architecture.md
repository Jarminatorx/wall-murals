# Wall Murals architecture

## Resume here

Recorded 2026-12-24 (module 0.77.0). The tests run on Vitest in unit, render and e2e tiers. Steps 0 to 2c are done: the guardrails, the height repair, the removal of dead features and comment history, the confirmed faults, and the light work on both sides. `scripts/host/` holds the first files in the new layers: every height comes from Wall Profile through `heights.js`, and every light and the quality level come from Penumbra through `penumbra.js`. `docs/tuned-numbers.md` holds the reason for each number set by eye. Step 4 is done too: `scripts/core/` holds the maths, one folder for each subject, and `flag-schema.js` gives each saved flag its kind, default and limits. Step 5 is done as well: `scripts/host/` holds every call to libWrapper and Slow Doors, every flag path and setting, and the shared canvas, ticker, edge and render-texture code. `core/report.js` logs each kind of failure once, and `diagnose` lists them. Step 6 is done: a mural follows its door as it moves, and Wall Profile learns which murals a viewer leans over. Step 7 is done: `scripts/murals/` holds the list of murals, their pictures, doors, heights and viewers, and every feature reads them there. Step 8 is done: `scripts/features/` holds the light masks, flat sight, the eye shadow, the view through glass, motions and the wall's top, and none imports another. Step 3 is done, after step 8: one sight build is left, and it draws from a point. Step 9 is done: `scripts/ui/` holds the wall window's Mural section, the preview window and the card, and the list of recorded breaches is empty. The readers of older saved murals are gone too, because 2.0.0 is a clean break. Step 10 is done: `scripts/murals.js` is the composition root, an ordered list of features. `host/hook-table.js` registers each hook once and calls the features in that order. The debug tools are under `api.debug`, and no file exports `_test`. Step 11 is done: the module id is `wall-murals`, the title is Wall Murals, and Slow Doors and Wall Profile read the new id. The next step is 12, the release.

- **Branch:** `main`, on the fork `rune-goblin/wall-murals`. `tests-vitest` was merged into it. Pull request 1 on `Jarminatorx/wall-murals` carries it.
- **Setup:** run `npm install` after a pull. The panel kit comes from npm (`node_modules/panel-kit`), and Foundry loads it from there.
- **Penumbra:** Murals needs `readLight`, `provideShade` and `qualityLevel`, which are on `main` of `rune-goblin/penumbra` and in no release. `module.json` asks for 2.0.0 or later, as Mark decided on 2026-12-24. Penumbra 2.0.0 to 2.6.0 meet that minimum and lack these three, so Murals fails on them.
- **Tests:** `npm test` runs 487 tests in about 5 seconds, with none skipped, and e2e runs 101. The soft-shadow comparison needs Penumbra's code at `../penumbra` or `PENUMBRA_PATH`, and fails without it. `npm run test:e2e` takes about a minute and a half, and a little over a minute on a Foundry that `npx foundry-test start` keeps up. It uses port 30005 and joins any Foundry already there, another module's included. While another session runs its tests, use `TEST_FOUNDRY_PORT=30205 npm run test:e2e`.
- **Guardrails:** `tools/dependency-rules.mjs` checks the rules in Part 3, and `test/unit/dependency-breaches.json` lists the recorded breaches, none since step 9. `test/e2e/` proves everything that touches Foundry, on a real Foundry: lights drawn by Penumbra, sight, fog, hidden tokens and door icons, doors at rest and in motion, levels, heights, motions, the view through glass, picture memory, the wall window, the card and the preview window.
- **Reference pictures:** `npm test` writes four to `test/out/`, which git ignores: `look.png`, `stone-wall.png`, `glass-lab-eye.png` and `mural-test.png`. The `baseline-*` folders there, on Mark's Mac only, hold earlier sets to compare.
- **CI:** none until the code is in shape. The shaders kill GitHub's Linux runner, even with one browser open. A Mac runner was set up in `4afa630` and cancelled before it ran a test. The release pipeline runs the unit tests alone, so run `npm test` and `npm run test:e2e` on a Mac before each release.
- **No stand-in for Foundry:** a test that needs documents, hooks, sheets or the canvas runs in `test/e2e/`. `test/unit/` holds pure maths, the flag schema, the hook table and the release zip. `test/render/` draws the shaders on the PIXI that Foundry uses and compares them with the CPU's maths. The old stand-in passed one point where Foundry 14 passes a list, and so hid that door icons behind a mural always showed.
- **`foundry-test`:** `package.json` pins a tag. The other modules leave the tag off and let the lock file hold the commit.
- **Open decisions:** work goes on by each recommendation, and Jar confirms afterwards.

Part 1 describes the system as it stands. Part 2 lists the constraints. Part 3 sets the target design. Part 4 orders the work. Part 5 lists the audit's findings by their C2 names, with a status to update as each one lands. Part 6 compares Murals with Penumbra 2.4.1.

Decided 2026-12-24: Murals requires Penumbra. Penumbra requires Wall Profile and libWrapper, so Murals has all three. Murals stops patching Foundry's light shaders: it hands Penumbra a texture, and Penumbra, which patches them already, applies it. The Penumbra side is made on the `rune-goblin` fork and does not wait for Jar. The Glass setting ("bars are glass", "gaps are glass") is removed; git keeps it.

## Part 1: The system as it stands

A mural is a picture on a wall, treated as an object in 3D. A ray from a floor point to a light, or to a token's eye, crosses the picture at one pixel. That pixel's alpha blocks and its colour tints. The light half and the sight half share this maths.

| File | Lines | Contents |
|---|---|---|
| `core/` | 2,087 | The maths and the shaders' sources, with no Foundry or PIXI, the flag schema, and the failure report |
| `features/` | 2,154 | Light masks, flat sight, the eye shadow (1,282 lines in 16 files), the view through glass, motions, the wall's top from the image, the mural list kept in step with the scene, the API |
| `murals.js` | 36 | The composition root: the features in order, and what each needs from another |
| `ui/` | 1,184 | The wall window's Mural section, the preview window, the card, and the rows they share |
| `host/` | 444 | Settings, flags, canvas, edges, ticker, wraps, render textures and blend modes; Wall Profile, Penumbra and Slow Doors, one file each; drawing a picture to a canvas |
| `murals/` | 958 | The mural list, pictures and their copies, doors at rest and moving, heights, the look with its defaults, what lets light by, viewers, the mask painter, Quality's costs |

**A light's path.** `murals/list.js` builds the list from walls and door pieces. `updateMask` finds the murals a light reaches and paints a mask, a texture of what gets past in each colour. Penumbra multiplies the light by that mask. `flush` redraws changed masks, about 4 ms a frame.

**A viewer's path.** `features/flat-sight.js` replaces the wall's sight edge with short edges read from the picture at eye level. While the eye shadow runs, it covers the wall in 3D and those edges go. It draws into Foundry's vision mask, tints the view with an overlay and a paint sprite, and takes part in the fog commit. Until the picture has loaded, the wall's edge stops sight, whatever its own Sight. Slow Doors owns a door's edges, so for a door that lets sight by, `fog.js` holds the commit until the picture has loaded or failed.

**External surface.** Other modules use these names, and macros may use the rest of the API: `refresh`, `shadowMaskFor`, `motion`, `sightOf`, `eyeLevel` and `quality`. `api.debug` holds `diagnose`, `eyeDebug`, `probeDoor`, `saveEyeMask` and `timeEyeShadow`. Each feature lists its own names, and `features/api.js` gathers them.

| Reader | Names |
|---|---|
| Slow Doors | `tintsLight`, `coversDoorSight`, `drawsDoorSight`; the hooks `glassChanged` and `doorSightChanged` |
| Wall Profile | `coversDoorSight`, `castsEyeShadow` |
| Penumbra | None. Murals hands it a mask through `provideShade` |

## Part 2: Constraints

1. **One call site for each heavy shader function.** GLSL inlines every call, and sixteen copies of the ray march once made a scene take minutes to open. A geometry test guards this.
2. **The JavaScript and shader maths agree.** A change to one needs the same change in the other. `test/render/masks.test.js` compares them.
3. **The tuned numbers stay.** Blurs, cut-offs and fades were set by eye in Foundry. `docs/tuned-numbers.md` records why.
4. **Murals requires Penumbra and works without Slow Doors.** Any Penumbra effect may be switched off in a world, Soft Shadows included.
5. **Sight never depends on Quality.** Quality changes how a picture looks and never what a token sees.
6. **Murals never reveals more than Foundry's own sight.** With the module off, the wall blocks sight as Foundry has it.
7. **The release ships `node_modules/panel-kit`.** The module imports the panel kit from there.
8. **2.0.0 is a clean break.** Mark decided on 2026-12-24 that Murals starts fresh at 2.0.0, as Slow Doors and Penumbra did. Murals reads its current flags alone, and nothing migrates.
9. **The names in the external surface keep working** until their readers change.

## Part 3: Target design

### Central idea

Light and sight are two consumers of one thing: the list of murals as they stand now. The list, the images and the doors have a layer of their own, `murals/`, below both halves.

### Layers

```
murals.js            composition root: the features and their order
    │
   ui/               the wall window, the preview
    │
features/            light masks, flat sight, eye shadow, glass view, motion, API
    │
 murals/             the mural list, images, doors, viewers, effective look
    │
 host/               Foundry, PIXI and other modules
    │
 core/               pure maths, GLSL sources, the flag schema
```

A file imports from its own layer or a lower one. Features never import each other.

| Layer | Contents | Globals permitted |
|---|---|---|
| `core/` | `look/`, `image-copies/`, `shadow/`, `sight/`, `shader/` (the shader sources), `door-leaves`, `pattern`, `sway`, `flag-schema`, `ids`, `segment` | none |
| `host/` | `settings`, `flags`, `canvas`, `edges`, `ticker`, `wrap`, `gpu`, `blend-modes`, `hook-table`, `picture` (drawing to a 2D canvas), and one file for each other module: `penumbra` (lights, quality, the mural's shade), `heights` (Wall Profile), `slow-doors` | `game`, `canvas`, `CONFIG`, `CONST`, `foundry`, `Hooks`, `PIXI`; `document` in `picture` |
| `murals/` | `list`, `images/` (`copies`, `textures`), `doors/` (`pieces`, `moving`, `announce`), `heights`, `sight-line`, `effective-look`, `see-through`, `motion`, `viewers`, `painter/` (`index`, `uniforms`, `warm-up`), `quality` | as `host/` |
| `features/` | `light-masks/`, `flat-sight`, `eye-shadow/` (`plan`, `paint`, `attach`, `fog`, `hiding`, `doors` and their helpers), `glass-view/`, `motion`, `wall-top`, `mural-list` (the scene's hooks on the list), `api` (the API and `diagnose`, gathered from the features) | as `host/` |
| `ui/` | `wall-section/` (schema, values, markup, layout, relevance, status, turning on, the top's lock, live preview), `preview-window/`, `card/`, `rows`, `text`, `styles`, `panel` (the kit's instance) | as `host/`, plus `document` and the panel kit |

### Rules for single homes

| Rule | Home |
|---|---|
| A flag's kind, default and limits | `core/flag-schema` |
| Whether a wall has a mural | `murals/list` |
| A wall's look with its defaults, a door's solid Fill included | `murals/effective-look` |
| A wall's bottom and top; a token's height and eye level; a level's floor | Wall Profile, read through `host/heights` |
| Whose eyes, and where they are | `murals/viewers` |
| Loading a picture, its copies at each size, and freeing them | `murals/images/copies` |
| How high a mural stands on a wall with no top, or with its height from the picture | `murals/heights` |
| Whether a mural lets light by | `murals/see-through` |
| Making or resizing a render texture | `host/gpu` |
| What a light is: position, height, floor, direction, bulb | Penumbra, read through `host/penumbra` |
| The quality level | Penumbra, read through `host/penumbra` |

### Other modules

Each outside call has one file in `host/`.

- **Penumbra and Wall Profile** are required. Their files call the API directly, with no fallback for an absent module. `module.json` names the lowest versions that work.
- **Slow Doors** is optional. Its file reads the module at each call and answers for "module absent". If Slow Doors is active and lacks an expected function, the console says so once.

### Mural list

`rebuild()` builds the list and starts image loads. `current()` returns it and has no side effect. A change marks the list stale, and `refresh()`, the frame's first step, rebuilds it before Foundry's sweeps and every feature read it. A door that moves later in the frame rebuilds it at once.

### Dependency rules

`tools/dependency-rules.mjs` checks these, as in Slow Doors, and a unit test fails when a file gains a breach.

1. A file imports only from its own layer or a lower one.
2. `core/` references no host global.
3. Features never import each other.
4. Another module's id appears only in its file under `host/`.
5. `libWrapper` appears only in `host/wrap.js`.
6. Raw flag paths appear only in `host/flags.js`.
7. The panel kit's `components/` are imported only under `ui/`, and its `foundry/` only under `host/`. Its `lib/` is pure, and any layer may import it.
8. No import cycles.
9. Only `host/hook-table.js` listens to a hook.

## Part 4: Sequence

Every step keeps `npm test` passing and the pictures in `test/out/` identical to the reference pictures. A step that changes a picture on purpose says so in its commit. Steps that touch the canvas also run `npm run test:e2e`.

| Step | Work | Findings |
|---|---|---|
| 0 | Done 2026-12-24. Guardrails: the rule checker, and e2e tests for a door, fog and a hidden token | |
| 0b | Done 2026-12-24. Heights from Wall Profile: walls, tokens, floors, the sheet's fields and Wall Top from the image. `module.json` requires Penumbra | C1 |
| 1 | Done 2026-12-24. The Glass setting and the other dead switches are gone. `docs/tuned-numbers.md` holds the reasons behind tuned numbers, and version history has left the comments under `scripts/` | M6, conventions, nits |
| 2 | Done 2026-12-24. Confirmed faults fixed, one commit each, each with a test that fails first | M1, M2, M4, m1, m2, m8 |
| 2b | Done 2026-12-24. Penumbra's side, made on `rune-goblin/penumbra`: the list under "Penumbra's side" in Part 6 | |
| 2c | Done 2026-12-24. Lights and quality come from Penumbra. Murals hands Penumbra its mask and drops its light-shader patch, with an e2e test of both modules on | C1, C3 |
| 3 | Done 2026-12-24, after step 8. The old sight build is gone with its setting, its disc eye and its picture copies, and its tests run on the build that is left | M5 |
| 4 | Done 2026-12-24. `core/`: the maths split by subject, and the flag schema | m7 |
| 5 | Done 2026-12-24. `host/`: Foundry services, and one file for each other module. `hook-table` came in step 10 | M9, M10 |
| 6 | Done 2026-12-24. The integrations repaired, one commit each: moving doors, `castsEyeShadow`, and the names no module reads removed | C1, M6 |
| 7 | Done 2026-12-24. `murals/`: list, images, doors, viewers. A scene with many patterns, which froze Foundry, opens | C2, M9, M11 |
| 8 | Done 2026-12-24. `features/`: light masks, flat sight, the view through glass, and the eye shadow, a file for each part. The root passes one feature what it needs from another | C2, M8, M9 |
| 9 | Done 2026-12-24. `ui/`: the wall section in small functions, the import cycle gone, and panel kit 2.0.0 from npm | M7, m5 |
| 10 | Done 2026-12-24. The composition root, each hook registered once, `api.debug`, and `_test` gone | M11, m6 |
| 11 | Done 2026-12-24. The rename to `wall-murals`: a new module id, whose flags and settings start from their defaults. Slow Doors and Wall Profile read it | |
| 12 | Release 2.0.0. README, changelog and licence are done 2026-12-24. The release pipeline is done too: `.github/workflows/release.yml` runs the unit tests, builds the zip with `tools/release.mjs` and publishes. Left: releases of Penumbra, Slow Doors and Wall Profile, the minimum versions here, version 2.0.0 with its changelog section, and CI | |

CodeScene's online analysis of 2026-12-24 is the baseline for Code Health: 9.21 overall and 7.58 for hotspots. It names two hotspots, the mask painter (7.67) and the mask test page (6.14). Both are split into a folder each.

The steps run in the table's order, except step 3, which followed step 8.

Step 11 set these names. Penumbra owns the texel format `penumbra-mural-v1`, which keeps its name.

| Name | Before | Now |
|---|---|---|
| Module id: flags, settings, paths to images | `penumbra-wall-murals` | `wall-murals` |
| Hooks | `penumbraWallMurals.*` | `wallMurals.*` |
| Language keys | `PENUMBRA_MURALS` | `WALLMURALS` |
| Classes and keys of the panel kit | `pwm` | `wm` |

Slow Doors and Wall Profile read the new id alone, each under "Unreleased" in its changelog. Slow Doors dropped `legacyTintsLight`, which read the flags of murals before 0.10.0. The changelog of step 12 names the versions that work together, once those two have their numbers.

The old Glass setting ("Bars are glass", "Gaps are glass") stays removed, and Slow Doors' `glassParts` with it. Mark decided on 2026-12-24 to add Base in its place: a colour and a transparency for the clear parts of each mural's picture. A clear texel over a base acts as one painted in that colour, at an alpha of 1 less the transparency, in light, sight, Frost and `tintsLight`. A texel with a colour of its own keeps it. `baseModel` in `core/look/texel.js` holds the rule, and `uBase` carries it to the shader.

A Base with no picture is a mural too (`core/picture.js`): it draws a clear picture over the whole wall. Slow Doors' own bars work as a mask over the mural. `api.doorPieces` gives them as `bars`, and `murals/list.js` lists each as a solid entry beside the door's leaves, so light and the view from a token both stop at them. In Slow Doors' flat view a bar takes the wall's own sight and light, whether or not the mural lets light through.

### Behaviour after step 0b

For Jeremy's notes. Each follows from Wall Profile owning heights.

- A token's eye is Wall Profile's: 0.89 squares up for a medium token, or its own Token height. Its light sits at its eye.
- Default Wall Height sets the top of a mural whose wall has none. With it at 0, the Mural height setting still applies.
- A scene with Advanced Vision off treats a mural's wall as one with no top or bottom.
- The eye shadow uses Wall Profile's lean. The eye's size fades over Lean Range (20 ft), where Murals had a 15 ft fade of its own.
- Heights saved by Wall Height or Levels are not read.

### Behaviour after step 2

For Jeremy's notes.

- A closed door whose solid picture is smaller than the door, with Fill left at its default, blocks sight and light in Slow Doors as it does in the shadow. Set Fill below 95% to let them round the picture.

- With several tokens selected, the view through glass starts from the first that has sight.
- A pattern casts with the Image field empty. A wall saved that way, which cast nothing before, now casts.

### Behaviour after step 2c

For Jeremy's notes. Each follows from Penumbra describing and drawing the lights.

- A directional light casts a mural's shadow in parallel again, and a spotlight's mural stands on the floor the spotlight shines on. Both were read as plain lamps.
- Penumbra's Quality sets how fine mural shadows are. Murals' own Quality setting is gone.
- A directional light's size counts up to 20°, as it does for walls. Murals allowed 30°.
- A lamp on the floor keeps "Height of lights on the floor" (10 ft) for murals. Penumbra treats a plain wall as endless there. Drawn from the floor, every ray would cross the picture's lowest row, and a stained-glass window would lose its picture.

### Behaviour after step 6

For Jeremy's notes.

- Light and sight follow a door as it opens and closes, and the shadow stands where the door stands in every frame.
- A viewer beside a low mural that tokens can walk through leans over it, as over a low wall.
- A door saved with `@bars` has no picture, and its window says to pick one. Slow Doors stopped supplying that picture in 1.47.28.
- Macros lose `api.glassOf`, `api.castsDoorLight` and the hook `penumbraWallMurals.doorLightChanged`.

### Behaviour after step 7

For Jeremy's notes.

- A scene shows any number of patterned murals. With 14 of them and a viewer, Foundry froze as the scene opened, because Murals dropped patterns it was still showing and drew them again without end.
- In a door's wall window, the sight line counts the wall beside a smaller picture as solid, as the shadow does.

### Behaviour after steps 3 and 8

For Jeremy's notes.

- A door with a pattern and an empty Image field casts an eye shadow, as it casts light.
- The view through glass follows the Sight chosen in an open wall window before it is saved, as flat sight does.
- For a mural that turns to face its viewer, the test that hides tokens and door icons turns it to the point the shadow is drawn from. The two differed while the viewer leaned over a wall.
- A token or door icon is hidden by what a single point sees, as the shadow is drawn. A viewer close to a thin post saw a token round it before.
- The client setting "Sight shadow" is gone. Anyone who had chosen "current" now gets the default. A part of a mural hides when it lets less than 5 % by, where "current" hid below 15 %: a Fill Transparency of 0.1 shows the floor beyond at 10 %, and a token there shows too.
- Each picture takes less memory on the graphics card, because the two sets of copies for the old sight build are gone.
- Heavy Frost on a mural that turns to face its viewer hides the token beyond it. The test used the wall's own line before, and missed the turned picture.

### Behaviour after step 9

For Jeremy's notes.

- A greyed row can still be set, and the choice takes effect once the row applies. The rows that Source greys were locked before.
- The preview window greys and disables the same rows as the wall window, Fill on a tiled picture included.
- On a door, a pattern counts as a picture for Sight, as it does for the eye shadow. The row was greyed before.
- Drift on a pattern plays on the card. A pattern tiles itself, but the card read the Tile field.
- The preview window's note says that every change goes into the wall's window. It said that a change waits for a save, but Slow Doors ("liveWallConfig") or Wall Profile ("applyImmediately") saves each change at once by default.

### The wall window on panel kit 4

Panel kit 4's host places the Mural section after Foundry's own and its session holds every value: `schema.js` names the fields, `values.js` reads them, and the document's live source carries each edit to the canvas. The session saves a drag once it rests, keeps the edits on Update Wall and restores them on close.

- `murals/list.js` keeps unsaved values only for a session that is not live, which happens beside a Slow Doors from before the kit's host. `host/slow-doors.js` recognises that Slow Doors, and the section then stands down from saving.
- `host/heights.js` answers an older Wall Profile that this module saves the section's fields itself.
- Fit "Wall height from image" makes the active GM's client save the wall's top. The fields that cause it name the top in `follows`, so close restores both.
- The rows that cannot apply are hidden in the wall window and in the preview window. The seed waits for some randomness and stays greyed.

### Behaviour after step 10

For Jeremy's notes.

- The tools for finding faults moved: `api.diagnose`, `api.eyeDebug`, `api.probeDoor`, `api.saveEyeMask` and `api.timeEyeShadow` are now under `api.debug`. The old names are gone.
- `api.maskFor` is gone. `api.shadowMaskFor(source).texture` gives the same texture, while the light casts a mural.
- `diagnose` gives the motions' ticks under `motion`, beside whether they run.
- A feature that fails in a hook is reported once, and the features after it still run.

### Behaviour after the clean break

For Jeremy's notes.

- A mural made before 2.0.0 is set up again. Its old names are not read: `brightness`, `repeat`, `patternOn`, `heightFromImage`, `blend`, Sway's `period`, a Ripple with no size, and the `@bars` image.
- A mural without a saved Sight has it from the image, on the wall and in its window. The wall window always saves one, so this concerns murals that a macro makes.

### Behaviour after step 11

For Jeremy's notes.

- Foundry sees a new module. Install Wall Murals under its new id, turn it on in each world, and remove the old one.
- Murals, their motions and the module's settings start from their defaults.
- Slow Doors and Wall Profile must be updated with it. Their releases up to 2.0.4 and 2.0.1 do not see the new id.
- Macros use `game.modules.get("wall-murals").api`, and the hooks start with `wallMurals.`.

### Base

For Jeremy's notes.

- Each mural has Base and Base transparency, under Alpha. They fill the picture's clear parts, such as the gaps between bars, with tinted glass, paper or any other material. This is the "way to fill the gaps" planned when 0.46.0 dropped Glass.
- Base transparency starts at 1, which leaves the clear parts clear, so no mural changes. At 0 they are solid.
- Fill's Opacity is now Fill's Transparency, on the same scale: 1 is nothing there, 0 is solid. A door's Fill starts at 0.
- The colour grade, the alpha grade and Tint leave the base alone.
- A mural can be Base alone, with no picture. It covers the whole wall.
- Slow Doors' own bars stay solid under every mural. The mural shows between them: the base alone, or the picture and the base. A barred door with a see-through mural showed the picture alone before; set the door's Bars to 0 for that.
- A wall whose bars come from Murals alone, a picture or a pattern, works as before.
- The card in the wall window shows the mural without Slow Doors' bars.

### Open decisions

| Question | For | Recommendation |
|---|---|---|
| How high is a lamp that sits on the floor? Murals says 10 ft by a world setting; Penumbra treats the walls as endless | Jar | Keep the setting. From floor level a picture would cast its lowest row alone |

## Part 5: Findings

The audit of 2026-12-24 read all twelve files. "Confirmed" marks a fault shown by running the code. Line numbers are those of commit `ec19ada`.

### Critical

- **C1. Outdated integrations fail silently** — Error Hiding, missing Anti-Corruption Layer `[cross-cutting]`.
  - **Heights.** Done in step 0b. Murals read `flags["wall-height"]` and `enhanced-wall-height`. Wall Profile stores heights under `flags["wall-profile"]` and conflicts with Wall Height. So a mural ignored the wall's own top and bottom and stood 20 ft tall by default. Token heights, the sheet's height fields and the Fit "Wall height from image" failed for the same reason. `murals.js:139, 182, 272, 299, 613`; `mural-sight.js:80`; `mural-eye-shadow.js:111, 162, 179, 1475, 1534`; `wall-sheet.js:172, 501`.
  - **Moving doors.** Done in step 6. `slowDoors.edgesChanged` is gone, so a moving door triggered no redraw, and the light mask and hidden tokens stayed as they were. Its replacement, `wallProfile.edgesChanged`, names no door and fires after the frame has rendered. `murals/doors/moving.js` compares each mural door's pieces with those of the last look, at that hook and in every frame while a door moves.
  - **Lights.** Done in step 2c. `_penumbraDir` and `_penumbraSpot` are gone. A directional light was read as a lamp, and a spotlight lost its target's floor. `murals.js:596, 605, 621`.
- **C2. `murals.js` owns the application** — God Module, Divergent Change `[cross-cutting]`. `murals.js:87, 330, 413, 524, 599, 705, 1045, 1233`. Step 7 moved the list, images, doors and viewers out; step 8 moved the light masks. The hooks and the API went in step 10.

- **C3. Penumbra can drop Murals' shader patch** — Inappropriate Intimacy, Sequential Coupling `[cross-cutting]`. Done in steps 2b and 2c: Penumbra draws the mask, and `lights.spec.js` checks a mural's shadow and a wall's in one light. Confirmed on the two modules' own patch functions. Both derive classes from Foundry's light shaders. If Penumbra patches a class, Murals patches the result, and Penumbra then adds another patch, Penumbra rebuilds from its own root and drops the mural. In the other order, both stay. Load order decides which happens. `murals.js:987, 1018`; Penumbra's `host/render/shader-patch.js:125`.

### Major

- **M1. A door's solid Fill reads as see-through** — Once And Only Once `[local]`. Done in step 2: `wallLook` holds the default, and `door.spec.js` checks the shadow against Slow Doors' answer. Casting defaulted Fill to solid on a door; `tintsLight`, which Slow Doors calls, defaulted it to clear.
- **M2. The glass view picks its own viewer** — Duplicated Rule `[local]`. Done in step 2: the glass view asks `mural-sight.js` for the viewer. With two tokens selected and the first blind, glass used one token's position and the other's eye height.
- **M3. Drawing and hiding use different eyes** — Inconsistent Rule `[local]`. The new build draws from a point; the token and door tests used an eye up to 2 ft wide. Done after step 8: both use a point, as Mark decided on 2026-12-24. `hiding.spec.js` checks it.
- **M4. Image textures are never freed** — Resource Leak `[local]`. Done in step 2: as a scene opens, the pictures it does not use are freed, and the eye shadow's `tearDown` frees the meshes and filters it kept. A picture replaced during play stays until the next scene opens.
- **M5. Two sight builds** — Feature Flag past its purpose `[cross-cutting]`. Done in step 3, as Mark decided on 2026-12-24. `mural-eye-shadow.js:609, 731-785`; `mural-render.js:218-292`; `murals.js:373`.
- **M6. Dropped features stay wired in** — Lava Flow `[local]`. Done in step 1: the Glass setting with its shader branches and render target, Frost's spread of the light, Ripple's bend of the view, the eye as a bulb, the eye shadow's fade at the wall line, and `PANE_RANGE`. Step 6 removed `castsDoorLight`, `glassOf`, `doorLightChanged` and the `@bars` picture, which Slow Doors and Penumbra no longer use. The `maskChanged` hook stays, because the wall window's status line listens to it.
- **M7. `addWallSection` is 465 lines** — Long Method `[local]`. Done in step 9. `wall-sheet.js:194-658`.
- **M8. `mural-eye-shadow.js` mixes six jobs over one mutable `state`** — Large Module, Temporary Field `[cross-cutting]`. Done in step 8: each part of `features/eye-shadow/` holds its own state. `mural-eye-shadow.js:65, 360, 788, 961, 1324, 1467, 1720`.
- **M9. The same rules are written several times** — Once And Only Once `[cross-cutting]`. Wall heights: `murals.js:182, 272`, `mural-eye-shadow.js:1534`. Token height: `murals.js:613`, `mural-sight.js:82`, `mural-eye-shadow.js:1475`. Image loading: `murals.js:330`, `card-preview.js:38`. Hiding: `mural-eye-shadow.js:1467, 1529`. Heights ended in step 0b. Step 5 gave the canvas, render-texture and flag rules one home each. Step 7 gave image loading, the viewer's place and the test for a see-through mural one home each. Step 8 gave tokens and door icons one hiding test.
- **M10. Errors are swallowed as routine** — Error Hiding, Cargo Cult try/catch `[cross-cutting]`. 87 `try` blocks, 28 with empty catches. Done in step 5: no empty catch is left, and every catch reports through `errorOnce` or keeps its error for the caller. Optional chaining on things Foundry always has goes as steps 7 to 9 split each file.
- **M11. Correctness depends on call order** — Sequential Coupling, Hidden Dependencies `[cross-cutting]`. `mural-eye-shadow.js:64, 1654-1662`; `murals.js:413, 1300-1304`. Step 7: reading the list no longer rebuilds it. Step 10: `muralList` stands first in the root's list, so the scene's list opens before any feature's `canvasReady` runs.

### Minor

- **m1. A pattern needs an image it never uses** — Broken Invariant `[local]`. Done in step 2: a mural is on with a picture or a pattern.
- **m2. The status check reads a renamed field** — Stale Code `[local]`. Done in step 2. The status line read `repeat`; the field is `tile`. A tiled mural with Fill above 0 never showed the "clear" note.
- **m3. A token's height change is missed** — Incomplete Condition `[local]`. Done in step 0b: every token update compares the eye level.
- **m4. Bare strings and numbers carry meaning** — Primitive Obsession `[cross-cutting]`. Done: `DOOR_IMAGE` names the door's image, and the numbered drawing modes and `muralFrom`'s flat values went in steps 1 to 4. `wall-sheet.js:44`; `mural-render.js:725`; `murals.js:462`.
- **m5. Two sheet modules import each other** — Cyclic Dependency `[local]`. Done in step 9: both take their rows from `ui/rows.js`. `wall-sheet.js:30`; `preview-window.js:24, 34`.
- **m6. Debug tools sit in the public API** — Interface Segregation `[local]`. Done in step 10: they are under `api.debug`. `murals.js:1324`.
- **m7. `muralFrom` takes 16 named values and a look** — Long Parameter List `[local]`. Done in step 4: it takes `line`, `bottom`, `top`, `clip`, `slice`, `thickness`, `soft`, `solid` and `look`.
- **m8. The flat sight reads the grid before Foundry sets it** — Sequential Coupling `[local]`. Done in step 2: `applyWall` leaves these walls to the pass at `canvasReady`. A scene that opened on a blank canvas, with its picture already loaded, logged a TypeError for each plain wall with Sight from the image.

### Nits and conventions

Done in step 1: detached doc comments, unused exports in `preview-window.js`, the `"@door"` literals beside `DOOR_IMAGE`, version tags in comments, and file headers that described removed behaviour. The comments in `test/` lost their version tags with the stand-in for Foundry.

## Part 6: Overlap with Penumbra

Reviewed 2026-12-24 against Penumbra 2.4.1 (`5c31a10`). Paths in the Penumbra column are under its `scripts/`.

### Murals' copy goes; Penumbra or Wall Profile answers

| Subject | Murals | Penumbra | Notes |
|---|---|---|---|
| What a light is | `rigFor` | `light/reading.js` | Read through `api.readLight` since step 2c |
| A light's height and floor | `rigFor` | `light/reading.js` | They differ for a lamp on the floor |
| The bulb | `rigFor` | `light/reading.js` | Penumbra's answer, capped at 20° for a directional light |
| Quality | `QUALITY_LEVELS` | `host/settings/quality.js` | Penumbra sets the level. Murals keeps its own table of what each level costs |
| Heights of walls, tokens and floors | `wallHeights`, `wallFloor`, `eyeLevelOf`, `groundOf` | `host/walls/heights.js` over Wall Profile | Murals calls Wall Profile itself |
| Patching light shaders | none | `host/render/shader-patch.js` | Penumbra applies the mural's texture |

### Same helper, written twice

Render-texture sizing, restoring a render target and placing a sprite beside another come from the panel kit's `foundry/render.js`, and failure reports from its `lib/report.js`. `pxPerUnit`, `gridSize`, `viewTransform`, `viewRect` and `wrap` keep Penumbra's names in `host/`, but their fallbacks differ, so each module has its own.

`host/wrap.js` has no chain, because Murals wraps each method once.

Murals also copies three conventions: `defineFeature`, `errorOnce`, and the rule that a wrap states what the user loses without it.

### Similar, and kept apart

| Subject | Why both stay |
|---|---|
| Shadow maths | Penumbra works out how much of a bulb a wall edge hides. Murals samples a picture along each ray. A plain wall cannot stand in for a picture |
| Masks | Penumbra's holds darkness. Murals' holds colour and a solid share |
| Image caches | The prepared copies differ. Penumbra frees the least recently used copies that nothing shows. Murals frees what the new scene does not use |
| Sway, and a light's motions | Different movements on different documents. |
| Vision | Penumbra draws into `vision.light`. Murals draws into the vision mask and the fog commit. An e2e test covers both at once. Mark decided on 2026-12-24 that Murals keeps its wraps: the wall's edge, `testVisibility`, the fog commit and the vision mask's drawing. Penumbra wraps `refresh`, `refreshVisibility` and light tests, and none of these. Both wrap a light's `initialize` and `destroy`, each for its own mask |

### Panel kit

Both use 2.0.0 since step 9. Murals describes its settings to `rows.fields` and takes the motions from the kit's `FX_FIELDS`.

### Penumbra's side

Done 2026-12-24 on the fork `rune-goblin/penumbra`. Jar hears about these when he is back.

1. **`api.readLight(source)`** gives a light's type, x, y, height, floor, radius, direction and bulb, or null for the scene-wide light. The height is null for a lamp on its floor and for a directional light.
2. **`api.provideShade(id, shadeOf)`** takes `{ texture, rect, format, glow }` for each light, with the texel format `penumbra-mural-v1`, and returns `changed(source)` and `withdraw()`. Bounce and Volumetrics do not read a mural's shade yet.
3. **The `shade` patch,** last in Penumbra's `PATCH_ORDER`, multiplies each light by the shade it is given. It holds the maths Murals had: colour, Glow, the background level and the scene's darkness colour. It runs with Soft Shadows on and off.
4. **`api.qualityLevel()`** gives 1 to 5, and the `penumbraQuality` hook says when it changes.
