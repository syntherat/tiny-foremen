# Art

## Plants and stones

All our own, drawn in code; no picture files. Effects, scaffolding and the maps are drawn in code too.

| Which | How | Where |
|---|---|---|
| Wild ones: trees, pines, palms, cacti, bushes, grass, flowers, mushrooms, rocks, reeds | real shapes with every leaf, lit and shaded, drawn once into one picture when the page opens; in the city they are flat cards that face you | `client/greenery.ts` (shapes), `client/nature.ts` (which ones and which colours a climate has), `client/three/plantSheet.ts` (the picture), `client/three/woods.ts` (the cards) |
| Planted ones: streets, parks, gardens, car parks, squares, tubs | light models; the material draws the leaves | `scripts/render/trees.ts`. They also stand in for the trees and planter of the Suburban kit |

## The modern kits

Part of the cities is made of Kenney's 3D kits, all CC0. Trains, ships, planes, vehicles, houses, stations, airports, people and plants are our own:

| Kit | Folder in `assets/` | Used for |
|---|---|---|
| City Kit (Roads) | `kenney_city-kit-roads` | roads, junctions, roundabouts, slopes, bridges, lights, signs |
| City Kit (Suburban) | `kenney_city-kit-suburban` | a few low buildings and extensions, planters |
| City Kit (Commercial) | `kenney_city-kit-commercial` | shops, offices, towers |
| City Kit (Industrial) | `kenney_city-kit-industrial` | factories, warehouses, chimneys, tanks, containers, turbines |
| Car Kit | `kenney_car-kit` | cars, vans and tractors that stand at depots and farms; the ones that drive are [our own](traffic.md) |

Ferries, ships and boats are [our own](sea.md).

Download them from kenney.nl and unzip each into `assets/` under the folder name above.

`npm run render` (`scripts/render-models.ts`) turns them into pictures for the review sheets, in the city's own view:
it serves `scripts/render/` with Vite, opens it in a headless Chrome (Google Chrome, or one
Playwright has downloaded), and draws each model with three.js through an orthographic camera
30 degrees up and turned 45 degrees, so the ground's diamonds are 2 to 1 like the city's tiles.

| Setting (`scripts/render/scene.ts`) | Now |
|---|---|
| `TILES_PER_UNIT` | 3: a road tile of the kits covers 3 by 3 town tiles |
| `KITS[...].scale` | each kit's units in road units, so everything is in proportion (cars 0.16, ships 0.3, people 0.35) |
| `SHARP` | 2: pictures are drawn twice the city's size |

A job (`Job`) is one picture: one model or a few placed together, turned to one of 4 sides (or
8, for people), with another of the kit's colour schemes (`skin`) or at a moment of an animation.
It writes `assets/rendered/parts/<id>.png`, each picture's size and ground origin in
`parts.json`, and the parts sheet (`sheet.html`, `sheet.png`) from the sections in
`scripts/render/sheet.ts`.

### Building scale study

The source rows live in `shared/city/designs.ts`. The shared catalogue exposes IDs and footprints. The render gallery adds pieces and vehicle placement.

[View the approved scale study and all 138 designs](buildings.md). The PNGs in `docs/images/buildings/` preserve the approved versions. Regenerating the local previews leaves this archive untouched. All four batches are approved for the [city plan](city-plan.md). The cities are built from them.

Run `node scripts/render-scale.ts` to draw `assets/rendered/scale.html` and `scale.png`.
The two rows share the town projection and scale. Only the street detail is magnified.
The builders, vehicles and road are as big as the cities show them.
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
| `scripts/render/siteModels.ts` | big building sites ([building-works.md](building-works.md)): excavator, bulldozer, roller, tipper, concrete mixer and pump, mobile and tower crane, the bare concrete frame, scaffolding, hoist, hoarding, site hut. A piece's `cut` (`scene.ts`) draws only part of a model: a building half up |

On the parts sheet, the flyover in "Junctions, avenues and flyovers" uses `road-slant-high`.
Its high end faces east at turn 0. For a north-south deck, turn the north ramp 3 times and the
south ramp once. The deck base sits half a road unit above ground, flush with the pillar tops.

The "Level 4 main roads and junctions" sheet (`npm run render -- --only avenues`) shows
`made-avenue`, its two transitions and `made-mini-roundabout`. At turn 0 the compact avenue
runs west to east. The merge widens from ordinary asphalt to four lanes, and the split
from four lanes to two parallel kit roads, half a cell either side of the centre.
Both transitions reverse with a half-turn. This section renders all four turns, including
the kit roundabout, high slope and wide pillar. Run `node scripts/copy-rendered.ts` afterwards.

### Footprints the page uses (`scripts/copy-rendered.ts`)

`node scripts/copy-rendered.ts` copies how big each piece of the kits is on the ground, in each of its 4 turns, into
`client/public/art/kenney/<kit>/origins.json`, with the kit's licence. The page lays out plots with it; the pictures themselves
stay in `assets/`. The list is in `shared/modernLooks.ts` (`allModernPictures()`), and `node scripts/render-models.ts --only buildings`
measures what is new in it.

| In `origins.json` | How it is found |
|---|---|
| `base`: the ground it stands on, `[x0, y0, x1, y1]` in tiles from its ground origin | the model's corners lower than 0.8 road units (so not a wind turbine's blades) |
| the picture's size and ground origin | for the review sheets |

