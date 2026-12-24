# Tuned numbers

Most of these values were set by eye in Foundry. Each row gives a value's reason, or what went wrong with other values. The lists record approaches that failed. Change a value only with the pictures in `test/out/` and a live scene to compare.

Two sight builds exist. "The rebuild" is the default. "The old build" is the client setting "Sight shadow: current".

These values have no recorded reason: `SIGHT.open`, `SIGHT.limited`, `SEE_THROUGH`, `THICKNESS_MID`, `COLOUR_GAIN_MAX`, `COLOUR_GAMMA`, `SATURATION_MAX`, `DEFAULT_EYE`, `PATTERNS_KEPT`, the sway's gust weights, and the card's 0.32 opacity outside the wall.

## The maths

### Rays through a thick mural

| Name | Value | Reason |
|---|---|---|
| `MAX_SAMPLES` (`mural-geometry.js`) | 24 | The shader's loop bound. A stone wall at 24 steps is clean; at 6 steps without widened copies it shows comb streaks. |
| `STEPS_PER_TEXEL` (`mural-geometry.js`) | 1.5 | A little over one step per image texel crossed, so a ray steps on every thin feature. |
| `LEVELS` (`mural-geometry.js`) | 5 | Copies widened over 2, 4, 8 and 16 texels, plus the image. With few steps, a ray that grazes a long wall jumps over stones; reading the copy that matches the step stops that. Shadows come out a touch fuller at low Quality. |
| `stepsPerSample` (`mural-geometry.js`) | 4 × maxSteps ÷ n, at least 3 | Each bulb point takes fewer steps when there are many, because the blur between points hides the gaps. |

- A ray keeps the least light any step passes. This gives one continuous shadow of every feature it crosses, with no ghost copies.
- A faster `dilate` with running sums (van Herk) was no faster in V8.

### Soft edges from the bulb

| Name | Value | Reason |
|---|---|---|
| `MAX_LIGHT_SAMPLES` (`mural-geometry.js`) | 16 | The shader's loop bound for bulb points, and the count at Quality 5. |
| `bulbRim` (`mural-geometry.js`) | 1.5 × the radius, 8 points | Each point's softened edge reaches half a gap further than the bulb. The widest gap, at 4 points, equals the radius, so the footprint needs a bulb 1.5 times as big. |
| `muralRig` (`mural-geometry.js`) | 0.999 × the distance to the mural | Penumbra's Soft Shadows caps a bulb the same way for a wall. A wider bulb reaches through the mural. |

- Pieces on one wall line add up what they stop. Multiplying their averages leaves a thin bright strip at a doorway's seam, wider with a bigger bulb: half the rays stopped by each piece gives ½ × ½ = ¼ of the light.
- The image blends into Fill from its edge outward. A blend centred on the edge darkens the image's last stretch where it runs to the wall's end, and draws a black line where a door meets the walls beside it.
- The eye shadow reads `openPyramid`, the clearest texel of each block. The averaged copies turn bars finer than a reading into grey: a rail at eye height then hides the far floor, and bright rims run along the bars' shadows.

### Soft edges at the wall

| Name | Value | Reason |
|---|---|---|
| `EDGE_SOFT` (`mural-geometry.js`) | 0.08 squares | With hard edges the shadow looks crunchy along the wall, and a thin strip of light shows between the mural's sides and the soft shadows of the walls beside it. |
| `LIGHT_FRONT` (`mural-geometry.js`) | 0.25 of the soft width | Enough to hide the mask's staircase along the wall's line. The full width leaves a thin cap of shadow past the line with no eye shadow over it. |

- Free edges fade outward, so the mural stays full to its edge and covers a neighbour's soft edge. An end shared with another mural wall stays hard, because two soft ends overlap into a dark seam.
- The fade is full on the wall's line. A fade that starts from nothing at the line leaves a lit strip along the wall. A fade centred on the line leaves the light's shadow and the eye's shadow both at half there, which shows as a lit, half-seen strip.

### The alpha and colour grades

