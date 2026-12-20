# Art

## Packs

| Art | By | Licence | Used for |
|---|---|---|---|
| Isometric Miniature Dungeon, Library, Farm | Kenney | CC0 | walls, floors, items, fences, crops, the character |
| Nature Kit 2.1 | Kenney | CC0 | trees, pines, palms, cacti, rocks, flowers, statues, camp things |
| Free isometric plants-pack | rubberduck | CC0 | bushes, grass tufts, pines |
| Isometric Trees | Jaqueline Martin - www.jaqmarti.de (Chibizilla) | CC-BY 4.0 | trees (the credit must be shown) |

Only the pieces used are copied into `client/public/art/` (each pack's licence
next to them) by `scripts/copy-art.ts`. The full packs aren't in the
repo; if you download them, `assets/` is a good place: git and the town both ignore it.

Drawn in code (no art): roofs and what stands on them, hats, animals, the
scarecrow, scaffolding, effects, the minimap.

The nature kit is neon as it comes: `client/nature.ts` repaints it per biome into one
texture when the page opens. The plants-pack and Chibizilla's trees are no longer drawn
(the files and their credits are still here).

## Placing pieces (`client/art.ts`)

- Kenney pieces are 256 by 512 canvases with the floor diamond centred at
  (128, 428); drawn at 32/256 scale on a tile. A storey is 22 pixels.
- Facings N, E, S, W match the tile sides of the same names; only S and E walls face the viewer.
- People (agents and the crew) are the cast's sheets, played by `client/people.ts`: see "Characters" below.
- Window openings in the front wall pieces were measured from the images
  (`WINDOW_OPENING` in `client/buildings.ts`) for the lit windows.

## The modern kits

The town is moving to a modern look. Its new art comes from Kenney's 3D kits, all CC0:

| Kit | Folder in `assets/` | Used for |
|---|---|---|
| City Kit (Roads) | `kenney_city-kit-roads` | roads, junctions, roundabouts, slopes, bridges, lights, signs |
| City Kit (Suburban) | `kenney_city-kit-suburban` | houses, driveways, fences, gardens |
| City Kit (Commercial) | `kenney_city-kit-commercial` | shops, offices, towers |
| City Kit (Industrial) | `kenney_city-kit-industrial` | factories, warehouses, chimneys, tanks, containers, turbines |
| Car Kit | `kenney_car-kit` | cars, vans, lorries, services, tractors |
| Watercraft Kit | `kenney_watercraft-kit` | ships and boats, buoys, cargo |
| Mini Characters | `kenney_mini-characters` | the workers: 21 characters on one 7-joint skeleton, 32 animations |

Download them from kenney.nl and unzip each into `assets/` under the folder name above.

`npm run render` (`scripts/render-models.ts`) turns them into pictures in the town's own view:
it serves `scripts/render/` with Vite, opens it in a headless Chrome (Google Chrome, or one
Playwright has downloaded), and draws each model with three.js through an orthographic camera
30 degrees up and turned 45 degrees, so the ground's diamonds are 2 to 1 like the town's tiles.

| Setting (`scripts/render/scene.ts`) | Now |
|---|---|
| `TILES_PER_UNIT` | 3: a road tile of the kits covers 3 by 3 town tiles |
| `KITS[...].scale` | each kit's units in road units, so everything is in proportion (cars 0.16, ships 0.3, people 0.35) |
| `SHARP` | 2: pictures are drawn twice the town's size, for zooming in |

A job (`Job`) is one picture: one model or a few placed together, turned to one of 4 sides (or
8, for people), with another of the kit's colour schemes (`skin`) or at a moment of an animation.
It writes `assets/rendered/parts/<id>.png`, each picture's size and ground origin in
`parts.json`, and the parts sheet (`sheet.html`, `sheet.png`) from the sections in
`scripts/render/sheet.ts`.

What no kit has is made in the same style:

| File | Makes |
|---|---|
| `scripts/render/made.ts` | farm buildings (barns, silos, grain silos, greenhouses, a livestock shed, hay bales, fields at four stages), buses, the sports pitch, a container crane (portal and boom; its moving parts are drawn in code), and the structures and landmarks no kit has (bus stop, playground, fountain, monument, radio mast, stadium, TV tower, botanic garden), gravel streets in the City Kit's road shapes (straight, bend, T, crossroads, rounded end) and a join piece where gravel meets the kit's asphalt (a worn edge, ramped pavements; turned round it goes the other way), from simple shapes in the kits' colours; used as kit `made` |
| `scripts/render/people.ts` | faces: the kit's eyes and mouth are small dark shapes in front of the head; `setFace()` takes them off and puts on one of 8 expressions (neutral, focused, determined, happy, frustrated, worried, expectant, sleepy), on the head's bone. Characters with a visor or no such shapes keep their own face |
| `scripts/render/people.ts` | moves the kit lacks (read, type, hand up, cheer, sleep): a kit animation as the base (`MOVE_BASE`), then some of the 7 joints set by hand (`pose()`), with props such as the book | `--only <section>` renders one section again. Nothing it makes is in git yet.

On the parts sheet, the flyover in "Junctions, avenues and flyovers" uses `road-slant-high`.
Its high end faces east at turn 0. For a north-south deck, turn the north ramp 3 times and the
south ramp once. The deck base sits half a road unit above ground, flush with the pillar tops.