How the street pieces stand (on screen N is the diamond's upper-right edge, E lower-right,
S lower-left, W upper-left): a street light's arm leans N at turn 0, W at 1, S at 2, E at 3 (`LIGHT_TURN`); a stop
sign shows its red face at turns 1 and 2 (it's drawn at 1). The gravel pieces open to the same sides as the kit's
(+x E, -x W, +z S, -z N), and the join has its asphalt E at turn 0. The parts sheet's section "Gravel streets"
(`node scripts/render-models.ts --only gravel`) shows them alone and put together.

Turn 0 faces +y (down-left on screen), 1 +x, 2 -y, 3 -x.

### Characters

Everybody is our own design ([characters.md](characters.md)). A picture that needs somebody for scale takes one of the building
crew: `person-hammer`, `person-shovel` or `person-plank` (`scripts/render/crewModel.ts`), as big as in the cities.

## Adding art

A wild plant: a shape in `client/greenery.ts`, then a line in the pools of `client/nature.ts`. A planted one: `scripts/render/trees.ts`.
Art by others: its licence next to its files in `client/public/art/`, and the credit in `README.md` and there.

## Compact comparison sheets

Run `node scripts/render-people.ts` to draw the twelve characters' sheets ([characters.md](characters.md)).

Run `node scripts/render-vehicles.ts` to measure the vehicles of the cities ([traffic.md](traffic.md)).

Run `npm run render -- --only bays` to draw the kerb parking and loading bays ([bays.md](bays.md)).

Run `npm run render -- --only rules` to draw the stop signs, stop lines and traffic lights ([traffic.md](traffic.md)), then `node scripts/copy-rendered.ts`.

Run `npm run render -- --only barriers` to draw the posts of the level crossings ([trains.md](trains.md)), or `--only bus-stops`
for the bus stops ([buses.md](buses.md)), then `node scripts/copy-rendered.ts`.

Run `node scripts/render-compact.ts` with Chrome and the development dependencies. Open `assets/rendered/compact/index.html` for the [two sheets](capacity.md#compact-buildings). The script reads `shared/city/compact.ts`, loads `compactModels.ts` in a separate render page and checks all nine model bounds against their plots. The masonry helper in `styles.ts` defaults to including a street entry. Pass false for the last argument when stacking a windowed upper section. Existing models keep their original entrances.

## Car parks in the cities

The car parks cars drive into are empty `ground-<design>` models with their signs, trees, roof and houses as models of their own, paved and as rough dirt lots (`dirt-` before the name): `scripts/render/parkingPaved.ts`, `parkingDirt.ts`, the two houses in `parkingModels.ts`, places in `shared/city/parkingParts.ts` ([traffic.md](traffic.md)). The sheets below keep their example cars. A new look for them waits for approval: `node scripts/render-parking-look.ts` draws it.

## Parking comparison sheets

Run `node scripts/render-parking.ts` with Chrome, development dependencies and the car kit. Open `assets/rendered/parking-study/index.html`. Sheet 16 and the comparison renderer share `shared/city/parkingDesigns.ts` and `scripts/render/parkingModels.ts`. Each sheet shows three choices at a common zoom from the street and rear. Each model is checked against its site boundary. Cars illustrate scale. Stall counts, vehicle manoeuvres and garage circulation are outside this visual study.

| Sheet | Left | Centre | Right |
|---|---|---|---|
| [Small lots](images/parking-study/lots.png) | Pocket pair 1 × 1 | Garden lane 1 × 2 | Solar court 2 × 2 |
| [Integrated parking](images/parking-study/integrated.png) | Office side bay 2 × 1 | Workshop rear court 2 × 2 | Parking below studios 2 × 2 |
| [Multi-storey garages](images/parking-study/decks.png) | Brick ramp 4 × 3, three decks | Garden garage 5 × 4, five decks | Solar terminal 6 × 4, seven decks |
| [Large retail sites](images/parking-study/retail.png) | Supermarket 8 × 9 | Shopping centre 10 × 11 | Retail park 12 × 13 |

Retail parking alone occupies 8 × 6, 10 × 8 and 12 × 10 cells. Three additional cells of depth show the storefront and entrance. A central pedestrian path crosses the parking aisles. All twelve designs and footprints are approved. See the [generated parking comparison](access-review.md).

## Models of the cities

Everything the cities show is a 3D model: a kit's, or one of ours made in code (`scripts/render/*Models.ts`, listed by name in
`scripts/render/cityModels.ts`). Ours need no files: the page makes them itself. `node scripts/city-app-art.ts` puts the kits'
in `client/public/art/models/` (it first checks that every file is there, and copies nothing if not). Run it when a design uses
a new one. How the city uses them: [city-3d.md](city-3d.md).

The stations (`scripts/render/stationModels.ts`) have eight looks, each with platforms, halls, footbridges and great sheds two to
eight cells across. Their roofs have seams, skylights, vents and lamps under them, the houses their name, clock, lamps, planters and sun panels;
the wooden and brick stations of young cities (`oldStationModels.ts`) have real bricks and tiles. A building's paving lies flat: anything below the ground would cover the kerb of the street in front.

## Pictures of the README

They are in `docs/images/readme/`: the heading, a short moving demo, six close-ups of what an agent does and six sights. The heading is
one picture, as GitHub shows no fonts of our own: the name in the Foremen letters, from blueprint to built, over a city that does the
same. Its `alt` text holds the name for screen readers and search. All are WebP, 3.4 MB together, from films of the 3D city, and show a made-up project; never
use a real one. `docs/images/{town,workers}.jpg` stay for the page of version 0.1.0 on npm, which shows them.