| Name | Value | Reason |
|---|---|---|
| `HOLE_ALPHA` (`mural-geometry.js`) | 0.25 | The colour fades in this slowly so a blurred edge between a hole and a pane stays soft in colour too. At 0.02 it snaps. |
| `SOLID_EDGE` (`mural-geometry.js`) | 0.02 | Lead and paintings at alpha 1 stay uncoloured, so lowering Alpha Gain thins them to grey. |
| `HUE_FLOOR` (`mural-geometry.js`) | 0.05 | A near-black texel's hue is noise once divided by its brightest channel. Below this it fades to white, and black tints nothing. |
| `WHITE_AT` (`mural-geometry.js`) | 10 | Matches the top of the Gain slider. The mix 1 − 1/hi whitens quickly at first, so Gain 10 turns a mid colour almost white; a slower mix took it only a third of the way. |
| Wall cut in `throughRay` (`mural-geometry.js`) | 0.03 | Where the image passes less light than this it counts as wall. Alpha Lift 1 then stops all light, where Penumbra's shadow darkness would otherwise lighten it. |

- Gamma works per channel, as in Nuke. Gamma on the brightest channel alone keeps the colour as strong and reads as Saturation.
- Alpha sets how much the mural blocks, and the colour gives only its hue. The full "over" rule, (1 − α) + α × colour, let 40 % of the light through a solid grey stone wall.
- Alpha Gain fades the whole texel towards clear, so a pane keeps its hue as it thins.

### Panes, rims and lead

| Name | Value | Reason |
|---|---|---|
| `RIM_SOLID` (`mural-geometry.js`) | 0.9 to 0.98 | A rim needs a hole and a solid within one texel. Treating any step in alpha as a rim leaves faint light lines where panes meet the lead. |
| `EDGE_PASSES` (`mural-geometry.js`) | 3 texels | The antialiased edge between a pane and the lead can be two or three texels wide (alpha 239, then 153 over a pane at 133). Edge texels left out keep the lead's dark colour and show as black lines at low Alpha Gain or Sight density. |
| `reach` in `bleedColour` (`mural-geometry.js`) | 4 texels | Solid texels near a pane take its colour. Otherwise a reading between texels mixes in the lead's colour and draws a thin line of untinted light. |

- The colour counts only where `paneMap` finds a pane. Without it, the rim between a bar and a hole reads as dark glass: a dark outline stays round the bars at Alpha Gain 0, and fog beyond gets a black outline.
- A blurred reading takes its pane weight from the sharp alpha. Its own part alpha reads as a dark pane and darkens every soft edge.
- `drawScaled` halves in steps. One downscale by the browser left a slanted edge up to 0.39 texels off a straight line, against 0.09 in steps, and the eye shadow magnified it into a ropy edge.
- A B-spline read of the image thinned bars one texel wide.

### Glass

| Name | Value | Reason |
|---|---|---|
| `GLOW_FLOOR`, `GLOW_CAP` (`mural-geometry.js`) | 0.15, 4 | Penumbra's Lighting Multiplier shows a light at Brightness 0.5 at 0.3 of full, so a red 0.6 pane lands at about 0.18, far dimmer than the art. The gain makes up for that; the floor and cap bound it for very dim lights. |
| `FROST_VIEW` (`mural-geometry.js`) | 0.32 squares | The same blur as Slow Doors' Frost at 100 %. |
| `FROST_LIMITS` (`mural-geometry.js`) | 0.6 | From here up the glass shows shapes without detail, which is Limited sight. |
| `OLD_RIPPLE_WAVES` (`mural-geometry.js`) | 3 | Murals saved before Ripple had a size drew waves a third of the wall's height long. |

- Only the coloured part of the light gets the gain, so clear floor and grey shadows stay at the light's own level.
- An eye above the pane's top still sees the floor through the pane, out to where its line past the top lands. Giving no region there switches Frost off for a tall viewer.

### Sight from the image

