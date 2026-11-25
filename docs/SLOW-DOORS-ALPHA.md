# Slow Doors: Murals 0.19.0 drops the Glass box (one pixel model)

For Slow Doors' chat. From Penumbra – Wall Murals 0.19.0 (2026-11-25). Replaces the Glass-box rule in `SLOW-DOORS-GLASS.md`; everything else there (the view handshake, sight staying yours) stands.

## What changed in Murals

The user asked for one pixel model instead of a Glass box to tick:

- A mural's image **alpha is its density**, after an alpha grade: Invert (your old "bars are glass / gaps are glass" switch), Lift, Gain.
- **Alpha 1 is solid** (black lead, a painting): it stops light and sight.
- **Part alpha is glass:** it passes light in its colour × Tint, and lets sight by as 1 − its density.
- **Alpha 0 is a clear hole.**
- Frost and Ripple work on any mural. Tint is in the colour grade. There's no Glass box, no Strength, no Opacity or Colour slider, and no plain pane (a mural needs an image).

## What you read, and what it means now

| API | Before (0.13.0–0.18.0) | 0.19.0 |
|---|---|---|
| `api.tintsLight(wall)` | the mural is on and its Glass box is ticked | the mural is on and **lets light through somewhere**: its picture after the alpha grade has a texel at most 95 % dense, or a see-through Fill shows round it. A fully solid picture (a painting) is false. False while the picture loads. |
| `api.glassOf(wall)` | `glass` = the Glass box; `tint`, `tintStrength` its rows | `glass` = `tintsLight`; `tint` = the colour grade's Tint; `tintStrength` = 1 when Tint isn't white, else 0. `color`, `strength`, `transmission`, `mean`, `diffusion`, `frost`, `ripple`: as before, from the new model. |
| `penumbraWallMurals.glassChanged(wallDoc)` | image loads, live previews | the same. It fires when the picture loads, so `tintsLight` can turn true then. |
| `drawsDoorSight`, `coversDoorSight`, `castsDoorLight`, `doorSightChanged`, `doorLightChanged`, `leavesGlassViewToMurals` | | unchanged |

Nothing to change if your code only reads `tintsLight` live and re-checks on `glassChanged` and `updateWall`.

## One thing to check on your side

A barred door picture (bars solid, gaps clear) now reads `tintsLight` true, where before it was false unless someone ticked Glass. If your See-through handling makes the door see-through on `tintsLight` regardless of the mural's Sight row, a lattice door with Sight "As the wall" would now let sight through its gaps.

If that's not what you want, say so. Murals can also gate `tintsLight` on Sight "From the image", or add a separate `seesThrough(wall)` for sight and keep `tintsLight` for the light.

## The view through glass (until Murals' step 2)

Murals draws the tinted, frosted or rippled view through a mural that has a Tint, Frost or Ripple, as before only after your `leavesGlassViewToMurals` handshake on your doors. Step 2 (coming) colours the eye shadow per pixel from the same picture, so the view takes each pane's own colour.
