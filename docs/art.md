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
- People of the old towns (agents and the crew) are the cast's sheets, played by `client/people.ts`: see "Characters" below.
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
| Car Kit | `kenney_car-kit` | cars, vans, lorries and tractors of the older towns; the new cities have [our own](traffic.md) |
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

### Building scale study

[Harbour City](showcase.md) uses the original 81 designs in four directions. The source rows live in `shared/city/designs.ts`. The shared catalogue exposes IDs and footprints. The render gallery adds pieces and vehicle placement. The showcase writes to a separate directory.

[View the approved scale study and all 138 designs](buildings.md). The PNGs in `docs/images/buildings/` preserve the approved versions. Regenerating the local previews leaves this archive untouched. All four batches are approved for the [city plan](city-plan.md). Integration is pending.

Run `node scripts/render-scale.ts` to draw `assets/rendered/scale.html` and `scale.png`.
The two rows share the town projection and scale. Only the street detail is magnified.
The proposed worker is 80% of the current display size. The vehicle and road stay unchanged.
The 40 and 80 floor towers show 18 and 30 storeys. Dimensions label the plots in road cells.
The preview loads `scripts/render/scale.ts` into a separate render page, reusing the shape
helpers from `made.ts`. It leaves the town artwork, saved layouts and parts manifest untouched.

The same command writes a self-contained `styles.html` with 138 designs in 46 rows
and a PNG for each of the sixteen sheets. Each row compares three styles at a common zoom.
For comparisons across rows, use the scale sheet.

| Sheets in `assets/rendered/` | Contents |
|---|---|
| `styles-neighbourhood.png`, `styles-downtown.png`, `styles-skyline.png`, `styles-venues.png` | Homes, shops, offices, towers, studios and sports venues |
| `styles-commerce.png`, `styles-civic.png`, `styles-services.png` | Hotels, malls, restaurants, hospitals, schools, universities, police and fire stations |
| `styles-industry.png`, `styles-culture.png`, `styles-parking.png` | Industrial buildings, museums, theatres, convention centres, garages, lots and landmarks |
| `styles-research.png`, `styles-works.png`, `styles-farm.png`, `styles-village.png` | Research, records, workshops, civic buildings, farms and village streets |

`scripts/render/styleSheet.ts` assembles the gallery. The first four sheets use kit houses
and models from `scale.ts` and `styles.ts`. For sheets 05 to 10, `districtSheet.ts` re-exports shared dimensions and supplies parked Car Kit vehicles for scale.
`districts.ts` builds the preview geometry. Parking and emergency vehicles are static examples. `cityBuildings.ts` adds the 36 approved designs on sheets 11 to 14 and checks their model keys and bounds.

### Kit additions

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

For the new cities' pictures (`panes` on a render job) the models made here are judged by material instead:
upright panes, light or navy, and clear glass. An outline less than half filled, such as the rim of a solar
panel, is dropped.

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

## Compact comparison sheets

Run `node scripts/render-people.ts` to draw the twelve characters' sheets ([characters.md](characters.md)).

Run `node scripts/render-vehicles.ts` to draw the vehicles that will drive in the new cities ([traffic.md](traffic.md)).

Run `npm run render -- --only bays` to draw the kerb parking and loading bays ([bays.md](bays.md)).

Run `npm run render -- --only rules` to draw the stop signs, stop lines and traffic lights ([traffic.md](traffic.md)), then `node scripts/copy-rendered.ts`.

Run `npm run render -- --only barriers` to draw the posts of the level crossings ([trains.md](trains.md)), or `--only bus-stops`
for the bus stops ([buses.md](buses.md)), then `node scripts/copy-rendered.ts`.

Run `node scripts/render-compact.ts` with Chrome and the development dependencies. Open `assets/rendered/compact/index.html` for the [two sheets](capacity.md#compact-buildings). The script reads `shared/city/compact.ts`, loads `compactModels.ts` in a separate render page and checks all nine model bounds against their plots. The masonry helper in `styles.ts` defaults to including a street entry. Pass false for the last argument when stacking a windowed upper section. Existing models keep their original entrances.

## Live quarter turn (prototype)

`scripts/render/build.ts` holds model placing and lighting, shared by the render page (`page.ts`) and the Harbour City live turn (`scripts/showcase/turn.ts`), so pictures and live frames come from the same models and lights. Its `files.url` lets the packaged preview serve embedded model files. `scripts/showcase/models.ts` lists the pieces behind each preview picture. After the move all 17 gallery sheets and every approved building image rendered byte-identical.

## Car parks in the cities

The car parks cars drive into are drawn empty, as `ground-<design>` models with their signs, trees, roof and houses as pictures of their own, paved and as rough dirt lots (`dirt-` before the name): `scripts/render/parkingPaved.ts`, `parkingDirt.ts`, the two houses in `parkingModels.ts`, places in `shared/city/parkingParts.ts` ([traffic.md](traffic.md)). The sheets below keep their example cars. A new look for them waits for approval: `node scripts/render-parking-look.ts` draws it.

## Parking comparison sheets

Run `node scripts/render-parking.ts` with Chrome, development dependencies and the car kit. Open `assets/rendered/parking-study/index.html`. Sheet 16 and the comparison renderer share `shared/city/parkingDesigns.ts` and `scripts/render/parkingModels.ts`. Each sheet shows three choices at a common zoom from the street and rear. Each model is checked against its site boundary. Cars illustrate scale. Stall counts, vehicle manoeuvres and garage circulation are outside this visual study.

| Sheet | Left | Centre | Right |
|---|---|---|---|
| [Small lots](images/parking-study/lots.png) | Pocket pair 1 × 1 | Garden lane 1 × 2 | Solar court 2 × 2 |
| [Integrated parking](images/parking-study/integrated.png) | Office side bay 2 × 1 | Workshop rear court 2 × 2 | Parking below studios 2 × 2 |
| [Multi-storey garages](images/parking-study/decks.png) | Brick ramp 4 × 3, three decks | Garden garage 5 × 4, five decks | Solar terminal 6 × 4, seven decks |
| [Large retail sites](images/parking-study/retail.png) | Supermarket 8 × 9 | Shopping centre 10 × 11 | Retail park 12 × 13 |

Retail parking alone occupies 8 × 6, 10 × 8 and 12 × 10 cells. Three additional cells of depth show the storefront and entrance. A central pedestrian path crosses the parking aisles. All twelve designs and footprints are approved. See the [generated parking comparison](access-review.md).

## Pictures of the new cities

`node scripts/render-city-art.ts [name ...]` draws every building the new cities use, from four sides, as
WebP in `assets/rendered/city/art/` (git-ignored), listed in `scripts/render/cityModels.ts`. The stations are
our own models (`scripts/render/stationModels.ts`): eight looks, each with platforms, halls, footbridges and
great sheds two to eight cells across. How the city uses them: [city-view.md](city-view.md).

Two panes that meet at a corner are two windows, by the way they face, and a pane's narrow side is part of
it. A building's paving lies flat: anything below the ground would cover the kerb of the street in front.

`node scripts/city-app-art.ts` then puts them in `client/public/art/city/`, and the 3D models they are made
from in `client/public/art/models/` (for the live quarter turn). Run it after drawing pictures again.