| Name | Value | Reason |
|---|---|---|
| `SIGHT.eyeBand`, `SIGHT.smooth` (`mural-geometry.js`) | 0.15, 0.2 squares | They even out small details, so a fine mesh reads as one half-clear screen. |
| `SIGHT.minRun` (`mural-geometry.js`) | 0.25 squares | A lead line or a thin mullion would otherwise cut a window in two, and a diamond's tip would stay open. |

### Masks

| Name | Value | Reason |
|---|---|---|
| `viewBound` step (`mural-geometry.js`) | about 1/8 of the view, a power of two | A small pan keeps the same rect, so the mask stands. A directional mask over the whole scene gave 8 px a texel where one over the view gives 2. |

### Patterns

| Name | Value | Reason |
|---|---|---|
| Period size in `patternSize` (`pattern.js`) | 64 to 256 px; 32 to 128 px in a random tile | One small tile draws in about 2 to 12 ms. A picture the size of the wall, redrawn on every change with its blurred copies, lagged. |
| Splatter density in `patternSize` (`pattern.js`) | 40 px a period | Blobs are about a period across, so this is enough detail over an 8 × 8 tile. |
| Thin solids in `patternSize` (`pattern.js`) | 4 px across | Keeps a thin bar visible in its tile, up to the period's cap. |
| `RANDOM_CELLS`, `SPLATTER_CELLS` (`pattern.js`) | 4, 8 | The randomness repeats every so many periods, so the tile's edges meet. |

## The shaders and the view through glass

### Sight mask and overlay (mask shader)

| Name | Value | Reason |
|---|---|---|
| `EYE_CUT_W` (`mural-render.js`) | 0.05 | Half the width of the ramp around `SIGHT.limited`. Sight below Limited counts as none, as the token test and fog have it. When the mask hid in proportion, a Fill Opacity of 0.9 let 10 % of sight by and drew a light, soft grey. |
| Overlay ramp in `wallRead` (`mural-render.js`) | `SIGHT.limited` − 2 × `EYE_CUT_W` to `SIGHT.limited` | A texel the eye cannot see through is seen round (1), and one it sees through shows its colour. A hard switch at Limited made the look jump as Alpha Gain changed: the mask half opened onto an undimmed floor and the lead flashed grey. The ramp closes with the mask's own cut. |
| Reads across the eye's span in `wallRead` (`mural-render.js`) | 9 (3 × 3, a third of the span apart) from a copy whose block is a sixth of the span (`log2(6.0)`) | Neighbouring reads reach each other, so together they cover the span. The clearest read wins. Averaging over the eye let a thin rail at eye height hide the whole far floor and left bright rims along the bars' shadows. |
| Ghost cut-off in `wallRead` (`mural-render.js`) | `smoothstep(0.1, 0.3)` on alpha | Smoothing leaves a faint ghost of a bar at a hole's edge. The clearest read took it for a dark pane, so faint alpha reads as clear. |
| Supersamples in `main` (`mural-render.js`) | 4, on a rotated grid | One sample a texel is seen or hidden: a staircase that the texture's smoothing turns to rope once a mask texel exceeds a screen pixel. Four samples give the edge in-between greys, at four times the shader work. |

- The vision mask says seen or hidden, and the overlay carries how much a pane lets by. Foundry's lighting and fog both read the vision mask, so a grey in it darkens twice: a pane that let a third by came out near black, darker still in a dark scene.
- The eye is one disc. Several eye points made odd shapes and made the shadow jump as a token moved along a wall.
- The eye mask reads its blurred and opened copies through a cubic B-spline (`blurCopySmooth`). A cut at Limited through a bilinear read of a magnified copy steps along its texels.
- The overlay works out each of the four nearest texels, then blends the results. Blending the image first turns every bar's edge into a dark pane and draws black outlines, over darkness too. Reading the nearest texel alone steps when magnified. Taking the clearest of nine single texels draws stripes, copies of a hole's edge a third of the span apart.

### Image reads and edges (mask shader)

