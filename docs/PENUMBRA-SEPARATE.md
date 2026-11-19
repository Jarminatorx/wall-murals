# Penumbra – Wall Murals stays its own module (for Penumbra's chat)

Murals 0.16.0, 2026-11-18. The user's decision: "Murals has become such its own entity, especially now with sight blocking etc., that I think it should remain a separate module."

## What this means for Penumbra

- **Nothing to fold in.** The old plan (prototype Murals as its own module, then move it into Penumbra) is dropped. Penumbra needs no Murals code, and Murals never edits Penumbra.
- **The mural card and Placement in Penumbra's gobos** (noted 0.10.2) won't happen as a merge. If Penumbra wants the card, it could become shared code, as the panel kit is.
- **Sway, Spin and Drift** stay written as Penumbra's motion code (`mural-motion.js` mirrors `motion.js`: `motionsOf`, `MOTION_TYPES`, `swayOffset`). That's kept by convention, not shared code.

## The interface between the two (unchanged; it's what Penumbra relies on)

All read live, never cached; each side works without the other.

### Penumbra reads from Murals

- **`game.modules.get("penumbra-wall-murals").api.shadowMaskFor(source)`** → `{ texture, rect, format: "penumbra-mural-v1" }` or null.
  - `rect` is in world px.
  - The texture is premultiplied: RGB is what passes × A, and A = 1 − solid ÷ 2 (the share Fill stops shows as dark as a wall).
- **Hook `penumbraWallMurals.maskChanged(source)`:** a light's mural mask was drawn again; compose it again.
- Penumbra's side of this (counting mural shadows in the soft-shadow overlay, `docs/PENUMBRA-HOOK.md`) was built in Penumbra 0.37.0: `muralMaskFor` and `wakeOverlay` in soft-shadows.js, with tests. Not yet checked in Foundry (darkness 0.5, a mural at Opacity 1, Colour 0 beside an ordinary wall: the two shadows match; Opacity 0.5 about half; `api.softShadows.diagnose(light).overlay.muralMask`).
- **The overlay's colour (open, offered to the user, not yet agreed):** the overlay darkens by the mean of what passes and draws black, so coloured glass shows grey in daylight (a directional light), where only the overlay shows a shadow. Glass would keep its colour there if the overlay darkened each channel on its own.

### Murals reads from Penumbra

- **Soft shadows:** `api.softShadows.config(source)` → `{ on, size, darkness }`. Murals uses the bulb size (grid units; degrees for a directional light) and the shadow darkness, capped as Penumbra caps them.
- **Quality:** while Penumbra runs, its `general.quality` setting decides Murals' Quality (Murals hides its own). Murals redraws on the `penumbraQuality` hook and on `clientSettingChanged` for `penumbra.general.quality`.
- **Lights:**
  - spotlights: `object._penumbraSpot.target` (the floor at the target's elevation);
  - directional lights: `object._penumbraDir` `{ toLight, altitude }`, and the source class's `penumbraSizeUnit === "deg"`;
  - Bounce's sources (`sourceId` starting `penumbra.bounce.`) are skipped.
- **Shaders:** Murals' call in light shaders is `penumbraMural(vUvs)`, so Penumbra's animation rewrite (`projection.js`) keeps it on the light's real position. Murals' masks are drawn at ticker LOW + 2, before Penumbra composes at LOW + 1.

- **Heights (Murals 0.16.2, to match Penumbra 0.50.1):**
  - a token's light at Wall Height's eye (`Token#losHeight`) while Wall Height runs;
  - a light's floor from EWH's `api.floorAt({ level })` for the light's own level, else EWH's rule (the level's `elevation.base`, else `elevation.bottom`);
  - Murals keeps its own Height of lights on the floor setting for a light not above its floor.

Penumbra 0.50.1 confirmed every name above unchanged (2026-11-19). If Penumbra changes any of these names or shapes, Murals needs to hear about it.

### Proposed on Penumbra's side (not yet agreed with the user)

Volumetrics and Bounce reading the same `shadowMaskFor` mask (coloured beams through stained glass, coloured bounce under a window). Nothing to change in Murals for it: the mask already carries colour per channel.

## Shared conventions

`shared/edge-conventions.md` revision 3 added (revision 4 is current) Murals' handshakes and hooks (§3–4), so Penumbra, Slow Doors and EWH work from one list.
