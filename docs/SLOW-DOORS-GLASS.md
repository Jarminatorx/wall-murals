# Slow Doors: Mural glass takes over (from Penumbra – Wall Murals 0.13.1)

For Slow Doors' chat. Written against Slow Doors 1.47.3's source. Nothing changes for a door unless its mural's **Glass** box is ticked.

## The rule

A mural has a **Glass** sub-head. The user decided (2026-11-06): **murals take over a door's glass only when Mural glass is on.** Then murals do all of that door's glass. Otherwise Slow Doors' glass stays exactly as it is.

`api.tintsLight(wallDoc)` (your `compat/wall-murals.js` already reads it) now simply means "this door's glass is the mural's": the mural is on and its Glass box is ticked. It no longer looks at the image's colours.

## What 1.47.3 does on such a door, and what changes

1.47.3 drops its own tint and `edge.lightFilter` (keep that), tints the view through the glass from `glassOf`, and keeps its own Frost. Murals 0.13.0+ now draw that view themselves: tinted, blurred by the mural's Frost and bent by its Ripple, beyond each glass leaf, as your glass overlay does (on the stage after everything, a WebGL2 grab, sprites with a BlurFilter masked to the floor beyond the pane).

Please change, when `tintsLight(wallDoc) === true`:

1. **The view:** draw no tint and no Frost on that door at all (no `muralViewTint`, no frost sprite). Murals draw both.
2. **The handshake:** set `api.leavesGlassViewToMurals = true` once you do (1). Until murals see it, they leave the view on Slow Doors' doors to you, so nothing is tinted twice. Regular walls and core doors are already murals' own.
3. **Sight:** stays yours. Keep the glass door see-through as now. Murals add no edges on doors.
4. **The sheet:** please dim your Glass sub-head on that door, with a one-line note such as "Glass from the Mural section". Don't hide it: unticking Mural glass hands the glass straight back.
5. **Re-check:** on `penumbraWallMurals.glassChanged(wallDoc)` and `updateWall`, as now.

`api.glassOf(wallDoc)` keeps its fields and adds `{ glass, tint, tintStrength, frost, ripple, diffusion }`. After (1) you don't need it.

## Mural glass matches yours (from 1.47.3's wall-config.js and lang)

Murals' Glass sub-head is laid out as yours: the head with a (?) hint, then:

| Row | Slow Doors 1.47.3 | Murals 0.13.1 |
|---|---|---|
| Glass | tick box (`glass`) | tick box (`glassOn`) |
| Tint | colour, default #7fc8ff (`glassColor`) | colour, default #7fc8ff (`tint`) |
| Strength | 0–100 %, step 5, default 35 (`glassStrength`, stored 0–1) | the same (`tintStrength`, stored 0–1) |
| Frost | 0–100 %, step 5, default 0 (`glassFrost`, stored 0–1; 0.32 squares at 100) | the same (`frost`); also spreads the light |
| Bars and Glass | barred doors only | not in murals |
| Ripple | — | 0–100 %, step 5 (murals' own, last) |

## New glass ideas in murals (offered back to Slow Doors later)

The user: "we may give some of the new ideas back to Slow Doors glass after."

- **Ripple:** old crown glass. The light through it wobbles and shimmers slowly; the view through it bends (a filter on the view's sprite: screen px → world px, two sines).
- **Frosted glass and sight:** from Frost 60 %, sight through the glass is Limited (shapes, no detail).
- **Thick glass colours more:** the tint along the light's path through Thickness (Beer–Lambert), deeper at a slant.
- **A plain pane:** Glass on with no image makes the whole wall glass.
