# Penumbra hook: mural shadows in the soft-shadow overlay

For Penumbra's chat. Wall Murals 0.11.0 has its side done; this is the Penumbra side.

## The problem

Penumbra's soft-shadow overlay darkens the canvas by `strength × (G − R)` per point: G is the light a point
would get with no walls, R the light it actually gets, both from each light's own wall mask. Murals darken
the light in the light's own shader, but the overlay never hears about them, so where a mural blocks a light
the overlay still counts that point as lit. With scene darkness 1 that doesn't show (the light layer alone is
dark enough). Below 1, a wall's shadow gets the overlay's extra darkening and a mural's doesn't, so mural
shadows look lighter than wall shadows standing next to them.

## What Wall Murals offers (0.11.0)

```js
const murals = game.modules.get("penumbra-wall-murals")?.api;
murals?.shadowMaskFor(source)  // → { texture, rect, format } | null
Hooks.on("penumbraWallMurals.maskChanged", source => { /* compose the overlay again */ });
```

- `texture`: a PIXI RenderTexture.
- `rect`: Float32Array `[x, y, w, h]` in world px. The texture covers exactly this rect; it is not the light's
  bounding square.
- `format: "penumbra-mural-v1"`: premultiplied RGB. `rgb = T × A`, with `T` = the share of each colour channel
  that passes, and `A = 1 − solid / 2`. `solid` (0–1) is a share that is fully blocked regardless of T. That
  covers the solid part of a door's wall and Fill at opacity 1. White, with alpha 1, means nothing is in the way.
- `null` means this light has no mural shadow right now.
- The hook fires after a light's mask is redrawn or switched off, and is paced like the redraws (at most
  once per Quality `motionMs` per light during sway).

## What Penumbra needs to do

1. **Compose shader** (`composeFrag`): add a second sampler and rect. When `uMuralOn > 0.5`, read the mural
   mask at the world point and multiply `vis`:

   ```glsl
   uniform sampler2D uMural;
   uniform vec4 uMuralRect;   // world px
   uniform float uMuralOn;
   …
   if (uMuralOn > 0.5) {
     vec2 mu = (vWorld - uMuralRect.xy) / uMuralRect.zw;
     if (all(greaterThanEqual(mu, vec2(0.0))) && all(lessThanEqual(mu, vec2(1.0)))) {
       vec4 mm = texture2D(uMural, mu);
       vec3 T = mm.a > 0.0 ? mm.rgb / mm.a : vec3(0.0);
       float solid = clamp(2.0 * (1.0 - mm.a), 0.0, 1.0);
       vis *= dot(T, vec3(1.0 / 3.0)) * (1.0 - solid);
     }
   }
   ```

   Use the mean of T, not luminance: coloured glass passes its colour, and the light layer already tints it.
   The overlay only has to know how much light is missing.

2. **Compose loop** (`composeOverlay`): for each soft light, set
   `u.uMural = m?.texture ?? PIXI.Texture.WHITE`, `u.uMuralRect = m?.rect ?? [0, 0, 1, 1]` and
   `u.uMuralOn = m ? 1 : 0`, where `m = murals?.shadowMaskFor(src)`. Add the three uniforms to `composeMesh`'s
   defaults.

3. **Redraw:** on `penumbraWallMurals.maskChanged`, do what `softHooks.liftsChanged` already does: set
   `overlayState.dirty = true` and make sure the draw ticker runs.

4. Lights with soft shadows off aren't in the overlay at all, so nothing changes for them.

## Test

In a scene at darkness 0.5, put a light behind a mural with Opacity 1, Colour 0, next to an ordinary wall. The
two shadows should match. With Opacity 0.5 the mural's shadow should come out at about half the wall's.

Later on this route: Bounce and volumetrics could read the same mask, but that's parked.
