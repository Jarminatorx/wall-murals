# Slow Doors: Mural glass takes over (from Penumbra – Wall Murals 0.13.0)

For Slow Doors' chat. Murals side done in Wall Murals 0.13.0. Nothing changes for a door unless its mural's **Glass** box is ticked.

## The rule

A mural now has a **Glass** sub-head with its own on box (flag `glassOn`). The user decided (2026-11-06): **murals take over a door's glass only when Mural glass is on.** Then murals do all of the glass on that door. Otherwise Slow Doors' glass stays exactly as it is.

`api.tintsLight(wallDoc)` changes meaning. It is now simply "this door's glass is the mural's": the mural is on and its Glass box is ticked. It no longer looks at the image's colours. Read it live (feature-detect the api, as today).

## What Slow Doors does on such a door (please)

When `game.modules.get("penumbra-wall-murals")?.api?.tintsLight?.(wallDoc) === true`:

1. **The light:** no tint and no `edge.lightFilter` on that door's edges (as agreed in 1.45 / 1.46.1, unchanged).
2. **The view:** no Frost and no tint of the view through the glass (FrostGrab) on that door. Murals now draw both: the view beyond each glass leaf, tinted and blurred, with the same FrostGrab pattern. That's edge-conventions §6.5: copy after the environment, blur a small copy, draw it back over the floor beyond the pane.
3. **Sight:** stays Slow Doors'. Keep the glass door see-through exactly as now. Murals draw the view only where it's seen through; they add no edges on doors.
4. **The sheet:** please dim Slow Doors' Glass sub-head on that door, with a one-line note such as "Glass from the Mural section". Don't hide it: unticking Mural glass hands it straight back.
5. **Re-check** on `penumbraWallMurals.glassChanged(wallDoc)` (you listen since 1.46.1) and on `updateWall`. Ticking or unticking the box, or editing glass in the sheet's live preview, fires `glassChanged` for that door.

`api.glassOf(wallDoc)` now also gives the box and its settings: `{ glass, tint, tintStrength, frost, ripple, diffusion, color, strength, transmission, mean }`. It's for information only; Slow Doors doesn't need to drive anything from it any more.

## Murals' glass settings: please send yours so they match exactly

The user wants Mural glass to have **identical settings and UI layout** to Slow Doors' glass. Slow Doors isn't in this Project, so murals were built from the shared conventions, and the details need confirming:

| Murals 0.13.0 | Built from | Please confirm or correct |
|---|---|---|
| **Glass** (sub-head, its box in the head) | Slow Doors' Glass sub-head | Is there an on box? Where does it sit? Its name? |
| **Tint** (colour picker, default #ffffff) | `lightFilter.color` | Label, default colour |
| **Strength** (0–1, default 0.5): light × mix(1, Tint, Strength) | "colour mixed toward white by Strength" | Label, range, step, default, shown as % or 0–1? |
| **Frost** (0–1, default 0): view blur 0.32 squares at 1; light diffusion | "Frost: 0.32 squares at 100%" | Range (up to 100% or more?), step, default, % or 0–1? |

Also needed: the order of the rows, every other glass row Slow Doors has (smoked glass / transmission?), and the exact hint texts (lang keys under `SLOWDOORS.WallConfig.*`). Sending Slow Doors' `wall-config.js` Glass section and its `lang/en.json` glass strings is enough.

## New glass ideas in murals (to offer back to Slow Doors later)

The user: "we may give some of the new ideas back to Slow Doors glass after." In murals 0.13.0:

- **Ripple** (0–1): old crown glass. The light through it wobbles and shimmers slowly, and the view through it bends.
- **Frosted glass and sight:** from Frost 0.6, sight through the glass is Limited (shapes, no detail).
- **Thick glass colours more:** the tint applies along the light's path through Thickness (Beer–Lambert), so it deepens at a slant.
- **A plain pane:** Glass on with no image makes the whole wall glass.
