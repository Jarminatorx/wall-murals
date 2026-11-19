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
- Penumbra's side of this (counting mural shadows in the soft-shadow overlay) is `docs/PENUMBRA-HOOK.md`, sent earlier and not yet built as far as Murals knows.

### Murals reads from Penumbra

- **Soft shadows:** `api.softShadows.config(source)` → `{ on, size, darkness }`. Murals uses the bulb size (grid units; degrees for a directional light) and the shadow darkness, capped as Penumbra caps them.
- **Quality:** while Penumbra runs, its `general.quality` setting decides Murals' Quality (Murals hides its own). Murals redraws on the `penumbraQuality` hook and on `clientSettingChanged` for `penumbra.general.quality`.
- **Lights:**
  - spotlights: `object._penumbraSpot.target` (the floor at the target's elevation);
  - directional lights: `object._penumbraDir` `{ toLight, altitude }`, and the source class's `penumbraSizeUnit === "deg"`;
  - Bounce's sources (`sourceId` starting `penumbra.bounce.`) are skipped.
- **Shaders:** Murals' call in light shaders is `penumbraMural(vUvs)`, so Penumbra's animation rewrite (`projection.js`) keeps it on the light's real position. Murals' masks are drawn at ticker LOW + 2, before Penumbra composes at LOW + 1.

If Penumbra changes any of these names or shapes, Murals needs to hear about it.

## Shared conventions

`shared/edge-conventions.md` revision 3 adds Murals' handshakes and hooks (§3–4), so Penumbra, Slow Doors and EWH work from one list.
