# Murals and Enhanced Wall Height (EWH 0.5.1, murals 0.15.11; status at EWH 0.5.2, murals 0.15.13)

## Status (2026-11-18)

1. **Done in EWH 0.5.2:** Slow Doors' pieces and lintels are skipped while murals covers the door for that source.
2. No change needed.
3. **Done in murals 0.15.13:** the eye is `Token#losHeight` with Wall Height active, else 0.9 × height.
4. **Done:** EWH's `api.floorAt({ source })`, and murals uses it for the viewer's ground (EWH's rule copied without EWH).
   - Still open: each mural's floor in murals is its wall's lowest level's (the user's expectation), while EWH's strips use the sweep's level. They differ on an upper level for a wall that's also on lower ones.
5. Later: murals' token test per vision source in `DetectionMode#_testLOS`.


Notes for EWH's chat, from reading EWH 0.5.1's source. Both modules stay optional: everything below is "if the other is active".

## Where they overlap

EWH handles flat walls by their heights: see-under pushes, shadow strips behind low walls cut out of `vision.sight`, and token hiding in `DetectionMode#_testLOS`. Murals handles walls with a picture (Sight from the image), and since 0.15.5 Slow Doors' image-barred doors: a 3D eye shadow multiplied into the vision mask, its own fog commit and token test.

### 1. Slow Doors' doors that murals covers: hidden twice (the bug the user saw)

EWH's `sourceInfo` takes Slow Doors' piece and lintel edges from the level's edge collection (`slowDoors.pieceBounds`), not from the sweep. So when murals answers `coversDoorSight(wallId, viewer)` true and Slow Doors drops its image bars from that token's sight sweep, EWH still sees those edges. For a token above the door's top it throws full-height strips behind every bar and the leaf, and an opaque strip behind the lintel.

The user's notes on murals 0.15.10 (a token raised 10 ft at a Slide door with `@bars`):
- at rest, "the lintels blend into the oval and don't reach the edges";
- moving, "flickers and shreds".

Murals' own drawing was checked right with `probeDoor`, so these fit EWH's strips stacked on murals' eye shadow.

**Ask:** for a Slow Doors piece or lintel edge, skip it (strips and token hiding) while murals covers that door for this vision source:

```js
const murals = game.modules.get("penumbra-wall-murals");
const covered = murals?.active && murals.api?.coversDoorSight?.(wallId, visionSource) === true;
```

- `coversDoorSight` is a cheap live answer, true only for the token the eye shadow is drawn from. It accepts the vision source (its `.object` is the token).
- EWH needs the door's wall id for a piece edge. Slow Doors' piece edges have no `object`, so it would come from Slow Doors: an id in `slowDoorsPieceBounds`, or the id prefix. Worth agreeing with Slow Doors.
- Murals' eye shadow already hides behind the lintel (the solid wall round the doorway, at its Fill Opacity) and behind the leaf, in 3D.
- While murals doesn't cover the door (another token, the eye shadow off), EWH's strips stand as now.

### 2. Regular mural walls: no change needed

While the eye shadow runs, a mural wall with Sight from the image has its own edge set to sight None, so EWH's `isPlainWall` skips it. When the eye shadow can't run, murals' flat eye-level pieces come back, and EWH treats them as it would.

### 3. The same eye (murals to change, small)

- **EWH (and Wall Height):** the eye is `Token#losHeight`, elevation + Wall Height's token height.
- **Murals:** the eye is elevation + 0.9 × that height.

Next to EWH's strips on neighbouring walls, the two eyes put the shadows' edges in slightly different places. That could be behind the user's older notes: dark lines along neighbouring walls, and a gap between the mural's shadow and theirs.

**Proposal:** murals uses `token.losHeight` when Wall Height gives one, and keeps 0.9 × height otherwise.

### 4. The same floor (murals 0.15.12 changed its rule; the API ask stands)

- **EWH's `floorAt`:** the base elevation of the level the token's sight is on (`visionSource.los.level`, `elevation.base ?? elevation.bottom`), else the viewed level's; 0 without levels. Heightmaps' terrain answers through it later.
- **Murals' eye shadow (0.15.6):** the viewed level's `elevation.bottom`.

- **Murals 0.15.12 (the user: a wall on three levels vanished from Level 2):** a wall with no bottom stands on the floor of the lowest level it's on, and each mural in the eye shadow uses that floor, not the viewed level's.
- **The difference:** EWH's floor is the viewer's sight level. On a level whose floor is above a wall that's also on lower levels, EWH would put the floor at the upper level while murals uses the wall's own lowest floor. Worth deciding together which is right; the user expected the mural to show from every level it's on.

**Proposal:** EWH adds `floorAt` to its API. Murals calls it when present (so Heightmaps' terrain comes for free later), else keeps its own rule.

### 5. Optional, later: token hiding per vision source

Murals wraps `CanvasVisibility#testVisibility` and judges every token against the controlled token's eyes. EWH's `DetectionMode#_testLOS` hands over the vision source, which is right with several vision sources. Murals could move its token test there too (only for the source its eye shadow is drawn from), matching EWH. Not urgent.

## Lightweight

Nothing above adds a per-frame cost:
- `coversDoorSight` is a lookup;
- `losHeight` and `floorAt` are reads.

EWH stays geometric for flat walls, and murals stays raster only where there's a picture.
