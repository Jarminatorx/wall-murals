# Penumbra – Wall Murals — notes

**Module id:** `penumbra-wall-murals` · **Version:** 0.77.0 · **Target:** Foundry v14 only · **Status:** working in Foundry (the user's first look at 0.1.0: shadows from an image with alpha); 0.1.1 fixed the crease they found but lost the shadow; 0.1.2 brought it back (confirmed working). 0.2.0 added Opacity, colour grading and placement controls (working well). 0.3.0: thickness as a solid with adaptive steps, and a card preview. 0.4.0: Quality, sway, thickened copies, a long broken stone wall to test with. 0.5.0: murals on doors (Slow Doors' doorPieces, core's door state, @door).

Its own module in the Penumbra family (the "Wall Mural" chat; see `wall-mural/HANDOFF.md` in the Project). Started as a Penumbra side branch to fold in later; since 0.16.0 (the user, 2026-11-18) it stays separate: it works without Penumbra, and half of it is sight, not light. Penumbra and it meet through handshakes only (`docs/PENUMBRA-SEPARATE.md`, `shared/edge-conventions.md` §3–4).

Terms (shared with Penumbra, Slow Doors and Heightmaps): **Wall** = WallDocument. **Edge** = canvas.edges entry. **Segment** = `{ax, ay, bx, by}`. **Sense** = move / sight / light / sound.

## 0.77.0 (2026-12-20: sight as a painted sheet)

- **The user:** yes to the painted sheet (0.75.0's option sheet, bottom row): a token sees the mural's own colour painted over what's behind, as solid as its alpha; Colour Lift 1 an all-white sheet.
- **Now (the rebuild, Sight shadow New):** the view past a mural = what's behind × (1 − density) + paint, paint = the graded colour itself (not its hue) × density × Tint × Sight tint, on the panes (kc: not holes, solids or the rim; the lead is hidden anyway).
  - The overlay is now the plain drawing decoded (the solid cut's own: black colour, no tint): 1 − density, uncoloured. Was (0.50.0): the light's drawing from the eyes.
  - A paint pass (`uPaint` in the mural shader: what it "stops" is 1 − paint, so thickness and several murals multiply as the light's do; Fill paints its colour × opacity; no shimmer) decoded by `PAINT_DECODE_FRAG` into `state.prt`, drawn by a sprite `eyePaint` with ADD right after the overlay (same parent; the overlay's "already in place" checks allow it there, so neither moves each frame). Several eyes: each eye's paint, the picked eye's taken (`takeInto`). The old build draws no paint.
  - Frost's view (mural-glass-view.js): `overlayMask().paint` as `uPa`; the blurred paint taken out of the blurred copy, what's behind put right by the overlay as before, the sharp paint added back.
  - Sight tint now means how much paint (0: only darker). The paint isn't lit by the scene: a painted mural shows its colour at any darkness, as the overlay always has (the user: sight is irrelevant to the light).
  - CPU twin: texelModel's `seen` and `paint`.
- **Tests:** geometry 268 (+5: seen and paint; Lift ±1; Sight tint; a hole), pattern 35, render 150 (+1: the paint pass against the CPU on the red pane), glass view 26, mock 488 (+3: the paint sprite after the overlay, ADD, not moved each frame; none with the old build); Penumbra's 3 + 8 skipped. ALL PASSED.

## 0.76.0 (2026-12-20: option C: alpha blocks the light, colour only tints it)

- **The user on 0.75.x:** Alpha Gamma 3 looked like 1 (under option B a pane all of coloured glass still passes its colour); Alpha Lift popped between 0.95 and 1 (B's solid rule). Sheet `alpha-options.png` (not kept): B against C. The user: "white (solid alpha) should block light": **option C**.
- **Now** (texelModel, `hueOf`, the shader's colourOf): T = (1 − d) × hue × Tint on the panes, hue = the colour ÷ its brightest channel, fading to white below `HUE_FLOOR` 0.05 (black tints nothing, near-black isn't noisy). Alpha 1 blocks all; Alpha Gamma above 1 blocks more; Alpha Lift fades to black with no jump. Black or white colour: the alpha's grey shadow. For the light only the colour's hue counts (Saturation, Tint, Gamma's washing out; Gain and Lift through the hue only). The overlay (the view past) the same. Kept from 0.75.0: the solid cut's copy black (no tint either way), the warm-up, the preload.
- **Still open:** sight as a painted sheet (the view showing the mural's colour and brightness over what's behind).
- **Tests:** geometry 263 (C's values; a dark red pane passes as a bright one; Alpha Gamma 3, Lift 1, Lift 0.95), pattern 35, render 149, glass view 26, mock 485 (glassOf's amber half through again); Penumbra's 3 + 8 skipped. ALL PASSED.

## 0.75.1 (2026-12-20: no CanvasEdges#refresh on v14)

- **The user:** v14's console warning "CanvasEdges#refresh has been deprecated … getEdges computes edge intersections automatically", from mural-sight.js's queueRefresh.
- **Now:** refresh only where the edges collection has no `getEdges` (before v14). Murals changes edges only by `set` / `delete`, which v14 follows itself; vision is still refreshed through `canvas.perception.update`.
- **Tests:** mock 485 (+1: with getEdges no refresh, vision still refreshed); the rest as 0.75.0. ALL PASSED.

## 0.75.0 (2026-12-18: Colour as the glass's own colour (option B); the first mural's wait)

- **The user on 0.74.0:** Lift −1 made the image all black, light and sight: the colour acted as a second alpha. Sheet of options (`lift-options.png`, not kept): the user chose **option B**: the alpha is how much glass there is, the colour is that glass's own colour. Also: "take another crack at Gain"; a 3 second wait before the scene updates the first time a wall becomes a mural, seen through a token.
- **Option B** (texelModel; the shader's colourOf): what passes = (1 − d) + d × rgb × Tint on the panes (was (1 − d) × rgb × Tint). Black glass (Lift −1, Gain 0) casts the alpha's shadow, grey by density; white glass (Lift 1, Gain 10) changes nothing; the image's colours in between, paler than before (a red 0.6 pane at alpha 0.5 lets by 0.8, 0.5, 0.5). Solids (lead, a painting at alpha 1) and the rim between a hole and a solid keep their density only (kc as before), so the lead stays solid at any colour. Alpha Gain's fade, Sight density, Sight tint and Thickness as before, on the new value. The overlay (the view past a mural) the same sum, so sight matches the light: Lift −1 dims the view by the alpha.
- **Not yet:** the sight row of the option sheet, the mural as a painted sheet seen over what's behind it (Lift 1 an all-white sheet): the overlay multiplies the finished picture, so a painted colour needs it drawn as "over" (multiply and add) and the Frost view and several eyes taught the same. Asked the user.
- **The solid cut** (the rebuild's step 2) drew its copy with every pane white (Gain 0, Lift 1), which under B is clear glass: now black glass (Gain 0, Lift 0), so what passes is 1 − density again.
- **Gain** under B: 0 black glass, 1 as it is, above towards white (0.74.0's rule), so clearer glass.
- **The first mural's wait:** measured here (1024², this workspace): the image's copies take about 0.8 s on the CPU (dilate 0.46 s, bleedColour 0.12 s), and the 512 copy 0.3 s more; the shader's first compile can be the larger part on Windows. Now: (1) `warmUp` (mural-render.js) hands both mural programs to the browser at canvasReady with KHR_parallel_shader_compile, nothing waiting (PIXI's link twice, both warmed), so PIXI's compile at the first draw finds them in the browser's program cache; without the extension nothing is done. (2) A wall sheet opened on a wall with no mural gets the default image ready at both sizes in idle time. (3) `diagnose().firstDraw` (the warm-up, the first paint's ms) and each image's `loadMs` / `prepMs`. A faster dilate (running sums, van Herk) was tried: no faster in V8, dropped.
- **Tests:** geometry 262, pattern 35, render 149, glass view 26, mock 484 (Penumbra's 3 + 8 comparisons skipped). Geometry: option B's values (red, white and black panes; Tint; thick glass; Lift and Gain); the Frost edge measured between 0.6 and 0.95 (a red pane now passes 0.55 green). Render: warmUp (here no parallel compile: the background check not run). Mock: glassOf's amber pane, the preload, diagnose. ALL PASSED.

## 0.74.0 (2026-12-18: Colour: Invert first, Gamma per channel, Gain towards white faster)

- **The user (screenshots with Colour ▸ Invert on):** Lift 1 went black (should be all white; −1 all black); higher Gain went darker (10 should be almost white, 0 full black); Gamma acted like Saturation (should lighten, a little washed out). Saturation right.
- **Why:** Invert came after the grade, so with it on everything ran backwards (Lift 1 white → inverted black). Gamma (since 0.47.0) acted on the brightest channel and scaled all three alike, so the colour stayed as strong as it got lighter.
- **Now** (gradeTexel, the shader's colourOf): Invert first, then Saturation, Gamma per channel (as Nuke), × Gain, + Lift. Lift 1 is white and Gain 0 black whatever Invert is. Past full, Gain still keeps the hue and goes towards white, now by (1 − 1/hi) ÷ (1 − 1/WHITE_AT): quick at first, all white at WHITE_AT 10 (Gain 10 on a mid colour almost white; was a third of the way). Hints updated. A mural saved with Invert on looks different (no old-look conversion, as agreed at 0.19.0).
- **Tests:** geometry 259, pattern 35, render 147, glass view 26, mock 482 (Penumbra's 3 geometry and 8 render comparisons skipped: no Penumbra copy beside it; +5 geometry: Lift ±1 and Gain 0 / 10 with Invert on and off, Gamma washes out, Gain 10 almost white; +2 render: the new grade GPU against CPU). ALL PASSED.

## 0.73.0 (2026-12-17: frosted glass past the threshold explores nothing behind it)

- **The user on 0.72.0:** Frost scaling and the height fix good. The side walls' shadows "vanishing" (with murals off): found live, Penumbra's: a light higher than a wall puts the long finite shadow inside the light's shape, so it counts as seen (spec `wall-mural/NEXT-PENUMBRA-UMBRA-SEEN.md` for Penumbra's chat). Fog: asked about a frosted memory (possible, but Murals' own record, saving and a blur each frame); chose instead: frosted glass past the threshold explores nothing behind it.
- **Now:** for the fog's drawing only, a texel where Frost × its density is above "Frost hides tokens above" (0.3) counts as solid (shader `uFogCut` in densOf / densFullOf; `fogLook` in mural-eye-shadow.js; sight's copy keeps the mural's Frost as `frostSeen`, since sight never draws Frost). The same rule as Frost's look (0.72.0) and who's hidden (0.71.0): a hole still explores; a dense pane doesn't. The sight shadow and the light are unchanged.
- **Tests:** geometry 257, pattern 35, render 153, glass view 26, mock 482 (+2: half-dense glass at Frost 0.5 explored, at 0.8 not; the fog cut's values). ALL PASSED.

## 0.72.0 (2026-12-17: Frost by density; Frost seen from over the top; threshold 0.3)

- **The user on 0.71.0:** "It works great"; the threshold's default 0.3. At 5 ft the clear square was frosted like the rest ("can the blur be multiplied by the alpha?"); at 10 ft (eyes over the window's top) Frost switched off; a one-frame flash of the shadows beside the token when the elevation changes ("could be EWH"). New, being thought over by the user: fog of war explored through the mural is remembered crisp and untinted (asked: frosted glass explores nothing / only past the threshold / no mural explores).
- **Frost by density:** the frosted view is laid over the sharp one by how dense the mural is there (1 − the overlay's brightest channel: a hole 0, a grey pane at d, d; a coloured one a little more). No overlay: all frosted, as before.
- **Over the top:** `throughRegion` gave nothing when the eye was over the pane's top (looking over it); the eye sees through it down onto the floor out to where its line past the top lands (d × (z − bottom) ÷ (z − top)). Under the bottom: still none.
- **The flash:** measured live (Claude in Chrome, the Captain lowered 5 ft and back, frame by frame): the eye, Foundry's sightRefresh, its vision mask render and our mask's redraw all in the same frame at every step of the animation, so not Murals' sight shadow. A fix tried (redrawing ours as Foundry redraws its mask) changed nothing and was taken out. Likely EWH's or Penumbra's side: asked the user to check with Murals' eye shadows off.
- **Frost hides tokens above:** default 0.3.
- **Tests:** geometry 257 (+1: eyes over the glass see through it down to where the line past its top lands), pattern 35, render 153, glass view 26 (eyes over the glass: a region now), mock 480. ALL PASSED.

## 0.71.0 (2026-12-17: a Frost threshold for seeing tokens; the view really under the interface)

- **The user on 0.70.0:** the side line gone, the console line great. Targets through Frost still in pieces (most visible over the lead). Asked: a setting, Frost threshold (default 0.5): above it a token on the other side can't be targeted, no sign of it at all; below it the target, outline and so on drawn on top of the blur, whole.
- **The threshold:** world setting "Frost hides tokens above" (`frostHides`, 0–1, default 0.5; 1: never). A line from the eye to a token that crosses a mural with Frost above it (within its height) doesn't see the token (`hidesToken`); seen only so, the token is hidden, so it can't be targeted.
- **The interface:** in v14 the interface group isn't the stage's own child, so 0.70.0 (looking only there) still put the view after everything: the copy, blurred and masked to what's seen, covered the targets, names and bars where seen (they showed only over the lead, where the copy isn't drawn). Now the view goes beside the interface in whatever holds it, at its zIndex, just before it.
- **Tests:** geometry 256, pattern 35, render 153, glass view 26, mock 480 (+1: seen through Frost 0.3, hidden through 0.8, threshold 1 never). ALL PASSED. The interface placement not yet seen in Foundry.

## 0.70.0 (2026-12-17: Frost's view under the interface; no line at its side; console line at init)

- **The user on 0.69.0:** Murals' console line not shown (after a restart); still a light line along the view's side (where the next wall's dark starts); with Frost, targeting a token seen through (Alt) showed its target, name and bar in pieces.
- **Targets:** the glass view copied and redrew everything, the tokens' interface too (borders, targets, names, bars), so with Frost those were blurred away where seen. The view now sits just under Foundry's interface group (`canvas.interface`): the scene, lighting and fog are in the copy; the interface is drawn after, crisp. Without one, as before.
- **The side line:** the regions' soft edge ran half outside the region, laying the frosted average over the dark beyond; now all inside.
- **Console:** at init (beside Penumbra's and EWH's), not at ready.
- **Tests:** geometry 256, pattern 35, render 153, glass view 26 (the soft-edge and bleed checks moved inside the edge), mock 479. ALL PASSED. Not yet seen in Foundry (logged out by the user's restart).

## 0.69.0 (2026-12-17: no white glow with Frost)

- **The user on 0.68.0:** a bit of white glow round the edges with a high Frost (the far edge of the view, along the neighbouring walls' shadows, along the wall line).
- **Found live (Claude in Chrome, the user's glass lab, Frost 1, the Captain selected):** with 0.68.0's overlay division switched off the glow went (and the panes mushed again). Dividing the copy by the overlay brightened what Foundry draws after the overlay (fog, the vision's edge).
- **Now:** the copy isn't divided; after the blur, the average is multiplied by the sharp overlay over the overlay blurred alike (16 taps on a disc of Frost's radius, weighted by what's seen, as the copy's blur is: unweighted, the hidden lead darkened it and left bright rims inside the panes, seen live too). Tried live by swapping the shader into the running view (then put back): no glow, no rims, each pane's colour sharp.
- **Tests:** geometry 256, pattern 35, render 153, glass view 26, mock 479. ALL PASSED.

## 0.68.0 (2026-12-16: Frost blurs only what's seen through; the light stays crisp)

- **The user:** Frost should blur what the token sees through the wall, with the lead and the panes' colours sharp on top; on the light, option 1: Frost doesn't touch it.
- **Light:** Frost no longer spreads the light (`FROST_LIGHT` false: `frostWidth` 0, the shader's `uFrost` 0). `glassOf` still reports `frost` / `diffusion` for Slow Doors.
- **The view:** the glass view's copy of the finished picture holds the eye shadow's overlay (each pane's colour multiplied in); the region filter now divides it out before Frost's blur and multiplies it back after, sharp, per pixel (`overlayMask()` from mural-eye-shadow.js, uniforms `uOv`, `uOvRect`). What's hidden (the lead) was already kept out of the blur (0.25.0's seen mask).
- **Tests:** geometry 256 (the Frost light checks now check the light stays crisp), pattern 35, render 153, glass view 26, mock 479. ALL PASSED. The view's overlay handling is not covered headless: to check in Foundry.

## 0.67.0 (2026-12-16: a mural that lets nothing by is a plain wall)

- **The user on 0.66.0:** "That's working". Exposed: with the mural solid, its light shadow thicker and blurrier than its neighbours' (both the wall's and ours drawn), and from the dark side a slight gap at the bottom along the wall (our eye shadow beside the wall's sight). Frost: doesn't look great (asked what it should do; the user: it should blur what the token sees through the wall, not the token's side; some blur in the light maybe, but not as it works now).
- **Now:** a mural that lets no light by (`blocksLight`) casts no light mask of its own (the wall stops the light, 0.66.0); if no sight gets by either (Sight density 1 or more: `solidSight`), its wall keeps its own sight (no pieces) and it has no eye shadow: the same as a plain wall on both sides. Doors unchanged.
- **Tests:** geometry 258, pattern 35, render 153, glass view 26, mock 479 (+2: a solid mural keeps its wall's sight, the window back takes it again; the 0.49 outline checks now on a 99 % solid mural). ALL PASSED.

## 0.66.0 (2026-12-16: a mural that lets no light by stops light as a wall; a version line in the console)

- **The user on 0.65.0:** Lift 1 still showed the floor past the window (after a full restart). Asked for a line at the top of the console, as Penumbra and EWH print.
- **Found live:** 0.65.0 works: the light is gone past the window (GM view dark). With a token selected the floor there still showed, darkness-coloured: the wall's Light restriction is None (set by the on box), so the floor counts as inside the light's area and the token sees it as lit-but-dark; behind a plain wall it's outside the light, black.
- **Now:** a mural that lets no light by anywhere (every texel's graded density ≥ 0.999, no Glass, no see-through Fill round it: `blocksLight`) stops light on its wall's own edge, this client only (mural-sight.js, `_pwmLight`, put back when it lets light by again; lighting re-initialized). Doors left to Slow Doors.
- **Console:** at ready, `penumbra-wall-murals <version> | sight shadow <new/current> | eye shadows on/off | penumbra on/off | ewh on/off`.
- **Tests:** geometry 258, pattern 35, render 153, glass view 26, mock 477 (+2: Lift 1 stops light on the wall, Lift 0 puts it back). ALL PASSED.

## 0.65.0 (2026-12-16: with Penumbra, a mural's shadow takes the light away)

- **The user on 0.64.0:** Sight density fading like Gain: great. Alpha Lift 1 still left the floor past the window lit.
- **Found live (Claude in Chrome, the glass lab, Penumbra 0.53.0, darkness 0.85):** the mask was right (rgb 0, solid). The illumination shader shaded the light towards the scene's background colour (`penumbraMuralFloor`, canvas.colors.background, here #4c4c4c), but with Penumbra's soft shadows in the same shader (its `penumbraVisibility`, and `penumbraExpo` making alpha the brightness) no light is colour 0 and alpha 0: the background grey drew over the darkness (#303030), a lit-looking trapezoid. Penumbra's own wall shadows go to nothing. Live, with the floor shading off for that light, Lift 1 went fully dark; the test hook was removed after.
- **Now:** where Penumbra's soft shadows patched the light's shader, the illumination layer takes the light away as the other layers do (colour × what passes, alpha × its brightest channel); without them, the floor shading as before (0.1.2). Bars and panes at Gain 1 are therefore darker with Penumbra too: as dark as its wall shadows.
- **Tests:** geometry 258, pattern 35, render 153, glass view 26, mock 475 (+2: no floor shading under Penumbra's soft shadows, back without). ALL PASSED.

## 0.64.0 (2026-12-16: a solid image stops light as a wall; Sight density fades as Gain)

- **The user on 0.63.0:** "This really fixes a lot of things", Alpha Gain loved. Sight density should work the same way. Alpha Lift 1 took the image away but the floor past the window stayed lit (alpha 1 should let no light by). Next: Frost and Colour.
- **Lift 1:** every texel was already fully dense, but with Penumbra a mural's shadow shows only Penumbra's shadow darkness (`penumbraMuralDarkness`); Fill alone counted as wall. Now where the image itself lets nothing by (brightest channel under 0.03, smoothstep) it counts as wall too: the mask's alpha share, as Fill's (light only; sight and the eye rebuild unchanged). Gain-1 lead bars therefore go as dark as a wall's shadow with Penumbra on. CPU twin in `castShade`'s loop.
- **Sight density:** below 1 it fades the texel (at Sight density 1) towards clear, as Gain does; above 1 thickens it as before (`texelModel` fS; shader `densFullOf` with max(Sight density, 1)).
- **Tests:** geometry 258 (+1: Sight density 0.1 fade), pattern 35, render 153 (+1: Lift 1 stops all light, bulb and point), glass view 26, mock 473. ALL PASSED.

## 0.63.0 (2026-12-16: Alpha Gain fades the colour too)

- **The user on 0.62.0:** the jump fixed. With their Nuke mockup at Alpha Gain 0.1: the colours stay the same colours, only more see-through, and the bars (now 10 %) still read as darker. Here at 0.6 the lead let most of the goblin by while the teal's tint hardly changed.
- **Now:** Gain fades the whole texel towards clear, colour too: the texel as at Gain 1, mixed towards clear by d ÷ d at Gain 1 (Gain, with Lift 0): T = 1 − f × (1 − T₁). A solid stays 1 − d; a pane keeps its hue, fainter; Gain 1 unchanged. Light and sight alike (`texelModel`, shader `colourOf` with `densFullOf`). Replaces 0.46.0's fade of the colour below HOLE_ALPHA.
- **Tests:** geometry 257 (+4: Gain 0.1 mix, lead darkest, hue kept, Gain 1 unchanged), pattern 35, render 152, glass view 26, mock 473. ALL PASSED.

## 0.62.0 (2026-12-16: the mural's place no longer jumps after a while)

- **The user on 0.61.0:** averaging off and the lag gone; the black lines almost all gone (tolerable). Eye size: clean now, maybe back later. Alpha Gain 0.6: the lead lets most of the goblin through while the teal's tint hardly changes (not only perception: asked how it should fade). Now and then the gap between a bar's image on the floor and the grid jumps as the token steps 5 ft sideways, until a reload.
- **The jump:** the lean cache was keyed on the eye's x, y only and kept until it held 400 entries, so a lean worked out once at a spot (with the token raised, or before EWH caught up with a move) came back whenever the token stood there again; a reload emptied it. Now keyed on the eye's height too, and kept one frame only (EWH asked afresh each frame; its answer is in the redraw key, so a late change redraws). Live (Claude in Chrome, after the user's reload): cache and EWH agreed at every step, so the bad state wasn't caught; the fix is from the code.
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 473 (+2: the lean asked afresh each frame, keyed on height). ALL PASSED.

## 0.61.0 (2026-12-16: a point eye again; black lines at lowered alpha, wider edges)

- **The user on 0.60.0:** black lines still at lower Alpha Gain round the stained glass's circle; the eye-size averaging up close looked like an error, and the lead went see-through while the panes stayed (the panes looked more solid than the lead); the mural lagged as a token neared the wall (Foundry still at 60 fps).
- **A point eye:** the eye as a bulb (0.60.0, 8 drawings per eye inside the eye-size zone) is off (`EYE_AS_BULB` false): one drawing per eye, as away from the wall. This also takes away the lag near the wall. EWH's lean is what moves the eye near a wall.
- **Black lines:** the antialiased edge between a pane and the lead can be two or three texels wide (alpha 239, then 153 over a pane at 133). `bleedColour` now walks outwards up to `EDGE_PASSES` (3) texels: a texel next to a solid or edge one, whose alpha is above a lower neighbour's, is edge and takes the panes' colour.
- **Alpha Gain 0.5 (no change):** the lead at 0.5 is half grey; a pane both lets less by and tints what passes, and screens show mid-greys lighter than half, so the panes look more solid than the lead.
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 471. ALL PASSED.

## 0.60.0 (2026-12-16: no black lines at lowered alpha; the eye's size and who's hidden on the rebuild)

- **The user on 0.59.0:** the yellow gap gone after a restart (the app had kept 0.58's code); EWH fixed the wave. Who's hidden already works (the goblin behind the broken stone wall comes and goes as it should). New: lowering Alpha Gain (light and sight) or Sight density (sight) drew black lines along the edges of the solid areas (the default stained glass).
- **Black lines:** the antialiased texels between a pane and the lead (alpha between the two, the lead's dark colour mixed in) read as dark panes of their own; at reduced alpha they let light and sight by in near black. `bleedColour` now gives them the panes' colour too (a texel next to a solid one whose alpha is above a non-solid neighbour's is the edge, not a pane). Headless at Gain 0.4: very dark texels 14 235 → 600.
- **Who's hidden (rebuild):** the token test cuts at the rebuild's `SOLID_CUT` (5 %) with New, `SIGHT.limited` (15 %) with Current: a token behind a pane that lets 5–15 % by is now seen with New, as the pane itself is.
- **The eye's size (rebuild):** each mural's eye size (`eyeSizeAt`: EWH's lean fade) is the bulb of the eye's light drawing (`EYE_SAMPLES` 8 points), in all three drawings; up close what passes is averaged over the eye and thin bars are seen past; a point eye beyond the fade, as before.
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 471 (+1: who's hidden by build at 10 %). ALL PASSED.

## 0.59.0 (2026-12-16: two tokens: the clearest eye wins; Sight density and tint back)

- **The user on 0.58.0:** "The corners are much much better!"; with two tokens selected the wall still seen in a weird way from the last selected one; "far and away better than the old version"; Sight density to bring back, among a few.
- **Two tokens:** where both eyes see a texel (the far token's mural shadow over the floor the near one stands on), the first eye won the tie, so the view kept the far one's tint and lead. Now each eye's mask carries its overlay's clearest channel in green (`CLARITY_FRAG`) and the pick scores seen + half that: the eye that sees a texel clearest wins. The old build's masks are grey (green = red), so its order is unchanged.
- **Sight density and Sight tint** in the rebuild: its drawings (`uSharp`) apply the mural's Sight density to the density (so to the solid cut and the overlay) and its Sight tint to the panes' colour, as the old sight shadow did.
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 470. ALL PASSED.

## 0.58.0 (2026-12-16: EWH's one lean point; several eyes on the rebuild)

- **The user after updating EWH:** generally working well; still some overlap at the mural's top corners at some ranges and heights; two tokens selected look odd.
- **EWH 0.6.5** (measured live): `leanPoint(source)` with no wall now gives the eye's one lean point (the token at 750,650, elevation 15: (750, 641.6); the per-wall points still differ: the window (750, 619.9), right wall (761.1, 641.6), left (738.9, 641.6)). Murals now asks for that one point first and uses it for every mural (`leanOf`), the per-wall point only with an older EWH.
- **Several eyes:** the rebuild's steps (`newEyeInto`: overlay, solid cut, soft outline; fog sharp) per eye, then the eye that sees most, as before (`pickInto`, `takeInto`). Before, several eyes still drew the old sight shadow.
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 470 (+1: the one lean point used; the old stub now gives no point without a wall). ALL PASSED.

## 0.57.0 (2026-12-16: the sight shadow rebuilt, step 4: fog)

- **Between:** EWH's per-wall lean points measured live (the window's and its neighbour's about 30 px apart near the wall): the neighbouring wall's height shadow overlapping the view through the mural. Written up for EWH's chat (`wall-mural/NEXT-EWH-ONE-LEAN.md`: one lean point per eye); EWH is on it.
- **Step 4:** with New, fog's commit draws the same solid-parts cut as the sight shadow (`paintEyes` with `fog: true`: sharp, no soft outline; Foundry softens what it records), and fog's mask is applied again (steps 1–3 recorded nothing of murals). Seen through every pane, explored; behind the lead or a solid Fill, not.
- **Still Current with New:** several eyes; the token test (who's hidden behind a mural).
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 469 (+1: New's fog behind the disc not explored, beside it explored). ALL PASSED.

## 0.56.0 (2026-12-16: a pink-lead glass lab, and our mask in pink)

- **The user on step 3:** the outline at 1 "looks good" (5 was only to see what happens: soft top and bottom, the sides look sharp because black lead meets the neighbouring walls' dark shadow). Asked for the glass lab with bright pink lead, still solid, to tell the shadow through the alpha from the edge of the vision and the fog.
- **Built:** `assets/test/glass-lab-pink.webp` (the glass lab, every texel from alpha 235 up coloured 255,40,200). A solid texel lets nothing through, so its colour never shows in a shadow (light or sight): the pink shows only where the lead is part see-through (its antialiased rows). So also `api.eyeDebug({ pink: true })`: what our mask hides, in pink, over the fog (`attachPink`, in canvas.interface, under its buttons). Pink is ours; dark without pink is Foundry's (its walls, its vision's edge, its fog).
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 468. ALL PASSED.

## 0.55.0 (2026-12-16: the sight shadow rebuilt, step 3: the soft outer edge)

- **The user after 0.54.0:** "it looks good"; a 2 fps spell was the computer (60 fps after a restart; one redraw in 3 s, one draw after Foundry's pass: as it should be).
- **Step 3:** the solid-parts cut is drawn twice, as the image has it and as if the mural were solid (its outline, `solidItems`); the outline's hidden share is blurred with our Gaussian and the image's own see-through parts taken out sharp (0.49.1's `softOutline`, `SOFT_FRAG`). Sigma: Foundry's own blur on its vision mask (its filter's `blur`, screen px, × sqrt(1.076 / canvas.blur.passes) for its 7-tap kernel), × `EYE_OUTLINE_MATCH` (1); without that filter, Foundry's strength × the zoom. `api.eyeDebug({ outline: k })` scales it live for tuning against a plain wall; `soft: false` draws it sharp.
- **Next:** tune the width live against a plain wall's edge; step 4, fog.
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 468. ALL PASSED.

## 0.54.0 (2026-12-16: found it: Foundry's blur on the whole vision mask)

- **Looked at live in the user's Foundry (Claude in Chrome, 12-16):** the floor behind the window evenly lit (no band); with the colour layer alone (mask off) the view crisp, no glow; with the mask on, the glow. `canvas.masks.vision` is a `CanvasVisionMask` (a CachedContainer, its texture R8) with Foundry's `AlphaBlurFilter` (blur 3.16 at zoom 0.75, canvas.blur strength 4) on the whole container: our sprite, one of its children, was blurred with Foundry's own sight. That was the lead's grey core (0.48–0.49), the dark glow round the panes and the hole, and the soft rims, all along; headless had no such filter.
- **Now (rebuild only):** the mask's render wrapper (`hookMask`) sets our sprite's `renderable` off for Foundry's filtered pass (it stays a child, so its transform keeps up), then, if Foundry re-rendered the mask, draws the sprite into the mask's texture straight after, unfiltered, and puts the renderer's target back as it was (a first try with `renderer.render(sprite, { renderTexture })` left the frame drawing to the wrong target: a red screen until reload). Checked live with the same code pasted in: crisp lead, clean hole, no glow.
- **Next:** step 3, the soft outer edge, now on purpose: our own Gaussian on the outline (0.49.1's `softOutline`), its width taken from Foundry's filter on the mask.
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 468. ALL PASSED (the mock's vision mask has no filtered pass; the live check stands for it).

## 0.53.0 (2026-12-15: sharp edges where the image is magnified)

- **The user's look at 0.52.0:** the light lines gone but "gone too far the other way": dark glows on the edges of the colour squares, and a faint dark glow round the empty square, which should be a perfect hole.
- **Cause:** magnified, the image is read between its texels, so each step in alpha (pane to lead, lead to hole) became a ramp as wide as an image texel on screen (several screen px up close, more raised): a soft dark band.
- **Now (the rebuild's two drawings only, paint option `sharp`, uniform `uSharp`):** `throughRay` works out how many image texels one mask texel's step on the floor moves the ray's crossing on the wall (`crossTexels` at the point and a texel across each way: `gSharp`, never sharper than the bulb's blur). `wallRead`'s plain read then redraws the alpha's step between its four texels sharp: the blend's own contour (half way between the lowest and highest), gSharp times steeper, about a mask texel wide; smooth along a slanted edge, sharp across it; colour the blend's (the 0.52.0 bleed). The lights and the Current build read as before (their CPU twin unchanged).
- **Headless** (`/home/claude/probe/lab.mjs`, zoomed 6×): a pane's edge into the lead went from a 13-texel ramp to 3; slanted leads smooth; corners slightly rounded.
- **Tests:** geometry 253, pattern 35, render 152, glass view 26, mock 468. ALL PASSED.

## 0.52.0 (2026-12-15: no light lines along the panes' edges)

- **The user (back on 0.50.0, step 1):** faint light lines along the edges of the colour squares, where they meet the lead; step 2 (0.51.0) adds a little dark glow, which makes them stand out.
- **Cause (headless: the purple pane 29,12,48 went 30,14,49 / 32,18,50 at its edge):** the pane map (0.24.0) counted any step in alpha as a rim and took the colour's weight away there, so the light between a pane and the lead came through untinted for a texel or two. In the light too.
- **Now:** the pane map counts as a rim only where a hole and a solid meet (`RIM_SOLID` 0.9–0.98 against `HOLE_ALPHA`), not a pane against the lead. And `bleedColour` (on load, murals.js imageFor): solid texels next to panes take the panes' colour, up to 4 texels in, alpha kept, so a pane's edge darkens in its own colour; the blurred copies are made from the same data. Headless the edge now runs 29,12,48 → 27,12,45 → 21,9,35 → … → 0.
- **Not changed:** the dark glow of step 2 (the overlay's ramp and the mask's cut both on the image's magnified edge): next.
- **Tests:** geometry 253 (+2: a pane's edge against the lead stays a pane; the bleed), pattern 35, render 152 (the Current build's overlay check allows one stray texel in 100 000), glass view 26, mock 468. ALL PASSED.

## 0.51.0 (2026-12-15: the sight shadow rebuilt, step 2: hide only what's solid)

- **The user's look at step 1** (the glass lab macro rerun, token raised 30 ft): "This looks good to me ... Alpha controls are working pretty well"; "the first time the Inverts have worked so nicely".
- **Step 2:** the mask is cut from the same drawing as the overlay, with the colour taken out (Gain 0, Lift 1: every pane white, so what passes is 1 − density, Fill and Thickness as the light has them): hidden where less than `SOLID_CUT` (0.05) passes, a ramp of ±0.02 (about a texel). Lead and a solid Fill hide; every pane is seen, however dense or dark, tinted by the overlay. Sharp, multiplied in unfiltered.
- **Not yet:** the soft outer edge (step 3); fog still records nothing of murals with New (step 4); the token test (who's hidden behind a mural) is still the old one (Limited); several eyes still Current.
- **Tests:** geometry 251, pattern 35, render 152, glass view 26, mock 468 (+1: the disc hidden, beside seen, sharp). ALL PASSED.

## 0.50.0 (2026-12-15: the sight shadow rebuilt, step 1)

- **The user's tests on 0.49.2:** the eye mask itself had the lead's core half seen (`saveEyeMask` picture), soft off the same; Sight density 1.2 filled dense panes with light outlines and the lead still grey, 1.6 solid but too thick; EWH's lean fade 0 at that wall (so not the eye's size). Headless, the same glass lab and settings give solid lead and clean panes: something of the many extra steps (the Limited cut, the clearest part of the eye, the smoothed cut, the four-texel overlay, the opened copies) differs in Foundry, not found.
- **The user's plan (12-15, with a Nuke mockup):** rebuild the sight shadow step by step, starting from one that is exactly a light's shadow with a bulb of 0, then the soft outer edge.
- **Steps agreed:** 1 the colour layer only, as the light draws it (nothing hidden); 2 hide only what's solid, cut sharply from the same drawing; 3 the soft edge on the outline; 4 fog; 5 the extras one by one if missed (eye size near the wall, dense panes hiding tokens, Sight density and tint).
- **Step 1 built:** client setting Sight shadow (`eyeBuild`: New, the default, or Current). New, one eye: the light's own drawing (`grey: false`, one light sample, eye size 0) from the eyes, decoded as the light shader does (colour ÷ alpha, `LIGHT_DECODE_FRAG`), is the overlay; the mask sprite is off and fog records nothing of murals. Several eyes keep the current build for now. Current: as 0.49.2.
- **Tests:** geometry 251, pattern 35, render 152, glass view 26, mock 467 (the mock runs Current; +2: step 1 tints dark behind the disc, clear beside it, nothing hidden; back to Current). ALL PASSED.

## 0.49.2 (2026-12-15: tests for the lead's grey core)

- **The user's look at 0.49.1** (fog explored and reset): still a slight dark glow over the panes and a lead core not solid. Asked what tests to run.
- **Headless** (`/home/claude/probe/lead.mjs`, not in the repo: the default stained glass through the real image pipeline, eye 25 ft off): the sight mask hides the lead fully, sharp edges; the overlay's ramp at a pane's edge 2–3 px. So the grey core comes from something in Foundry: its vision mask's size or blur, its fog, or our overlay over it.
- **Built:** `api.eyeDebug({ mask, overlay, soft, fog })` (false turns a part off, true back on; returns Foundry's blur, its vision mask's texture size and filters, the screen, the zoom, our mask's layout and sigma, the fog texture) and `api.saveEyeMask()` (downloads `eye-mask.png`: our mask above, the overlay below). `soft: false` draws the mask sharp, unfiltered.
- **Tests:** geometry 251, pattern 35, render 152, glass view 26, mock 465 (+1: the switches). ALL PASSED.

## 0.49.1 (2026-12-14: 0.49.0's outline fixed: lead black again, no gap, our own blur)

- **The user's look at 0.49.0** (fog reset, token past the eye size): the dark glow round the panes only a little less; the lead's core no longer black; a gap between the outline and its soft edge.
- **Causes:** the combine read the blurred outline's alpha, which isn't the blurred share (with Foundry's filter drawn into our own texture its alpha wasn't the plain blur either), so the lead's core came out part seen; and the mask's rect ended at the shadow's own bounds, cutting the soft edge's outer half (the gap).
- **Now:** our own Gaussian (two passes, `GAUSS_FRAG`, 12 taps a side over 3 sigma), sigma from 0.43.0's half share of Foundry's strength (PIXI's blur of strength s in p passes: sigma s × sqrt(1.056 / p); `canvas.blur.passes`, else 2); the combine reads its red. The mask grows by 3.5 sigma round the shadow's bounds (on screen only). Foundry's filter no longer used for one eye.
- **Tests:** geometry 251, pattern 35, render 152, glass view 26, mock 464 (across the wall's line one smooth ramp, no gap; the sigma). ALL PASSED.

## 0.49.0 (2026-12-14: the sight shadow soft on its outline only)

- **The user:** the light through the mural has clean edges between colour and lead, but the sight shadow didn't: after the fog was explored, a dark glow round the coloured areas (a clean grey line, a big blurry black edge); after a fog reset, the big soft edge round the wall is right (it meets a plain wall's), but the alpha inside it is eroded and blurred.
- **Cause:** the whole sight mask took Foundry's vision blur (half of it since 0.43.0), the panes' edges inside the mural too.
- **Now (`paintEyes`, one eye, live mask):** drawn twice, as the image has it (sharp) and as if the mural were solid (its outline alone, `solidItems`). The solid one's hidden share is blurred at Foundry's full strength (in the mask's texels, kept in the draw key so zoom redraws it); the mask hides that, less what the image lets be seen inside it (`SOFT_FRAG`: blurred outline - (solid - image), sharp). The sprite goes in unfiltered, multiplied. Several eyes keep 0.43.0's half blur on the whole mask; the fog's mask stays sharp. Costs one more paint of the mask per redraw.
- **Tests:** geometry 251, pattern 35, render 152, glass view 26, mock 463 (blur checks now: the disc inside the mural sharp; a solid mural's outline soft; Foundry's full strength). ALL PASSED.

## 0.48.0 (2026-12-14: Sight density and Sight tint)

- **The user:** light and sight using the same grades is right (light brightens the floor by what passes, coloured; sight darkens the view by it, tinted; sight's cut at Limited), but they want the window's light as it is while it hides more or less, and sci-fi / magic looks. Agreed step 1 of a split (the full split, step 3, still parked): two sliders for sight only.
- **Built:** Wall ▸ **Sight density** (0–2, default 1: × the graded density for sight; 0 hides nothing, the light still cast) and **Sight tint** (0–1, default 1: how much the panes' colours tint the view; 0 only darker). Greyed in place unless Sight is From the image. Shader: `densOf` × `uSight.x` in the eye's passes (uGrey > 0), the overlay's kc × `uSight.y`; CPU: `sightDens`, `sightTintOf`, `texelModel`'s sight and over, `texelSight` (token and door tests). The light untouched (headless: the floor's coloured light identical in all six panels).
- **Tests:** geometry 251 (+3), pattern 35, render 152, glass view 26, mock 462. ALL PASSED.

## 0.47.0 (2026-12-14: Colour Gain and Gamma keep the hue; past full, towards white)

- **The user:** raising Colour Gain or Gamma washed the colour out (each channel clipped at full on its own, 8 bits not Nuke's float); then: a colour should get brighter as itself, and only past full add up towards white, as light does, with an upper limit (10, say).
- **Now (`gradeTexel`, the shader's twin):** Saturation, then Gamma and Gain on the brightest channel, all three scaled by the same (a red stays that red); past full, the hue held at full and mixed towards white, all white at `WHITE_AT` (10) × full; then Lift (adds, Nuke's Offset), Invert, Tint. Colour Gain 0: black (a silhouette where colour counts; clear holes stay clear).
- **Headless sweep (the glass lab):** Gain 2 and 4 near unchanged (its colours already near full), 10 white; Gamma 3 lighter, same hues; Gain 0 a silhouette but for the clear hole.
- **Tests:** geometry 248 (+5: hue kept by Gain and Gamma, towards white past full, white at 10), pattern 35, render 152, glass view 26, mock 462. ALL PASSED.

## 0.46.0 (2026-12-14: Alpha fades the whole mural, as Nuke; Glass dropped; sight reads the full image)

- **The user (with Nuke contact sheets: an alpha Grade, Premult, over a checkerboard):** at Alpha Gain 0 there should be no image at all; lowering Gain or Gamma fades the whole picture, colour too. And: Glass is a misnomer (any alpha below 1 lets light through, like glass) and half broken (Bars made the mural vanish): drop it for now, bring back later as a way to fill the gaps.
- **Not the full over rule:** tried (1 − α) + α × colour; it made a solid grey stone wall let 40 % through. The user's own rule (alpha 1 solid) kept: the 0.19.0 model, with one change: whether a pane's colour counts now follows the graded density (`alphaGrade`'s k × min(1, d ÷ HOLE_ALPHA); the shader's kc the same). Gain 0: nothing; Gain 0.16: faint; Gamma thins or thickens it all.
- **Glass:** `glassPartsOf` always "none" (the flag kept); its row gone; `uGlass` 0; `api.glassParts` null. The glass view keeps tint only.
- **Sight's image copy 1024** (was 512; the user: thin lead lines lighter than the thick lead from 25 ft, no eye size): a 2–3 texel line came down to one part-alpha texel at 512.
- **Gain 0 note:** "the mural isn't there. It casts nothing and hides nothing."
- **Tests:** geometry 243 (Glass checks out; Gain 0 no image; a faint pane at 0.1), pattern 35, render 152 (three Glass comparisons out), glass view 26, mock 462. ALL PASSED.

## 0.45.0 (2026-12-14: the Gain 0 note)

- **The user's picture (Alpha Gain 0):** the status warned "lets all light through, so it casts no shadow" while the panes still coloured the light on the floor and the view past the window. Right by the model (density 0 everywhere; a pane's colour still counts), wrong words: now an info note, not a warning: "nothing in the mural is solid. Light and sight pass everywhere, coloured by its panes."
- **Tests:** geometry 247, pattern 35, render 158, glass view 26, mock 465. ALL PASSED.

## 0.44.0 (2026-12-14: no jump as a pane crosses Limited)

- **The user's look at 0.43.0:** fog after a reset "looks great"; after moving about, a dark glow still rings the semi-transparent patches in explored fog. Dense panes black until Alpha Gain 0.95; a sudden change in the look at Gain 0.8; a lead line (blue) lighter than the rest; a message at Gain 0 (the picture didn't come through); similar with Invert.
- **The jump:** the overlay gave a texel below Limited 1 (seen round) and one above it its dim colour, while the mask's cut is soft (Limited ± EYE_CUT_W). Near Limited the mask half-opened onto an undimmed floor: lead and dense panes flashed grey, then went dark again as Gain dropped (headless sweep: lead grey at 0.85, dark at 0.81). Now the overlay ramps from 1 to the texel's colour over the band just below Limited (Limited − 2·EYE_CUT_W to Limited), where the mask closes: both move together, nothing jumps. Above Limited as before.
- **Dense panes black at Gain 1:** the lab's densest panes let under 15 % through: below Limited they're solid to sight, as designed; lowering Gain thins them past it (now gradually).
- **The lighter lead line:** the eye's size (near the wall) sees round a thin bar: as designed.
- **Fog's glow after moving:** Foundry's fog softness at the edges of explored patches (0.42.0's growth made blobs; out since 0.43.0). Left as is for now.
- **Tests:** geometry 247, pattern 35, render 158, glass view 26, mock 465. ALL PASSED.

## 0.43.0 (2026-12-14: fog growth out; the eye mask's soft edge halved)

- **The user's look at 0.42.0** (a 2.5 ft and a 3.5 ft glass-lab wall, eye 4.45 ft, fog reset): behind the lead (solid) the fog came out half explored in blobs; a dark glow inside each pane's patch. (A second shadow in another picture: the user's own setup, ignore.)
- **Reading it again:** the "black outline" was never the fog. Each pane's patch is small, and the eye mask's soft edge (Foundry's vision blur, which it takes since 0.15.18) draws a ring over unexplored black inside every patch; walking round only turns the ring grey. 0.42.0's growth then marked thin lead shadows explored, in blobs at fog resolution.
- **Now:** the fog's mask as 0.41.0 (no growth). The eye mask takes half Foundry's blur (`EYE_BLUR_SHARE` 0.5), set again on each attach since Foundry puts its blur filters back to its own strength as the zoom changes. Half the ring; still no hard step where it meets Foundry's own sight edge.
- **Tests:** geometry 247, pattern 35, render 158, glass view 26, mock 465 (the half blur). ALL PASSED.

## 0.42.0 (2026-12-11: explored fog without black outlines)

- **The user:** 0.41.0 "much better". Fog next: explored panes grey inside a black outline about as wide as the lead's shadow, even after walking round.
- **Diagnose (the user's console, before and after walking):** fogCommits and fogApplied both 271 → 294, fogDraws 239 → 262, fogHeld 2 → 2: every commit drew the mask afresh. So the recording works; what's lost is Foundry's: it keeps fog at a lower resolution and softens it, so each seen patch between lead shadows loses a band at its edge.
- **Now:** the fog's mask (`FOG_FRAG`) counts a point seen when any of 17 points within `fogGrowPx()` of it is (Foundry's `canvas.blur.strength` + 1.5 fog texels from `canvas.fog.resolution.resolution`, 2–24 world px): the seen patches grow by what Foundry takes off, and a shadow thinner than twice that isn't recorded. Fog only; the live view as before. `diagnose().eyeShadow.fogGrow` gives the size.
- **Tests:** geometry 247, pattern 35, render 158, glass view 26, mock 465 (+1). ALL PASSED.

## 0.41.0 (2026-12-11: the eye overlay smoothed; no stripes inside the eye's range)

- **The user's look at 0.40.0** (four pictures, lighting off, tokens at several distances from the glass lab window): the row flash fixed, EWH's lean fade working; but still ropy steps, and within the eye's 15 ft range "gross and ropy" (zoomed: stripes, copies of the clear hole's and lead's edges a little apart, and stepped edges); explored fog still with black outlines.
- **Cause (the overlay, uGrey 2):** it read the image's own texels nearest (steps when magnified) and, with the eye's size, took the clearest of nine single texels a third of the span apart (a hole's edge came out three times: the stripes).
- **Now:** each of the four texels round the point gets its own overlay (as 0.33.0: no smoothed reading turns a bar's edge into a dark pane), and those are blended bilinearly: smooth edges, no rims. The eye's size no longer touches the overlay: what's seen is the mask's (opened copies, B-spline since 0.40.0); the overlay is the colour of what's there.
- **Not yet:** explored fog's black outlines.
- **Tests:** geometry 247, pattern 35, render 158 (the 0.32 / 0.33 rim checks hold), glass view 26, mock 464. ALL PASSED. The glass lab picture unchanged to the eye.

## 0.40.0 (2026-12-11: smoother eye mask; no flash on door clicks)

- **The user's look at 0.39.0:** motions after doors, Thickness steps, widths, pattern settings, Sight default, Colour and Alpha's look and order: good. Colour's behaviour: to revisit (raising Gain or Gamma desaturates: channels clip at 1 one by one in 8 bits; Nuke works in float). Asked to do the eye shadow and the flash first.
- **Eye mask edges** (ropy steps far from the wall; crunchy thinning near it as the eye's size kicks in): the mask cuts each reading at Limited, and a cut through a bilinear reading of a magnified copy steps along its texels. The eye mask (uGrey 1) now reads its blurred / opened copies through a cubic B-spline (`blurCopySmooth`, four bilinear reads); the light, overlay and glass passes as before. Not checked in Foundry; headless pictures unchanged to the eye.
- **Greyed rows flashed on a door click:** Foundry redraws the sheet; the kit's 120 ms opacity fade ran from full to grey. The section starts with `pwm-no-anim` (no transitions) for two frames.
- **Explored fog (the user's two pictures):** after walking round, the black lines in explored fog look as wide as the original lead-line shadows, with grey inside. Not changed yet; next to look at with the user.
- **EWH 0.6.4's lean fade** (the checklist's Changes line, 12-11): each mural's eye size is EWH's `api.leanFade(source, a, b)` × the full eye (Lean off: 0, a point eye); without it, Murals' own 15 ft ramp.
- **Tests:** geometry 247, pattern 35, render 158, glass view 26, mock 464 (+2: the lean fade). ALL PASSED.

## 0.39.0 (2026-12-11: pattern Gap Y and Randomness, noise Splatter, a Nuke-style Colour grade, sheet fixes)

- **The user's list (12-11), what's built:**
  - The status line never empties while a door moves ("The door is moving."), so the rows don't jump.
  - Inputs line up with the sheet's own rows (Door Configuration): each row grid's label column is measured off the form's first native row (`alignInputs`, kept by a ResizeObserver); Placement's grid beside the card is left alone.
  - Pattern Size default 1 (range to 10); Gap a curved slider (1 at the middle, 0–10, 0.01 steps); a new **Gap Y** (rows apart; greyed for Bars); a new **Randomness** (0–1, every kind: bars and lines shift by up to half their gap, dots move up to half a period and shrink up to half, past 0.5 up to a quarter of the dots go; Seed live with any randomness). A random tile holds 4 × 4 periods, its randomness worked out once per cell.
  - **Splatter is noise blobs** now: seamless gradient noise over an 8 × 8 lattice, thresholded so Size ÷ (Size + Gap) is solid, its edge anti-aliased by the noise's slope; Randomness adds octaves (raggeder, cloudier). The old scattered dots: Dots with Randomness.
  - Thickness steps 0.1. Sight defaults to From the image in the sheet (a mural never saved keeps "As the wall" at run time).
  - **Motions froze after a door moved:** the motion ticker stopped while the door was open (nothing cast) and nothing started it again; `slowDoors.edgesChanged` and a core door's state change now call `updateSway` (again 150 ms / DOOR_MOVING_MS later).
  - **Colour, as Nuke's ColorCorrect:** Gain (0–10, curved), Gamma (0.1–5, curved), Lift (−1…1), Saturation (0–4, curved), Tint, Invert. Saturation first, then in^(1/Gamma) × Gain + Lift, clamped, Invert, then Tint (`gradeTexel`; the shader's `uGrade` gain / saturation / 1÷gamma and `uGrade2` lift / invert). Brightness reads as Gain on an older mural; Contrast, Vivid and the Glow slider are gone (Glow stays 1). The window has the same rows (`colourRows`, shared).
  - **Alpha's order:** Gain, Gamma, Lift, Invert (its maths unchanged).
- **Not done yet:** Wall height from image "still messed up" (asked the user what they see); the eye shadow's steps far out, the outline in explored fog and the crunchy thinning near the wall (looked into, not changed; see HANDOFF); Pattern in the pop-out window (the user: once patterns are settled); Gobos (a proposal for Penumbra's chat: `wall-mural/NEXT-PATTERNS-FOR-GOBOS.md`).
- **Tests:** geometry 247 (the Nuke grade), pattern 35 (Gap Y, Randomness, noise splatter's share, seamless random tiles, speed under 80 ms), render 158, glass view 26, mock 462 (motions start again after a door; Colour and Alpha rows; Gap Y greyed for bars). ALL PASSED.

## 0.38.0 (2026-12-09: Drift on patterns; Swirl and Ripple on sight; rows stay put)

- **The user's look at 0.37.0:** "great". Drift stayed greyed with a pattern; Swirl bent the light's shadow but not sight's; Ripple bent the grid, tokens and everything seen through, not just the shadow; and rows shouldn't move when switching Image / Pattern.
- **Drift:** the kit dims Drift / Direction while Tile is off; a pattern always tiles, so the sheet (and the window) now follow `tileNow()` (repeat for a pattern, else Tile's value) through `kit.followSelect` with a function. Fill's rows follow it too.
- **Sight bends with the motions:** the eye shadow keeps the warp (`forSight` drops only Frost now); the shader's `fxWarp2` runs in every mode (its shimmer still the light's only); the CPU twin (`wallTexel`, token and door tests) warps for the eye too.
- **The view through is never bent:** the glass view drops Ripple (tint and Frost only; no Ripple slot, no third eye pass for Ripple alone). Ripple is a motion of the image, for the light's and sight's shadows.
- **Rows stay put:** Image / Pattern / Size / Gap / Seed always show; the other source's rows (and Seed but for Splatter) grey out in place (`.pwm-locked-by-pattern`). The window greys its Image, Fit and Tile rows for a pattern.
- **Tests:** render 158 (+1: Swirl bends the eye shadow), glass view 26 (Ripple doesn't bend the view), mock 461 (rows greyed in place, Drift live for a pattern, greyed again back on Image with Tile off), geometry 245, pattern 28. ALL PASSED.

## 0.37.0 (2026-12-09: patterns tile; Source and Wall groups)

- **The user's look at 0.36.0:** "very cool", but about half a second's lag on each Size / Gap / Angle change; Angle should go (Placement's Rotation instead), which means the pattern must be its own endless texture, not a picture cropped then tiled (Tile, and Motion, didn't work right on it); and a tidier layout, since everything else works on an image or a pattern alike.
- **The lag:** 0.36.0 drew a picture the wall's size (up to 1024 × 512) on every change, plus its blurred and opened copies. Now a pattern is **one small seamless tile** (`patternSize(spec)`: a period 64–256 px; a splatter 4 × 4 cells of 32–128 px, its randomness repeating every 4 cells so its edges meet): about 2–12 ms. Its src no longer carries the wall's size or an angle (`pattern:<kind>;size=;gap=[;seed=]`), so every wall with the same settings shares one texture.
- **Endless:** `lookFrom` gives a pattern `patternTile` ([w, h] scene units), Fit stretch and Tile repeat (forced); `placeLook(look, wallAspect, imageAspect, wall)` sizes the tile in scene units on the wall (`wall` {w, h}, passed at all three call sites: murals.js, mural-sight.js, card-preview.js), Scale on top. Rotation, Offset, Spin, Drift and the rest move an endless pattern. Wall Top from the image never applies to a pattern. **Angle is gone** (`patternAngle` ignored).
- **The sheet:** **Image** group: a **Source** select (Image file / Pattern), then only that source's rows (Image; or Pattern, Size, Gap, Seed for Splatter). A new **Wall** group: Thickness, Face, Sight, Glass, Frost (they work for either). Then Colour, Alpha, Placement (Fit and Tile greyed with a tip when the source is a pattern), Motion. The 0.36.0 box and its sub-group are gone; flag `source` ("image" / "pattern"); a mural saved with 0.36.0's `patternOn` reads as Pattern.
- **Tests:** pattern 28 (rewritten: tile size, seamless splatter, no angle, speed under 40 ms, the look forced to tile, the tile in scene units, Scale), render 157 (+2: Rotation 90 lays bars along the wall; stripes run to both ends), mock 460 (the Source / Wall checks), geometry 245, glass view 26. ALL PASSED.

## 0.36.0 (2026-12-09: procedural patterns)

- **The user (12-09):** several eyes checked in Foundry (two tokens the same side: only the overlap stays). Next: patterns, "in a tidy way", like Penumbra's Volumetrics element heads, not much more room, and only if fast; they must respect Invert and the rest as an image does. (Also: the window's sight line on doors was already in since 0.31.0; window zoom / pan parked; step 3 being thought about.)
- **`scripts/pattern.js`** (pure): `patternOf(f)` (the settings, or null when off), `patternSrc(spec, w, h)` (a "pattern:…" src carrying every setting and the wall's size in scene units), `parsePatternSrc`, `patternSize` (64 px a unit, at most 1024 px a side), `makePattern` (straight RGBA, black, alpha = how solid, edges anti-aliased by signed distance), `patternCanvas(src)`.
  - **Bars** (upright, turned by Angle about the wall's middle), **Grid** (both ways), **Dots** (round, on a square lattice), **Splatter** (a dot of 50–100 % Size in three cells of four, at a random place: Seed). Size and Gap in scene units.
- **An image like any other:** `imageSrc` returns the pattern's src when it's on (the wall's card size; a door's doorway). Both image loaders (murals.js `imageFor`, card-preview.js `pixelsFor`) draw a pattern src into a canvas in place of loading a file, then do the same as for an image (its thickened, blurred and opened copies, pane row, the alpha grade in the shader: Invert, Lift, Gain, Gamma; Colour, Glass, Placement, Motion, sight, the eye shadow, Slow Doors' glassOf). Nothing per frame: drawn once per setting (bars 1024 × 512 about 30 ms, splatter about 55 ms). Only the last 12 patterns' pictures are kept (their textures freed once no mural draws them).
- **The sheet:** a **Pattern** sub-group after Image, its on box in its title (ticking it doesn't fold the group): Pattern (Bars / Grid / Dots / Splatter), Size, Gap, then Angle, or Seed for Splatter. Off: its rows dim; on: the Image row dims. Live preview and card as for an image; no "no image" warning with a pattern on. Flags `patternOn`, `pattern`, `patternSize`, `patternGap`, `patternAngle`, `patternSeed`.
- **Tests:** pattern 21 (new: settings, src round trip, size, each pattern's solid share, Angle, Seed, anti-aliased black, Size in scene units, speed), render 155 (+3: a bar pattern blocks and passes; Invert swaps; Gain 0 nothing), mock 458 (+11: the sub-group, its box, dimming, Angle / Seed, the live preview, the src, no warning, the picture loads with its copies; the window's sight runs on a door, now read correctly), geometry 245, glass view 26.

## 0.35.0 (2026-12-08: several eyes, fixed for Foundry)

- **The user's look at 0.29.0:** with two tokens selected, no vision blocking at all, wherever they stood; switching between them worked. (Also: a one-off skewed eye shadow, gone on its own; and 0.34.0's door ends fine.)
- **Why:** 0.29.0 wrote each eye's line of sight into its mask's alpha with custom blend modes on a PIXI Graphics. Foundry draws Graphics through its own batch renderer, which (likely) ignores blend modes it doesn't know and drew a plain white fill: every eye's mask all seen. Headless (stock PIXI) it worked, so the mock passed.
- **Now:** no custom blends outside our own meshes. Each eye's line of sight is drawn into a texture of its own (white polygon on black, a plain fill); one pass picks, per texel, the eye that sees most among those whose los reaches it and writes its mask (and, second draw, which eye: a small pick texture); a second pass takes that eye's overlay and glass share. At most 8 textures a pass.
- **Tests:** mock 447 (+2: two eyes on the same side, both behind the disc: still hidden; open floor seen), the rest as 0.34.0. The Foundry-only cause can't be reproduced headless; to check in Foundry.

## 0.34.0 (2026-12-07: a door's ends; no warning while a door moves)

- **The user:** 0.33.0 "way better". Left: black lines where a door meets the walls beside it (doors only, not plain walls); and "No light casts it…" showing while a door closes.
- **The door's ends:** under a bulb the image's edge blended into Fill over the bulb's spread, half of it inside the image. Where the image runs to the wall's end (Stretch), that put a door's solid Fill (its default) over the image's last stretch: a thin dark line along each end's shadow edge (light and the Fill share both). Plain walls' Fill is clear by default, so no line. Now the blend runs from the image's edge outwards only (wallRead `ramp(inside + gap/2, gap)`, CPU twin the same). Reproduced headless before the fix (a clear image, solid Fill, a 40 px bulb: rgb 235 and the Fill share at the end's shadow edge), clean after.
- **While a door moves:** the sheet says nothing when nothing casts and the door is moving (Slow Doors' doorPieces live / "moving"; else for 2.5 s after its state changed, core's own animation), and looks again half a second later (`doorMoving`).
- **Tests:** render 152 (+1 the door's ends), mock 445 (+3 moving door), the rest as 0.33.0.

## 0.33.0 (2026-12-07: the eye shadow's overlay read sharp; open door status for core doors)

- **The user's look at 0.32.0** (five screenshots): black outlines still along the bars, on a plain wall; on a core Descend door (light blocked by the door) only the outlines, over darkness; Gain 0.7 darker, Gain 0 like the plain wall's outlines over dark grey; with Slow Doors as the plain wall; a player's side just the lines and dark blobs. And no new message on an open core door.
- **Why the lines:** they were the eye shadow's overlay (it multiplies the finished picture, so it draws over darkness too, and at Gain 0, where sight passes everything, it still drew them). It read the image smoothed (bilinear, and blurred for the eye's span), so at every bar's edge it read a part-alpha texel in the bar's black: a dark pane. 0.32.0 fixed that only in the blurred readings; the bilinear ones (near the wall, or a point eye) kept it. Reproduced headless: a grille with art's part-alpha edge texels, the whole floor scanned: ~20 000 seen texels dimmed (to black near the eye; at Gain 0 too).
- **Now** (mural-render.js wallRead, the overlay pass of the eye shadow only): the overlay reads the image sharp, its own texels (nearest), across the eye's span the clearest (as sight does); a texel the eye can't see through itself (below Limited: an opaque bar) is seen round, so it leaves the picture as it is; a pane colours it, a thinned solid (Gain < 1) dims it. The colour sums moved into `colourOf` / `densOf` (two call sites, small). Headless: no seen texel dimmed, near, far and at Gain 0 (the wall's own line aside).
- **Open door status:** core doors' open leaves are raised, lowered or slid out and clipped away when drawn, so 0.32.0's "nothing in the doorway" test missed them. Now any open door with nothing casting says "The door is open, so its mural casts nothing right now."
- **Tests:** render 151 (+3: the whole-floor overlay scan, near, far, Gain 0), mock 442 (open-door checks reworked), the rest as 0.32.0.

## 0.32.0 (2026-12-07: dark rims; an open door's status)

- **The user:** 0.31.0's door card eye line works. Then (screenshots, the glass lab grille, GM and a player side by side):
  - **Dark lines** along the edges of the bars' shadows on the GM's side (and something like it with Alpha Gain 0, light included); the player's side showing mostly black lines.
  - **Why:** a blurred reading (a bulb's soft edge, the eye's span) where a black bar meets a hole is part-alpha in the bar's black, and counted as a dark pane: the light got the bar's colour along every soft edge (so at Gain 0, where nothing should stop light, dark rims), and the eye shadow's overlay dimmed the edges of what's seen (dark lines; with the eye's clearest part, the reading near an edge is still part-alpha).
  - **Now** (mural-render.js wallRead, blurred readings only): whether colour counts is the image's own sharp alpha where the reading was taken (`paneW`: a pane, not a hole or a solid, texelModel's rule); and the eye shadow's overlay doesn't dim where the eye's clearest reading was taken in a hole (`holeW`). Sharp readings unchanged (the pane map already did this there). CPU twin: `blurred()` returns the same weight (`blurPaneW`).
  - The player's side wasn't reproduced as such; likely the same overlay rims (a player has only their own token's eye shadow, so the dimmed rims show against darkness). Asked the user to look again.
- **Open door status** (the user: an open Ascend / Descend / Slide door said "No light casts it yet"): when an open door has nothing of its leaves in the doorway to cast, the status says so instead, without the warning sign (`doorOpenClear`, lang `StatusDoorOpen`).
- **Other door types** (curtains, airlock, sci-fi…): Murals draws any piece Slow Doors' `doorPieces` gives with an image span (`u`); those types give none yet. Flagged to Slow Doors in the checklist.
- **Tests:** render 148 (+3: Gain 0 under a bulb lit all along; Gain 1 still striped; the eye overlay through black bars undimmed), mock 442 (+3 open-door status), the rest as 0.31.0.

## 0.31.0 (2026-12-07: the eye line on doors, in the sheet's card)

- **The user** (screenshot, a plain door, Slow Doors off): the eye line in the **sheet's card** vanished as soon as Door type was set, whatever the door or Sight; back with Door None. (0.25.0 had only fixed the window.)
- **Why:** `sightPreview` worked out sight's eye line for plain walls only; on a door it gave the eye's height alone, and the sheet's card dropped that.
- **Now:** on a door too, sight's eye line over the card as it stands (from the wall's bottom to Door Top: `sightFor` with the card's heights), green / amber / red as on a wall. With Sight as the wall (or the image loading), the eye's height alone, white dashed, in the sheet's card as in the window.
- **Tests:** mock 439 (the card on a door draws the eye line; the card with Sight as the wall draws the eye's height), the rest as 0.30.0.

## 0.30.0 (2026-12-07: the user's checks; Wall Top locked, not written)

- **The user's checks:** Glass None / Bars / Gaps live: good. Frost keeps the eye shadow's edge sharp: good. Dragging a wall end with "Wall height from image": works.
- **Wall Height's sliders** (the user: with "Wall height from image" on, Wall Bottom's slider chunky; slid below zero, both sliders stuck; hard to get back after switching Fit; "can the Wall Top become totally greyed out and get a warning that it is disabled"): 0.26.0 wrote the image's top into Wall Height's Wall Top field on every Wall Bottom input, fighting its sliders. Now the sheet leaves Wall Top's value alone: its row (the smallest box round it that doesn't hold Wall Bottom) is disabled (greyed, not submitted), with a warning under it (lang `TopLocked`). Wall Bottom moves freely. On Update the GM's client sets Wall Top from the image (`syncImageTop`, as when a wall end is dragged). Another Fit gives the row back exactly as it was (a control Wall Height had disabled itself stays so).
- **The window's eye line on a door** (the user: it vanishes when Door is turned on): not reproduced headless (the mock now checks it on a door: drawn and labelled). It was the sheet's card: 0.31.0.
- **Tests:** mock 438 (the 0.26 sheet checks now: Wall Top's value left, disabled with a warning, Bottom free below zero, another Fit restores it, on and off again as it was; plus the window's eye line on a door), the rest as 0.29.0.

## 0.29.0 (2026-12-06: several eyes)

- **The user:** "roll with" 0.28.0's eye ("the best yet"); next, several tokens at once (the main gap before 1.0). Built while the user was away; not yet seen in Foundry.
- **Whose eyes** (`viewers()` in mural-sight.js): as Foundry's own vision: the controlled tokens that have vision (if none has, the first controlled, as before); none controlled, a player's own tokens with vision; a GM with none controlled, none. At most `MAX_EYES` 4 (in that order). `viewer()` is the first (the card's eye line and sight's flat pieces stay on it).
- **The eye shadow:** each eye's masks are painted on their own (its own lean, eye height, floor and eye size per mural), its line of sight (its vision's `los` polygon) written into the mask's alpha, then one pass (`combineInto`) takes at each texel the eye that sees most among those whose los reaches it: its mask, its overlay and its glass share. Where no eye's los reaches, 1 (Foundry's vision hides it anyway). One eye: painted straight in, as before (no extra passes). The fog's commit the same.
- **Token and door tests** (`hidesToken`, `hidesDoor`): hidden only if every eye whose los reaches the point is blocked by murals; none of the eye tokens is ever hidden.
- **Slow Doors:** `coversDoorSight(wall, viewer)` is true for any of the eyes' tokens; doorSightChanged fires when the set of eyes changes.
- **Limits:**
  - An eye counts wherever its los reaches, not only within its vision range; a floor point lit only by its own light but outside that eye's range could be shown by it. Rare; Foundry's own vision still has the last say for what isn't in any los.
  - The view through glass (Frost / Ripple regions, mural-glass-view.js) still follows the first eye only.
  - Cost: each eye costs one eye shadow (two or three passes), plus one combining pass per mask; four eyes, about four times one.
- **Tests:** mock 436 (+9: two eyes; the floor behind the disc seen by the second eye where its los reaches, the overlay with it; a token there not hidden; with the second eye's los only round itself, hidden again, and the token hidden; the second eye never hidden; back to one eye as before; the fog's key check updated to the new key), the rest as 0.28.0.

## 0.28.0 (2026-12-06: the eye's size fades with distance, as EWH's lean)

- **The user's look at 0.27.0** (glass lab grille, token a couple of squares back, then further): right idea, but it ate too much of the image: the bars' shadows came out as spikes near the wall, and from further off the bars looked eroded. The user: use a distance falloff like EWH's lean, none from 15 ft off, ramping up as the token nears.
- **Now:** each mural's eye size is set by the token's distance to that wall in plan (`eyeSizeAt`): the full 1 ft radius against the wall, none at `EYE_FADE` 15 ft and beyond, straight between. The shader takes it per mural (`items[].eyeSize`); the token test per mural too (each list entry's `r`; the thirteen points are shares of it). From 15 ft off the eye is a point, as before 0.25.0.
- **Not yet EWH's own curve:** EWH doesn't say how far its lean fades over; 15 ft and a straight ramp are the user's numbers. Flagged to EWH in the checklist: a way to read its lean's fade would keep the two in step.
- **Trade-off:** from 15 ft off a rail right at eye height hides the far floor again (a point eye); nearer, less and less.
- **Tests:** mock 427 (+4: full size at the wall, half at 7.5 ft, none from 15 ft, a point eye far off), the rest as 0.27.0.

## 0.27.0 (2026-12-05: the eye sees with its clearest part; a 1 ft radius)

- **The user's look at 0.25.0** (the glass lab's grille, a token at the wall): better than the five points, but a thin horizontal rail at eye height still hid all the far floor, and bright rims ran along the bars' shadows.
  - **Why:** the far floor is all seen through the wall at about eye height, so through the rail. Averaged over the eye, the rail and the bars round it let 10–30 % by, near the Limited cut, so mostly hidden. And the averaging dimmed what was seen (the overlay), while the overlay stops at the cut and Foundry blurs the hidden edge: a strip past the cut, partly seen and not dimmed, the bright rim.
- **Now the eye sees with its clearest part** (the user agreed): a floor point is seen as well as the clearest part of the eye sees it.
  - **Shader:** the eye shadow's passes (sight, overlay, glass share) read the image's **opened copies** (`openPyramid`: each level's texel the clearest of the four it covers, colour and all; an Invert set of its own) at nine points across the eye's span on the wall (3 × 3, a third of it apart, each copy's block a sixth of it), the clearest of each copy read, then blended. A faint ghost of a solid in that reading (the copies are smoothed between a hole and a bar) counts as clear, so it isn't taken for a dark pane. The light still averages (blurred copies).
  - **Token test:** thirteen points over the eye's disc (middle, six half way, six at the rim), the most any lets by.
- **The eye's radius is 1 ft** (`EYE_RADIUS`; the user: room for a head to bob), 2 ft across; it was 1 ft across.
- **Results (render test, the user's grille: bars half the width, a rail at eye height):** a point eye: far floor hidden; the eye: seen, and the overlay leaves it undimmed (no rims); near the wall the bars' stripes stay. A rail thicker than about 2 ft at eye height still hides it.
- **Cost:** the eye shadow reads 18 texels a step where it read 2 (only where the eye spans more than a texel); one more pair of small image copies per image.
- **Tests:** geometry 245 (+3 opened copies), render 145 (+4 the grille and rail), glass view 26, mock 423 (the token test's clearest point; the thinned-disc overlay checks read well inside the disc, as a 2 ft eye sees past its edge near the old point).

## 0.26.0 (2026-12-04: Fit "Wall height from image" sets Wall Top)

- **The user:** yes, Fit "Wall height from image" should set the wall's Wall Top, follow the wall's length live as it's dragged on the canvas, and the Wall Top field should be greyed out with a note.
- **Sheet:** with that Fit (Mural on, not a door), Wall Height's Wall Top field is filled with the wall's bottom + its length × the image's height ÷ width (to 0.01), made read-only and greyed (`.pwm-top-locked`), with a note under it ("Locked to the Mural image's height"; lang `TopLocked`). It follows the Wall Bottom field as it's edited; another Fit gives the field back. It saves with Update (a read-only field still submits).
- **Canvas:** the active GM's client keeps Wall Height's `flags.wall-height.top` on the image's height (`syncImageTop`): when a wall's ends move (dragging an end on the canvas), its bottom, image or Fit change, it's made, the scene loads, or its image finishes loading. Its own write comes back unchanged (no loop); players write nothing; only with Wall Height active (without it there's no Wall Top, and the mural keeps its own height as before).
- **The image's size:** from the image itself (`naturalSizes` in card-preview.js, filled by both loaders), so the sheet and the canvas agree to the hundredth.
- **Tests:** mock 423 (+9: fills, locks and notes Wall Top; follows Wall Bottom; another Fit unlocks; the canvas writes it, follows a longer wall, no loop, players don't write, another Fit leaves it), the rest as 0.25.0.

## 0.25.0 (2026-12-04: the user's notes on 0.24.0; an eye with a size)

- **The eye has a size** (the user: the five eye points made odd shapes north of a wall, the shadow jumped as a token moved along a wall, and a token beyond a fence was still hidden; "can you think of a better solution?"). 0.24.0's five points (clearest wins) and 0.21.1's three heights are gone. The eye is a disc `EYE_SIZE` 1 ft across; what it sees is **averaged** over the disc, the way a bulb gives a soft shadow:
  - **Eye shadow:** one ray per floor texel again (plus the overlay's), and `throughRay` reads the image blurred by `uEyeSize × tw` (tw: the share of the way to the eye where the ray crosses the wall), with the same blurred copies and soft ends a bulb's light uses. Pressed to a fence, the pickets average to see-through; a few feet back the stripes are crisp again; it changes smoothly as the eye moves. Still cut seen-or-not at Limited (0.15), as before.
  - **Token test:** `eyeSees` averages the light over seven points of the disc (its middle and six round it); seen from Limited up (`seenFrom`).
  - Cost: fewer rays than 0.24.0 (two a texel, was six).
- **Glass did nothing in the sheet's preview** (the user: None, Bars and Gaps looked the same): the live preview reads a fixed list of the sheet's fields, and Glass wasn't on it, so the canvas and card showed None until Update. Added (and the image cache key includes it); a mock check now fails if any mural field is missing from that list.
- **Frost no longer blurs the eye shadow** (the user): the view through glass copies the finished picture, so its Frost blurred the eye shadow's edge too. The eye shadow now hands the glass view what it sees (`seenMask`: its mask, rect and the Limited cut); the glass view frosts only what's seen, and its masked blur averages only seen parts, so hidden floor keeps its crisp edge and nothing hidden bleeds into the blur (glass view test).
- **The eye line in the window** (the user: none with the Eye line box on): it was drawn only for Sight from the image on a plain wall. Now, on a door or with Sight as the wall (or while the image loads), the window draws the eye's height alone: a white dashed line with its label (`eyeOnly`). The sheet's own card still draws only sight's coloured line.
- **Still asked of the user:** should Fit "Wall height from image" set the wall's Wall Top?
- **Tests:** geometry 242, render 141 (the rail and fence eye tests now for the eye's size: a point eye pressed to a fence sees nothing beyond, a 20 px eye sees through, from 400 px back the stripes stay crisp), glass view 26 (+3: Frost leaves the hidden side as it is and doesn't blur it in), mock 414 (+6: the token test's average, the live preview reads Glass and every mural field, the window's eye line with Sight from the image and as the wall, the card without it).

## 0.24.0 (2026-12-04: the user's notes on 0.23.0; panel kit 1.10.1; Glass)

- **Panel kit 1.10.1** (from the Panel kit artifact, sha256 checked; `kit/` unchanged). INSTALL's Murals items: Ripple tint (`rippleTint`) in the motion rows (sheet and window); Murals' own number boxes `step="any"` (none left: Thickness is the kit's slider now). With the kit: number fields take any value (the user's "can't close the panel": `rippleSize` 1.8 off its step stopped the form saving), Tab box to box, no dead zone on curved sliders, Pulse up to 2, Drift both ways, Swirl speed needs Swirl, sub-settings dimmed while their setting is 0. Ripple tint (1.10.0): the crests up to 12 % lighter, the troughs as much darker (was the troughs darker only): a rippled mural looks a little different. The mask is 8-bit, so a crest can't brighten past clear (light through a clear part stays 1).
- **Glass** (the user: Slow Doors does no glass now; "Bars are Glass or Gaps are Glass", for bars, a fence, any picture). Image ▸ Glass: None / Bars are glass / Gaps are glass (flag `glassParts`). `mural-geometry.js texelModel` (the shader's `wallRead` the same):
  - **None:** as 0.19.0 (the image's alpha the density; part-see-through panes coloured).
  - **Bars are glass:** what the image draws (its density d) is glass in Tint, the rest clear: light 1 − d (1 − Tint); sight all through (the eye shadow hides nothing; the overlay tints).
  - **Gaps are glass:** what the image draws is solid; the gaps are glass in Tint: light (1 − d) Tint; sight 1 − d.
  - The image's own colours count only with None (glass is the Tint's colour). Frost blurs the light through as before (in every mode).
  - **The view through:** Frost and Ripple on the view only through the glass. With Bars are glass and the eye shadow running, a third eye-shadow pass (`grey: "glass"`, uGrey 3, only while such a mural has Frost or Ripple) records the glass share seen; the glass view's region filter masks each Bars-are-glass region by it (`eyeGlassMask`, uniforms `uGlass`, `uGlassRect`, `uBarsOnly`). Without the eye shadow: the whole region, as before.
  - **API:** `api.glassParts(wall)` → "bars" | "gaps" | null (Slow Doors 1.47.32's ask; null with None or no mural); `glassOf(wall).glassParts`; `tintsLight` true for Bars are glass.
- **No dark outlines** (the user: Gain 0 left a dark outline of the bars; fog beyond a brick wall had a black drop shadow). The soft rim where an image steps from a hole to a solid read as dark glass: in the light, its part-alpha texels took the bar's dark colour; in the overlay, (1 − d) dimmed the seen side of every hidden edge. Now a **pane map** (`paneMap`: 1 inside a pane, 0 where the alpha round a texel spans 0.3–0.6 or more, an anti-aliased edge) is baked as one more row of each image's texture (`paneRow`; `penumbraRows`, uniforms `uRows`, `uPane`) and read by the CPU (`pixelReader`, the card). The colour counts only on panes; the overlay dims only by panes. Stained glass: a pane's colour now stops about a texel short of the lead.
- **The ropy edge** (the user's bars-grille eye shadow): a big picture shrunk to the eye shadow's 512 px copy in one step by the browser aliased its slanted edges; magnified by the eye shadow, the outline wobbled once a texel. Now every copy (the module's textures and the card's pixels) is shrunk in halving steps with high-quality smoothing (`drawScaled`): a slanted edge stays within 0.09 of a texel of a straight line (one step: 0.39). (A smoother B-spline read was tried and dropped: it thinned bars a texel wide.)
- **A wider eye** (the user: a token pressed to a fence saw nothing of the token beyond; a rail at eye height hid too much): the eye is five points, up and down by `EYE_BAND` 0.5 ft (was 0.25) and either side across the line of sight by `EYE_SIDE` 0.5 ft; the clearest wins. In the eye shadow (uniform `uEyeSide`; the loop has six turns, still one `throughRay` call) and the token test (`seenFrom`, `sightBetween(…, side)`). Cost: five rays a floor texel (was three), plus the overlay's.
- **The eye line live** (the user: it only moved once a knob was touched): the sheet checks the card's eye (`cardEye`: token and height) on `controlToken`, `updateToken`, `refreshToken` and `canvasLevelChanged`, and redraws the card and window when it changed.
- **The sheet:** Image: Image, Thickness (a curved slider 0–100, its middle 5), Turn to face, Sight, Glass, Frost (moved up). Effects is gone; Ripple is in Motion. Motion as Penumbra's Gobo: the kit's rows in its order (Spin, Drift, Direction, Pulse, Pulse speed, Pulse shape, Swirl, Swirl size, Swirl speed, Ripple, Ripple size, speed, direction, Ripple tint), then Sway, Speed, Gust (dimmed while Sway is 0) — the window's Motion group the same (`motionRows`). The **3D bars box is gone** (the user: not needed; it turned the mural off with Sight As the wall).
- **Reset** (the user: Reset did nothing on Drift, Pulse speed, Swirl size): Murals' right-click default didn't see the kit's curved sliders (their placeholder is on the box beside the slider); `menuDefaultOf` now follows the kit's rule.
- **Asked of the user:** should Fit "Wall height from image" set the wall's Wall Top (today it sets the mural's own height only)?
- **Tests:** geometry 242 (+10: glass modes, the pane map, rims; the Ripple and Swirl speed checks follow kit 1.10.0), render 140 (+13: GPU against CPU for None with the pane map, Bars are glass, Gaps are glass, thick Gaps with Frost; the eye leaning past a picket; drawScaled's straight edge), glass view 23, mock 408 (+21: the sheet's new Image and Motion rows, Glass select, Reset on curved sliders, glassParts and tintsLight, the 3D bars box gone, the live eye line, the token test leaning past a picket). Look sheet: six Glass panels (the grille as it is, at Gain 0, Bars are glass, Gaps are glass, with Frost, what the eye sees through glass bars); elsewhere only the rims where panes meet lead changed. Stone wall and test scene unchanged.

## 0.23.0 (2026-11-30: panel kit 1.9.0: the user's notes on the mural window)

- **Panel kit 1.9.0** (from the Panel kit artifact, sha256 checked; `kit/` unchanged). Every item of INSTALL's "Kit 1.9.0 (Wall Murals)" done, plus Swirl speed's second reading (kit fx.js 1.9.0; it was in the kit's Changes line and Penumbra's list, not Murals').
- **Placement as the gobo's:** the sheet's Placement rows beside the card are `kit.rows.placement` (`cardHtml({ side, sideGrid: true })`), and so are the window's: Fit (stretch / fit / cover / "Wall height from image"), Tile (off / repeat / mirror), Scale X / Y with the kit's link (`ui.pair`), Offset X / Y, Rotation, Fill, Opacity (a door's Opacity defaults to 1). Labels and hints from the sheet's own lang keys (`placeText`). Gone: `prow`, `.pwm-pgrid` / `.pwm-prow` / `.pwm-pfields` and their CSS, `pair()`, `wireLink` and `ctl.pwm.link`, the window's own pair, link button and its follow code. The handle's scroll still sets both scales. Fill's rows are `.pwm-place-fill` (dimmed while Tile is on). The right-click menu's Reset (`menuDefaultOf`) is shared by the sheet and the window's panel (the kit's menu there).
- **Motion in the window:** a Motion sub-group (`pwm:pv:motion`): Sway, Sway speed, Gust, then `kit.rows.fx` (Spin, Drift, Direction, Pulse, Swirl, Ripple and their settings). Drift and Direction dim while Tile is off, as in the sheet.
- **Plain numbers, no %:** Vivid and Frost are 0–1 rows; the kit's motion rows are plain numbers too (Pulse 0–0.5, Ripple 0–1, Swirl size 0.05–10). Hints updated (Frost: "0 = sharp, 1 = heavy blur"; Sight Limited from 0.6). The flags held 0–1 already: nothing saved changes.
- **The window's drawing:** laid out from `ctx.width`, `ctx.height` and `ctx.frame` (the kit's margin, 40 display px or more; was Murals' own sum, the same numbers), and `drawCard`'s checkerboard, outline, eye line and guides in display pixels (`px`), so a draft looks like the full card. The sheet's card is drawn as before (260 wide, 320 high, a 6 px frame: `card` in `define`). The snap chip is the kit's `.pwm-pv-chip`. Murals' own panel classes renamed out of the kit's `pv-` names (`.pwm-panel-img`, `.pwm-panel-door`, `.pwm-panel-note`; `.pwm-pv-note` is the kit's note over the area now).
- **The turning point:** `draw` returns `axis` (the image's middle after Offset, in its doorway on a door), on the card and in the window; the kit marks it with a small cross, or an arrow on the edge when it's out of view. The endless-height note shows over the window's area too.
- **Sub rows:** Sway's Speed and Gust carry `pwm-row-sub` (sit in under Sway).
- **0.22.0's `container-type: normal` override gone:** kit 1.9.0 stacks the card by its measured width (`pwm-pv-narrow`), no container query.
- **Swirl speed turns the vortex** (kit fx.js 1.9.0, meant to change): before it kept winding the twist tighter; now the image inside the vortex goes round, faster towards its middle, without winding up. Two readings of the image crossfaded (`fxWarp2`, uniform `uFxD`). In the shader the image read is a function of its own (`wallRead`) called once, inside a two-turn loop in `wallT` (the second turn only while Swirl speed is on): one call site still (0.21.2's lesson; geometry guards both). CPU twin: `wallTexel` and `imageRead` (`uv2`, `mix`) and the card. The redraw signature includes the turn. A mural with Swirl speed set looks different from 0.22.0 (it turns instead of winding); Swirl size can now go up to 10.
- **Tests:** geometry 229 (+4: Swirl speed paused / turning / still turning, wallRead's one call site; 232 with Penumbra's Project copy beside it), render 119 (127 with Penumbra's copy; the GPU matches the CPU with Swirl speed's two readings), glass view 23, mock 400 (+10: Placement as the kit's rows in the sheet and the window, Fit keeps "Wall height from image", Mirror, Sway's sub rows, the window's Motion group and a Spin set there landing in the sheet, no override or kit `pv-` rule in Murals' CSS, the turning point on the card and in the window, the window's frame; the link, plain-number and chip checks updated). The look, stone wall, test scene and glass lab pictures match 0.22.0 pixel for pixel; the window's marks picture differs only by the turning-point cross. New pictures from the mock: `test/out/sheet-placement.png`, `test/out/preview-window.png` (no Foundry theme or language file in the mock: labels show as keys).

## 0.22.0 (2026-11-30: panel kit 1.8.0: the card and window on kit.preview, the motions on fx.js)

- **Panel kit 1.8.0** (from the Panel kit artifact, sha256 checked; `kit/` unchanged: kit.js, preview.js, fx.js, README, INSTALL). Every Murals item of INSTALL's 1.7.0 and 1.8.0 lists done; nothing had to be added to the lists.
- **The Placement card and the preview window on `kit.preview`** (the shell now shared with Penumbra's Gobos), meant to look and act as 0.21.2. `preview-window.js` is one `pv = kit.preview.define({ … })`: Murals keeps `drawCard`, the marks round the wall, the snap targets, the window's panel and how a drag, scroll or key becomes Offset, Scale and Rotation. The sheet puts `pv.cardHtml` in Placement and calls `pv.bind(app, …)` on every render (`ctl.pwm` holds the card's options, the door test, Scale's link). Gone: `card-control.js`, the window class, the sheet's own card drawing, animation, buttons and handle, and their CSS. The kit instance moved to `panel-kit.js` (the sheet and the preview import each other; `pv` is made at load). Labels are getters (the game's language isn't loaded when the module is).
- **What changes, as the kit means it to:** a drag sends `input` while moving and one `change` on release; a scroll or key sends `change` 300 ms after the last step; the sheet's card takes the window's keys (arrows, + / −, [ / ]); the drag is measured in the pointer's own space (the "drag feels low" note: worth a retry at your interface scale). The card plays only while it's on screen.
- **A Chromium layout glitch** (found by the mock test, about every other run): the kit makes the card's wrapper a size container (`container-type: inline-size`), and after the sheet changed round it the card was sometimes left with no layout box, so never drawn (a forced relayout brought it back). In the sheet Murals turns that container off (`.pwm-section .pwm-pv-placewrap { container-type: normal }`, PREVIEW_CSS); the card stacked by the sheet's width before, as it does again. Ten clean runs after. Flagged for the kit.
- **The motions on `fx.js`** (shared with Penumbra's gobos): `lookFrom` takes `fx.fxLook`'s keys (Spin, Drift, Direction, Pulse + speed + shape, Swirl + size + speed, Ripple + size + speed + direction) and **Tile** off / repeat / mirror (`fx.tileOf` reads the old Repeat box; `look.repeat` stays as "it tiles"). Each frame `animatedLook` folds `fx.fxMove` (Pulse, Spin, Drift) into Scale, Rotation and Offset (nothing per pixel) and sets the warp's uniforms (`look.fx`, `fx.fxUniforms`), Swirl centred on the still image's middle. The mask shader reads the image through `fxTile(fxWarp(q, …))` at its one image read (in `wallT`, itself called once: 0.21.2's lesson; geometry guards it), the light × Ripple's shimmer; the CPU twin (`wallTexel`, `imageRead`, the card) uses `fx.fxWarpU` / `fx.fxTile`. Mirror tile everywhere the image tiles. Gone: `rippleAt`, `RIPPLE_AMP`, `RIPPLE_SPEED`, `RIPPLE_SHIMMER` and the shader's ripple copy. The clock is `fx.fxTime({ id: wall })` on the canvas and the card alike (small numbers; each wall a little out of step).
- **Rows:** Motion: Sway, Sway speed, Gust (Murals'), then `kit.rows.fx` for Spin, Drift, Direction, Pulse, Pulse speed, Pulse shape, Swirl, Swirl size, Swirl speed. Effects: Frost, then Ripple, Ripple size, speed, direction. Placement's Repeat box is a Tile select (in the sheet and the window); `kit.followSelect` dims Drift and Direction while it's off. Lang: `Fx_<key>` for every `fx.FX_TEXT` key (Murals' old wording kept for Spin, Drift, Direction, Ripple, Tile).
- **Old Ripple murals** (the user: they must look the same): before, the waves were counted on the wall (3 up it, 4 along it, 0.02 of the wall); fx.js has one wave length in squares. A Ripple saved before 0.22.0 (no size, blend under 5) gets a wave a third of what it's on high (`OLD_RIPPLE_WAVES`); the sheet shows that size and saves it (LOOK_VERSION 5). Exact on a square wall (geometry checks it against the old formula); the waves up the wall, their strength up it, the shimmer and the speed match on any wall. What can't match: along a wall longer than it is high the waves sit closer than the old 4 across (4 × length ÷ height) and push a little less along it; and they now turn with Rotation and scale with Scale (they belong to the image, not the wall).
- **Sight, the token test and fog** still read the still image (no warp; `forSight` drops it).
- **Tests:** geometry 225 (+9: Tile from the old box, Pulse, Mirror, Swirl's centre under Spin, Ripple migration exact against the old formula, the warp's one call site), render 119 (+4 GPU against CPU: a travelling Ripple, Swirl with Spin and Pulse, Mirror drifting with Swirl, thick Mirror with Ripple; the rippled case now really warps), mock 387 (the kit's names; Tile, followSelect, the fx rows, an old Ripple's size shown, a new one blank). The look, stone wall, test scene and glass lab pictures match 0.21.2 pixel for pixel (at most 4 of 255).

## 0.21.2 (2026-11-28: a scene took minutes to open with Murals on)

- **The user:** with Murals enabled a scene took 2 minutes or more to open, and a browser client eventually crashed; once open it worked normally. Narrowed to Murals by switching modules off one by one.
- **The cause: the mural shader's size.** GLSL inlines every call site of a function, and on Windows (ANGLE to Direct3D) the compiler also unrolls loops. The one program every mural draws with had the ray march (`throughRay`, with its steps and bulb samples) at 2 call sites per `shadeAt` in 0.20.0 (the overlay's colour), 4 in 0.21.1 (the eye band's two extra heights), and `main` called `shadeAt` from 4 supersample sites: 8 inlined copies in 0.20.0, 16 in 0.21.1. Compiled once at the first mural draw, hence the slow open and normal running after.
- **Now one call site each:** in `shadeAt` the band's heights and the overlay's colour ray are turns of one loop (j 0–2: e − δ, e, e + δ, only e without a band; j 3: the colour along the clearest); in `main` the four supersamples are turns of a loop round one `shadeAt`. Same pictures (render 110, mock 382 unchanged).
- **Measured headless** (SwiftShader, first paint of an eye pass with overlay, band and supersamples, i.e. the link): 0.20.0 363 ms, 0.21.1 641 ms, 0.21.2 58 ms. The translated GLSL is about the same length (the inlining happens in the driver's link).
- **Guard:** geometry 216 (+2): `throughRay` and `shadeAt` each called from one place in the shader's source.

## 0.21.1 (2026-11-28: EWH 0.6.2's asks: the token's floor, Lean, the eye as a height range)

- **The floor** (the user decided 11-28, as EWH and Slow Doors have it): the eye shadow's ground is the token's own level for every mural: EWH's `floorAt({ source })`, else the base elevation of the level its sight sweep is on (`los.level`, `elevation.base` else `.bottom`), else `canvas.level`'s, else 0 (`groundOf`, unchanged). Gone: 0.15.12's per-wall floor (the wall's own lowest level). A wall standing below the viewer's floor now hides nothing of it.
- **Lean** (EWH 0.6.0's `api.leanPoint(visionSource, a, b)`): each mural wall's eye shadow is cast from where the viewer looks over that wall from (the token's square nearest it, inset, fading out with distance: EWH's settings), at the eyes' height (`losHeight`). Each wall its own rig (the painter already takes one per item); cached per wall until the eyes move (`leanCache`). The token test and the door-icon test use the same point per mural. Without EWH (or Lean off): the eye's x, y, as before. Not the glass view's regions (still from the eyes).
- **The eye as a small height range** (`EYE_BAND` 0.25 ft): the eye passes cast three rays per floor point, the eye at e, e − δ and e + δ (the crossing moves by δ(1 − s) at the same u), and the clearest wins (the overlay's colour read along that ray). Near the wall the band is nothing (crisp contact shadows); far off ±δ, so a rail thinner than 2δ at eye height no longer hides all the floor beyond. The fog's copy too. The token and door tests: seen if any of the three heights sees.
- **Tests:** render 110 (+3: the rail at eye height: hidden from one height, seen from e ± δ, near floor unchanged), mock 382 (the levels case rewritten to the token's floor; lean from EWH's leanPoint, the eye's height kept; cached).

## 0.21.0 (2026-11-28: panel kit 1.6.5; the overlay under the interface; the window's marks; the user's notes on 0.20.0)

- **Panel kit 1.6.5** (from the Panel kit artifact, sha256 checked): `kit/` replaced whole. INSTALL.md's Murals checklist: the one item missing was kit 1.6.4's right-click menu: `kit.menu.basic(section, { enabled: GM, rows: ".pwm-prow" })` after `ui.finish`, with `defaultOf` so Tint and Fill reset to their colours (#ffffff, #000000) and fields showing a placeholder reset to blank. One clipboard with Slow Doors.
- **The tint overlay** (the user, v14: wall lines, doors, drawings and icons tinted red; a wedge past the window's end, longer zoomed out): now the last child of `canvas.environment` (the map, tokens, lighting), under Foundry's fog and interface; before, in the rendered group before `canvas.interface`. The wedge was the overlay tinting the dark beyond the window where a neighbouring plain wall hides the floor (the overlay doesn't know plain walls); under the fog, Foundry hides it. Explored fog is no longer dimmed by it. Fallback (no environment group): the old place.
- **Invert and sight** (the user: "invert for light casting but not for vision blocking"): no fault found. The mock now checks the eye shadow with Invert toggled live (the disc clear, the clear image round it solid, back again). The likely reading: from a token on the floor (eyes about 5 ft) the lab's hole (6–8.5 ft) is above the eyes, so every line through it goes up and never reaches the floor: nothing to see solid; the 19 ft lamp's light does reach the floor through it. `test/glass-lab-eye.mjs` gains both cases (Invert raised: the hole solid; Invert at 5 ft: no hole past the window).
- **A mural door blocking the whole view after a reload** (until opened or a value changed): the first time a door comes under the eye shadow after the canvas is drawn, murals also sends what a value change sends (`glassChanged`, `doorLightChanged`: Slow Doors reads the door again) and asks for one vision refresh (`doorsAnnounced` in diagnose). Once per door per canvas. If it still blocks, `diagnose().eyeShadow.doors` says why.
- **The card no longer redraws while Mural is off:** Wall Height's fields and the wall saving skip the card and the window while the legend's box is off; ticking it on draws them.
- **Height From Image is a Fit:** "Wall height from image" (`fit: "height"`; `heightFromImageOn`), the box gone (a hidden false clears an old box on save; an old box shows as the Fit). Off on doors (the option disabled; a door reads it as Stretch).
- **The eye line:** the selected token's eyes, else the token selected last on this scene (the Walls layer releases it: `cardEye`), and it stays when the eyes are over the top or under the bottom (dashed, at the eyes' height in the frame). The card redraws when a token is selected. The window labels it (`Eye line 5.4 ft · name`).
- **The window's marks** (SVG over the card, crisp at any size): the wall's length as a wall (a light line with a dark edge, a handle at each end) under the card, its height dotted with ticks and a vertical label beside it; the snap chip is HTML. The frame round the card is at least 40 px for them.
- **Drag in the window** (the user: "a bit too low"): not reproduced. Measured in the page's pixels the offset follows the pointer 1 : 1 (the mock's Alt drag); measuring in the canvas's own (`offsetX`) was tried and dropped (a draft redraw nudges the canvas between moves). Asked: Foundry's interface scale, and whether Snap was on.
- **Heads-up from the user (nothing to do yet):** a short low wall shouldn't block a token's whole view; EWH is close to a fix.
- **Tests:** geometry 214 (+2: the Fit), render 107, glass view 23, mock 380 (+9: Invert live in the eye shadow, a door's first cover tells once, the overlay last in the environment and kept last, the snap chip and the marks, the eye line over a low wall). `test/out/preview-marks.png`: the window's card with its marks.

## 0.20.0 (2026-11-25: step 2: the view through glass, pane by pane, light-independent; alpha Gamma)

- **The user's look at 0.19.0 in the glass lab:** the token saw black past the window. Two causes:
  - **The lab macro** made the window with Sight \"As the wall\" (its wall's Sight None), so the eye shadow never ran on it. Now `sight: \"image\"` (also fixed in the Project's copy first).
  - **With From the image, still near black,** and darker the darker the scene. Headless it was right (the lead as black lines, the panes at about a third). The user's diagnose: the eye shadow on, no flat pieces. So Foundry: its vision mask is read by its lighting and its fog both, so a grey there isn't a share of the view. The user: \"there should be more levels of transparency\"; \"it should be irrelevant to the light in the scene since it is sight\"; at Gain 0.1 \"the lines appearing\" instead of thinning.
  - Raising the token showed the floor through the hole (the hole sits at 6–8.5 ft: from eyes at 5 ft no line through it reaches the floor). Expected.
- **Step 2, as agreed (a coloured eye shadow and a per-pixel tint overlay):** the eye shadow draws two things over one rect.
  - **Foundry's vision mask: seen or not only**, cut at SIGHT.limited (`EYE_CUT_W` either side), as tokens and fog have it. Lead and anything under Limited is hidden (Foundry's fog shows there); panes pass.
  - **The overlay** (`uGrey` 2 in the painter; `state.ort`, sprite `eyeOverlay`): what each texel lets by, (1 − density) × the pane's colour × Tint (Vivid, Frost and Ripple off: `forSight`), 1 where the mask hides. Multiplied over the finished picture, after the canvas groups, just before Foundry's interface (walls, borders and rulers aren't dimmed; else before the transition overlay). The same share at any darkness. Each sample reads the ray twice (the density for the cut, the colour for the overlay).
  - **Limit:** explored fog beyond a pane is dimmed by the overlay too (it can't tell the two apart).
  - **The glass view** no longer tints where the overlay does (`tintsView`: walls with Sight from the image while the eye shadow runs, and the doors it draws). There it keeps only Frost and Ripple; without either, none (it would tint twice).
  - Tokens and fog unchanged: seen from Limited (the token test reads 1 − density as before).
- **Alpha Gamma** (Alpha group, 0.1–3, default 1; `alphaGamma`, `ALPHA_GAMMA`): a^(1/Gamma) after Invert, before Lift and Gain. The user: \"if we had a gamma and reduced it to 0.3 we would get something like this\" (their sketch: 0.88 → 0.65, 0.63 → 0.21, which is what a^(1/0.3) gives). Lead (1) and holes (0) don't move. Whether the colour counts is read before Gamma, so a thinned pane stays coloured glass. Light and sight alike (one alpha grade). In the sheet and the preview window; the window's Alpha line shows it when not 1.
- **Tests:** geometry 212 (Gamma: values, colour before it, Gain after it, the clamp; the Penumbra comparison now skips cleanly without `../penumbra`); render 107 (the two eye passes over a Gamma 0.5 pane: seen in the mask, the overlay the CPU's colour × (1 − density), 1 elsewhere); glass view 23; mock 371 (the mask seen for a thinned disc, the overlay holding 1 − density, placed and multiplying; Frost still doesn't wear it; the glass view untinted with Frost, none without; the sheet's Gamma row). New: `test/glass-lab-eye.mjs` writes `test/out/glass-lab-eye.png` (the lab from the user's raised token: as set, Gamma 0.3, Gain 0.1, darkness 0, eyes at 5 ft, Invert), in `run-all.sh`.

## 0.19.0 (2026-11-25: one pixel model; the Glass box goes; colour and alpha grades)

- **The ask** (the user, 2026-11-24): stop treating glass as a box to tick. A stained-glass picture should cast as glass wherever its alpha isn't solid; the colour grade and an alpha grade separate; Slow Doors' old "bars are glass / gaps are glass" switch back as an alpha Invert; light and sight to mirror each other (sight's colour comes in step 2, separate light and sight layers in step 3); a glass lab to test it. The user: no backward compatibility needed, but the other modules must keep working.
- **The pixel model** (`alphaGrade`, `texelTransmission`, `texelSight` in mural-geometry.js; the shader's `wallT` mirrors it):
  - The image's **alpha is the density** after the alpha grade: d = Lift + (Gain − Lift) × a (a inverted first with Invert).
  - The light through a texel: (1 − d) × the glass's colour, rgb × Tint (after Brightness, Saturation, Contrast, Vivid).
  - **The colour counts on the panes only:** it fades in from a clear hole over HOLE_ALPHA (0.25) and out to a solid over SOLID_EDGE (0.02). So black lead at alpha 1 is solid, a picture at alpha 1 is a painting (a plain shadow, whatever its colours), alpha 0 is a clear hole, and Gain lowered thins lead and paintings to grey, not black. HOLE_ALPHA is wide so a blurred (Frost) or soft edge between a hole and a pane stays soft in colour too (at 0.02 it snapped).
  - **Sight:** 1 − d, whatever the colour (the eye shadow, sight runs, the token test). The glass's colour tints the view (the view through glass now; the eye shadow's colour in step 2), it never hides it.
- **Gone:** the Glass box (`glassOn`), Opacity, Colour (`glass`), Strength (`tintStrength`), the plain pane (Glass with no image: a mural needs an image now), older looks' conversion (`blendFrom`; `blend` 4 marks the new look and nothing reads older ones).
- **The sheet:** Colour (Brightness, Saturation, Contrast, Vivid, Tint, Glow), **Alpha** (Invert, Lift, Gain) and **Effects** (Frost %, Ripple %): Frost and Ripple work on any mural. The preview window gains Tint and an Alpha group; its folded titles show their values. The card's Image colours show the picture × Tint at its density.
- **Slow Doors** (`docs/SLOW-DOORS-ALPHA.md`, to send):
  - `api.tintsLight(wall)` now means "this mural lets light through somewhere": on, and its picture after the alpha grade has a texel at most 95 % dense, or a see-through Fill shows round it. A fully solid picture (a painting) is false, as a ticked-off Glass box was. False while the picture loads; `glassChanged` fires on load as before.
  - `api.glassOf(wall)`: `glass` = tintsLight; `tint` the colour grade's Tint; `tintStrength` 1 when Tint isn't white, else 0. Other fields as before (`mean` now per the new model).
  - `drawsDoorSight`, `coversDoorSight`, `castsDoorLight`, `leavesGlassViewToMurals`, the hooks: unchanged.
- **The view through glass** (interim, until step 2's tint overlay): drawn for murals with a Tint, Frost or Ripple (not the solid wall round a doorway).
- **Penumbra:** nothing it reads changed (`shadowMaskFor`, format `penumbra-mural-v1`, `maskChanged`).
- **Assets:** `assets/stained-glass.webp` (the default image) now has panes at alpha 0.35–0.65 and solid lead (`tools/make-stained-glass.py`); the test images' stained glass has panes at 0.35–0.65. New: `assets/test/glass-lab.webp` (`tools/make-glass-lab.py`: black lead at alpha 1, multicoloured panes at alpha 0.55–0.85, a clear hole, a white pane) and `test/scenes/glass-lab-macro.js` (one Penumbra light, three short walls, the window in the middle). `test/out/look.png` gains six glass lab panels: the floor through it, what the eye sees past it, Invert, Gain 0.5, Lift 0.6, the card.
- **Tests:** geometry 211 (a new pixel model block: lead, painting, hole, panes, Gain, Lift, Invert, Tint on panes only, sight; the eye texel by density; effects without a Glass box; 3 Penumbra comparisons not run here); render 103 (old flags out; the test image gains a blue pane across the hole ramp; Invert and Lift on the GPU); glass view 23; mock 366 (the sheet's Alpha and Effects groups; tintsLight from the pixels: holes, a painting, Gain, Invert, Lift, a see-through Fill; glassOf of a stained-glass pane; the eye shadow by density; no plain pane).

## 0.18.0 (2026-11-24: glass glow; the background fades with Brightness)

- **The ask** (the user, through Penumbra 0.50.15: `wall-mural/NEXT-GLASS-GLOW.md`): Penumbra's Lighting Multiplier shows a light at Brightness 0.5 at 0.3 of full, so a red 0.6 pane landed at about 0.18, far dimmer than the art (and the preview). The user chose a cheat in Murals over a Penumbra setting: only the light through coloured glass is raised.
- **Which murals** (the user, this chat): any mural with Colour above 0, not only those with the Glass box. A picture at Colour 1 is a colour filter; set trees and fences to Colour 0 for plain shadows (the test scene's are).
- **Vivid** (Colour group, 0–100 %, default 100 %): each texel's colour at full strength, rgb ÷ its brightest channel, mixed back by Vivid, after Brightness, Saturation and Contrast (`gradeTexel`; shader `uVivid`). Red 0.6 passes red at 1; black lead stays black; Colour 0 is unchanged. **Light only:** sight, the eye shadow, the token and door tests read the image as it is. The card and the preview window's Image colours show it (Brightness now matters little at full Vivid).
- **Glow** (Colour group, 0–2, default 1): in the light's shader, gain = Glow ÷ max(how bright the light shows, 0.15), at most 4 (`glassGain`), with Penumbra's `api.lightAppears(source)` read live (1 without it: no gain at Glow 1).
  - Only the coloured part of what passes is raised: × (1 + (gain − 1) × (1 − dimmest ÷ brightest channel)) (`glowLight`; `penumbraMuralGain`). Clear floor and grey shadows stay at the light's own level. Illumination: the floor + the part above it × that, at most the light; coloration: × that, at most 1. Not the background layer.
  - **One gain per light:** Glow lives on the mural, but a light's shader has one gain, the strongest Glow of its murals.
  - Read again when Penumbra's `general.brightnessAt` changes (`updateSetting`, `clientSettingChanged`, `penumbraSettingsPreview`): uniforms only, nothing redrawn.
  - At Brightness 0.5 with the default multiplier (0.3): gain 3.3, so a pane lands at about its preview value.
- **The background fades with Brightness** (`wall-mural/NEXT-BRIGHTNESS-ZERO.md`, Penumbra 0.50.13): the background layer takes the mask by Penumbra's `api.filterLevel(source)` (`penumbraMuralLevel`; 1 without it), so glass doesn't colour the map with little or no light to filter. Penumbra 0.50.19 now switches a Brightness-0 light off altogether; this covers 0 to 0.5.
- **Tests:** geometry 217 (+10: Vivid's sums, black, Colour 0, sight and the eye shadow unchanged; the gain's floor and cap; only the coloured part raised; the note's case); render 103 (+11: Vivid on the GPU against the CPU, thin and thick; the light shader's gain: grey kept, red raised, illumination's floor; level 0 on the background; the shape cases now Vivid 0); mock 365 (+6: the gain per layer from `lightAppears`, the background's level from `filterLevel`, the Lighting Multiplier re-read without a redraw, Glow 2, the cap, without Penumbra; the sheet's new fields; the window's Image colours at full strength); the scene preview counts any channel changed as cast.

## 0.17.2 (2026-11-24: the fog commit wrapper always calls Foundry's commit; EWH's report)

- **EWH's report** (clicking a token in the Slow Doors scene): libWrapper said Murals' `FogManager#commit` WRAPPER returned without calling `wrapped`, and unregistered it. The unregister then failed ("enhanced-wall-height is not allowed to call libWrapper with package_id='penumbra-wall-murals'") only because EWH's `refreshVisibility` wrapper was higher on the stack (core's `refreshVisibility` calls `fog.commit()`).
- **The cause:** since 0.15.4 a commit was skipped (`stats.fogHeld`) while a mural the eye shadow should draw had its eye-shadow image copy (512 px) still loading. That happens when Quality's light copy is another size (Quality 1–2: 256; 5: 1024), so the mural is cast but its eye copy isn't in yet.
- **Now:** `commitWithEye` calls Foundry's commit exactly once on every path. While an image loads, that commit gets an `AlphaFilter(0)` on the vision: it records nothing, as the skip did. Our setup and clean-up each sit in their own try, so an error in either still lets the commit run once, and an error from Foundry's own commit passes on after we clean up. The other wrappers (testVisibility, initializeEdge, the light source's five) already always chain; checked.
- **Tests:** mock 359 (+3: an image loading, Foundry's commit called once and nothing recorded; our setup throwing, called once, the vision as it was; Foundry's commit throwing, called once, its error passed on, cleaned up).
- **Penumbra's note** (`wall-mural/NEXT-STEPS-EDGES.md`, stair-stepped lattice under a 19° directional light at Quality 5): the same report as 0.17.1's; its suspected cause (one mask over the scene for a directional light) is what 0.17.1 fixed. Its other idea (four samples a texel, as the eye shadow's `supersample`) is held unless the edges still step.

## 0.17.1 (2026-11-24: a directional light's mural shadows, sharp on a big scene)

- **The user's report:** with a directional light on the 48-square test scene, the lattice's shadow came out chunky (blocky edges, the bars smeared).
- **Why:** a directional light had one mask over every mural in the scene (its footprints, clamped to the scene), held to Quality's `maxSide`. On 4800 px that was 8 world px a texel at Quality 3 and 4 at Quality 4, against 2 for a lamp's mask; the lattice (200 px wide) was 25 texels across.
- **Now:** a directional light's mask covers the view (`viewRect(0.15)`), snapped outward to steps of an eighth of the view's long side (a power of two: `viewBound` in mural-geometry.js), within the scene, so a small pan keeps the same rect and nothing is drawn again. Its own size cap, `viewSide` in QUALITY_LEVELS (1024 / 1536 / 2048 / 2560 / 3072 for Quality 1–5; one such mask a scene, so it can be larger than a lamp's). At zoom 1 on a 1080p screen that's 2 px a texel at Quality 3 and 4 (was 8 and 4). Zoomed out it gets coarser, but so do the screen's pixels.
  - **Panning:** `canvasPan` queues every directional light; it is drawn again only when its snapped rect changed (the key holds the rect), at Quality's motion pace with the trailing draw. Panned off every mural, its mask goes off; back, on again.
  - **Penumbra:** `shadowMaskFor` hands over the same mask, now the view's rect (the format and the hook are unchanged; outside the rect there is no mural shadow, as before outside the murals' footprints).
  - Lamps unchanged.
- **Tests:** geometry +5 (`viewBound` holds the view, a small pan keeps it, clamped to the scene, none off the scene; Quality 3 on the 48-square scene, 2 px a texel, was 8); mock 356 (+4: the directional mask within the view and not the scene, a small pan keeps it, off when panned away, back on). The geometry test's three comparisons with Penumbra's maths weren't run (no Penumbra checkout here); its other 207 pass.

## 0.17.0 (2026-11-20: the preview window)

- **The user's choices** (this chat, after mockups on a design canvas): layout B ("Placer"); one window that follows the wall sheet used last, with a pin; Snap on; the image shown faintly past the wall.
- **The window** (`scripts/preview-window.js`): a Foundry window (ApplicationV2, resizable; its place and size remembered per client, `penumbra-wall-murals.preview.position`). The sheet's pop-out button opens it; the plain-DOM pop-out is gone.
  - **Toolbar:** Reset, Play, Lit from behind / Image colours, Eye line, Outside, Snap; on the right, the wall it follows and a pin. The view is remembered per client (`penumbra-wall-murals.preview.view`; defaults lit, eye line, outside and snap on).
  - **Card:** the wall fitted to the window with a frame round it (not the sheet's 20 ft box). Under it a tip, a readout (Offset, Scale, Rotation) and the wall's size.
  - **Panel:** Image (with the door button on doors), Placement (Fit, Tile, Scale with its link, Offset, Rotation, Fill, Fill opacity), Colour (Opacity, Colour, Brightness, Saturation, Contrast; folded at first, its title line showing Opacity and Colour). Kit rows; a folding sub-head doesn't resize the window.
  - **Following:** it shows the wall sheet used last (rendered, clicked or focused); pinned, it stays. When its wall's sheet closes it moves to the sheet used before, else says no wall sheet is open and waits. Sheets whose section has left the page are skipped.
- **The sheet stays the one source of truth** (`scripts/card-control.js`): one controller per sheet, kept across the sheet's re-renders. The window's controls carry the sheet's field names; a change is set on the sheet's field with the same event (input or change), and the sheet's changes come back (the field being typed in is left alone; dimmed rows follow the sheet's). Live preview, the status line, revert-on-close and saving are unchanged. Scale's link and Play are the sheet's own buttons.
- **The handle:** drag moves Offset, scroll scales, Shift + scroll turns (as the sheet's card), plus keys on the focused card: arrows nudge Offset 0.5 scene units (Shift: a grid square), + / − scale 5 %, [ / ] turn 1° (Shift: onto the next 15°).
  - **Snap** (Alt: off for that move): the image's middle onto the wall's middle, and (not turned or tiled) its edges onto the wall's ends, top and bottom (the doorway's on a door), within 6 screen px, with dashed guides and a "Snapped: …" chip; scrolling lands Scale on ±1 as it passes; Shift + scroll turns 15° a notch (5° without Snap, 1° with Alt).
- **drawCard** (card-preview.js), new options, all off by default (the sheet's card is unchanged): `mode: "image"` (the picture graded, its alpha × Opacity over the checkerboard, Fill as its colour at its Opacity), `outside` (the image at about a third in the frame where it runs past the wall; not while tiling), `guides` and `snapText`. It returns the placed look and the doorway's shares, for snapping.
- **Cost:** drawn at most 640 px a side and CSS-scaled; 320 while dragging, scrolling, resizing or playing, the full card 150 ms after. Nothing while minimised. The sheet's card stops playing while the window shows its wall.
- **Fixed on the way:** on v14's sheets the window element stays through a re-render, so every re-render (a Slow Doors door field saving at once, for one) added another set of the section's listeners and hooks, and each edit was handled once per render. Each render's listeners now go (AbortController) when the next render or the close comes.
- **Texts:** `PreviewTitle` and the window's other strings; `PopOut` now says it opens the preview window.
- **Not in this round:** zoom and pan (Fit only); Glass, Motion and Sight in the window; the eye line on doors (the sheet's card doesn't draw it there either); patterns.
- **Tests:** mock 352 (the window on the pop-out; its fields named as the sheet's; Colour folded; its card lit and mirrored with the sheet; window → sheet and the live preview; Scale's link; Image colours; Outside on and off; snap to the middle, Alt free, drafts while dragging and the full card after; arrow, Shift and bracket keys; scroll onto Scale 1 and onto 15°; following, clicking back, pinned; a re-render keeping the controller and handling an edit once; the window left with no wall, its place remembered). `test/out/preview-outside.png` and `preview-snap.png` show the window's card. Render 92 and the geometry test not run against Penumbra (no Penumbra checkout in this workspace; no geometry changed this round).

## 0.16.2 (2026-11-19: Penumbra 0.50.1's note; light heights as Penumbra's)

- **Penumbra's note** (its chat, after `docs/PENUMBRA-SEPARATE.md`): it agrees Murals stays its own module. Its side of the mural mask in the soft-shadow overlay was built in 0.37.0 (`muralMaskFor`, `wakeOverlay`; not yet checked in Foundry). Every name Murals reads is unchanged in 0.50.1. It dropped its plan to read `edge.lightFilter` (coloured light through glass is the mural's mask). It proposes Volumetrics and Bounce reading the same mask, which needs nothing from Murals.
- **Heights as Penumbra's** (0.50.1 matched EWH's), so a mural's shadow and the walls' beside it fall from the same point onto the same floor:
  - a token's light sits at `Token#losHeight` while Wall Height runs (was its token height);
  - a light's floor (`lightFloor`): EWH's `floorAt({ level })` for the light's level, else the level's `elevation.base`, else `.bottom` (was `.bottom` only).
  - Unchanged: Murals' own Height of lights on the floor for a light not above its floor; the walls' own floors (`wallFloor`); the eye shadow's ground (EWH's `floorAt({ source })` since 0.15.13).
- **Glass in daylight (the user's look at 0.16.1, `wall-mural/NEXT-GLASS-CHECK.md`):** the mask is right (red, frosted and rippled headless). A directional light's shadow in daylight shows only through Penumbra's overlay, which darkens by the mean and draws black: grey. The sharp grey stripes were likely the eye shadow (it ignores tint and Frost). Checks for the user listed there. Offered: a spec for a per-channel overlay; Frost on the card; Glass settings in `diagnose()`.
- **Docs:** `docs/PENUMBRA-SEPARATE.md` (the overlay built, heights, the confirmed names, the overlay's colour, Volumetrics / Bounce).
- **Tests:** mock 320 (a token's light at losHeight with Wall Height, not without; the floor from EWH's floorAt for the light's level, its rule without an answer, base, then bottom).

## 0.16.1 (2026-11-19: Slow Doors 1.47.27–1.47.29 hand bars and glass to Murals)

- **Slow Doors' note** (answers in `docs/SLOW-DOORS-IMAGE-BARS.md`):
  - 1.47.27: while `coversDoorSight` is true for a token, it takes all of that door's pieces out of that token's sight sweep (leaves, classic bars, panes, the shut door's own edge), and a door with `drawsDoorSight` true is solid in its flat view while not covered.
  - 1.47.28: no picture bars: no Bars Image, `doorPieces` without `barsImage`; it no longer calls `castsDoorLight`.
  - 1.47.29: no glass look of its own; Glass is now See-through; `leavesGlassViewToMurals` for every door.
- **The door's bars picture is the mural's own Image:** any picture, not only `@door` / `@bars` (`barsDoor`). `@bars` still reads `barsImage` from an older Slow Doors; with none, the status line says to pick a picture. Murals doesn't read Slow Doors' flags.
- **The 3D bars switch** shows on every door while Slow Doors runs (no Bars Image needed). Ticking it fills an empty Image with `@door` (or the default picture when the door has no image). The `@bars` button shows only while Slow Doors still has a Bars Image for the door.
- **`coversDoorSight` only when every piece is drawn:** false while any of Slow Doors' pieces for the door has no `u` slice (one murals can't draw), so Slow Doors never drops a piece the eye shadow doesn't darken (`piecesMapped`). Empty slices (a leaf slid into the wall) are fine. `diagnose().eyeShadow.doors` says so.
- **Glass:** nothing to change: murals' view through glass already drew on Slow Doors' doors under its handshake.
- **Shared conventions revision 4** (`shared/edge-conventions.md`), from Slow Doors' note for Penumbra's chat: no module writes `edge.lightFilter`; Frost and See-through as terms; `doorPieces` without `barsImage`; what Slow Doors still reads from Murals; `handlesLightFilters` not needed by Slow Doors.
- **Texts:** the Sight hints on doors, the image hint, 3D bars, `@bars` and its status line.
- **Tests:** mock 314 (any picture covers; a piece without `u` not covered; the 3D bars switch without a Bars Image, filling `@door`, hidden without Slow Doors; the `@bars` button hidden). The mock's page now answers 404 for a missing file.

## 0.16.0 (2026-11-18: the user: Murals stays its own module)

- **The decision** (the user: "Murals has become such its own entity, especially now with sight blocking etc., that I think it should remain a separate module"): no longer a prototype to fold into Penumbra.
  - It works without Penumbra (its own light masks on Foundry's lights). Penumbra adds spotlights, directional lights, soft edges and darkness through a handshake.
  - Half of it is sight (the eye shadow, fog, tokens, door icons, image bars), Penumbra's job is light.
  - It meets Penumbra, Slow Doors and EWH through handshakes read live, as the family's modules do.
- **Changed:** the module's description (no "Prototype"; it says what it does with and without Penumbra and Slow Doors); these notes and the handoff.
- **For Penumbra's chat:** `docs/PENUMBRA-SEPARATE.md`: what stays as it is (`shadowMaskFor`, `maskChanged`, Murals following Penumbra's Quality and soft shadows' bulb and darkness), and what no longer happens (folding in; the card into Penumbra's gobos, now at most shared code).
- **Shared conventions:** revision 3 of `shared/edge-conventions.md` lists Murals' handshakes (`coversDoorSight`, `castsDoorLight`, `drawsDoorSight`, `tintsLight`, `glassOf`, `shadowMaskFor`) and hooks (`doorSightChanged`, `doorLightChanged`, `glassChanged`, `maskChanged`), and what Murals reads from the others.
- **Toward 1.0:** the floor on upper levels with EWH, and several owned tokens (per vision source).
- No code change. Tests as 0.15.20.

## 0.15.20 (2026-11-18: the user: glass on a door shows other doors through the fog)

- **The user:** ticking Glass on an image-barred door, Slow Doors' or the mural's, made other doors' icons show in the dark beyond it.
- **The likely cause:** glass lets Foundry's flat sight through the door, and Foundry shows a door's icon wherever its flat sight reaches (`testVisibility` on the door's points). What the door's picture hides is only in our eye shadow, which hid tokens (0.14.1) but not door icons.
- **The fix:** the `testVisibility` wrapper also hides a door's icon (an object with a `wall`) that Foundry would show, when the murals block every line from the eyes to that point, at the door's foot, middle and top (`hidesDoor`). Murals on the door's own wall don't count. `diagnose().eyeShadow.doorsHidden` counts them.
- **Also:** the "no Bars Image" status line no longer mentions Slow Doors' Bars from Image tick (gone in its next build).
- **Tests:** mock 312 (an icon behind the disc hidden; beside it and on the viewer's side seen; a tall door's top clearing it seen; the mural's own wall not hiding its icon).

## 0.15.19 (2026-11-18: the user: "perfect in that scene"; a mural wall too fat in another; Slow Doors' glass notes)

- **The user, another test scene:** a mural wall joined to plain walls "bulging out" past them, on both sides, and the strip under a hole "fatter than it should be".
  - **The cause:** the eye shadow's own fade (`EYE_SOFT`, 0.1 squares since 0.14.2): onto the viewer's side of the wall's line, and past its free ends. It hid the seam between our crisp edge and Foundry's blurred ones. Since 0.15.18 ours gets Foundry's own blur, so it only made the wall fatter by its width.
  - **The fix:** `EYE_SOFT` 0: the eye shadow starts on the wall's line and stops at its ends, and Foundry's blur softens it as it does the walls beside it.
- **Slow Doors (after 0.15.9), four points** (answers in `docs/SLOW-DOORS-IMAGE-BARS.md`):
  1. **Frost blurring the glass's edges:** the view's regions are now cut on a holder round the sprite, at full resolution, after the sprite's own filters (the regions' mask and tint, Frost's blur, Ripple). PIXI runs a filter stack at its lowest resolution, so the edge could come out at a big blur's half resolution, and Ripple bent it. Blurred inside, the edge crisp, as Slow Doors 1.47.24's glass.
  2. **Chunky oval edges with Glass on `@bars`:** the view copies the screen, so that edge is the eye shadow's; 0.15.15–0.15.18 should have smoothed it. Asked for a screenshot if not.
  3. **`api.drawsDoorSight(wallId)`:** true while a door's mural is on with Sight from the image, whatever its Glass: Slow Doors hands that door's glass to murals.
  4. **3D bars:** on a door with a Bars Image in Slow Doors (`doorPieces(doc).barsImage`), a switch at the top of the Image group: on turns the mural on with Image `@bars` and Sight from the image (Light None); off turns the mural off. Ticked while all three hold; hidden without a Bars Image.
- **Tests:** glass view 23 (Frost's and Ripple's edge as crisp as hard glass's; the holder), mock 308 (nothing in front of the wall's line; `drawsDoorSight`; the 3D bars switch on, off, shown, hidden).

## 0.15.18 (2026-11-18: the user: "great"; a visible step where the eye shadow runs on from Foundry's edge)

- **The user:** at any zoom, a small step along a long shadow edge, where the mural's eye shadow joins Foundry's own sight edge (the lintel's wedge, from Slow Doors' flat edge crossing the eyes' height).
- **The cause:** Foundry softens its vision shapes with its own vision blur (`canvas.blur`, `AlphaBlurFilter`) before they reach its vision mask. Our sprite, added to that mask afterwards, wasn't blurred. So ours was crisp beside a soft edge, its dark reaching a blur's width further: the step (and 0.15.17's "eroded" look, the other way round).
- **The fix:** the eye shadow's sprite gets Foundry's own blur, `canvas.createBlurFilter(canvas.blur.strength)` (Foundry keeps it at its strength as the zoom changes), when Foundry's blur is on.
  - It blurs what's hidden (1 − seen), so the filter's transparent padding hides nothing. A last pass then takes it out of the mask (blend `ZERO, ONE_MINUS_SRC_COLOR` / `ONE_MINUS_SRC_ALPHA`: mask × (1 − hidden)), as the multiply did.
  - Without Foundry's blur (off, or no `createBlurFilter`), it's multiplied in as before.
  - The fog's copy is unchanged.
- **Tests:** mock 298 (Foundry's filter on the sprite; behind the disc hidden, beside it seen, outside the rect untouched; a ramp across the edge; without the blur, as before).

## 0.15.17 (2026-11-18: the user: Opacity 1 "looks great"; the edge a tiny bit blurry and eroded)

- **The user:** 0.15.16's darker leaf was their Fill Opacity at 0.9; at 1.0 it looks great, and token hiding still works at 0.9. Left: the eye shadow's edge is a little blurrier and eaten in, beside the lintel above (Foundry's own flat sight there).
- **The cause:** the on-screen mask's texel was in world px, doubling with the area drawn: 2 world px at zoom 1.1 on a 2576 px screen, over 2 screen px. Its smoothed edge read a touch soft, and its in-between greys show as seen, so the dark shape looked slightly eroded.
- **The fix:** on screen the texel is about one screen px whatever the zoom (`EYE_SCREEN`, `screenMask`):
  - in quarter-octave steps (2^(k/4) world px), so a zoom changes it a little at a time;
  - at most 4096 a side, or the GPU's `MAX_TEXTURE_SIZE`; the margin round the view is 15 % (was 30 %), snapped to 256 world px (was 512);
  - four samples a texel (0.15.15) only when the limit makes a texel coarser than a screen px. At one screen px they aren't needed, and a redraw is cheaper than 0.15.15's (about 2.2× the texels, a quarter of the samples each).
  - The fog's copy keeps 0.15.15's layout (over the whole vision, four samples).
  - `maskLayout` takes a `step` (default 2: the lights' masks unchanged).
- **Tests:** mock 294 (zoom 1.12: 2^−¼ world px texels, the disc still hides; zoom 0.5: 2 world px).

## 0.15.16 (2026-11-18: the user: "the ropyness is gone"; a lintel and a leaf too light and soft)

- **The user** (a door in a 19 ft wall, Fill black at Opacity 0.9, the token raised 10 ft):
  - The lintel above the doorway and the plain walls looked right: dark and crisp.
  - The wall below the doorway and the door's leaf (round its disc) were too light and blurry.
- **The cause:** the eye shadow hid in proportion (0.15.0), so Fill Opacity 0.9 let 10 % of sight by: a light, soft grey.
  - The lintel above the doorway crosses the eyes' height, so Slow Doors' lintel edge also blocks there in Foundry's flat sight: fully dark. The wall below the doorway is under the eyes, so only the eye shadow hides it.
- **The fix:** sight below Limited (SIGHT.limited, 0.15) is none in the eye shadow, ramped over ±0.05 (`EYE_CUT_W`), as the token test and fog of war already had it. Above that it still hides in proportion (half Opacity, half hidden).
  - So a wall or leaf at Fill Opacity 0.9 hides fully, as a wall does.
  - This also settles the question asked in 0.15.14: Fill Opacity stays the rule for the wall round a doorway, and 0.9 now reads as solid for sight.
- **Tests:** mock 291 (the lintel at Fill Opacity 0.9 hides fully).

## 0.15.15 (2026-11-18: the user: the eye shadow's edges "ropy" past a zoom level)

- **The user** (on 0.15.13): an opening barred door's eye shadow had rope-like, stair-stepped edges, and zooming out a little past one point made the mural "suddenly" ropy.
- **The cause:** the eye mask's texel steps in powers of two with what it covers (the view and 30 % round it, at most 2048 texels a side).
  - On a 2576 px wide screen, zoomed out past about 0.9, that was 4 world px a texel.
  - Each texel took one sample, seen or not: a staircase along every slanted edge, which the texture's smoothing turns to rope.
- **The fix:**
  - Four samples a texel, on a rotated grid, averaged (mural-render.js `supersample`, eye shadow and its fog copy only): edges get in-between greys at any texel size.
  - At most 3072 texels a side (was 2048): that screen keeps 2 px texels down to about 0.6 zoom. Worst case 3072 × ~1700, about 20 MB, twice with the fog copy.
  - The lights' masks are unchanged.
- **Cost:** a redraw does four times the shader work (the user's 0.25 ms → about 1 ms), only when the eye shadow redraws.
- **Includes 0.15.14** (below), which was never released on its own.
- **Tests:** render 100 (four samples: in-between greys at the edges, the inside unchanged).

## 0.15.14 (2026-11-18: the user: "much much better"; the lintel open against shut; released in 0.15.15)

- **The user:** with EWH 0.5.2 the barred door is much better.
  - The lintel's shadow (the wall above the doorway) looked different by the door's state: darker with crisp edges while the door was open, lighter with softer edges while shut.
  - With Door 4.5 to 10 ft in a 19 ft wall, the blur and the shade didn't match.
- **The cause:** `coversDoorSight` was true only while the door's leaf was in the eye shadow.
  - Shut, EWH stepped aside and murals drew the lintel, at the mural's Fill Opacity (0.9: lighter) and softened like the rest of the eye shadow.
  - Open, the leaf gone, murals still drew the lintel but answered false, so EWH stacked its own strip from Slow Doors' lintel edge on top: fully solid, crisp.
- **The fix:** `coversDoorSight` (and `doorSightChanged`) count every part of the door in the eye shadow: the leaves, and the wall round the doorway. Open, it stays true while the lintel is drawn, and the lintel is murals' alone, open or shut.
  - Slow Doors has no image bars to drop then; EWH skips its lintel strips.
- **Left to the user:** the wall round a doorway takes the mural's Fill and its Opacity (0.9.0's rule), so at Fill Opacity 0.9 the lintel lets 10 % of sight by.
- **Tests:** mock 290 (open, no leaf, the lintel drawn: still covered; `castsDoorLight` false).

## 0.15.13 (2026-11-18: lined up with Enhanced Wall Height 0.5.2)

- **EWH 0.5.2 (the user's module)** answered `docs/ENHANCED-WALL-HEIGHT.md`.
  - It now skips Slow Doors' pieces and lintels while `coversDoorSight(wallId, visionSource)` is true. The wall id comes from `slowDoorsPieceBounds.wallId`, else the `slow-doors-<wallId>-` prefix.
  - It added `api.floorAt({ source })`.
- **The eye:** with Wall Height active, the viewer's `Token#losHeight` (elevation + Wall Height's token height), as EWH's and Slow Doors' eye is. Otherwise, as before: elevation + 0.9 × height.
- **The viewer's ground:** EWH's `floorAt({ source: visionSource })` when EWH runs. Else EWH's rule copied: the base elevation (`elevation.base`, else `.bottom`) of the level the viewer's sight sweep is on (`vision.los.level`), else the viewed level's, else 0. It's never above the token's feet.
- **Each mural's floor (0.15.12)** stays its wall's own: the lowest level it's on, now read as EWH reads a level (`base`, else `bottom`). That's what the user expected (a wall standing on the ground hides the ground from every level it's on). Noted for EWH: its strips on such a level use the sweep's level.
- **Tests:** mock 289:
  - the sweep's level's base without EWH;
  - EWH's `floorAt` with the vision source;
  - the eye at `losHeight` with Wall Height.

## 0.15.12 (2026-11-18: the user's levels note: a mural wall on three levels vanished from Level 2)

- **The case:** a wall (no Door Type, Wall Bottom −∞, Wall Top 15.5 ft, Sight from the image, a circle in a diamond) on Levels 1, 2 and 3 (floors 0, 20, 35 ft). The token climbed to 15 ft and the mural looked right. At 20 ft it went to Level 2, and the whole mural vanished: no shadow, no eye shadow, and the card said "14.1 × 0 ft" and "No light casts it yet".
- **Cause 1, the wall's height:** a wall with no bottom stood on the viewed level's floor. On Level 2 that's 20 ft, above its 15.5 ft top, so it had no height left (`muralFrom` returned nothing).
  - Now it stands on the floor of the lowest level the wall is on (`wallFloor`), or the scene's lowest floor when it lists no levels. That's the same whichever level is viewed. With no levels it's as before.
  - It applies to `wallHeights` (the shadows, sight, the eye shadow) and the card.
- **Cause 2, the eye shadow's floor:** it was the viewed level's floor (20 ft), so a wall standing from the ground hid nothing seen from Level 2.
  - Each mural in the eye shadow now has its own floor: its wall's (`wallFloor`), always below the eyes. The painter takes a rig per item (`it.rig`).
  - The fog's mask and the token test follow.
  - Lights keep their own level's floor, as Penumbra's soft shadows have it.
- **Tests:** mock 286:
  - a wall with no bottom stands on its lowest level's floor whichever level is viewed (Levels 2 and 3 only: Level 2's; none listed: the scene's lowest);
  - viewed from Level 2, the mural's floor is its wall's, and it still hides.

## 0.15.11 (2026-11-18: the probe of the Slide door, a token raised 10 ft)

- **The probe's answer:** for the whole open / close:
  - Slow Doors' doorway (0 to 8 ft) was always there, so 0.15.10's guess was wrong; its fallback stays, harmless.
  - The lintel (8 to 11 ft, solid) was drawn throughout, and the leaf followed `u` = [open, 1] one placement behind.
  - The drawing was current, our sprite was in Foundry's vision mask at every render, and there were no errors.
- **Headless,** the same door (Scale 1.05, Fill black at Opacity 0.9, eyes at 14.5 ft) is right shut and mid-slide: the lintel's trapezoid reaches both door edges, and the leaf's half disc slides with it.
- **The cause: fog adding up.** The lintel at Fill Opacity 0.9 lets 10 % of sight by, and the fog's mask carried that share.
  - Each commit lands as src + dst × (1 − src). While a door moves, Foundry commits about 30 times a second, so within a few frames the lintel's shadow was fully explored.
  - On the user's plain grey map, explored looks much like seen. So the lintel seemed to vanish mid-open, parts of it didn't reach the edges (explored earlier), and it flashed while the door moved.
- **The fix:** what fog records is seen or not, by the same cut as a token's (SIGHT's Limited, 0.15, smoothstepped ±0.03), not the eye shadow's share. The on-screen eye shadow is unchanged: it still dims in proportion.
- **Tests:** mock 282 (12 commits through 10 % sight leave the floor unexplored; beside it, explored).

## 0.15.10 (2026-11-18: the user: a raised token at a door with a mural)

- **The user:** the raised-token fix (0.15.6) works on regular walls, with a small note on levels to come back to.
  - At a Slow Doors door (Wall Top 11, Door Top 8, Door Bottom 0, `@bars` with a disc, Scale 1.05, Fill black at Opacity 0.9), with the token raised 10 ft:
    - **at rest:** the lintels (the wall round the doorway) blend into the disc's oval and don't reach the door's edges;
    - **swinging:** the lintels go missing, and the eye shadow flickers and shreds;
    - **mid-open:** flashing in a triangle beyond the door.
- **Headless, the same door is right at rest and mid-swing:** the lintel (8 to 11 ft, 90 % dark) casts a trapezoid out to the door's edges, and the disc's oval follows the leaf. So the difference lies in what Slow Doors or Foundry hand over live.
  - The likely cause of the missing, flashing lintel: Slow Doors' moving answer without its doorway. With none, the whole wall counts as the door and the solid stretches drop out.
- **Change:** a door's last doorway from Slow Doors is kept, and used when a moving answer (live, or state "moving") leaves it out (`stats.doorwayKept`).
- **The probe** (`api.probeDoor`) now also shows:
  - Slow Doors' doorway and each piece's bottom / top;
  - each drawn piece's bottom and top in ft, marked "solid" for the wall round the doorway;
  - the eyes (x, y, height, floor).
- **Tests:** mock 281 (the lintel in the eye shadow at rest, hiding the floor beyond; swinging with no doorway in the answer, it stays).

## 0.15.9 (2026-11-18: Slow Doors' probe on a Slide door with murals 0.15.8)

- **What Slow Doors saw:** `coversDoorSight` true throughout, and `doorPieces` live with one piece. Its a end is fixed at the wall end the leaf slides into, its b end slides toward a, and `u` is [open, 1]. Our diagnose followed the leaf's length.
  - Yet when opening, the oval vanished at the click and a see-through square slid with the leaf.
  - When closing, the oval showed at the shut position at once.
- **Checked here:** the `u` mapping is right. A Slide leaf as Slow Doors hands it, half open, moves the disc's shadow to the wall end as it should (now a test).
  - So the drawing is right when it's drawn. The fault must be when Foundry renders its vision mask compared with when our eye shadow is brought up to date. If Foundry renders the mask during its own vision refresh, after the door's edges change and before our update, it uses a stale eye shadow. If it has also rebuilt the mask's children, it has none.
  - That can't be seen headless.
- **Changes:**
  - **Redrawn on `slowDoors.edgesChanged`** there and then, after murals.js marks the murals dirty, before Slow Doors' sight sweep and Foundry's vision redraw (Slow Doors' option 1). `stats.edgeRedraws` counts it.
  - **Foundry's vision mask is hooked:** whenever Foundry renders it, our sprite is put in first, last and showing (`stats.reattached`). Nothing is painted there; the painter's nested renders stay outside Foundry's render.
  - **`api.probeDoor(wallId, { seconds })`:** a row per change, frame by frame, just before the render. Each row has what `doorPieces` says, the leaves drawn (a, b, u), whether the drawing is current, `coversDoorSight`, whether our sprite is in the vision mask, and how often Foundry rendered the mask (and with our sprite).
- **Tests:** mock 279:
  - the leaf redrawn on `edgesChanged`;
  - the shadow sliding with `u` = [open, 1];
  - the vision mask rendered with our sprite after its children are rebuilt;
  - the probe's rows.

## 0.15.8 (2026-11-17: Slow Doors 1.47.24's probe of a moving barred door)

- **The probe** (a Slide door, `@bars`, Sight from the image, token selected, sampled every 50 ms):
  - **Closing:** `coversDoorSight` true throughout, yet a leaf-sized see-through square moved with the leaf. The oval came back only once the door was shut.
  - **Opening:** `coversDoorSight` flickered (false at 0.01, true at 0.62, false at 0.82…).
  - Slow Doors' flat bars rightly stepped aside whenever we said true, so that was a leak: a player saw through the solid parts while the door moved.
- **Causes:**
  - **The eye shadow dropped out of the frame:** it was brought up to date only in the ticker (LOW + 1). A moving door changes edges after that, and Foundry's vision rebuild can take our sprite out of its vision mask, so the frame rendered without it.
  - **The answer was read from a stored list:** `coversDoorSight` read a covered list filled by the last `update()`. A sweep could fall between updates.
- **Fixes:**
  - **Again before every screen render:** `update()` also runs on the renderer's `prerender` (screen renders only, never re-entered, `stats.prerender`). The frame's eye shadow is drawn for the door's pieces as they stand after that frame's edge changes, and our sprite is put back in the vision mask if Foundry took it out. When nothing changed, its key keeps it.
  - **`coversDoorSight` worked out when asked:** the eye shadow running, the viewer's token, and the door's leaf (not the solid wall round it) among this frame's murals with its image loaded. If an `update()` failed (`state.failed`), the answer is false until one succeeds.
  - **`doorSightChanged`** fires from the same answer.
  - **The leaf's place:** the oval follows the leaf at Slow Doors' `edgesChanged` pace (about 30 a second at Medium), since that's when murals reads `doorPieces` again.
- **`diagnose().eyeShadow.doors`:** an array of `{ wall, image, picture, covered, viewer, why }` (the wall id under `wall`), now for every door wall with a mural, loaded or not. `why` names the first reason it isn't covered, or says "covered".
- **Tests:** mock 275:
  - covered while a leaf's pieces change, before our next update;
  - the frame drawn for the leaf where it is now;
  - our sprite back in the vision mask before the render;
  - no flicker while it opens;
  - the diagnose shape.

## 0.15.7 (2026-11-17: Slow Doors 1.47.23: "the door's bars")

- **Slow Doors 1.47.23** reported that image bars work on Swing, Swivel and Slide, and our eye shadow shows on doors, but its flat bars still showed (a square through them, beside our oval).
  - It asked again for `coversDoorSight`, `castsDoorLight` and `doorSightChanged`, which have been here since 0.15.5.
  - The likely gap: 0.15.5 only took over a door whose mural image is `@door`, while Slow Doors' flat bars read its Bars Image.
- **`@bars`:** a mural on a door can use Slow Doors' Bars Image for it (doorPieces' new `barsImage`: a front view across the whole doorway, see-through parts as gaps). The sheet has a bars button beside the door button. The status line says so when Slow Doors has no Bars Image for the door.
  - `imageSrc` resolves it live (`doorImageOf` in wall-sheet.js), so the shadows, sight and card read the same picture as Slow Doors' flat bars.
  - A double door's halves are slices of that one front view (`u` [0, 0.5] and [0.5, 1]), so nothing is mirrored.
- **Which doors the eye shadow covers:** with Slow Doors and Sight from the image, the image `@door`, `@bars`, or a path that is the door's Bars Image itself.
- **`diagnose().eyeShadow.doors`:** each door with a mural, its image, whether it's covered, for which viewer, and why not. The reasons: Sight isn't From the image, no Slow Doors, the wrong image, the eye shadow not running, or not in this frame's eye shadow.
- **Ascend, Descend and Garage** (bars moving with the door, 1.47.23): nothing to change. Their pieces' moving bottom / top were already used and clipped to the doorway.
- **Tests:** mock 270 (`@bars` and the Bars Image's own path covered; the diagnose report; `@bars` with no Bars Image, none).

## 0.15.6 (2026-11-17: the user: fog works; a raised token's window)

- **The user:** fog of war now follows the eye shadow (0.15.4), and tokens are hidden and revealed in it.
- **A raised token saw only the window's top corner.** A wall 0 to 12 ft, with a diamond window about 0.6 to 6 ft up. Raised 5 ft, the token should see the whole window, smaller in perspective. Instead it saw only the window's top triangle.
  - The cause: the eye shadow put the floor at the token's own elevation (5 ft), so most of the window lay below that floor.
  - The floor is now the viewed level's floor (`canvas.level`'s bottom, else 0), never above the token's feet. The eyes are raised as before (elevation + 0.9 × height).
  - The eye shadow, the token test and the fog's mask all use it.
- **Still on the old rule:** a token's light keeps its floor at the token's elevation, as Penumbra's Soft Shadows has it. A light carried by a raised token is Penumbra's to change.
- **A limit:** on raised ground (Heightmaps), the floor is still the level's, not the ground's.
- **Tests:** mock 266 (a raised token's floor is the level's; the viewed level's floor).

## 0.15.5 (2026-11-16: image bars, murals' side, for Slow Doors 1.47.20)

- **The eye shadow on Slow Doors' doors:** a door whose mural has Sight from the image and Image `@door` (the door's own picture, as Slow Doors' flat bars read it), with Slow Doors running (`doorPieces`).
  - Its pieces (each with its own bottom / top, the wall round the doorway too) go into the eye shadow, the token test and the fog's mask, like any mural with Sight from the image.
  - Paced by `slowDoors.edgesChanged`, through `currentMurals()`.
  - Doors still get no flat sight pieces of ours: their edges stay Slow Doors'.
  - Without Slow Doors, or with another image, there's no eye shadow on the door.
- **`api.coversDoorSight(wallId, viewer)`:** true only while the eye shadow drew that door this frame (setting on, a viewer, a vision mask, its image loaded, its pieces in the plan), and only for the token whose eyes it's drawn from. The viewer can be that Token, its vision source (`.object`) or its document. Another vision source on this client gets false, so it keeps Slow Doors' flat bars. It's a Set lookup.
- **`penumbraWallMurals.doorSightChanged`(wallDoc):** fires when a door comes into or goes out of the eye shadow, or when the eyes move to another token. Slow Doors then refreshes perception. `diagnose().eyeShadow.doorSightChanged` counts it.
- **`api.castsDoorLight(wallId)`:** true only while the door's mural is on, its image is loaded, and its pieces are being cast (in `currentMurals()`, the solid wall round the doorway not counted).
- **`penumbraWallMurals.doorLightChanged`(wallDoc):** fires with `glassChanged` (its image loaded, the sheet's preview), for Slow Doors to place the door's pieces again.
- **The sheet:** Sight is no longer locked on doors. On a door it's dimmed, with a note, unless Slow Doors runs and the image is `@door`; then a note says what it does (`SightDoor` / `SightDoorOff`).
- **Tests:** mock 264:
  - the leaf in the eye shadow;
  - `coversDoorSight` for the viewer (token, vision source or document), but not for another token or none;
  - Slow Doors told;
  - `castsDoorLight`;
  - no flat pieces of ours;
  - setting off, false and told;
  - another token's eyes;
  - only with `@door`;
  - mural off;
  - without Slow Doors.

## 0.15.4 (2026-11-16: the user's look at the fog fix)

- **What the user saw:** `fogApplied` = `fogCommits` (471), so the mask goes into every commit. But after a fog reset, parts the image hid showed dim (explored), a slice was black, and black lines fanned out through the dim area as the token moved.
- **The causes:**
  - **A frame behind:** Foundry commits fog when vision changes, before our ticker (LOW + 1) has moved the eye shadow. So each commit paired the new vision with the last position's mask. That recorded slivers the eyes couldn't see, and missed slivers they could (the fanning lines where the token stopped).
  - **Right after a fog reset or redraw:** no mask yet, so the first commits were unmasked.
  - **The on-screen mask covers only the view and 30 % round it**, while fog takes the whole vision.
- **The fix:** the commit draws its own mask (`fogMask`, its own texture), for the eyes as they are at that moment, over the vision's bounds (`canvas.visibility.vision.getLocalBounds()`, within the scene; coarser texels when that's big, at most 2048 a side). It's redrawn only when its key changes.
  - If a mural that should hide part of the vision still has its image loading, that commit is held (`fogHeld`); Foundry commits again as vision changes.
  - `plan({ bound })` takes the area to cover, and reports `pending` images.
  - `diagnose().eyeShadow` adds `fogDraws` and `fogHeld`.
- **Tests:** mock 252: the commit's mask is for the eyes now while the ticker's copy lags; it covers the vision's bounds.

## 0.15.3 (2026-11-16: the timing run; fog of war)

- **The eye-shadow timing, run by the user** at Jarminator's settings (3841 × 2055, 50 fps cap, Radeon 780M). The full table is in `docs/SLOW-DOORS-IMAGE-BARS.md`.
  - **A redraw costs about 0.25 ms, GPU included** (1.2 ms at worst).
  - **testVisibility:** under two calls a frame, about 0.1 ms of ours a frame (0.027 ms per token).
  - **Forced every frame,** fps fell from 45.5 to 39.8 (about 3 ms a frame). That's more than our own share, likely Foundry re-rendering its vision mask once we mark it dirty.
  - **Paced** (Slow Doors' pace), it matched the unforced run.
  - Verdict: fine; Slow Doors can build image bars.
  - An oddity: the paced phase redrew about 13 a second, not 30.
- **Fog of war didn't follow the eye shadow** (the user, in Foundry). The floor a mural hid was marked explored.
  - The cause: the eye shadow darkened only the vision mask, not what Foundry commits to fog. While the eye shadow runs, a mural wall has no flat sight pieces in Foundry's vision.
  - The fix: `FogManager#commit` is wrapped (`CONFIG.Canvas.fogManager`'s, else `foundry.canvas.perception.FogManager`'s). For the commit only:
    - Foundry's vision container (`canvas.visibility.vision`) gets the eye mask as its last child, a mesh scaling colour and alpha by the mask (blend `ZERO, SRC_ALPHA`).
    - It also gets an AlphaFilter of its own, so the mask darkens only the vision being committed.
    - The vision lands on the exploration as src + dst × (1 − src alpha), so fog only gains what the eyes saw. What was explored before stays.
  - `diagnose().eyeShadow`: `fogCommits` and `fogApplied` (commits that drew the mask).
  - **To check in Foundry:** that `fogApplied` rises with `fogCommits` (it assumes v14 commits by rendering that vision container). Then that the floor behind a mural's solid part stays black after walking away.
- **Tests:** mock 250. A stand-in commit renders the vision into an exploration texture:
  - the hidden floor stays unexplored;
  - beside it, explored;
  - explored before, kept;
  - the mask and filter taken out afterwards;
  - no eye shadow, Foundry's own commit.

## 0.15.2 (2026-11-15: panel kit 1.6)

- **Panel kit 1.6:** sub-groups, an on/off box in the legend, % rows, scroll kept through re-renders, and compact Game Settings rows. `kit/` replaced whole (kit.js, README.md, INSTALL.md), never edited here. Changes in the module, from INSTALL.md's Wall Murals checklist:
  - **Sub-heads:** Image, Colour, Glass and Motion are now `kit.ui.sub` with the same keys, so remembered open / closed state carries over. Glass's (?) is the `hint` option, and its `pwm-glass` / `pwm-glass-off` classes come through `cls`. Placement is `{ grid: false }`, holding the card and its two columns as they were. Removed: the module's `sub()` builder, its collapsing loop, and the `.pwm-sub` / `.pwm-sub-head` / collapsed rules.
  - **The legend's on/off box:** `kit.ui.legend(…, { toggle })`, with the effective value as before. The kit dims the body while it's off (`.pwm-off`). The box is now `.pwm-legend-toggle` (was `.pwm-enable`); what it does to the Light restriction is unchanged. Removed: the legend's flex rules, `.pwm-enable` and the module's own off-dimming (it dimmed twice).
  - **% rows** (Strength, Frost, Ripple): `kit.ui.range(…, "%", { scale: 100 })`. The named field holds 0–1 itself. Removed: the proxy boxes, `wirePercent` and `.pwm-pct`.
  - **Scroll:** `kit.keepScroll(app, root)` at the end of `addWallSection`, one keeper per window, shared with Slow Doors.
  - **Game Settings:** `kit.settings.compact` in a `renderSettingsConfig` hook. Each setting is one line, with its description behind a (?) and a short description after the title (`…Short` in lang: Mural height, Eye shadows, Height of lights on the floor, Quality).
  - Not taken, both optional in the checklist:
    - `handOver` on the Glass rows: murals' Glass box decides the takeover, so there's nothing to hand over;
    - `kit.fieldValue` in `readValues`.
- **Tests:** mock 245:
  - the % rows on the kit (one named field each; a 0–100 slider in steps of 5; Strength's 35 placeholder; 50 % saves 0.5);
  - the legend's box after the title;
  - the kit's sub-heads with the same keys;
  - Game Settings compacted for our rows only, with the short description.

## 0.15.1 (2026-11-14: Slow Doors 1.47.17 asks for the eye shadow on its doors, "image bars"; timing first)

- **The timing probe:** `api.timeEyeShadow({ seconds, every, bench, onPhase })` and the macro `test/scenes/eye-timing-macro.js`.
  - Four phases with the canvas running: asNow, everyFrame (a redraw forced each frame, as a moving door would ask), paced (every 33 ms, as `slowDoors.edgesChanged` at Medium), and gpu (each frame with `gl.finish()` round the paint, so paintMs counts the GPU).
  - In each phase: fps, frame / update / plan / paint ms, and how often Foundry calls testVisibility per frame, with what it costs (Foundry's and ours).
  - Then a bench of testVisibility and hidesToken per token on screen.
  - Off unless a probe runs: the timing is a `timing.on` flag in `update()` and the testVisibility wrapper.
- **Headless figures (swiftshader, not a GPU):** a paint of a 2000 × 1212 mask took about 0.4 ms; hidesToken about 0.08 ms per token against one mural. Mock 242 (the probe's phases, its redraw counts and its bench).
- **Found while looking:**
  - A walking viewer already redraws the eye shadow every frame (the eyes move), so a moving door adds nothing then.
  - A door's pieces would reach the eye shadow through `currentMurals()`, which `slowDoors.edgesChanged` already marks dirty, so the pacing Slow Doors asks for comes for free.
- **Fog of war (to check in Foundry):** as far as v14's API shows, fog exploration is committed from Foundry's vision container, not from the vision mask the eye shadow multiplies.
  - If so, the floor a mural's image hides is still marked explored (shown as dim map once the viewer leaves), and that already applies on walls.
  - The check and the fix are in `docs/SLOW-DOORS-IMAGE-BARS.md`.
- **Our side for Slow Doors:** `docs/SLOW-DOORS-IMAGE-BARS.md`.
  - The probe, and what murals would build once the timing is in: `coversDoorSight`, the eye shadow on door pieces from `@door`, and a `doorSightChanged` hook.
  - Answers to their questions:
    - light: Slow Doors' flat runs only where murals isn't casting the door, through a proposed `castsDoorLight`;
    - fog: see above.

## 0.15.0 (the user's notes, 2026-11-14: the light flicker, glass, the eye shadow; "go ahead with changes")

- **A moving light flickered** (only with Penumbra's soft shadows on, the user found). Murals and Penumbra drew at the same ticker priority (LOW + 1) just before Foundry renders. When Penumbra went first, its overlay composed the last frame's mural mask (`shadowMaskFor`); while a light moved, that was always one step behind. Our masks are now drawn at LOW + 2, before Penumbra composes. No Penumbra change needed.
- **The eye shadow**, as the user asked: it "should sit on top of the glass and not be affected by frost or ripples".
  - No Ripple either (no Frost since 0.14.4).
  - New eye texel (`wallTexel(…, { eye: true })`, shader `uGrey`). Its edge is the image's outline: its alpha from `EYE_EDGE` 0.35 to 0.65, smoothstepped, crisp.
  - Its colours and Opacity darken the inside in proportion: how much sight gets by is the brightest channel of the light through the paint.
  - 0.14.1 thresholded the light let through instead (SIGHT's Limited → open):
    - dark glass sitting near the cut-off came out ragged (the user's "crown" with Glass on);
    - Opacity hid all or nothing, and nothing from 0.6 (the user).
  - Half Opacity is now half hidden. Colour counts only with Glass on (unchanged).
  - The token test reads the same texel and still needs Limited (0.15) to see a token.
- **The view through glass, rebuilt** (`mural-glass-view.js`):
  - **A region filter**, not a stencil mask. Per screen pixel: its world point, how far inside each region (a convex quad), softened over about Foundry's vision blur (2.5 × `canvas.blur.strength` screen px). Then the copy × that region's tint × that share. The user: "super hard lines" at the glass's edge against the neighbouring walls, with soft shadows on.
  - **Frost is a masked blur:** the blur runs over the masked, tinted copy, then a second pass divides by the blurred mask and puts the soft edge back. Near an edge it averages only what's seen through the glass: the bright floor on this side bled in (the user's "untinted zone"), and no tinted halo spills past the pane.
  - **Slots:** one per Frost and Ripple (up to `MAX_REGIONS` 8 regions each, tints per region in the filter), kept and reused. Before, a new Strength (a new tint) made a new sprite and mask, and the glass came out shredded for that first frame (the user). Slots no longer pile up per value seen.
  - **Ripple's filter never linked** (no test drew it). Its fragment shader and the region filter's now say `precision highp float`, as the filter vertex shader has `inputSize`. Test added.
- **The cap at the wall's line** (held from 0.14.3). A light's fade now reaches only a quarter of the soft width in front of the line (`LIGHT_FRONT`), enough against the staircase. The eye shadow's still reaches all of it onto the viewer's side (`softFront`).
- **Asked of the user, after this round:** the dark lines along the bottoms of neighbouring walls, and the gap between the mural's shadow and its neighbours'.
- **Tests:**
  - **Geometry 205:** the eye texel (Opacity linear, the crisp outline, glass colours and tint); the light's narrow front fade; the eye's full one.
  - **Render 98.**
  - **Glass view 21:** soft edge; a new tint reuses the slot; Frost doesn't bleed in the floor on this side or spill a halo past the pane; Ripple draws.
  - **Mock 238:** masks at LOW + 2; the eye shadow against the CPU's eye texel; dark glass hiding in proportion; Frost not wearing it.

## 0.14.4 (the user, 2026-11-14: glass and eye shadows)

The user: 0.14.3 "is great" (a touch too much overlap at the wall's line is held for their next notes; see the handoff). Then, with Glass on:
- **Any Frost (5 %) made the circle vanish, more eroded and shrank it.** The eye shadow used the light's sums, Frost included. Frost spreads light, so it spread (blurred) the image's sight shadow too and wore it away (reproduced headless: gone at Frost 0.3). Frost scatters what's seen beyond the glass, not the image on it. So the eye shadow, and the token test, now read the mural with no Frost (`forSight`).
- **A "hole" in the glass (floor seen but not tinted), and a crunchy notch.** The view through glass (`mural-glass-view.js`) still tinted only the floor seen through the eye-level spans (`paneSpans` of the flat sight runs). With the 3D eye shadow, floor is seen through other parts of the glass too, and stayed untinted, with notches at the spans' straight edges. While the eye shadow runs (`eyeCovers`), the view is now tinted over the whole pane, and Foundry's fog (the eye shadow) hides what the image hides.
- **Tests:** mock 237 (the eye shadow behind glass at Frost 0.05, 0.3 and 0.75 unchanged; the view through glass over the whole pane while the eye shadow runs). Geometry 199, render 98, glass view 16.

## 0.14.3 (the user's look at 0.14.2: "smoother and nicer", some overlap now, "still a bit of a soft gap")

- **The gap along the wall's line.** 0.14.2 centred both fades on the line. Just past it, the eye shadow only half-hid the floor, which the light there only half shadowed: a lit, half-seen strip.
  - `edgeFade` is now one-sided: full on the line and behind it, fading to nothing the soft width onto the light's side (the mirror-point reading from 0.14.2 stays).
  - The eye shadow's fade lands on the viewer's side, over the light's full shadow there. The light's lands on the far side, under the eye's full darkness. Neither leaves a seen, lit strip.
  - The staircase stays gone (GPU checked at a 4 px grid).
- **A notch at the wall's end** (the user's red arrow). The eye shadow stopped dead there, beside the next wall's blurred sight edge. Its free ends now fade out past themselves as the light's do (the mural's own `softA` / `softB`), as far as `EYE_SOFT` (now 0.1 squares).
- **Tests:** geometry 199 (full on the line both sides; a quarter lit 3 px out on the light's side; lit past the width). Render 98, glass view 16, mock 233.

## 0.14.2 (the user's look at 0.14.1, 2026-11-14: "looks and acts much better"; token blocking works at first glance)

- **A jagged line at the wall** (between the light's soft shadow and the dark beyond). The light's shadow started on the wall's line: plain white in front of it, half strength behind it. That step fell on the mask's 2–4 px grid, a staircase when zoomed in.
  - The fade now crosses the line (`edgeFade`): half on it, full half the soft width behind, nothing as far in front. A point within that strip on the light's side reads the mirror point behind the wall (its ray doesn't cross the wall), so the ramp follows the shadow's own start. CPU and GPU alike.
  - The footprint takes in the strip on either side.
  - At a 4 px grid zoomed 4×, the staircase becomes a smooth ramp (checked on the GPU).
- **The seam with Sight from the image** (the user: with Sight as the wall, Foundry's vision blur overlaps the mural a lot; "enough to hide the threshold seam would be great"). The eye shadow gets the same cross-line fade, narrow (`EYE_SOFT` 0.12 squares), applied after its threshold. It reaches a little onto the viewer's side and hides the seam with the light's shadow. Nowhere else soft.
- **Tests:** geometry 199 (half on both sides of the line, a quarter 3 px out on the light's side, lit past half the width, the footprint). Render 98, glass view 16, mock 233.

## 0.14.1 (the user's look at 0.14.0, 2026-11-14: "it works!")

- **A seen strip along the wall** (the user's green arrow). Both masks faded in behind the wall's line (0.13.3's soft edge): the light's on one side, the eye shadow's on the other.
  - The eye shadow has no soft edges of its own now (Foundry's vision blur softens it, as every sight edge).
  - The light's shadow starts at half strength on the wall's line and is full half the soft width behind it (it started from nothing).
- **A ropy edge** (red). The eye mask was a blurred stretch of a small image, on the whole scene's coarse grid.
  - It's now seen or not by SIGHT's thresholds (smoothstep from Limited to open on the brightest channel): a crisp contour of the bilinear image, then Foundry's own vision blur.
  - It's drawn only over the view (30 % round it, snapped to 512 px so small pans keep it) at 1 px texels, 2048 a side at most. Not Quality's.
- **A second, flat blocker** (yellow, then the teal rectangle as the disc rose). The eye-level pieces of 0.12.0 blocked a flat wedge on top of the eye shadow, which was wrong in 3D (the eyes see under a disc above them).
  - While the eye shadow runs (`active()`: the setting on, a viewer, Foundry's vision mask), it is the wall's only sight. The wall's own edge still lets sight by, but no pieces stand (`mural-sight.js` asks `eyeCovers`; `stats.eyeCovered`).
  - When it can't run, the pieces are back at once (`onActiveChange` → `applyAll`). So it's never more seen than Foundry's flat sight.
- **Tokens** (the user: "lets try adding the token blocking too"). `CanvasVisibility#testVisibility` is wrapped: a token Foundry shows is hidden if the murals block every line from the eyes to it.
  - The lines go to its feet, middle and eyes, at its middle and a third of its width either side, across the view.
  - Each line's sight is the product over murals of the brightest channel, from the card's fixed copy (as sight runs). Blocked below Limited.
  - It can only hide, never show. Not the viewer itself. `stats.tokensHidden`.
- **To check in Foundry:** the strip at the wall gone; a crisp edge with Foundry's blur; no rectangle; a token walking behind the disc; that v14 has `CanvasVisibility#testVisibility` (a warning in the console says if not).
- **Tests:**
  - **Geometry 196:** the light's shadow at half on the wall's line.
  - **Mock 233:**
    - the mask by SIGHT's thresholds;
    - running, no flat pieces on its wall; unable to run, the pieces back; running again, gone;
    - tokens: behind the disc hidden; beside it, a tall one whose head clears it, and one on the viewer's side seen; the viewer itself and non-tokens as Foundry says; setting off, as Foundry says.

## 0.14.0 (the user, 2026-11-14: the eye shadow)

- **The ask** (with a sketch): a dark disc on a glass wall should hide an ellipse of floor behind it, not a flat wedge. Foundry's sight is flat, so it can't do that by itself. The user chose: "Just the eye shadow first" (no hiding of tokens yet).
- **The eye shadow** (`scripts/mural-eye-shadow.js`): the mural's shadow cast from the viewer's eyes, the same sums as a light's with the lamp at the eyes (`pointRig`, `MuralPainter`).
  - **Whose eyes:** the controlled token, else a player's first token with vision (`mural-sight.js` `viewer()`, new), from its vision source's position (it follows the token as it animates), at its eye level. The floor is the token's elevation.
  - **Which murals:** regular walls with Sight from the image (not doors yet). What sight gets past a texel is its brightest channel, the image's colours counting only with Glass on (as `sightProfile` reads it). Painted in grey (`paint(…, { grey: true })`, shader `uGrey`).
  - **Where:** a sprite of that grey mask, the last child of Foundry's vision mask (`canvas.masks.vision`), multiplying it (the multiply blend, now exported). The floor hidden behind the mural shows as Foundry's fog does. It only darkens, so it can't reveal anything; with it off or failing, vision is Foundry's own.
  - **Fixed, not Quality's** (shared rule 1): a 512 px image copy, a 2 px finest mask texel (1024 a side at most), full steps.
  - **Redrawn** only when its key changes: the eye's position, the murals' signatures, the layout. A walking token redraws each frame it moves.
  - **The shape:** a disc wholly below the eyes hides a closed oval; one that crosses eye height hides floor out to the edge of sight (the line of sight at eye height is blocked).
  - **Not yet:** tokens standing in the shadow still show (Foundry decides token visibility from its flat polygon). Doors.
  - **Setting:** Eye shadows (client, on). `diagnose().eyeShadow`: on, draws, kept, attached, noMask, error.
- **To check in Foundry:** that v14 has `canvas.masks.vision` and draws the sprite into it (`diagnose().eyeShadow.noMask` counts frames without one). Also: the look of the hidden floor (fog), the cost while a token walks, and the edges against Foundry's soft vision edges.
- **Tests:** mock 224: the floor behind the disc hidden, nearer the wall and beside it seen; matches the CPU; kept when nothing changes, redrawn when the viewer moves; dark glass dims by its brightest channel; off with the setting, with no viewer, with Sight as the wall, and with no vision mask (no error). Geometry 196, render 98, glass view 16 unchanged.

## 0.13.3 (the user's notes, 2026-11-13)

- **Sight from the image did nothing in Foundry** (the user: with the wall's Sight Normal the mural went black even From the image; with Sight None, murals' sight changed nothing; Foundry's own behaviour either way).
  - The cause: v14 doesn't store a wall's edge under the wall's id, so every lookup missed and nothing was changed. Slow Doors found the same in 1.0.2. The key is now taken from the edge itself (`doc.edge` / `doc.object.edge`), then the wall's id, then a search by the edge's wall.
  - Every copy of the edge is changed: each Level's collection, the wall's own reference, and the collections are re-set after the change.
  - The pieces go into every collection holding the wall, with their crossings recorded against the walls near them (Foundry only learns crossings when walls are drawn).
  - Vision refresh: `initializeVision` and `refreshVision`.
  - Note: an opaque image (the stained glass included) still blocks sight unless **Glass** is ticked, since its colours count as see-through only then (0.13.1: a painting isn't a window). The Sight hint now says so.
- **Default image** (the user): ticking Mural with an empty Image slot puts in `assets/stained-glass.webp` (512 × 512; made by `tools/make-stained-glass.py`): a border of squares, irregular jewel panes, a medallion of eight petals. "No image yet" only shows if the slot is cleared later. Glass turning the mural on leaves it empty (a plain pane).
- **Soft edges** (the user: the edge along the wall was "hard and crunchy", and a thin strip of light showed between the mural's sides and the other walls' soft shadows). `EDGE_SOFT` = 0.08 squares on the floor:
  - A plain wall's free ends, its top and its bottom fade out past the hard edge, outward, so the mural stays full up to its edge and covers a neighbour's soft edge.
  - An end shared with another mural wall stays hard, or the two would overlap into a dark seam. Door pieces keep their edges (their seams add up).
  - Right behind the wall, the light fades in over the same width, instead of a hard step at the wall line.
  - With a bulb, the wider of the two softenings wins. The footprint grows to hold the soft edges. The same at every Quality.
- **Defaults** (the user): Mural height 20 (was 10), Height of lights on the floor 10 (was 5).
- **Tests:**
  - **Geometry 196:** soft ends, a shared end, the wall line, the top's far edge, the footprint.
  - **Render 98:** GPU against CPU with soft edges, for a lamp, a shared end, a thick wall under a directional light, and a bulb.
  - **Mock 212:** v14 edge keys (the edge's own id, a Level's collection, the wall's own reference, put back); the default image filled in, an existing one kept, none for a plain pane; the new defaults.

## 0.13.2 (the user, 2026-11-11: a deprecation warning)

- **v14 deprecation warning fixed:** "The refreshEdges flag is now obsolete" came from murals' sight refresh (`mural-sight.js`, `queueRefresh`). In v14, edges refresh themselves; the refresh now asks only for `initializeVision`.
- **Tests:** mock 206 (no obsolete perception flags). Geometry 186, render 90, glass view 16 unchanged.

## 0.13.1 (the user's notes on 0.13.0, 2026-11-08, with Slow Doors 1.47.3's source)

- **Glass view fixed** (the user: "the canvas gets weirdly scaled and offset"; a token and a door showed up in the wrong place). 0.13.0 drew the view inside the canvas groups (after `canvas.environment`) and blurred with a render of its own mid-frame. Inside Foundry's filtered groups the copy came out scaled and moved.
  - Now it's exactly Slow Doors' glass overlay (1.41+): on the stage after everything (before the TransitionContainer), a grab node blits the finished picture, then ordinary screen-sized sprites of it are tinted (`sprite.tint`), blurred (`BlurFilter`, half resolution past 8 px), bent (Ripple's filter: screen px → world px) and masked to the floor beyond the panes, all in one pass with no nested render.
  - Unlike Slow Doors, the copy of the screen is flipped (the screen's rows run bottom up, a render texture's top down); a render-texture target is copied as is.
  - The copy's sprite is placed during render, after PIXI has worked out the frame's transforms, so it updates its own transform at once. Otherwise it lagged a frame on every pan or zoom.
  - **Slow Doors' doors:** 1.47.3 still draws the view through a door whose mural takes over its glass (tinted from `glassOf`, its own Frost). Murals leave the view on Slow Doors' doors to it until it says `api.leavesGlassViewToMurals === true` (asked in `docs/SLOW-DOORS-GLASS.md`), so nothing is tinted twice. Regular walls and core doors are always murals'.
- **Glass laid out as Slow Doors' Glass** (from 1.47.3's wall-config.js and lang): the sub-head with a (?) hint, then a Glass tick-box row (no longer in the head), Tint (default #7fc8ff), Strength (0–100 %, step 5, default 35) and Frost (0–100 %, step 5), then murals' own Ripple %. The % boxes are nameless proxies; the 0–1 flag sits in a hidden field (`pctRange`, `wirePercent`). Slow Doors' Preset isn't in its sheet, so it isn't here; Bars and Glass is barred doors only.
- **Where the section sits** (the user): at the bottom of the wall's own sections, under Wall Height, below Slow Doors, whatever the Door Type (Slow Doors' section is still there, hidden, at None).
  - `placeSection` puts it after whichever comes last of: core's restrictions, the height section (Slow Doors' `sd-height` or Wall Height's), Door Configuration, Door Animation, Slow Doors' section.
  - A MutationObserver keeps it there when Foundry or Slow Doors move sections.
- **Ghost after deleting a wall** (until the view was refreshed). Foundry may still list the dying placeable while `deleteWall` runs, so the redraw kept it. Deleted wall ids now count as gone at once, and everything is looked at again 60 ms later.
- **"No light casts it" on a new wall** (in a spotlight's beam, until the box was toggled). The status line looked once, 300 ms after an edit, and a new image was often still loading. It now looks again whenever a light's mask is redrawn (`penumbraWallMurals.maskChanged`).
- **Default Colour 1** (the user: it had them confused why it was "not working"). An image's colours tint the light as soon as it's picked; 0.6's model (blend 2) keeps 0.
  - **Sight:** with Colour 1 by default, an opaque image would have counted as glass. Sight now reads the image's colours only with the Glass box on; otherwise only what's there (Opacity × alpha, and Fill) decides. A painting at Colour 1 tints light but isn't a window.
  - The test scene's booths, the look previews and the stone wall keep Colour 0 unless they set it (trees, fences, lattices and stone cast plain shadows).
- **Also fixed:** an edit's live preview, due on the next frame, could land after the sheet had closed and stick to the wall. The close now drops it.
- **Tests:**
  - **Geometry 186:** Colour's defaults; a painting at Colour 1 without Glass blocks sight; Glass on, the colours count.
  - **Render 90.**
  - **Glass view 16:** the overlay on the stage after everything; the copy lines up in the first frame after a zoom; screen and render-texture targets the right way up.
  - **Mock 205:**
    - placement: Door Type None still below Slow Doors' hidden section; a door the same; it follows Slow Doors' moves; without Slow Doors, Door Animation, then Wall Height, then the restrictions;
    - a deleted wall gone at once and after the second look;
    - the status catching up when a mask is drawn later;
    - Glass rows in Slow Doors' order, the % boxes (0–100, step 5, Strength 35, Tint #7fc8ff, not saved themselves), Ripple 50 % saves 0.5;
    - Slow Doors' doors left to it until its handshake;
    - an edit's preview not outliving the sheet.
  - Three test races fixed: the sight refresh frame, the cost guard's baseline, and the bulb test's drawing budget.
- **To check in Foundry:**
  - the view through glass on a regular wall (booth 5), panning and zooming;
  - the section's place with Slow Doors and Wall Height, door and not;
  - deleting a mural wall;
  - a new wall in a spotlight.

## 0.13.0 (the user, 2026-11-06: Mural glass)

- **The user's decision:** "Murals glass should only take over when Mural glass is enabled. They should have identical settings and UI layout. So, copy the tint and blur from Slow Doors, then add the other ideas" (Volumetrics and Bounce skipped for now). Some of the new ideas may go back to Slow Doors' glass later.
- **Glass**, a new sub-head after Colour, with its own on box in its head (flag `glassOn`). Ticking it also turns the mural on. Off, its rows dim. Its rows:
  - **Tint** (colour, default #ffffff) and **Strength** (0–1, default 0.5): the light × mix(1, Tint, Strength) over the whole pane, image and Fill (`paneTint`), but not the solid wall round a doorway. Applied inside the texel, so Thickness deepens it at a slant (T^(path ÷ thickness), Beer–Lambert): pale glass seen edge on goes deep.
  - **Frost** (moved here from Colour; now acts only with Glass on). It does three things:
    - the light spreads (0.12.0's FROST_TAN);
    - the view through the glass blurs, `FROST_VIEW` 0.32 squares at 1 (Slow Doors' 0.32 at 100%);
    - from `FROST_LIMITS` (0.6), with Sight from the image, sight through the glass is Limited (shapes, no detail).
  - **Ripple** (0–1): old crown glass.
    - The light through it bends (`RIPPLE_AMP` 0.02 of the image) and shimmers (dims by up to `RIPPLE_SHIMMER` 0.25), slowly (`RIPPLE_SPEED` 0.12 cycles a second). It plays on the motion ticker, like Spin.
    - The view through it bends.
    - The card plays it.
  - **A plain pane:** Glass on with no image means the whole wall is glass (`PLAIN_PANE`, a clear 2 × 2 image). It still counts as a mural (`muralFlags`), and the status line doesn't say "no image".
- **The takeover:** `api.tintsLight(wallDoc)` is now just "the mural is on and Glass is ticked", whatever the image's colours. `glassOf` adds `glass, tint, tintStrength, frost, ripple` (and the pane's tint in `mean` / `color`).
  - Spec for Slow Doors' chat: `docs/SLOW-DOORS-GLASS.md`. On such a door Slow Doors drops its light tint, `lightFilter`, view Frost and view tint, keeps sight, and dims its Glass sub-head with a note. The spec also asks for its exact glass rows, so ours can match.
- **The view through glass** (`scripts/mural-glass-view.js`, Slow Doors' FrostGrab pattern, edge-conventions §6.5):
  - A node right after `canvas.environment` (the scene lit, the fog still over it) copies what's drawn so far with a WebGL2 blit. It blurs a smaller copy per Frost (in steps of 0.05; a big blur on a copy up to 8× smaller), then draws it back, tinted and bent by Ripple, over the floor beyond each pane as the viewer sees it (`throughRegion`).
  - **Panes:** every mural with Glass on, except the solid wall round a doorway. A wall with Sight from the image counts only where it's see-through at eye level (`paneSpans`). A door's leaves count where they stand.
  - **The viewer:** the controlled token (else, for a player, their first with vision). With none, plain glass. Eyes over or under the pane see past it.
  - It copies only what's on screen, so it reveals nothing (shared rule 1). The blur is in world terms (rule 2). Nothing is drawn with no glass in view.
  - `diagnose().glassView`: frames, regions, blurs, last error.
- **Test scene:** booth 5 is now a blue, frosted, rippled pane in a solid wall, with Sight from the image.
- **Tests:**
  - **Geometry 184:** tint on and off, Fill tinted, the solid wall not; thick glass deeper at a slant; Ripple only with Glass on, moving with time, shimmer bounds, bending stripes; the plain pane; the view region, over or under the glass, on its line; spans from sight runs; Frost's view blur.
  - **Render 90:** tinted window in Fill, rippled glass with a bulb, thick tinted glass at a slant, GPU vs CPU.
  - **Glass view 15** (new, real PIXI): the node's place; inside, the scene × the tint the right way up; outside untouched; Frost blurs the bar beyond the glass and not on this side; smooth parts kept; panned and zoomed; to a render texture; no viewer, Glass off, eyes over the glass: nothing; no errors.
  - **Mock 189:** the takeover follows the box; glassOf's settings; one view region over the window's span, tinted; frosted, the window Limited; Glass off; a plain pane; no viewer; the sheet's Glass head box, its rows, ticking it turns the mural on and Light to None, no "no image", Ripple plays the card.
- **To check in Foundry:**
  - where the node lands in v14's canvas groups (after `canvas.environment`): the scene beyond the glass should look lit and fogged as usual, and the walls layer and token borders should stay sharp;
  - the cost of the copy and blur at 4K;
  - the view on doors (Slow Doors' glass leaves);
  - Ripple's pace.

## 0.12.0 (the user's notes on 0.11.0)

- **The on / off box sits after the word "Mural"** in the legend.
- **No strip of light at a doorway's seam.** The case: Wall Top 20, Door Top 10, a light with a small bulb showed a thin bright line between the doorway and the wall above it, wider with a bigger bulb. The cause was the sums, not the fade. Each piece averaged its light over the bulb on its own, and the mask multiplied those averages. With half the bulb's rays stopped by the doorway and the other half by the wall above, ½ × ½ = ¼ of the light came through.
  - Pieces on one wall line can't both stop the same ray (it crosses that line once). So they now add up what they stop, as Penumbra's Soft Shadows adds walls: a **line group**'s light is 1 − Σ(1 − T) and its Fill share Σ solid. The group then multiplies into the mask as one mural (`lineGroups`, `groupTransmission`; on the GPU a scratch texture with an additive blend, then one resolve pass).
  - Groups are found from geometry: the same wall line and thickness (within ½ px). That covers the doorway and the wall above and below it, and a double door's two closed leaves (the same strip ran up its middle). A swung leaf stands off the line and multiplies as any other mural.
  - Tried first and dropped: a multiplicative fade on shared edges (T^cover). It can't help, because the averages are per piece.
- **Sight from the image** (Image ▸ Sight: As the wall / From the image; regular walls). A window in the mural is a window for vision.
  - Foundry's sight is flat, so the mural is read along one row: the viewer's eye level on the wall (`sightProfile`, `sightRuns`, `eyeRow`).
  - What each column lets through is the brightest channel of the light through it (tinted glass is still see-through), averaged ±0.15 squares up and down and 0.2 squares along. 0.4 and up: open. 0.15 and up: Limited (sight passes one, not two). Below: blocked.
  - Openings or posts narrower than a quarter square join their neighbours. A fine mesh reads as one screen, a lead line or a thin mullion doesn't cut a window, and a diamond's tip is shut.
  - Eyes over the wall's top or under its bottom see past it.
  - **Eye level:** the controlled token's (else, for a player, their first token with vision): its elevation + 0.9 × its height (Wall Height's token height, else size × grid distance). With none, the viewed level's floor + 0.9 squares.
  - **How** (`scripts/mural-sight.js`, this client only, nothing saved): the wall's own edge stops blocking sight, and short sight-only edges (light, sound and movement None) stand where the image blocks at eye level. They go into every edge set holding the wall's own edge (v14: each Level's). Rebuilt on `WallDocument#initializeEdge` (wrapped), `initializeEdges`, `canvasReady`, the wall's flags, the sheet's live preview, the image loading, and the eye moving (`controlToken`, a token's elevation or height). Then the edge sets' `refresh()` and `perception.update({ refreshEdges, initializeVision })`.
  - With this module off the wall blocks sight as it always did: nothing is revealed.
  - Read from the card's fixed small copy of the image, never Quality's (shared rule 1). Sway, Spin and Drift don't move it.
  - **The card** draws the eye line across the wall: green sees through, amber Limited, red blocks.
  - **API:** `sightOf(wall)` → `{ eye, v, bottom, top, runs }`; `eyeLevel()`. `diagnose()` reports the eye and counts.
  - **Not on doors yet** (their edges are Slow Doors'): the select is locked there.
  - **Test scene:** booth 4 (a window in a solid wall) blocks sight and uses From the image. Turn on Token Vision and put a token south of it.
- **Frost** (Colour ▸ Frost, 0–1): frosted glass. The light through the mural spreads as it leaves the wall, so what it casts blurs by FROST_TAN (0.5) × Frost × the distance it travels past the wall: crisp at the wall's foot, softer further out. That covers its colours, lead lines, edges and Fill's edge.
  - World terms (shared rule 2). It reads the same blurred copies as a bulb's softening: the wider of the two wins (`frostWidth`), so there's no extra cost per step and no Quality in it.
  - The footprint grows by half its widest spread.
  - `glassOf` gives it as `diffusion` (edge-conventions' lightFilter term).
- Tests: geometry 169 (seams: the strip multiplied and gone added up at bulbs 8 / 40 / 120, free edges still soft, Fill's share, glass leaves as one pane, groups found and not; sight: the diamond's width at two eye rows, its tip shut, over the top, a fine and a dense mesh, stained glass, mullions and a post, Fill round a window; Frost: crisp at 0, softer with distance, half as much, footprint). Render 84 (a doorway and the wall above added up, a closed double door, frosted windows hard and soft, thick and frosted, GPU vs CPU). Mock 174 (a shut leaf and the wall above share a group, a swinging one doesn't; sight: the wall's own edge, two pieces either side of the window, refresh, the API, eyes over the top, eyes under the window, As the wall again, mural off, doors, delete, the sheet's select and lock, the card's green eye line).

## 0.11.0 (the user's notes on 0.10.2)

- **One Mural section, built from the panel kit** (kit/kit.js rev 1.4, vendored unchanged, prefix `pwm`, collapse state in `penumbra-wall-murals.panel.collapsed`). Its legend collapses it. Inside are four collapsible sub-heads, as Slow Doors' panel has: Image, Colour, Placement, Motion. Rows, sliders and spacing are the kit's (slider + number box; blank = the default, shown as the placeholder). Placement keeps its two columns (card | controls).
- **Where:** on a door, straight after Slow Doors' section (looked for again once every module has added its own), else after core's Door Animation. Elsewhere, after core's restrictions. Not pinned before the footer any more.
- **On / off box in the legend** (flag `enabled`). Off: a plain wall, no mural cast (tintsLight / glassOf see it off too). Murals saved before 0.11.0 have no flag and count as on. Turning it on sets the wall's Light restriction to None (a mural casts its own shadow, so the wall must let light by). Turning it off puts Light back to what it was (Normal if it was saved on). Light stays the user's to change either way. Picking an image for a wall that had none ticks the box.
- **Why no shadow? A status line under the legend.** It shows the first thing in the way: off, no image, @door with no door image, the image failed to load, the wall still blocks light, Opacity 0, or no light reaches it. When nothing is in the way: "Casting for N light(s)". It's in the wall UI rather than a setting, because it's about this wall.
- **The card moves:** Sway, Spin and Drift play on it at about 15 frames a second, only while it's on screen. The film button pauses it.
- **Animated shadows redraw only lights on screen:** lights whose mural shadows are out of view keep their last mask until panned to (`stats.culled`).
- **The Penumbra hook (murals side):** `api.shadowMaskFor(source)` → `{ texture, rect (world px), format: "penumbra-mural-v1" }`, plus the hook `penumbraWallMurals.maskChanged(source)`. With these, Penumbra's soft-shadow overlay can count mural shadows the way it counts wall shadows. Penumbra's side is in docs/PENUMBRA-HOOK.md.
- **Slow Doors 1.45:** `doorway` (top ∞ = up to the wall's top) is used as it comes. tintsLight / glassOf take the WallDocument (or the placeable or the id). New hook: `penumbraWallMurals.glassChanged(wallDoc)` fires when a door's answer may change without an updateWall: its image finished loading, or the sheet's live preview (at most every 100 ms).
- Tests: mock 159 (one section, sub-heads, placement after Slow Doors / Door Animation / restrictions, on/off and Light, status lines, auto-on, shadowMaskFor and its hook, culling, the moving card and pause, glassChanged, tintsLight on a placeable).

## 0.10.2 (the user's notes on 0.10.1)

- **The card's box stays put:** it's the size a 20 ft wall of this length would be (`CARD_BOX_HEIGHT`), with the wall drawn in it to scale, standing on its foot. Changing Wall Top resizes the wall in the box, not the box. On a Slow Doors door the card stands to Door Top (doorPieces' `doorway`), not Wall Top.
- **Spacing as the panel kit** (rows 3 px apart, 22 px controls), keeping only the two-column fit. The styles are scoped to the fieldsets (0.10.1's were scoped to a wrapper that never reaches the sheet).
- **Fill:** the light takes Fill's colour by its Opacity, mix(1, colour, o). 0 is clear; 1 is exactly the colour, so pure red at 0.99 is red, not black, and black at 1 is a solid wall. Fill's colour defaults to black, so with no colour set it's a solid wall at 1 (doors' surround as before).
- **The mask is stored premultiplied** (colour × alpha). A Fill that lets more through than the solid share's alpha would otherwise overflow when read back. The light shader divides it back.
- **Scale and Offset take any value** (step "any"). The card's drag and scroll set values like 0.137 or 1.1025, which a 0.05 step refused when the sheet was saved: the "nearest valid values" error the user saw once.
- **Reset asks first** (Foundry's confirm dialog; else the browser's).
- **Mural Motion as sliders.** Sway's Period became **Speed**, swings per second (higher is faster; an older Period reads as 1 ÷ it).
- **Spin** (°/s), **Drift** (grid squares/s) and **Direction** (°), as Penumbra's gobos, in the mural's flags (`spin`, `drift`, `driftAngle`). Spin turns the image about its middle. Drift slides a tiled image along its own axes, wrapped to one copy, and is dimmed without Tile. Both animate on the sway ticker at Quality's motion pace (`animatedLook`).
- Later (the user): the mural card and Mural Placement in Penumbra's gobos, once this setup is final.
- Tests: geometry 138 (Fill, Speed, Spin, Drift), render 74 (premultiplied mask), mock 135 (the fixed box, Door Top, Motion fields, step any, spin animating).

## 0.10.1 (the user's notes on 0.10.0)

- **The card follows the wall's heights again.** 0.10.0 read Wall Height's fields from the sheet, and a field the compact layout keeps as a stand-in held the old value (the card stayed at 9 ft with the wall saved at 30 ft). Now a sheet field counts only once it has changed since the sheet opened; until then the saved heights win. Fields are found by name anywhere in the window (`wall-height` … `top` / `bottom`). A save redraws the card (updateWall). The rotation that seemed to pivot off-centre was most likely this mismatch: the canvas used the 30 ft wall, the card 9 ft.
- **Mural Placement, roomier:** its own two-column grid. Labels sit close to their boxes; rows have space between them; hints are (?) tooltips. The card is bigger, with a bar under it: pop-out, Reset (Fit, Tile, Scale, Offset, Rotation back), the size. "Rotation" without (°), Fill's opacity is "Opacity".
- **The card as a handle:** drag the image to move it (Offset), scroll to scale it (both ways, mirroring kept), Shift + scroll to turn it (5° a notch).
- **Scale's link:** X and Y kept the same size while it's on (on by default when they're equal).
- Tests: mock 127 (the saved height over an unchanged field, drag, scroll, Shift + scroll, Reset).

## 0.10.0 (the user's notes on 0.9.0)

- **Opacity 0–1: how much of the image is there.** 0 is no wall at all, whatever the Colour. Colour is what that part does with the light: 0 stops it, 1 passes it in the image's colour. Each texel: 1 − Opacity·a·(1 − Colour·rgb). Stained glass is Opacity 1, Colour 1; a plain shadow is Opacity 1, Colour 0; smoked glass is Colour 0.4.
- **Older murals cast as they did.** 0.6.0–0.9.x murals (`blend: 2`) convert exactly for opaque texels (Opacity 1 − (1 − o)(1 − g), Colour (1 − o)·g ÷ that), and pre-0.6.0 murals were already this model. The sheet shows the converted values and saves `blend: 3`.
- **Saturation and Contrast 0–2,** 1 as the image is, 2 doubled (no negatives). Older −1…1 values read +1. Brightness was already 0–2 with 1 as it is.
- **Shadow tint removed.**
- **Fill:** Opacity 0 is nothing there (whatever the colour), 1 is solid. Between, the light dims and takes the colour as the opacity rises: (1 − o)·mix(1, colour, o).
- **Rotation** (Placement, −180…180°, clockwise): the image turns about its middle in the wall's own units, so it keeps its shape on a wall that isn't square (`imageQ`; `look.aspect` from placeLook).
- **Mural Placement in two columns:** a bigger card on the left with the wall's outline dotted (a door: its doorway outlined, the wall round it as Fill), the controls on the right.
  - A warning when the wall has no top (the world's Mural height stands in) or the door's doorway has no top.
  - The card follows any field of the sheet at once (Wall Height's top and bottom before saving, the door type) and any save of the wall (Slow Doors' door fields save at once).
- **Turn to face each light is locked on doors,** following the door type.
- **`api.glassOf(wall)`** (the user picked "the mural drives Slow Doors' door glass"): `{ color, strength, transmission, mean }`, the light through the mural averaged over its image, with its look. For Slow Doors to tint its door glass by; read again on updateWall.
- `tintsLight` follows the new model: Colour > 0 with Opacity > 0, or a coloured Fill between clear and solid.
- Test scene: booth 3 smoked glass is Colour 0.4; booth 15 is a window turned 30° in a red Fill.
- Tests: geometry 130 (the model, conversions, grading, Fill, rotation), render 74 (rotation with grading and a tinted Fill, GPU vs CPU), mock 122 (the sheet's values and lock, the card following Wall Height, the warning, glassOf, tintsLight).

## 0.9.0 (from the user's look at 0.8.x)

- **No pop as a door settles, or when editing.** 0.8.0's cost guard drew cheaply while things changed and at full Quality once still, and that switch showed as a pop: at a door's settle and start, and on every mural a light shared with the one being edited. Now every draw is at full Quality. While a light's shadows keep changing, it's redrawn at most once per Quality's motion pace (motionMs 16–100 ms), with a trailing draw for the last change. Meanwhile the last mask stays fixed in the world (`stats.paced`).
- **Doors use Door Bottom / Top.** The image sits on the doorway: Slow Doors' Door Bottom / Top, `doorway: { bottom, top }` in doorPieces' answer (asked of Slow Doors; without it, the whole wall as before). It's the same band whether Slow Doors reports the door moving or at rest, so the image no longer changes scale as the door settles. A piece's own bottom / top (a rising leaf) still wins, clipped to the doorway.
- **The rest of a door's wall is solid.** The wall below and above the doorway is a solid stretch (`solid` murals), cast as Fill. Fill Opacity defaults to 1 on doors (the sheet shows it), so it's solid unless set otherwise.
- **Fill Opacity 1 is as dark as a wall that stops light**, not Penumbra's shadow darkness. The mask's alpha carries the share Fill stopped (1 − solid / 2, multiplied over murals). The light shader shows that share fully dark and the rest at Penumbra's darkness. The image's own shadow still follows Penumbra's darkness.
- **Repeat is "Tile"** in the sheet (the flag stays `repeat`).
- **Removed:** Copy / Paste (Penumbra will handle it) and the mural's own Height (heights come from the wall: Wall Height, else the world's Mural height). Height from image stays.
- Tests: geometry 124, render 74 (Fill's share in the alpha, GPU vs CPU; the light shader shows Fill's shadow fully dark at darkness 0.25), mock 112 (the doorway, the wall round it, the same band moving and at rest, the door's own Fill, pacing).

## 0.8.1 (levels: core's rule)

The user: level work belongs to Penumbra and core's own light level assignment. Murals add one link only. A mural casts for a light only if core puts its wall on that light's level, the same rule core uses for the walls a light sees (`onLevel`: `includedInLevel` first, else the wall's levels list; none listed = every level).
- The light's level is its own (`source.level`), else the level viewed. So a light on every level (a directional light) sees the viewed level's murals.
- Changing the viewed level redraws.
- No levels in the scene: every mural, as before.
- Not here (Penumbra's and core's): which floor a shadow lands on, light from one level onto another.
- To check in Foundry (v14's level code can't run here): a scene with two levels, a mural on each.
- Tests: mock 111 (core's test, levels lists, a light on one level, a light on every level following the view). The new mock tests flush until every light is drawn (the 4 ms budget had made two of them flaky).

## 0.8.0 (cost guard, height from image, shadow tint, turn to face, copy / paste)

The user picked these from the ideas list (2026-10-31).
- **Cost guard.** While a light's shadows keep changing (the light moving, a door swinging, a mural swaying, a sheet being edited), its mask is drawn cheaply: at most 4 bulb points and half the steps through thick murals. 250 ms after the last change it's drawn once more at full Quality. `stats.cheap` counts the cheap draws. Coarser while it moves; it never shows or hides anything else.
- **Height from image** (Mural, checkbox): the mural is as tall as the image is for the wall's length, so it isn't stretched (`heightFromImage`). It overrides Wall Height and Height. Not on doors. The card follows it.
- **Shadow tint** (Mural Colour, 0–1): of the light the alpha stops, this share comes through in the image's colour. A green hedge's shade is a little green. Each texel: pass × mix(1, rgb, Colour·a) + stop × Shadow tint × rgb. It counts for `tintsLight`.
- **Turn to face each light** (Mural, checkbox): each light sees the mural turned about its middle, square to it in plan (`faceLight`), reading left to right as the light sees it. A lone card never shows its thin edge. The wall itself doesn't move. Not on doors.
- **Copy / paste** (Mural: Copy and Paste buttons): the whole mural as the sheet shows it (unsaved changes too), with its sway, into this client's clipboard. Paste fills another wall's sheet (previewed at once; saved with the sheet). `api.copy(wall)` and `api.paste(walls)` (default: the controlled walls) do several walls at once from a macro. "@door" pastes onto doors only.
- Test scene: booths 14 (a tree card turning to face a lamp at its side, Height from image) and 15 (a hedge with Shadow tint 0.3).
- Tests: geometry 124, render 72 (shadow tint, a turned card with a bulb), mock 104 (face on and off, height from image, the cost guard cheap then full, copy / paste through the API and two sheets).

## 0.7.1 (a test scene)

A scene laid out like the tests, to look at in Foundry:
- `assets/test/*.webp`: the test images (tree, stained glass, fence, lattice, hedge), drawn as in test/render/page/look.js at twice the size (`node tools/make-test-assets.mjs`).
- `test/scenes/mural-test.json`: the layout (`node test/scenes/make-mural-test.mjs`). Twelve 12 × 12 square booths, each a lamp north of a mural, plus a row with the 64 ft broken stone wall and two lamps, and a hidden directional light (1.5°):
  1 tree card (swaying), 2 stained glass, 3 smoked glass, 4 window in a solid wall (Fit, Scale 0.5, Fill), 5 window in blue glass, 6 tiled glass, 7 fence, 8 hedge end on 3 ft thick, 9 railing 1 ft deep, 10 lattice gate (a double swinging door, @door), 11–12 lattice at Bulb 2 and 4.
- `test/scenes/mural-test-macro.js`: paste into a Script macro and run as GM. It builds the scene from the JSON: walls (visual only, Wall Height heights), lamps with Penumbra's Bulb size, a label per booth, and the directional light when Penumbra runs.
- `test/render/pictures.test.js`: draws the scene from above (test/out/mural-test.png) from the real files, and fails if a path is missing or a lamp casts nothing.

## 0.7.0 (soft edges from Penumbra's bulb)

The user: "match Penumbra soft shadows/blur amount". A mural's shadow now softens as Penumbra's Soft Shadows softens a wall's:
- **The same bulb.** `api.softShadows.config(source).size`, as Penumbra reads it (a radius in grid units; directional: an angular radius in degrees), capped at 0.95 × the light's radius and, per mural, just under the lamp's distance from it, as Penumbra caps it for a wall. Soft shadows off for the light, or no Penumbra: hard, as before.
- **The same model.** The bulb is a flat disc at the light's height. Each floor point averages the light let through over n points spread over it (a sunflower spiral; a directional light: n directions in its cone). So the penumbra widens with distance from the wall (sharp at its foot), and an image's own shapes, its glass colours and Fill all soften together.
- **Smooth, not n copies.** Each bulb point's ray sees every edge softened over the gap to its neighbours' rays. That covers the wall's ends, top and bottom, and the image's edge against Fill. It reads the image blurred by as much, from a pyramid of blurred copies (`blurPyramid`, one atlas per image, `texture.penumbraBlur`).
- **Checked against Penumbra.** Its `segmentOcclusion` for the same wall (a solid mural of the same height) and bulb: mean difference 0.003, worst 0.06 at 16 points. Also for a bulb bigger than the lamp's distance from the wall (capped as Penumbra caps it).
- **Cost.** n follows Quality (lightSamples 4 / 6 / 8 / 12 / 16). A thick mural takes fewer steps per point (stepsPerSample: 4 × maxSteps ÷ n, at least 3), since the blur covers the gaps. With no bulb nothing changes: one ray, the exact old sums.
- Tests: geometry 113 (Penumbra parity, contact hardening, a fine average, directional, footprints), render 68 (GPU vs CPU with a bulb: thin, glass, thick, directional, a window with Fill), mock 94 (the bulb from Penumbra's config, off, its edge going soft).

## 0.6.0 (Opacity and Colour apart; Fill; Fit; open doors still cast)

**Opacity and Colour on their own.** Before, Opacity scaled the alpha and Glass mixed in the colour of what Opacity left, so the two moved together. Now each texel lets through `(1 − Opacity × a) × mix(1, rgb, Colour × a)`:
- Opacity: how much light the alpha stops (grey).
- Colour (the `glass` flag, renamed in the sheet): how much the RGB tints what gets past.
- Opacity 1 Colour 0: a solid shadow. Opacity 0 Colour 1: stained glass. Opacity 0.6 Colour 1: smoked stained glass.
- The image's alpha still rules both: a clear texel neither stops nor tints.
- Older murals (no `blend` flag) read as Opacity o·(1 − g), Colour o·g: the same light at Glass 0 and 1, close in between. The sheet shows them that way and saves `blend: 2`.
- Both sliders sit together in Mural Colour.

**Fill** (Repeat off): Fill colour and Fill Opacity for the wall outside the image, like Slow Doors' glass (`edge.lightFilter`): light × colour × (1 − opacity). Opacity 1: a solid wall around a window. White at 0 (the default): nothing there. Greyed out with Repeat on.

**Fit** (Stretch / Fit / Cover): Fit keeps the image's shape inside the wall; Cover fills the wall, cutting two sides. `placeLook` turns it into Scale from the wall's shape and the image's.

**Scale about the middle.** Scale shrinks the image toward the wall's centre; Offset moves it from there. A 20 × 10 wall, Fit, Scale 0.5: a window in the middle. Murals with Scale 1 are unchanged. Others shift: Offset −(1 − |Scale|) / 2 puts them back.

**The card** shows the wall lit from behind: a light checkerboard seen through it, dark where it stops light, coloured where it tints. Opacity, Colour, Fill and Fit all show.

**Doors (Slow Doors 1.44.1's answer).** An open door doesn't vanish: its leaves stand swung.
- Slow Doors active: `doorPieces` for every door wall, open ones included (`{ state, open, live, pieces }`). A piece with an empty u (slid into the wall) is skipped. No pieces (destroyed): nothing.
- Without Slow Doors (or an older one returning null): `coreDoorLeaves`, Slow Doors' own leaf layout, given for this (equal to Slow Doors' in 180 combinations). Rest positions only: the shadow jumps on click, as core's walls do. An open Ascend / Descend is raised or sunk by the wall's height (× strength), then clipped.
- Still to check in Foundry: that the shadow sits under core's open leaf.

**API:** `tintsLight(wall)`: does the mural colour the light (an image, and Colour > 0, or a Fill that isn't clear with Repeat off)? For Slow Doors' glass takeover, in place of "glass > 0 and opacity > 0", which stained glass at Opacity 0 no longer passes.

Tests: geometry 99, render 58 (a window with Fill, Opacity and Colour apart, GPU vs CPU), mock 88 (core open leaves: swing, double swing, slide, ascend; Slow Doors' slid leaf; tintsLight; the sheet's new fields and older murals).

## 0.5.1 (door leaves clipped to the wall, for Slow Doors 1.43.0)

Slow Doors 1.43.0 gives Ascend and Descend pieces their own `bottom` / `top` (absolute, shifted by open × Door Height) and leaves the clipping to us: "Below the floor or above the wall top is yours to clip."

- A piece keeps its own height for the image, so the picture stays fixed to the leaf as it rises or sinks.
- It casts only within the wall's own height. `muralFrom` takes `clipBottom` / `clipTop` and stores `castBottom` / `castTop`. The shader gets `uCast`; `relevant`, `footprint` and `transmissionAt` use the cast range. v still maps over the leaf's full height.
- A leaf wholly in the lintel (or wholly below the floor) casts nothing and is dropped.
- Tests: geometry 74, render 56 (a risen leaf GPU vs CPU), mock 73 (an Ascend leaf past the wall top; one wholly in the lintel).

## 0.5.0 (murals on doors)

Agreed with Slow Doors 1.42.3 (`wall-mural/HANDOFF.md`, "Slow Doors agreement"). Built against the agreed shape before Slow Doors' build lands; to be confirmed with it.

- **Pieces:** a mural can be a piece carrying its slice of the image (`muralFrom({ …, u0, u1 })`; `pieceU`; shader `uURange`). A double door's two leaves carry [0, 0.5] and [0.5, 1]: one continuous image, each half turning with its leaf. Thick-wall steps count the slice's texels.
- **A mural on a door wall follows the door** (`doorPieces` in murals.js):
  - **Slow Doors holding it:** `game.modules.get("slow-doors").api.doorPieces(doc)` → `{ state, open, pieces: [{ segment, u, bottom?, top? }] }`.
    - Each piece casts its slice.
    - `u: null` (door types with no clean mapping yet) casts nothing, and `state: "open"` (`pieces: []`) casts nothing.
    - A piece's own `bottom` / `top` (absolute elevations) are used when given: a rising or sinking leaf. We've asked Slow Doors for these.
  - **Otherwise** (no Slow Doors, or it returns null): Foundry's door state. Open casts nothing; closed or locked casts along the wall. This also fixes 0.4's open doors still casting.
  - **Redraw** on `slowDoors.edgesChanged(doorDoc)` (paced by Slow Doors), only for lights near that door or already casting it (`nearDoor`). Directional lights reach every door. Never while the door rests.
- **@door:** `mural.image = "@door"` uses the door's own image (core's door animation texture, `doc.animation.texture`), so Slow Doors' samples (portcullis, lattice, shoji) cast as they are. A door button beside Image on door walls puts it in, and the card shows the door's image.
- **The glass rule** is on Slow Doors' side: a door wall whose mural has an image, Glass > 0 and Opacity > 0 drops Slow Doors' own tint and `edge.lightFilter`; Frost stays.
- **Entries:** a door's murals are `id: "<wall>#<piece>"` and `wall: "<wall>"`. A mask remembers which walls it holds (`st.walls`). Sway leans by a share of the whole door's width.
- **Tests:**
  - geometry 68: two leaves = the whole door; a swung leaf casts its slice; a half slice crosses half the texels
  - render 54: a thick door piece carrying the middle half, on the GPU
  - mock 70: @door; closed casts along the wall; open (core) casts nothing; Slow Doors' double door gives a slice per leaf; u null skipped; a leaf's own heights; the lamp's mask holds the door; nearDoor; Slow Doors open → nothing; null → core's state; the sheet's door button
  - The look sheet gains a lattice gate (@door) closed, swinging 40° and open.

## 0.4.0 (Quality; sway as a Penumbra-style motion; thickened image copies; a broken stone wall)

From the user: no heavy performance hit, so Quality settings now. Sway, written exactly as Penumbra would write it, to fold in later. A long solo wall to test, such as a broken stone wall. Parked by the user: levels (better in Penumbra), tiles, presets, and one image across several walls (one wall per image for now). Tinting lights and Volumetrics through murals is Penumbra's side.

- **Quality** (client setting, as Penumbra's):
  - Auto follows Foundry's Performance Mode (Low → 2 … Maximum → 5), or a fixed level 1–5.
  - **With Penumbra running, its own `general.quality` decides**, and this module's setting is hidden. The module follows `penumbraQuality` and `clientSettingChanged` (core.performanceMode, penumbra.general.quality).
  - `QUALITY_LEVELS` (murals.js) is written as a Penumbra `QUALITY_LEVELS` entry would be, to fold in as a `murals` key:

| Level | Mask texel ≥ (px) | Mask side ≤ | Thick steps ≤ | Image copy | Sway every |
|---|---|---|---|---|---|
| 1 | 4 | 512 | 6 | 256 | 100 ms |
| 2 | 3 | 768 | 8 | 256 | 66 ms |
| 3 | 2 | 1024 | 12 | 512 | 50 ms |
| 4 | 2 | 1536 | 16 | 512 | 33 ms |
| 5 | 1 | 2048 | 24 | 1024 | 16 ms |

  - While a new image size loads, the copy already loaded stands in, so there's no blink.
  - **A drawing budget** of 4 ms of mask drawing per frame; the rest wait for the next frame, from their latest state (`stats.deferred`).
  - Visual only (shared rule 1).
- **Thickened image copies** (`dilate`, `LEVELS` 5, `levelFor`): with few steps, a ray grazing a long thick wall jumped over stones. The stone wall at 6 steps showed comb streaks; 24 steps were clean.
  - Each image is now stacked with copies whose alpha is widened over 2, 4, 8 and 16 texels (colour alpha-weighted), built once on the CPU at load.
  - A step that covers s texels reads level ceil(log2 s), so no step can jump over a feature.
  - Still one texture read per step. Shadows may be a touch fuller at low Quality: the safe side.
  - At 6 steps the stone wall now looks almost as it does at 24.
- **Sway** (`scripts/mural-motion.js`, laid out like Penumbra's motion.js):
  - It's a motion flag on the wall: `flags[id].motion.sway = { amount (scene units the top leans), period (s), gust 0–1, epoch }`.
  - `motionsOf`, `MOTION_TYPES` and `MOTION_DEFAULTS` are as Penumbra's. `swayOffset(m, now, phase)` is pure: sums of sines, never past ±amount. `phaseOf(id)` keeps neighbours out of step.
  - `api.motion` = start / stop / toggle / types / defaults / of, the same calls as Penumbra's.
  - The image leans along its wall, its foot still, its top most: u −= sway × (1 − v)².
  - A ticker at Quality's motion pace runs only while something sways, and redraws only the lights that reach a swaying mural. Nothing is saved while it moves.
  - A **Mural Motion** group on the sheet (Sway, Period, Gust) writes the flag, with live preview.
  - Into Penumbra later: `MOTION_TYPES` gains "sway"; `swayOffset` sits beside `breatheScales`.
- **A long broken stone wall** to test with: `assets/broken-stone-wall.webp` (2048 × 256, alpha), made by `tools/make-stone-wall.py` (seeded, so it can be remade or varied).
  - Courses of stones; a ragged top, stone by stone; two breaches (knee and waist height) and a slumped stretch; stones that lose half their support fall.
  - For a solo wall about 64 ft long, Wall Height 8 ft, Thickness 1.5–2 ft.
  - `test/render/pictures.test.js` renders it under a low directional light, a lamp 12 ft up and a torch at 5 ft (`STEPS=6 THICKEN=0` to compare).
- **Tests:**
  - geometry 65: sway bounds and motion, still at 0, a sine at gust 0, phase, motionsOf as Penumbra's, foot still and top leaning, the step cap; dilate (spans, colour); levelFor; grazing posts at 6 steps streak without the copies and not with them
  - render 52: a leaning thick mural, grazing a long thick wall at 6 steps with the stacked copies, every control at 8 steps
  - mock 59: Quality (Auto = 3; level 1 gives coarser masks and a 256 px copy; Penumbra's setting decides when it runs; level 5); sway (API start writes the flag and epoch, the ticker runs, the lean moves within its amount, the lamp's mask redraws, out-of-reach lights don't, stop turns the ticker off); the fourth group and its fields

## 0.3.0 (thickness as a solid, stepped by image texels; card preview)

From the user: working really well. Two asks:
- A 1 ft thickness spread to about 4 ft on the canvas, in visible copies. They asked for more steps, and more when the distance is greater.
- A popout in Mural Placement showing a low-res version of the wall card, unprojected.

- **Why it spread:**
  - Part of it is real geometry. A lamp 22 ft up throws the front and back faces of a 1 ft deep card to places on the floor about 1 × 22 ÷ (22 − height) apart, so 3–4 ft near the top of a tall card.
  - The copies were the old sampling: 2–6 steps combined as front × back, so each thin feature landed as a few see-through copies.
- **Now thickness is a solid** (the image pushed straight through it):
  - The ray is stepped from where it enters to where it leaves, **1.5 steps per image texel it crosses** inside, along the wall and up it, through Scale (`steps`). That's at least 2 and at most 24 (`MAX_SAMPLES`, was 6). A steep or long path, or an image stretched small, gets more.
  - It lets through **the least any step does**, raised to max(1, path in plan ÷ thickness).
  - Face on, that's the image's own shadow: a thick mural is no darker than a thin one.
  - At a slant, one continuous shadow of every feature crossed: no copies, no gaps, crisp edges.
  - End on, darker the longer it is (a half see-through hedge: 0.5^(path ÷ thickness)).
  - Same sums on the CPU (`transmissionAt`, which takes the image size) and the GPU (uniform `uTexSize`).
- **Tried and dropped on the way:** a density model, where each step's T is raised to its share of the path. It's physically neat, but an opaque texel then needs a tiny floor (10⁻²⁰) to keep edges crisp. That makes nearly opaque, filtered edge pixels extremely sensitive: GPU and CPU disagreed by up to 0.6 at 0.6% of texels. The minimum rule has no such sensitivity.
- **Card preview** (new `scripts/card-preview.js`, in the Mural Placement group):
  - The mural as it stands on its wall: the wall's length across and the mural's height up, with its size shown ("20 × 10 ft").
  - Repeat, Scale (mirrored when negative), Offset, Opacity, Brightness, Saturation and Contrast are applied with the same sums as the shadows (`imageUv`, `gradeTexel`), over a checkerboard.
  - It redraws live with the sheet.
  - **Pop-out button:** a bigger card (560 px) in a small floating window you drag by its title. It closes with its sheet.
  - It reads a ≤ 192 px copy of the image (`pixelsFor`, loaded once per path).
  - `cardSizeOf` in murals.js gives the wall's length and height (Wall Height, else the mural's Height, else the world's).
- **Look change:**
  - Thick murals at a slant cast one continuous, crisp shadow instead of ghost copies.
  - Face on, a thick mural is now exactly as dark as a thin one (0.1–0.2 had it darker: front × back).
  - End on, as before.
- **Tests:**
  - geometry 50: face on = thin exactly; end on 0.5^(50/20); the user's case (1 ft deep, lamp 22 ft, a rail) continuous with nothing past the faces; steps grow with the path and with a finer image or Scale below 1
  - render 46: the user's case on the GPU, stepped by texels, against the CPU
  - mock 47: the card (the wall's shape, its size label, the checkerboard through the clear quarter, the image, live mirroring, the pop-out bigger and closed with the sheet)
  - The look sheet gains the railing at 1 ft and 3 ft deep with a lamp 22 ft up, and a card.

## 0.2.0 (Opacity, colour grading, Repeat / Scale / Offset; live sheet)

From the user: 0.1.2 works really well. They asked for brightness, saturation and similar controls, with colour grading and opacity as separate groups, plus tile, scale and offset.

- **The wall sheet has three groups:**
  - **Mural:** Image, **Opacity**, Thickness, Height.
  - **Mural Colour:** Glass, **Brightness**, **Saturation**, **Contrast**.
  - **Mural Placement:** **Repeat**, **Scale** (X / Y), **Offset** (X / Y).
- **New flags** (blank = the default): `opacity`, `brightness`, `saturation`, `contrast`, `repeat`, `scaleX`, `scaleY`, `offsetX`, `offsetY`.
- **Opacity** (0–2, default 1): × the image's alpha, so it sets how dark the shadow is. Above 1 it thickens see-through parts. It's separate from the colour.
- **Brightness** (0–2, ×), **Saturation** (−1 grey … 1 stronger) and **Contrast** (−1 … 1), in that order, grade the colour that passes through. They show with Glass above 0.
  - A premultiplied image is un-premultiplied first, so grading works on the true colour.
- **Repeat, Scale, Offset:** Scale is the share of the wall one copy covers (X along it, Y up it). A negative scale mirrors. Offset moves the image along and down, as a share of the wall.
  - Without Repeat there's one copy, and the rest of the wall is clear (no shadow).
  - With Repeat it tiles (`fract`).
- **Live:** every change in the sheet shows on the canvas at once, at most once a frame (`setPreview`: the sheet's values override the wall's flags until it closes). Saving writes them, as before. Closing without saving puts the wall's own values back.
- **Code:**
  - mural-geometry.js: `LOOK_DEFAULTS`, `lookFrom`, `imageUv`, `gradeTexel`; `muralFrom` keeps a `look`.
  - The draw shader does the same: uniforms `uOpacity`, `uGrade`, `uRepeat`, `uScale`, `uOffset`.
  - Defaults give exactly the old result (a test checks it).
- **Found on the way (tests only):** the render test's image got mipmaps by default (power-of-two size), so near the foot of a wall the GPU read a blurred mip level. That was the small residue of mismatched texels in earlier versions.
  - The module's own image copies already turn mipmaps off.
  - The test now samples bilinearly with no mipmaps, like the module, and the bar is tighter: under 0.2% of texels may truly differ (was 1%), with edge flips counted apart.
- **Tests:**
  - geometry 46: uv defaults, scale without and with repeat, offset, mirror, wrap; grading defaults, saturation −1, brightness, contrast, opacity; shadows with opacity and scale; defaults unchanged
  - render 44: every control set, straight and premultiplied, thick with one copy offset
  - mock 39: three groups, all fields, the live preview (used, redrawn, half opacity lets half through, nothing saved, closing restores)
  - The look sheet gains tiled glass, graded glass and a half-opacity mirrored tree.

## 0.1.2 (the shadow is back)

From the user: with 0.1.1 there was no shadow at all.

- **Cause:** 0.1.1 shaded towards the light shader's `colorBackground` uniform, which is white in v14. So were `colorDim` and `colorBright`. The values came from the user's console in a v14 world at darkness 0.65.
- **Fix:** the floor is `canvas.colors.background`: the daylight colour mixed towards the darkness colour by the scene's darkness (0.933 → 0.188 at 0.65 gives 0.447, as seen). Else `canvas.colors.ambientDarkness`. The shader's own uniforms are no longer read.
- **Tests:** mock now uses the user's v14 numbers (white `colorBackground`, `colorDim` and `colorBright`; background 0.447), follows a darkness change, and falls back to the darkness colour.

## 0.1.1 (no crease where the hotspot meets the dim light)

From the user's first look at 0.1.0 in Foundry: it works. The mural's shadow showed creases: one where the light's hotspot meets its dim part, and another further out.

- **Cause:** Foundry's illumination layer draws each light as a brightness level, and the brightest wins (MAX) over the scene's darkness colour. The patch scaled the light's output towards black. So for a partly see-through part of the image (0 < T < 1), the scaled light dropped below the darkness partway out from the lamp. The shadow went flat there, with a crease where it crossed.
- **Fix:** in the illumination layer, the shadow now scales the light towards the darkness colour: mix(darkness, light, T), followed on `lightingRefresh`. (0.1.1 took that colour from the wrong place, the shader's white `colorBackground`; fixed in 0.1.2.)
  - The shadow now keeps the light's own soft falloff.
  - The coloration and background layers (added, or covering by their alpha) still scale towards nothing.
  - New uniforms: `penumbraMuralFloorOn` (illumination only) and `penumbraMuralFloor`.
- **Look change:** partly see-through parts of a mural cast a lighter shadow that follows the light's falloff. Fully opaque parts look the same as before (the darkness).
- **Found on the way:** an image with no alpha channel (a plain RGB PNG) is opaque everywhere, so at Glass 0 it casts one flat shadow. That's expected; raise Glass for stained glass.
- **Tests:**
  - render: the illumination layer goes towards the floor (opaque at the floor, red glass, lit untouched), GLSL 1 and 3
  - mock: Foundry's colour first, else the scene's darkness, illumination only

## 0.1.0 (first prototype)

**What it does:** an image on a wall casts its shadow from every light that reaches it, with or without Penumbra.

- **A mural is a wall with an image.** The wall sheet has a **Mural** section with four fields:
  - **Image:** empty means no mural.
  - **Glass** (0–1).
  - **Thickness** (scene units).
  - **Height** (scene units).
  They're stored in `flags["penumbra-wall-murals"].mural = { image, glass, thickness, height }`.
- **Its shape:** the image stands along the wall from its end a to its end b (left to right as seen from the side the wall's normal points to; to mirror it, draw the wall the other way), from the wall's bottom to its top.
  - Heights come from Wall Height's flags (or Levels' range).
  - Without a top: the mural's own Height, else the world's **Mural height** (10).
  - Without a bottom: the level's floor.
- **Glass:**
  - 0: a solid object; the image's alpha is its shadow.
  - 1: stained glass; coloured panes let coloured light through, and the opaque parts (lead) still block.
  - Each texel lets through (1 − a) + Glass × a × rgb.
- **Thickness:** the mural is a slab centred on the wall's line. A ray through it is sampled 2–6 times from where it goes in to where it comes out, and the samples are combined as (Π T)^(2 / n).
  - Face on, that's the front face × the back face.
  - End on, it's the image's columns along the way.
  - So gaps narrow at a slant, and a hedge seen end on still casts its end.
- **Visual only:** Foundry's vision, movement and lighting rules never see it. The wall keeps whatever restrictions it has; for the image's shadow to show, its **Light** restriction should be None (the sheet says so while it isn't).
- **Sight from the image's alpha: on hold** (agreed; see the handoff).

**Lights:** every `PointLightSource`.
- **Ambient lights:** the lamp at its elevation, the floor at the level's bottom.
- **A light at floor level** is treated as **Height of lights on the floor** (world setting, 5) above it. At elevation 0 a ray along the floor would only see the image's bottom row.
- **Token lights:** the floor at the token's elevation, the lamp at its top (Wall Height's token height, else its size × the grid distance), as Soft Shadows does.
- **Penumbra spotlights:** the lamp at the light, the floor at its target's elevation.
- **Penumbra directional lights:** parallel, at their altitude. A wall of height h casts h ÷ tan(altitude).
- **Skipped:** lights with walls off, Penumbra's Bounce lights, global light.
- **With Penumbra's Soft Shadows on:** a light's shadow darkness applies to its mural shadows too (`api.softShadows.config(source).darkness`).

**How it works:**
- **Geometry** (`scripts/mural-geometry.js`, pure):
  - `muralFrom` (wall → mural in px; heights in px too)
  - `pointRig` / `directionalRig`
  - `relevant` (does the light cross it at all)
  - `transmissionAt` (the per-floor-point sums, the same as the shader)
  - `footprint` (a conservative convex polygon where the shadow can fall: corners projected from the lamp, clamped to its reach with an arc; null for a lamp inside the mural)
  - `maskLayout` (the mask's rect on a stable texel grid: at least 2 px a texel, doubled until it fits 1024 a side)
- **GPU** (`scripts/mural-render.js`):
  - `MuralPainter` draws a light's mask: an RGB texture over its murals' footprints, white elsewhere. Each mural is one mesh over its footprint, multiplied in (custom blend DST_COLOR × src).
  - `injectMural` patches a light shader to multiply its output by the mask. Colour too, so stained glass tints the light. Alpha is scaled by the brightest channel.
  - The call is `penumbraMural(vUvs)`: Penumbra's animation rewrite (projection.js) keeps `penumbra…(vUvs)` calls on the real position, so a projected animation doesn't move the shadow.
- **Foundry** (`scripts/murals.js`):
  - Wraps `PointLightSource` `_configureShaders`, `_drawMesh` (swaps in a patched shader if needed), `_updateCommonUniforms`, `initialize` (queues the light) and `destroy`. Uses libWrapper when there.
  - Masks are drawn on the canvas ticker just before the render (LOW + 1), only for lights with a mural in reach, and kept while nothing changes.
  - Images are loaded once per path into a ≤ 512 px copy without mipmaps; they start loading when the canvas is drawn.
  - Walls created, updated or deleted redraw every light's mask.
- **Wall sheet** (`scripts/wall-sheet.js`): plain Foundry markup (fieldset and form-groups, `<file-picker>` and `<range-picker>` when available), placed before the footer.
- **API:** `game.modules.get("penumbra-wall-murals").api = { refresh(), diagnose(light?), maskFor(source) }`. `diagnose()` prints one JSON line: the murals, images (loaded or the error), and the light's rig, mask size, texel and darkness.

**Settings:** Mural height (10, world), Height of lights on the floor (5, world), Quality (client; hidden when Penumbra runs).

**Known limits (first version):**
- **With Penumbra, in a scene whose darkness is below 1:** Penumbra's shadow overlay (which deepens shadows over the ambient light) doesn't include mural shadows, so they can look lighter than wall shadows. Fix: a small hook in Penumbra so murals draw into its own masks (a Penumbra release).
- **Soft edges need Penumbra** (0.7.0): without it lights have no bulb, so mural shadows stay hard.
- **Not touched yet:** Bounce's light field, gobos and volumetrics ignore murals.
- **The floor is flat:** the level's bottom, so no shadows on raised ground.
- **Video images:** the first frame only.

## Tests (`npm test`)

Needs Node 22.18 or later, `npm ci` and `npx playwright install chromium`. Vitest runs the unit and render tiers; `npx vitest run test/render/module/doors.test.js` runs one file.

- **Page code:** each render test runs a file from `test/render/page/` in headless Chromium and reports every check in it as a test. `test/render/page/module/` holds the module's own tests, on a stubbed Foundry (`foundry-stub.js`) with one mural and one lamp (`start.js`).
- **Renderer:** the Mac's GPU, or SwiftShader on other systems. `MURALS_GL=gpu` or `swiftshader` overrides it. On a Mac SwiftShader loses the WebGL context and 90 mask checks fail.
- **Pictures:** `npm test` writes them to `test/out/`. Compare pictures from the same renderer.
- **Penumbra:** the comparisons with its code show as skipped. They read `scripts/soft-geometry.js`, which Penumbra 2 moved.
- **e2e:** `npm run test:e2e` runs `test/e2e/` in a licensed headless Foundry through `foundry-test`, on this machine only.

- `test/unit/geometry.test.js`:
  - directional shadow lengths (h ÷ tan altitude at 30°, 45° and 60°)
  - a lamp above the top (finite, ends where the formula says) and below it (runs past reach)
  - a hanging mural lets light under it
  - thin murals match an independent ray march
  - thick face on = front × back; end on, thin casts nothing and thick casts its end
  - glass colours
  - footprints hold every shadowed point (24 random cases)
  - mask layout on its grid and within its size
- `test/render/masks.test.js`:
  - masks match the CPU texel for texel: lamp above and below the top, glass, premultiplied and straight images, thick at a slant and end on, two murals multiplying
  - the patched light shader reads the mask at the right place and the right way up, off when off, at the given darkness, GLSL 1 and 3
  - with Penumbra's own patches (soft-shadow mask, animation projection, gobo) in either order: compiles, and the mural stays put while an animation is projected elsewhere
- `test/render/module/*.test.js`:
  - patching at configure and at draw
  - shadow behind the opaque part, light through the clear part
  - the uv rect, kept when unchanged
  - no mask out of reach, for Bounce's lights or with walls off
  - lamp heights: on the floor, tokens, spotlight floors
  - a directional light (10 ft at 45° = 10 ft shadow) with Penumbra's darkness
  - a wall moving away and back
  - a missing image
  - heights without Wall Height
  - the wall sheet (section, field names, light note, added once)
  - tear down
- `test/render/pictures.test.js`: writes `test/out/look.png`: a tree card with a lamp at 20 ft and at 40 ft, a stained-glass window, a fence at a slant, and a hedge end on without and with thickness.

## Roadmap

- First look in Foundry (v14, with and without Penumbra; with Wall Height).
- A Penumbra hook so murals draw into its per-light masks: soft edges by bulb size, finite heights, and the shadow overlay. Through `shared/edge-conventions.md` if Slow Doors or Heightmaps need to know about murals.
- **Sight from the image:** built for regular walls in 0.12.0 (at eye level). Next: doors (with Slow Doors), and heights for a height-aware sight module (Enhanced Wall Height, when it lands: the solid band round eye level as `edge.heightBounds`).
- Light filters: a glass mural is a light filter that varies across its image (the same machinery as the proposed `edge.lightFilter`).
- Bounce: murals dim the light field a little (a partial wall, `block` 0–1).
- Gobos and Volumetrics through murals.
- Facing: an optional "turn to face each light" for trees standing alone.
