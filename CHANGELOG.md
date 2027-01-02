# Changelog

## 2.1.4
- A thick mural's shadow stays centred on the wall's line as the light goes round, where its foot changed sides. With the light to one side, a quarter of the thickness shows in front of the line.
- A thick mural with a light nearly in line with its wall casts one whole shadow, with no sliver of light in it.

## 2.1.3
- A thick mural's shadow starts at the wall's line when the light is off to one side, where half of the thickness darkened the floor in front of the wall. In line with the light it keeps its full thickness. What tokens see past a thick mural follows.
- No light flashes at a swing door's hinge as it starts to open or finishes closing.
- Ripple no longer skips every few seconds.
- A new speed for Spin, Drift, Pulse, Ripple, Swirl or Sway carries on from where the picture is, with no jump. Spin and Drift start from the picture as placed.
- Sway stays still when only its Speed is set.

## 2.1.2
- A token that sees over a mural, or through its clear parts, sees no thin dark line along the mural's edge.
- A door's mural leaves the shadows of the walls beside it as wide as they are without it.

## 2.1.1
- **Tint only colours.** A darker tint now colours less, and black is no tint at all, where it turned the light and the view black. The default is black, so clearing the box clears the tint. Bright tints look as before, and white is still no tint.
- **Frost blurs a pane fully.** On a half-dense pane the sharp view still showed through the blur. A clear hole stays sharp, and the blur itself is smoother.
- A door's mural and lintel join the walls beside them, with no thin line of light at the seam.
- Slow Doors' bars meet the lintel, with no coloured strip where they touch it.
- A thick mural in line with a light has no thin lines of light along its faces.

## 2.1.0
- **A test library.** *Open test library* in the module's settings opens 11 scenes with 52 checks. A panel sets up each check, says what you should see, and records Pass or Fail. Slow Doors, Penumbra and Wall Profile have the same panel, and it lists the tests of all four.
- Panel kit 4.3.0: Foundry's own numbers in the wall window drag sideways, and its range pickers are the kit's slider and box. A drag on a number box saves once, on release.
- Panel kit 4.2.0: rows and sections that the wall window shows or hides slide open and shut. The window keeps its height and scrolls to reach them.

## 2.0.0
The first release of Wall Murals. The notes compare it with 0.77.0, the last build shared before it.

### Before you update
- **The module has a new id, `wall-murals`.** Foundry sees a new module: install it, turn it on in each world, and remove the old one (`penumbra-wall-murals`).
- **Murals are set up again.** Murals, their motions and the module's settings start from their defaults. Nothing saved by an earlier build is read.
- **Penumbra, Wall Profile and libWrapper are required.** Wall Profile conflicts with Wall Height, whose heights are not read.
- **Update Penumbra, Wall Profile and Slow Doors with it.** Penumbra needs the version that draws other modules' shade. Slow Doors and Wall Profile need the versions that read the new id.

### New
- **The wall window edits the mural live.** The shadow, the view and the card follow a slider as you drag it, and the wall saves once you let go. Update Wall keeps the changes. The close button and Escape put back what the window opened with, the wall's top included where Fit sets it.
- **Another GM's change shows in the open window**, and stays when you close it.
- **Base gives the clear parts of a picture a material.** Under Alpha, *Base* is a colour and *Base transparency* runs from 1, clear, to 0, solid. The gaps between bars become tinted glass, paper or cloth, for light and for sight. A Base needs no picture, and alone it covers the whole wall.
- **Slow Doors' own bars mask the mural.** They stay solid in the light and in a token's view, open, shut and moving, and the mural shows between them. A barred door with a see-through mural showed the picture alone before; set the door's Bars to 0 for that.
- **A pattern needs no image.** It casts with the Image field empty, and on a door it hides what it covers in 3D.

### Changed
- **Fill's Opacity is now Transparency.** 1 is nothing there and 0 is solid. A door's Fill starts at 0.
- **Penumbra draws the murals' shadows in its lights.** Both modules patched the light shaders before, and the order they loaded in could drop a mural's shadow.
- **Penumbra's Quality sets how fine the shadows are.** Wall Murals' own Quality setting is gone.
- **Wall Profile gives every height:** walls, tokens' eyes, floors and how far a token leans. A mural on a wall with no top stands as high as Wall Profile's Default Wall Height, or the Mural height setting where that is 0.
- **A token or door icon is hidden from the same point the shadow is drawn from.** A viewer close to a thin post saw a token round it before.
- A part of a mural hides when it lets less than 5 % by. The Sight shadow setting, which chose between two ways of drawing, is gone.
- A viewer beside a low mural that tokens can walk through leans over it, as over a low wall.
- **The preview's checkerboard is dark**, so clear glass sits behind the picture.
- *Turn to face each light* is now *Face each light*.
- **Rows that cannot apply are hidden:** a pattern's rows beside an image and an image's beside a pattern, Fill on a wall that the picture covers, Drift where it does not, *Sight density* and *Sight tint* with Sight as the wall, and *Turn to face each light* on a door. A row that waits on another row's value stays greyed, can still be set, and takes effect once it applies.
- *Gap up the wall* left empty follows *Gap*, and the wall window no longer saves a value there by itself.
- An edit made while Mural is unticked leaves the mural off.
- Beside a Wall Profile or a Slow Doors from before the live window, the section keeps its place and each change saves once.

### Fixed
- **A mural follows its door as it moves.** Light, sight and hidden tokens stayed as they were until the door stopped.
- **A scene with many patterned murals opens.** With 14 of them and a viewer, Foundry froze.
- A directional light casts a mural's shadow in parallel, and a spotlight's mural stands on the floor the spotlight shines on.
- A closed door whose solid picture is smaller than the door blocks sight and light round the picture in Slow Doors, as the shadow shows.
- With several tokens selected, the view through glass starts from the first that has sight.
- Pictures that a new scene does not use leave the graphics card's memory.
- Heavy Frost on a mural that turns to face its viewer hides the token beyond it.
- Drift on a pattern plays on the card.
- **A door's icon behind a mural is hidden.** It showed through the solid part on Foundry 14.
- Fog of war records no floor behind a mural while its picture loads, and records what the picture shows once it has. This holds for a wall or door whose own Sight is None, and for a player who loads the page.
- A wall with a mural stops sight while the picture loads, whatever the wall's own Sight, so tokens behind it stay hidden too.
- A mural that lets nothing by hides what is behind it on a wall whose own Sight is None.
- A key or wheel step in the preview window is kept when the window closes at once.

### For macros and modules
- Use `game.modules.get("wall-murals").api`. Hooks start with `wallMurals.`.
- `diagnose`, `eyeDebug`, `probeDoor`, `saveEyeMask` and `timeEyeShadow` moved to `api.debug`.
- `glassOf`, `castsDoorLight`, `maskFor` and the hook `doorLightChanged` are gone. `shadowMaskFor(source).texture` gives what `maskFor` gave, while the light casts a mural.