| Name | Value | Reason |
|---|---|---|
| Sharp read in `wallRead` (`mural-render.js`) | on when `gSharp` > 1.5 and the four alphas differ by more than 0.02 | A magnified image blends each alpha step across a whole image texel, which drew dark glows round the panes and round a clear hole. The sharp read narrows the step to about one mask texel. |
| Solid image in `throughRay` (`mural-render.js`) | `smoothstep(0.0, 0.03)` on the brightest channel let through | An image that lets almost nothing by counts as wall, as Fill does. Otherwise Penumbra's shadow darkness lightens it, and Alpha Lift 1 leaves the floor past the window lit. |

- The image's edge blends into Fill from the edge outwards. A blend half inside the image laid a door's solid Fill over the image's last stretch and drew a dark line where the door meets the next wall.
- In a blurred read, the sharp copy decides whether colour counts (`paneW`, `holeW`). A blur between a black bar and a hole has part alpha in the bar's colour, and it darkened every soft edge as a dark pane, even at Alpha Gain 0.
- Alpha Gain fades the whole texel towards clear, colour included, so a thin pane keeps its hue.
- `throughRay`, `shadeAt`, `wallT` and `wallRead` each keep one call site, and repeats are turns of a loop. GLSL inlines every call, and Direct3D's compiler unrolls the loops. Sixteen copies of the ray march took minutes to compile and crashed a browser.

### Light shader patch
- The illumination layer scales the light towards the scene's darkness colour. Scaling towards black creased the light at the edge of the hotspot and where the dim light runs out, because the brightest of light and darkness wins.
- Under Penumbra's soft shadows the illumination layer scales towards nothing. The darkness colour drew a grey, lit-looking patch over the dark there.

### View through glass

| Name | Value | Reason |
|---|---|---|
| `softPx` (`mural-glass-view.js`) | 2.5 × `canvas.blur.strength`, at least 3 screen px | About the width of Foundry's own vision blur. A hard stencil edge stood out against the soft shadows of the neighbouring walls. |
| Seen cut in `REGION_FRAG` (`mural-glass-view.js`) | `uSeenCut` ± 0.03 | The view draws only where the eye shadow lets the floor be seen, so Frost leaves the eye shadow's edge crisp. |
| Overlay blur taps in `REGION_FRAG` (`mural-glass-view.js`) | 16 on a disc of Frost's radius, weighted by what is seen | The overlay must blur as the copy did, so that the sharp overlay over the blurred one restores each pane's edge. Unweighted, the hidden lead darkened the blur and left bright rims inside the panes. |
| `S.blur.resolution` (`mural-glass-view.js`) | 0.5 above 8 px, else 1 | A big blur looks the same at half resolution and costs less. |

- The soft edge lies inside the region. When half of it lay outside, the frosted average drew a light line over the dark beyond, along the side of the view.
- The overlay is corrected after Frost's blur. Dividing the copy by the overlay before the blur brightened what Foundry draws after the overlay (fog, the edge of vision) and left a white glow.
- Frost blurs the masked copy, and a second pass divides by the blurred mask. A plain blur pulled in the bright floor on the viewer's side and spilled a tinted halo past the pane.
- The second pass runs on a holder round the sprite. PIXI runs a filter stack at its lowest resolution, so with Frost's blur at half the edge came out jagged.
- Frost's strength follows the mural's density. Uniform Frost blurred the view through a clear hole.
- Slots, sprites and filters are kept and reused. A new sprite and mask for each new value drew a shredded first frame.
- The view copies the finished picture on the stage. Rendering inside the canvas groups in mid-frame came out scaled and moved.
- The view sits just under Foundry's interface group, in whatever holds it. Above the interface, Frost broke targets, names and bars into pieces. v14 nests that group, so a search of the stage's own children misses it.

## What a token sees

### Resolution

