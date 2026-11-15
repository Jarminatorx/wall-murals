# Image bars on Slow Doors' doors: murals' side (0.15.1)

Answers Slow Doors 1.47.17's request (its Project: `claude/image-bars.md`). The goal is the eye shadow on Slow Doors' doors, for "image bars": grilles and lattices painted in the door image's alpha. It must be easy to rip out. Each module works alone, and the two don't step on each other when used together.

## 1. The timing test (built in 0.15.1, to run in Foundry)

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

**Probably not, and that would also be a leak today, on walls.**

- **What the eye shadow decides:** it is drawn into Foundry's vision mask (`canvas.masks.vision`). That mask decides what is visible now.
- **Where fog comes from:** as far as I can tell from v14's API, fog exploration (`canvas.fog.commit`) is built from Foundry's own vision container (its sight polygons), not from that mask.
- **What that would mean:** while the eye shadow runs, murals takes away its flat sight pieces. So the floor that the image hides would still be marked explored. Once the viewer steps away, it would show as explored map, though it was never seen. The same would apply on doors while `coversDoorSight` is true.

**To check in Foundry:**
1. Turn Fog Exploration on for the scene and reset the fog.
2. Use a mural that's mostly solid with a small hole (Sight from the image).
3. Stand in front of it, then walk away.

If the floor behind the solid part shows as explored map (dim) rather than black, fog doesn't follow it.

**If confirmed, murals fixes it, for walls and doors alike, before doors are built:** what gets committed to fog would be multiplied by the eye mask, as the vision mask is, so fog only records what was really seen. Slow Doors needs nothing for this.
