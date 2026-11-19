# Image bars on Slow Doors' doors: murals' side (0.15.1; results 0.15.3; built 0.15.5; @bars 0.15.7)



## For Slow Doors 1.47.27–1.47.29 (murals 0.16.1, 2026-11-19)

1. **`coversDoorSight` and the whole door (1.47.27):** murals' eye shadow draws every piece `doorPieces` gives, where it stands (a swung-open leaf too), each as its slice `u` of the picture, plus the wall round the doorway. From 0.16.1 the answer is also false whenever any of the door's pieces has no `u` (a piece murals can't draw), so you never drop a piece we don't darken. A piece with an empty `u` (slid into the wall) is fine. Still true only for the eyes' token, with the eye shadow running and the picture loaded.
   - Where the picture is see-through, sight passes: that's the point (gaps in the bars). Fill (the leaf outside the picture) is solid by default on doors.
2. **Solid in your flat view while not covered (1.47.27):** fine by murals. `drawsDoorSight` is unchanged: the door's mural on with Sight from the image. `doorSightChanged` fires as before.
3. **No Bars Image (1.47.28):** the door's bars picture is now the mural's own Image (any picture; `@door` for the door's own image). Murals covers a door with any picture, not only `@door` / `@bars`. `@bars` still reads `barsImage` if an older Slow Doors has one; with none, the status line says to pick a picture. The 3D bars switch shows on every door while Slow Doors runs, and ticking it fills an empty Image with `@door` (or the default picture if the door has no image). Murals doesn't read `flags["slow-doors"].barsImage`. `castsDoorLight` and `doorLightChanged` stay in the API, unused by you; the switch sets the wall's Light to None as before.
4. **No glass look in Slow Doors (1.47.29):** nothing to change in murals. Its view through glass already drew on your doors while `leavesGlassViewToMurals` is true, and its Glass box (`tintsLight`) still makes the door see-through. `glassOf` stays, unused.
5. **Patterns:** noted; the parked pattern tool no longer needs a Slow Doors use.


## For Slow Doors: glass and a simpler setup (murals 0.15.19)

1. **Frost blurring the glass's edges:** murals' view never had a stencil mask (its regions are cut inside a filter), but the cut ran in the same filter stack as Frost's blur, and PIXI runs a stack at its lowest resolution: so the edge could come out at the blur's half resolution, and Ripple bent it. Now, as yours: the sprite carries the regions' mask and tint, Frost's blur and Ripple; a holder round it carries the cut (the same regions, dividing by the blurred mask), at full resolution, last. Blurred inside, the edge crisp, softened only as Foundry's vision edges are (2.5 × `canvas.blur.strength` screen px).
2. **Chunky oval edges with the mural's Glass on (`@bars`):** the glass view only copies what's on screen, so the oval's edge is the eye shadow's. Since 0.15.15–0.15.18 the eye shadow is drawn at about one screen px a texel and carries Foundry's own vision blur, so the blocky edge (2 world px texels back then) should be gone. One thing that can still look rough: with Glass on, the picture's colours count, and a dark-tinted part that lets sight by close to Limited (15 %) sits on the eye shadow's cut (0.15.16: below Limited, none). If it still looks blocky, a screenshot with the mural's Colour and Glass values would tell which.
3. **`api.drawsDoorSight(wallId)`** (or the WallDocument, or its placeable): true while the door's mural is on with Sight from the image, whatever its Glass box says. Read it live each time, as `tintsLight`. With it true, murals owns the door's glass: its Glass on, murals tints the view; off, plain see-through, tinted by neither. A change to it always comes with an `updateWall` (the mural's flags) or the sheet's live preview (`glassChanged`).
4. **3D bars:** on a door whose `doorPieces(doc).barsImage` is set, the Mural section's Image group starts with a **3D bars** switch. Ticked, it turns the mural on, sets Image `@bars` and Sight from the image (and the wall's Light to None, as the mural's on box does). Unticked, the mural goes off. It shows ticked while all three hold. Without a Bars Image it's hidden. Nothing changes for murals when your Bars from Image tick goes: `@bars` reads `barsImage`, as now.

## A change in murals 0.15.14: `coversDoorSight` counts the lintel too

- **Now true** while the eye shadow draws any part of the door: the leaves, and the wall round the doorway (the lintel, and the sill under a raised doorway). So it stays true while a door with a doorway is open: murals draws its lintel.
- **For Slow Doors:** nothing to drop then (no image bars in the doorway).
- **For Enhanced Wall Height 0.5.2:** it now leaves Slow Doors' lintel edges to murals, open or shut. Before, open, it stacked a fully solid, crisp strip on murals' lintel (the user saw the lintel's shadow change with the door's state).
- **`castsDoorLight`** is unchanged: the leaves only.

## For Slow Doors' Slide probe (murals 0.15.9)

- **`u` is fine:** a Slide leaf as you hand it (a at the wall end, b sliding toward it, `u` [open, 1]) maps the picture's `u0..u1` from a to b, read again on each `edgesChanged`. Half open, the disc's shadow sits at the wall end, as it should. That's now a test.
- **The likely fault is timing:** Foundry rendering its vision mask, during the vision refresh your edge change starts, before our eye shadow had caught up. Or the mask's children rebuilt, leaving our sprite out.
- **Now:**
  - We redraw on `slowDoors.edgesChanged` itself, before your sweep and Foundry's redraw. That's your option 1.
  - Whenever Foundry renders its vision mask, our sprite is put back in it first.
- **To see where it breaks if it still does:** run `await game.modules.get("penumbra-wall-murals").api.probeDoor("<wallId>", { seconds: 6 })` and open and close the door meanwhile.
  - It logs and returns rows, one per change, frame by frame: `sd` (your `doorPieces`: state, open, live, pieces as a, b, u), `drawn` (the leaves we drew: a, b, u0, u1), `current` (drawn for this frame's pieces), `covers`, `sprite` (ours in the vision mask), `maskRenders` and `maskWithSprite` (how often Foundry rendered the mask that frame, and with our sprite).
  - A row with `covers` true and `current` false, or `maskWithSprite` below `maskRenders`, shows the gap.


Your option 1, the oval moving with the door:
- **The see-through leaf while closing:** our eye shadow was brought up to date in the ticker only. A moving door's edge changes, and Foundry's vision rebuild, came after it in the frame and could knock our sprite out of the vision mask. Now the eye shadow is brought up to date again just before every screen render (the renderer's `prerender`), after that frame's edge changes. It draws the door's pieces as `doorPieces` gives them then, and our sprite goes back in the vision mask if it was taken out.
- **The flicker while opening:** `coversDoorSight(wallId, viewer)` read a list filled by the last update. It's now worked out when you ask:
  - the eye shadow is running;
  - `viewer` is the token the eye shadow is drawn from;
  - the door's leaf (not the solid wall round it) is among this frame's murals, with its image loaded.

  What you're told is what the frame draws. If an update fails, the answer is false until one succeeds.
- **The leaf's place** follows `doorPieces` as murals last read it: murals reads it again on each `slowDoors.edgesChanged` (about 30 a second at Medium). If your flat-bar marks move every frame but `edgesChanged` is paced, the oval's leaf edge can trail the leaf by up to one pacing step. If that shows, fire `edgesChanged` every frame while a covered door moves (our redraw is about 0.25 ms).
- **`diagnose().eyeShadow.doors`:** an array, one entry per door wall with a mural (loaded or not): `{ wall, image, picture, covered, viewer, why }`. Look it up with `doors.find(d => d.wall === wallId)`. `picture` is "@door", "@bars", "path" or null. `viewer` is the token id it answers true for. `why` is "covered", or the first reason it isn't.


- **Points 1 to 3** (`coversDoorSight(wallId, viewer)` for the eyes' token only, `castsDoorLight(wallId)`, `penumbraWallMurals.doorSightChanged`) have been in murals since 0.15.5, as described under "Built" below. Before 0.15.7, murals only covered a door whose mural image was `@door`. A mural pointing at the Bars Image, or at another picture, was declined, so your flat bars stayed (the square).
- **Point 4, done:** Image `@bars` reads `doorPieces(doc).barsImage` live. The sheet has a bars button beside the door button. Murals covers a door when its mural has Sight from the image and Image `@door`, `@bars`, or the Bars Image's own path. `castsDoorLight` is true while that picture is loaded and the leaves are cast.
  - A double door's leaves are slices of the one front view (`u` [0, 0.5] and [0.5, 1]), so `u` needs no mirroring for `@bars`.
  - When the Bars Image changes, an `updateWall` on the door (its flags) or `slowDoors.edgesChanged` is enough for murals to pick it up.
- **Point 5:** nothing needed. Ascend / Descend pieces' moving bottom / top were already used, clipped to the doorway.
- **When a door still shows flat bars:** `game.modules.get("penumbra-wall-murals").api.diagnose().eyeShadow.doors` lists each door with a mural: `covered`, `viewer` (the token id it answers true for), and `why` when not.


## Built (murals 0.15.5, for Slow Doors 1.47.20)

As Slow Doors 1.47.20 uses it (its note, 2026-11-16):
- **The eye shadow on a door:** when the door's mural has Sight from the image and Image `@door`, and Slow Doors runs.
  - Its `doorPieces`, each with its own bottom / top, and the wall round the doorway, are drawn into the eye shadow, the token test and the fog's mask.
  - It's redrawn as `slowDoors.edgesChanged` marks murals dirty.
  - No flat sight pieces of ours on doors, ever: the door's edges stay Slow Doors'.
  - With another image, or without Slow Doors, there's no eye shadow on the door.
- **`api.coversDoorSight(wallId, viewer)`:** true only while the eye shadow drew that door this frame, and only for the token whose eyes it's drawn from.
  - `viewer` can be that Token, its vision source (anything whose `.object` is it), or its TokenDocument.
  - Another vision source on this client, or no viewer given, gets false, so it keeps Slow Doors' flat bars.
  - It's a Set lookup; never keep the answer.
- **`penumbraWallMurals.doorSightChanged`(wallDoc):** fires when a door goes into or out of the eye shadow (the setting, the viewer, the mask, its image, the door moving out of view), or when the eyes move to another token.
- **`api.castsDoorLight(wallId)`:** true only while the door's mural is on, its image is loaded and its leaves are being cast (they stand where `doorPieces` puts them; the solid wall round the doorway doesn't count). A slid-away leaf, the mural off, or an image still loading give false, and Slow Doors' flat bars block light.
- **`penumbraWallMurals.doorLightChanged`(wallDoc):** new. It fires whenever `castsDoorLight` may have changed without a flag change: the door's image finished loading, or the sheet's live preview. Please place the door's pieces again on it, as on a mural flag change.
- **How the picture lines up:** our eye shadow reads `@door` stretched up the wall, so a column's alpha decides it there (its edge at alpha 0.35–0.65, smoothstepped). That matches Slow Doors' ≥ 0.5 for uniform columns. A piece's `u` is used as given, reversed too. If a double door's right leaf is mirrored in Slow Doors' flat bars, give it a reversed range (`u: [1, 0.5]`) and ours mirrors with it.
- **A limit (existing, walls too):** the eye shadow darkens Foundry's whole vision mask, which holds every vision source on this client. With two owned tokens, what the second sees past a mural is also darkened by the first's eye shadow. It only ever hides.


## Results (2026-11-16): the cost is fine, go ahead

The probe (0.15.2) at Jarminator's settings: 3841 × 2055 canvas (resolution 1.71, zoom 0.75), 50 fps cap, AMD Radeon 780M, Performance Mode Maximum. One mural with Sight from the image, 5 tokens on screen. Mask 1800 × 789 texels.

| Phase | fps | Redraws | Paint ms (mean / p95 / max) | Update ms (mean / max) | testVisibility calls / frame | Its ms / frame (Foundry + ours) |
|---|---|---|---|---|---|---|
| asNow | 45.5 | 71 | 0.30 / 0.4 / 0.6 | 0.22 / 0.7 | 1.9 | 0.14 + 0.10 |
| everyFrame | 39.8 | 199 | 0.23 / 0.4 / 1.1 | 0.37 / 1.5 | 1.5 | 0.09 + 0.08 |
| paced | 45.6 | 64 | 0.26 / 0.4 / 0.6 | 0.19 / 0.8 | 1.8 | 0.12 + 0.10 |
| gpu (paint with gl.finish) | 39.9 | 200 | 0.23 / 0.4 / 1.2 | 0.38 / 1.6 | 1.9 | 0.12 + 0.10 |

Bench, per token: testVisibility 0.05 ms, of which our `hidesToken` is 0.027 ms.

**Reading it:**
- **A redraw costs about a quarter of a millisecond, GPU included** (the gpu phase), and never more than 1.2 ms. The frame at a 50 fps cap is 20 ms.
- **Token tests are negligible:** Foundry asks under two a frame, about 0.1 ms of ours on top of its own 0.1 ms.
- **A forced redraw every frame lowered the fps** from about 45.5 to 39.8, roughly 3 ms a frame. That's more than our own measured cost (about 0.4 ms).
  - The likely rest: each redraw marks Foundry's vision mask dirty, so Foundry re-renders that mask at the full 3841 × 2055.
  - A moving door changes Foundry's edges anyway, and Foundry re-renders vision for that itself. So on a door, the extra over today is about our own share only.
- **Paced at Slow Doors' rate:** the paced phase ran as fast as asNow (45.6). So at `slowDoors.edgesChanged`'s pace it doesn't show.
  - One oddity: it redrew 64 times in 5 s (about 13 a second), not the intended 30. That doesn't change the verdict, since everyFrame is the worst case.
- **Verdict:** fine. Build it, paced by `slowDoors.edgesChanged`, as §2 below.

**Fog of war:** confirmed in Foundry: it didn't follow the eye shadow. Fixed on murals' side in 0.15.3, and corrected in 0.15.4: each commit draws its own mask for the eyes at that moment, over the whole vision. This applies to walls and doors alike.
- While Foundry commits fog (`FogManager#commit`), its vision container carries the eye mask. A filter of its own keeps that mask darkening only the vision being committed.
- Fog only gains what the eyes really saw, and what was explored before stays explored.
- `diagnose().eyeShadow.fogApplied` counts commits that took the mask in. If it stays 0 while `fogCommits` rises, v14 commits fog some other way.


Answers Slow Doors 1.47.17's request (its Project: `claude/image-bars.md`). The goal is the eye shadow on Slow Doors' doors, for "image bars": grilles and lattices painted in the door image's alpha. It must be easy to rip out. Each module works alone, and the two don't step on each other when used together.

## 1. The timing test (built in 0.15.1, run 2026-11-16: see Results above)

`game.modules.get("penumbra-wall-murals").api.timeEyeShadow({ seconds = 5, every = 33.3, bench = 50, onPhase })` returns a report and logs it. The macro `test/scenes/eye-timing-macro.js` runs it and whispers the report to you.

**Set-up:**
- a wall mural with Sight from the image on screen;
- a token with vision selected;
- a few more tokens on screen;
- Jarminator's settings: 3841 × 2055, a 50 fps cap.

Walk the token past the mural for the whole run (about 20 s).

**Phases** (5 s each):

| Phase | What it does | What to read |
|---|---|---|
| `asNow` | Redrawn only when something changes. | While the token walks, this is already a redraw every frame: the viewer's eyes move. |
| `everyFrame` | Redrawn every frame, as a moving door would ask. | fps against `asNow`; `updateMs` (CPU). |
| `paced` | Redrawn every 33 ms, as `slowDoors.edgesChanged` at Medium. | The same as `everyFrame`, at the paced rate. |
| `gpu` | Every frame, with `gl.finish()` round the paint. | `paintMs` includes the GPU's time. Ignore this phase's fps: the timing itself stalls it. |

**Bench:** for each token on screen, `bench` calls to Foundry's `testVisibility` (with ours wrapped in) and to `hidesToken` alone, in ms per call.

In every phase, `testVisibility.perFrame` is how often Foundry calls it, and `foundryMsPerFrame + oursMsPerFrame` is what those calls cost each frame.

**What "fine" means:** at a 50 fps cap a frame is 20 ms. The door case adds about one `paintMs` plus `updateMs` per redraw. It adds nothing while a token walks, since that already redraws every frame. A paint of a ms or two, and testVisibility well under a ms a frame, would be fine.

**Headless only, so far:** swiftshader isn't a GPU, so these numbers say nothing about Jarminator's machine.
- `hidesToken` took about 0.08 ms per token against one mural (CPU, comparable).
- A paint of a 2000 × 1212 mask took about 0.4 ms.

### How the cost scales

- **One mask:** the eye shadow is a single mask over the view (1 px texels, at most 2048 a side). Each mural in it adds one quad over its footprint, not a mask of its own. So more doors cost little, and a bigger window costs more texels.
- **Pacing comes for free:** a door's pieces reach the eye shadow through `currentMurals()`, which is rebuilt only when `murals.dirty` is set. `slowDoors.edgesChanged` already sets it. So a moving door redraws at Slow Doors' pace (about 30 a second at Medium), not every frame, with nothing more to build.

## 2. If the cost is fine: what murals would build

As Slow Doors proposes, with these details:

- **Eye shadow on door walls:**
  - from `api.doorPieces`, each piece with its own bottom / top, as the light masks already read them;
  - when the door's mural has Sight from the image;
  - the image from `@door` (the door's own image, the one Slow Doors' flat fallback reads).
- **`api.coversDoorSight(wallId)`:** true only while the eye shadow is drawing that door this frame. That means:
  - the setting is on;
  - there's a viewer and a vision mask;
  - the door's mural has Sight from the image, its image is loaded, and its pieces are in the drawn plan.

  It's cheap: a Set lookup filled by the last `update()`. Slow Doors asks it each sweep and never keeps the answer.
- **Fail-safe:** when the eye shadow stops (setting off, no viewer, no mask, an error), `coversDoorSight` turns false the same frame. Murals then fires `penumbraWallMurals.doorSightChanged(wallDoc)`, so Slow Doors can sweep again and put its flat sight back. Nothing is ever more seen than Slow Doors' flat sight.
- **Doors' edges stay Slow Doors':** murals puts no flat sight pieces of its own on doors (unchanged), and never touches a door's edges.
- **Ripping it out:** the door case is one branch in `sightMurals()` plus the `coversDoorSight` Set. Off: `coversDoorSight` is always false, and Slow Doors' own flat sight is back.

## Slow Doors' two questions

### Light through such a door without Penumbra: should Slow Doors keep flat light blocking from the image's runs?

**Only where murals isn't casting that door's light.**

- **Murals active, the door's mural on with an image:** murals already casts the image's light shadow from `doorPieces`, with or without Penumbra. Without Penumbra it covers point lights (murals patches their shaders itself); Penumbra adds spotlights and directional lights.
  - Slow Doors' pieces should then let light by (Light: None) where the mural is.
  - Flat light runs would block the light coming through the gaps between the bars, then murals would shade it a second time: the bars' shadow would come out solid.
  - Proposed call: `api.castsDoorLight(wallId)`, true while that door's mural is on with an image. It's cheap, and murals would add it with the rest.
- **No murals, or the door's mural off:** flat light blocking from the runs is Slow Doors' fallback, and a good one.

### Does Foundry's fog of war follow the eye shadow?

**It didn't (confirmed in Foundry, 2026-11-16). Fixed in murals 0.15.3: see Results.** What was written before the check:

- **What the eye shadow decides:** it is drawn into Foundry's vision mask (`canvas.masks.vision`). That mask decides what is visible now.
- **Where fog comes from:** as far as I can tell from v14's API, fog exploration (`canvas.fog.commit`) is built from Foundry's own vision container (its sight polygons), not from that mask.
- **What that would mean:** while the eye shadow runs, murals takes away its flat sight pieces. So the floor that the image hides would still be marked explored. Once the viewer steps away, it would show as explored map, though it was never seen. The same would apply on doors while `coversDoorSight` is true.

**To check in Foundry:**
1. Turn Fog Exploration on for the scene and reset the fog.
2. Use a mural that's mostly solid with a small hole (Sight from the image).
3. Stand in front of it, then walk away.

If the floor behind the solid part shows as explored map (dim) rather than black, fog doesn't follow it.

**If confirmed, murals fixes it, for walls and doors alike, before doors are built:** what gets committed to fog would be multiplied by the eye mask, as the vision mask is, so fog only records what was really seen. Slow Doors needs nothing for this.