| Name | Value | Reason |
|---|---|---|
| `EYE_IMAGE` (`mural-eye-shadow.js`) | 1024 | At 512, a lead line two or three texels wide in a 1024 image shrinks to one part-alpha texel, and sight passes part way through it. 1024 gives sight the same lines as light. The value ignores the Quality setting, so Quality leaves what a token sees unchanged. |
| `EYE_MASK` (`mural-eye-shadow.js`) | `minTexel` 1, `maxSide` 3072 | At 2048 a side, a wide screen zoomed out past about 0.9 got texels of 4 world px and rope-like, stepped edges. The fog's mask uses this layout with four samples a texel. |
| `EYE_SCREEN` (`mural-eye-shadow.js`) | `minTexel` 0.25, `maxSide` 4096, `step` 2^¼ | A texel stays about one screen px at any zoom. Texels in world px, doubling with the area drawn, reached over two screen px, and the shadow's edge looked blurred and eroded beside a wall's. Quarter-octave steps let a zoom change the texel a little at a time. |
| `VIEW_MARGIN`, `VIEW_SNAP` (`mural-eye-shadow.js`) | 0.15, 256 world px | The mask covers the view and this margin, so its texels stay fine; a mask over the whole scene had ropy edges. The snap keeps the mask through small pans. |
| Supersampling threshold in `update` (`mural-eye-shadow.js`) | 1.01 screen px a texel | Four samples a texel smooth the staircase when the GPU's size limit makes texels coarser than a screen px. At one screen px the staircase is too fine to see, and four samples would cost four times as much. |

### What counts as hidden

| Name | Value | Reason |
|---|---|---|
| `SOLID_CUT` (`mural-eye-shadow.js`) | 0.05 | Lead and a solid Fill pass 0, and the densest pane of the glass lab test image passes 0.15. The cut between them hides solid parts and keeps every pane visible. The token test uses the same cut, so a token behind a visible pane is visible too. |
| Ramp in `SOLID_FRAG` (`mural-eye-shadow.js`) | ±0.02 | The ramp spans about one texel, which keeps the cut sharp. |
| `SIGHT.limited` in the old build (`mural-eye-shadow.js`, `seenCut`) | 0.15 | The old build hides what passes less than Foundry's Limited cut, so a Fill Opacity of 0.9 hides fully, as a wall does. |
| Ramp in `FOG_FRAG` (`mural-eye-shadow.js`) | ±0.03 round `SIGHT.limited` | Fog records seen or hidden. A 10 % share adds up over about 30 commits a second while a door moves, and the floor counts as explored within frames. |

### Soft edges

| Name | Value | Reason |
|---|---|---|
| `EYE_OUTLINE_MATCH` (`mural-eye-shadow.js`) | 1 | The rebuild's outline takes the width of Foundry's own blur, so it meets a plain wall's edge. Jar checked 1 in Foundry and it looked right. `api.eyeDebug({ outline: k })` tries other widths live. |
| `EYE_BLUR_SHARE` (`mural-eye-shadow.js`) | 0.5 | Old build only. At Foundry's full blur, each small pane's patch gets a dark ring over unexplored black. Unblurred, a visible step appears where the shadow meets Foundry's own sight edge. Half the blur halves the ring and shows no hard step. |
| `GAUSS_TAPS` (`mural-eye-shadow.js`) | 12 a side, over 3 sigma | The taps sit one texel apart while 3 sigma fits in 12 texels and spread wider past that, so the cost stays fixed. |
| Mask padding in `plan` (`mural-eye-shadow.js`) | 3.5 sigma | The blurred outline reaches past the shadow's bounds. A mask that ended at those bounds cut off the outer half of the soft edge and left a gap. |

### The eyes