The "Level 4 main roads and junctions" sheet (`npm run render -- --only avenues`) shows
`made-avenue`, its two transitions and `made-mini-roundabout`. At turn 0 the compact avenue
runs west to east. The merge widens from ordinary asphalt to four lanes, and the split
from four lanes to two parallel kit roads, half a cell either side of the centre.
Both transitions reverse with a half-turn. This section renders all four turns, including
the kit roundabout, high slope and wide pillar. Run `node scripts/copy-rendered.ts` afterwards
to copy the pictures and their origins for the town.

### Rendered pictures the town uses (`scripts/copy-rendered.ts`)

`node scripts/copy-rendered.ts` copies the rendered pictures the page uses, each in its 4 turns, into
`client/public/art/kenney/<folder>/` with the kit's licence and `origins.json` (each picture's size and
ground origin). They're drawn at half size (`SHARP`). So far:

| Folder | Pictures | Used by |
|---|---|---|
| `kenney/cars` | `cars-van`, `cars-delivery`, `cars-delivery-flat` (Car Kit) | the outside road's trucks and the depot's parked van (`client/trucks.ts`, `client/depot.ts`) |
| `kenney/cars` | `cars-tractor` | a farm's extras at level 2 |
| `kenney/suburban`, `kenney/commercial`, `kenney/industrial`, `kenney/made` | every building and extra a modern town uses (`allModernPictures()` in `shared/modernLooks.ts`) | `client/modernBuildings.ts` |
| `kenney/roads` | straight, bend, T junction, crossroads, rounded end; the junctions with stop lines (`-line`) and zebra crossings (`-path`); the stop sign, square and curved street lights, the traffic light (`STREET_PICTURES` in `shared/modernRoads.ts`) | `client/modernRoads.ts` |
| `kenney/made` | gravel streets in the same five shapes and the gravel-asphalt join (`made-gravel-*`) | `client/modernRoads.ts` |

How the street pieces stand (read from the pictures; on screen N is the diamond's upper-right edge, E lower-right,
S lower-left, W upper-left): a street light's arm leans N at turn 0, W at 1, S at 2, E at 3 (`LIGHT_TURN`); a stop
sign shows its red face at turns 1 and 2 (it's drawn at 1). The gravel pieces open to the same sides as the kit's
(+x E, -x W, +z S, -z N), and the join has its asphalt E at turn 0. The parts sheet's section "Gravel streets"
(`node scripts/render-models.ts --only gravel`) shows them alone and put together.
| `kenney/ships` | 9 of the Watercraft Kit's boats and ships (`MODERN_SHIPS` in `shared/modernLooks.ts`), each at 8 turns: the 4 usual and `-h0` to `-h3`, an eighth past each (rendered with `eighth: 1`) | a modern harbour's ships and ships at sea (`client/ships.ts`, `client/vessel.ts`) |

They're rendered by the sheet's `buildings` section (`node scripts/render-models.ts --only buildings`), which
takes the list from `shared/modernLooks.ts`, so adding a picture there is enough. With python3 and Pillow,
the copies are shrunk to 256 colours (`scripts/render/shrink.py`): about 7 times smaller, looking the same
(all of them come to about 2.6 MB).

Turn 0 faces +y (down-left on screen), 1 +x, 2 -y, 3 -x.

### Windows and footprints

`npm run render` measures two more things for each picture, kept in `parts.json` and copied by `scripts/copy-rendered.ts`:

| What | How | Copied to |
|---|---|---|
| `base`: the ground it stands on, `[x0, y0, x1, y1]` in tiles from its ground origin | the model's corners lower than 0.8 road units (so not a wind turbine's blades) | `origins.json` |
| its windows, each as the corners of its outline in the picture's pixels | the model is drawn again in its plain texture colours with no light; the kits paint all their glass in the same light blues, so pixels of that colour that touch make a window (`scripts/render/windows.ts`). Skins use the kit's own colours for this, as some have walls as blue as the glass | `windows.json` (kits with windows only) |

### Characters

`node scripts/render-cast.ts` draws the Mini Characters as sheets of frames into
`client/public/art/kenney/people/`: one per character, with every move in `CAST_MOVES` (`shared/cast.ts`),
8 ways round or only towards you, each with its face. `cast.json` has a frame's size, where the feet are and the top of the
head in every frame (for hats). Two moves were added to `scripts/render/people.ts`: `carry` (a crate) and
`hammer` (both checked: the crate and hammer fit inside their cells).

`client/people.ts` loads the sheets and `cast.json` and makes an animation of every move, each way round
(`<character>:<move>:<direction>`, or `<character>:<move>` for the moves that only face you). A `Person` is one
sprite with its feet at (0, 0), drawn at 0.44 of the sheet (an agent about 25 pixels tall), and `head()` gives the
top of its head in the frame it shows, for hats and the storm cloud. The old Dungeon-pack figure (`kenney/male`,
`client/heads.ts`) is gone.

## Adding art

Download the pack, add the pieces to the lists in `scripts/copy-art.ts` and
`client/art.ts`, run the script (its top comment lists the flags), and add
the credit to `README.md` and this doc.
