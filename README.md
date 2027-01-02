# Wall Murals

An image on a wall casts its shadow from every light in Foundry VTT v14. The image's alpha is the shadow, and its colour passes through like stained glass. What the image hides is hidden from your token's eyes too, in 3D: floor, fog of war, tokens and door icons.

## Installing

In Foundry VTT (v14), go to **Add-on Modules → Install Module**, paste this into **Manifest URL** and click **Install**:

```
https://github.com/Jarminatorx/wall-murals/releases/latest/download/module.json
```

Wall Murals requires three modules, and Foundry offers to install them with it:

- **libWrapper**
- **Wall Profile** holds the heights of walls and tokens.
- **Penumbra** draws the murals' shadows in its lights.

**Slow Doors** is optional. With it, a mural follows a door as it moves.

## A first mural

1. Open a wall's window and tick **Mural**. The wall gets a stained-glass window, and its Light restriction goes to None, since the mural now casts the shadow.
2. Choose your own picture under **Image**, or set **Source** to Pattern.
3. Place a light near the wall. The line under the title says how many lights cast the mural, or what stops it.
4. Give the wall a top in Wall Profile's section. A mural on a wall with no top stands at Wall Profile's Default Wall Height, or 20 ft tall where that is 0.

## The Mural section

Every change shows on your screen as you make it, and a slider saves once you let go. **Update Wall** keeps the changes; the close button and Escape put back what the window opened with. Rows that cannot apply to the picture, the pattern or the door are hidden.

**Image.** An image file, or a pattern: bars, grid, dots or splatter. On a door, `@door` takes the door's own image.

**Wall.** *Thickness* keeps the shadow solid when light comes along the wall. *Face each light* suits a lone card such as a tree. *Sight* is From the image or As the wall. *Sight density* and *Sight tint* change what tokens see and leave the light alone. *Frost* blurs the view through the see-through parts.

**Colour.** A grade in Nuke's order: Invert, Saturation, Gamma, Gain and Lift. *Tint* colours the glass.

**Alpha.** How dense each part of the picture is. A solid part stops light and sight, a part-alpha one is glass in its own colour, and an alpha of 0 is a clear hole. Gain, Gamma, Lift and Invert grade it.

**Base.** The material of the clear parts, under Alpha: tinted glass between bars, paper or cloth. *Base transparency* is 1 for clear and 0 for solid. A Base needs no picture, and alone it covers the whole wall.

**Placement.** Fit, Tile, Scale, Offset and Rotation. Drag on the card to move the picture, scroll to scale it, and Shift + scroll to turn it. *Fill* is the wall round the picture. The button on the card opens a larger preview window.

**Motion.** Spin, Drift, Pulse, Swirl, Ripple and Sway. Each client runs them by its own clock, and nothing is saved while they move.

## Doors

A mural sits in the doorway and follows the door's leaves, open or shut. The wall above and below the doorway is Fill, which is solid by default on a door.

Without Slow Doors, a mural follows Foundry's own door, open or shut, and does not follow it while it moves. Sight from the image on a door needs Slow Doors.

Slow Doors' own bars stay solid and mask the mural, which shows between them: the Base alone, or the picture and the Base. Set the door's Bars to 0 to show the picture alone. A bars wall made in Murals alone needs no Slow Doors: use a picture of bars, or the Bars pattern.

## Settings

- **Mural height** (world): 20. How tall a mural stands, in scene units, on a wall with no top where Wall Profile's Default Wall Height is 0.
- **Eye shadows** (client): on. Hides what murals hide in 3D, as your token's eyes see it. Off, sight is flat and read at eye level.
- **Frost hides tokens above** (world): 0.3. A token seen only through heavier Frost can't be seen or targeted.
- **Height of lights on the floor** (world): 10. A light at floor level casts murals' shadows from this high, in scene units.

Penumbra's Quality setting sets how fine the shadows are. It never changes what a token sees.

## For macros and modules

`game.modules.get("wall-murals").api`. A `wall` is a WallDocument, its placeable or its id.

| Name | Use |
|---|---|
| `motion.start(wall, "sway", { amount, speed, gust })`, `motion.stop(wall, "sway")`, `motion.toggle(…)`, `motion.of(wall)` | Sway |
| `refresh()` | Reads every mural again and draws the lights at once |
| `tintsLight(wall)` | Whether the mural lets light through somewhere |
| `sightOf(wall)` | What sight does along the wall at eye level, or null |
| `eyeLevel()` | The viewer's eye level, in scene units |
| `shadowMaskFor(source)` | A light source's mask as Penumbra draws it, or null |
| `quality()` | The quality level and what it costs here |
| `castsEyeShadow(wall)`, `coversDoorSight(wall, viewer)`, `drawsDoorSight(wall)` | For Wall Profile and Slow Doors |
| `debug.diagnose()` | A report for a bug: murals, images, lights, doors and failures |

| Hook | Fires when |
|---|---|
| `wallMurals.glassChanged` | A door's `tintsLight` needs reading again |
| `wallMurals.doorSightChanged` | The eye shadow starts or stops drawing a door |
| `wallMurals.maskChanged` | A light's mask is drawn again or goes |

## Test scenes

The **Wall Murals Test Scenes** compendium holds 11 scenes with 53 checks: pictures, coloured glass and Base, placement, heights, every kind of light, sight, fog, doors, motions and the wall window. The two door scenes need Slow Doors.

1. Unpause the game.
2. In Wall Murals' settings, press **Open test library** and choose **Murals**. Its scenes are imported if the world has none of them, and the checks panel opens.
3. View a scene of your own to close the panel. Your settings go back as they were.

Each check sets up its scene, says what you should see, and takes Pass or Fail, with a note if you write one. On the results page, **Copy results** puts the answers and notes on the clipboard for a bug report. `checks/README.md` says how the scenes are built.

## Development

Run `npm ci` after cloning: Wall Murals loads the panel kit from `node_modules/panel-kit/`. Then close Foundry and run `npm run checks` to build the test scenes' compendium, which git ignores.

- `npm test` runs the unit tests and the render tests (PIXI in Chromium; `npx playwright install chromium` once). One comparison reads Penumbra's code from `../penumbra` or `PENUMBRA_PATH`.
- `npm run test:e2e` runs `test/e2e` against a headless Foundry v14 through `foundry-test`. It needs a licensed Foundry and the shared test world, built once per machine with `npx foundry-test create-world`. Set `TEST_WORLD` to use another world.
- `node tools/release.mjs` builds the release zip.
- To release, set the version in `module.json` and `package.json`, and give it a section in `CHANGELOG.md`. Run both test commands, push, and press **Run workflow** on the Release Pipeline action. GitHub runs the unit tests alone, since its runner can't draw the shaders.
- `docs/architecture.md` describes the code, and `docs/tuned-numbers.md` the numbers set by eye.

## Licence

MIT. See [LICENSE](LICENSE).