| Name | Value | Reason |
|---|---|---|
| `EYE_RADIUS` (`mural-eye-shadow.js`) | 1 scene unit | One foot gives a head room to bob. With a point eye, a rail at eye height hides everything beyond it. The size fades with Wall Profile's lean: a full-size eye at every distance turned the shadows of bars into spikes near the wall and eroded them from further off. |
| `EYE_POINTS` (`mural-eye-shadow.js`) | 13 points: the middle, six half way out, six at the rim | The clearest point decides whether the eye sees a token. Three heights or five points gave odd shapes that popped as a token moved along a wall, and a token beyond a fence stayed hidden. |
| `MAX_EYES` (`mural-eye-shadow.js`) | 4 | Each eye costs a full eye shadow. Four eyes need eight textures in one combining pass. |
| Tie-break in `PICK_FRAG` (`mural-eye-shadow.js`) | 0.5 × the overlay's brightest channel | Where two eyes both see a texel, the first eye used to win and the view kept a far token's tint and lead. The half weight picks the eye that sees the texel clearest. |
| Token sample points in `hidesToken` (`mural-eye-shadow.js`) | heights 0.05, 0.5 and 1 of the eye's height; the centre and a third of the width either side | A token is hidden when murals block the lines to all nine points, so one visible part shows the token. |

### Approaches that failed

- Flat sight pieces beside the eye shadow block a second wedge: a rectangle appears where the eyes see under the image.
- A partial grey in Foundry's vision mask darkens more than its share, because Foundry's lighting and fog also read that mask. A pane that passed a third came out near black. The mask holds seen or hidden, and the overlay carries the panes.
- The overlay above the canvas groups tinted wall lines, doors, drawings and icons, dimmed explored fog and drew a tinted wedge past the window's end. It sits last in the environment group.
- Foundry's `AlphaBlurFilter` covers its whole vision mask. Our sprite drawn inside that pass gave the lead a grey core and the panes a dark glow.
- `renderer.render(sprite, { renderTexture })` inside the mask's render left the frame drawing to the wrong target: a red screen until reload. `hookMask` binds the texture and restores the target itself.
- Foundry's blur filter drawn into our own texture did not give a plain blur, so the lead's core came out part seen. The outline uses our own Gaussian.
- One blur over the whole mask eroded the holes and panes inside the mural. Only the outline is soft.
- Line of sight written into the mask's alpha with custom blend modes on a Graphics failed: Foundry's batch renderer drew it as a plain fill and every mask became fully seen. Each line of sight has its own texture.
- An eye drawn as a bulb in the rebuild (eight drawings an eye) lagged near walls, and the lead turned see-through while the panes stayed. The rebuild draws from a point.
- An average over the eye's disc hid the far floor behind a thin rail and left bright rims along the shadows of bars. The clearest point decides.
- Frost applied to the image's sight shadow spread it like light and wore it away. Frost blurs only the view beyond the glass.
- Seen patches grown in the fog to offset Foundry's softening left the lead's shadow half explored, in blobs.
- The on-screen mask used for fog commits left explored slices the image hides and black slivers: the mask can be a frame behind the token and covers only the view. Each commit draws its own mask over the whole vision.
- A list of covered doors filled by the last update made `coversDoorSight` flicker while a door opened. It reads the murals as they stand.

## Lights, images and doors

### Quality and drawing pace

| Name | Value | Reason |
|---|---|---|
| `QUALITY_LEVELS` `minTexel`, `maxSide` (`murals.js`) | 4–1 px, 512–2048 | The mask's resolution. A coarser grid blurs and steps the shadow's edges; a finer one costs more to draw. |
| `QUALITY_LEVELS` `viewSide` (`murals.js`) | 1024–3072 | A directional light has one mask for the whole view, so it can be larger than a lamp's. At zoom 1 on a 1080p screen it gives 2 px a texel at Quality 3 and 4. |
| `QUALITY_LEVELS` `maxSteps` (`murals.js`) | 6–24 | Steps through a thick mural. A stone wall at 6 steps showed comb streaks and 24 steps were clean, so the thickened image copies fill the gaps at low Quality. |
| `QUALITY_LEVELS` `motionMs` (`murals.js`) | 100–16 ms | The shortest time between draws of a changing shadow. |
| `QUALITY_LEVELS` `lightSamples` (`murals.js`) | 4–16 | Points of the bulb averaged into a soft edge. More points cost more; thick murals take fewer steps per point because the blur covers the gaps. |
| `DRAW_BUDGET_MS` (`murals.js`) | 4 ms | Mask drawing allowed per frame. The lights left over draw in the next frame from their latest state, so shadows never queue up behind the lights. |
| `viewRect(0.15)` for a directional light (`murals.js`) | 15 % margin | One mask over the whole scene gave 8 px a texel at Quality 3 on a 48-square scene, and a lattice came out chunky. The mask covers the view with a margin, and its rectangle snaps so small pans keep it. |
| Mask ticker priority (`murals.js`, `queue`) | `LOW + 2` | At `LOW + 1` other modules' drawing could go first and use the last frame's mask, and the shadow of a moving light flickered. |

- A changing shadow always draws at full Quality, at most once per `motionMs`, with a trailing draw for the last change. Drawing cheaply during a change and at full Quality afterwards showed as a pop when a door settled or a mural was edited.

### Images and patterns

| Name | Value | Reason |
|---|---|---|
| Default image preload (`murals.js`, `renderWallConfig`) | idle time, 1500 ms at most; 200 ms without `requestIdleCallback` | The first mural took about 3 seconds to appear. Preparing the image and the eye shadow's own copy of it takes about a second, so both start while the sheet is read. |

- `drawScaled` shrinks images in halving steps. The browser's one-step downscale aliased slanted edges, and the eye shadow magnified them into a ropy outline.
- `bleedColour` runs the panes' colour under the lead. Without it light lines show beside the lead.

### Light through murals

| Name | Value | Reason |
|---|---|---|
| Solid test in `blocksLight` (`murals.js`) | density 0.999 | Only a fully dense mural may stop light as a plain wall does. |
| `defaultHeight` (`murals.js`) | 20 | The height of a mural on a wall with no top, in scene units. Raised from 10 by eye. |
| `floorLampHeight` (`murals.js`) | 10 | A lamp at floor level needs a height to cast from, in scene units. Raised from 5 by eye. |
| Bulb cap in `withBulb` (`murals.js`) | 0.95 × the light's radius | Penumbra caps its bulb at the same share. A different cap softens a mural's shadow differently from a wall's. |

- A mural that lets no light by stops light on its wall's own edge. With the wall's Light restriction at None, the floor behind counts as inside the light, and a token saw it lit but dark.
- Such a mural casts no mask. The wall's shadow and the mask drawn together looked thicker and blurrier than the neighbouring walls' shadows.
- The illumination shadow scales the light towards `canvas.colors.background`. The shader's `colorBackground`, `colorDim` and `colorBright` uniforms are white in v14, and shading towards them erased the shadow.
- With Penumbra's soft shadows in the same shader, the shadow removes the light's colour and alpha. Shading towards the background colour laid a mid grey over the darkness.
- An end that two mural walls share stays hard. Two soft ends overlap into a dark seam.

### Doors

| Name | Value | Reason |
|---|---|---|
| `DOOR_MOVING_MS` (`murals.js`) | 2500 ms | Core reports no door movement. The sheet warned "No light casts it" while a door closed, so a door counts as moving for this long after its state changes. |
| `swayAgain` delay (`murals.js`) | 150 ms | An open door casts nothing, which stops the motion ticker. Without a second look after the door has pieces again, its motions stayed frozen until a setting changed. |
| Second look after a wall is created or deleted (`murals.js`) | 60 ms | Foundry may still list a deleted wall while the hook runs, and its shadow stayed as a ghost until the view refreshed. |
| `glassChanged` pacing (`murals.js`) | 100 ms | A slider drag in the sheet would otherwise ask Slow Doors to read the door again at every step. |

- The wall below and above a doorway casts as Fill, solid by default. The image fills the doorway at rest and in motion, so its scale stays the same as the door settles.
- The pieces on one wall line add up what they stop before they enter the mask. Multiplying their separate averages let a thin strip of light through between a doorway and the wall above it, and up the middle of a double door.

### Sight at eye level

| Name | Value | Reason |
|---|---|---|
| `frostHides` (`murals.js`) | 0.3 | A token behind frost above this is hidden and cannot be targeted. Targets seen through heavier frost showed in pieces. Lowered from 0.5 by eye. |

- The wall's own edge stops blocking sight only on this client, and nothing is saved. With the module off, the wall blocks sight and reveals nothing.
- The flat sight edges stand down while the eye shadow runs. Together they blocked a flat wedge over the 3D shadow, where eyes should see under a raised disc.
- A mural that lets no sight by leaves its wall's sight alone. An eye shadow beside the wall's own sight left a slight gap along the wall.
- The wall's edge is found by its own id in every Level's collection. Looking it up by the wall's id found nothing in v14, and murals had no effect on sight.

## The wall sheet and the preview

### Wall sheet

| Name | Value | Reason |
|---|---|---|
| `DEFAULT_IMAGE` (`wall-sheet.js`) | `stained-glass.webp` | Turning the mural on with an empty Image slot fills it with this picture, so the first click shows a mural. The alternative was a "No image yet" warning. |
| `pwm-no-anim` (`wall-sheet.js`) | two animation frames | Foundry redraws the sheet on each door click. The kit's 120 ms opacity fade then ran from full to grey and the greyed rows flashed. The section starts without transitions. |
| Mural section's place (`placeSection`) | after the last of the wall's own sections | Slow Doors reorders the sheet's sections and keeps its own section, hidden, at Door Type None. Following the last section keeps Mural at the bottom through both. |
| Rows that do not apply | greyed in place | Hiding them moved the other rows about. |
| `StatusDoorMoving` (`showStatus`) | look again after 500 ms | "No light casts it" was wrong while a door moved, and an empty status line made the rows below jump. |
| `StatusClear` (`showStatus`) | a note | Gain and Lift at 0 clear the mural. A warning there read as a fault. |
| `statusSoon` (`wall-sheet.js`) | 300 ms, and again on each `maskChanged` | Lights update a frame or two after an edit. A single look at 300 ms left "No light casts it" standing while a new image loaded. |
| Label column (`alignInputs`) | measured from the form's first native row | The inputs line up with Door Configuration's. |
| Eye line hooks (`eyeCheck`) | token control, update and refresh, and level change | The line once moved only after a control in the sheet was touched. |

- An edit's preview waits for the next frame. A frame that landed after the sheet closed left the unsaved mural on the wall, so closing cancels it.
- Older murals store Sway's `period` in seconds. The Speed row shows its inverse, in swings per second.
- Reset must look for a curved slider's placeholder on the number box beside it. The named field has none, and Reset did nothing on Drift, Pulse Speed and Swirl Size.

### Card and preview window

| Name | Value | Reason |
|---|---|---|
| `CARD_BOX_HEIGHT` (`preview-window.js`) | 20 scene units | The card is the size of a wall this high. A card sized to the wall itself changed shape whenever the wall's top changed. |
| `CARD` (`preview-window.js`) | 260 × 320 px, frame 6 px | The card always draws at this width and the kit scales it down in a narrow column, so its lines and checkerboard keep their proportions. |
| Length mark (`marks`) | a thick light line with a dark edge and round handles | It resembles a wall on Foundry's canvas. |
| Height mark (`marks`) | dotted, with ticks | A solid line read as a second wall. |
| `READ_MAX` (`card-preview.js`) | 192 px | The card redraws every pixel on each slider step, so it reads a small copy. |
| Checkerboard cell (`drawCard`) | 8 display px | Sizes follow display px, so a low-resolution draft looks like the full card. |
| Dashed eye line (`drawCard`) | clamped to the frame | The line vanished when the eyes were above a low wall. It now stays at the eyes' height, or at the frame's edge beyond that. White marks the eye's height alone (Sight as the wall, or an image still loading). |

- Dragging follows the pointer in the page's pixels. Measuring in the canvas's own pixels was tried and dropped: a draft redraw nudges the canvas between moves.
- The image's edges snap only while it is neither turned nor tiled; otherwise its middle alone snaps.
