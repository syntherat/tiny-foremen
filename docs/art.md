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
- The worker: feet at (128, 456), drawn 1.5x; 8 directions; animations Run
  (10 frames), Pickup (10), Idle (1). `client/heads.ts` has where its head is in every frame.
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
| `scripts/render/made.ts` | farm buildings (barns, silos, grain silos, greenhouses, a livestock shed, hay bales, fields at four stages) and buses, from simple shapes in the kits' colours; used as kit `made` |
| `scripts/render/people.ts` | faces: the kit's eyes and mouth are small dark shapes in front of the head; `setFace()` takes them off and puts on one of 8 expressions (neutral, focused, determined, happy, frustrated, worried, expectant, sleepy), on the head's bone. Characters with a visor or no such shapes keep their own face |
| `scripts/render/people.ts` | moves the kit lacks (read, type, hand up, cheer, sleep): a kit animation as the base (`MOVE_BASE`), then some of the 7 joints set by hand (`pose()`), with props such as the book | `--only <section>` renders one section again. Nothing it makes is in git yet.

### Rendered pictures the town uses (`scripts/copy-rendered.ts`)

`node scripts/copy-rendered.ts` copies the rendered pictures the page uses, each in its 4 turns, into
`client/public/art/kenney/<folder>/` with the kit's licence and `origins.json` (each picture's size and
ground origin). They're drawn at half size (`SHARP`). So far:

| Folder | Pictures | Used by |
|---|---|---|
| `kenney/cars` | `cars-van`, `cars-delivery`, `cars-delivery-flat` (Car Kit) | the outside road's trucks and the depot's parked van (`client/trucks.ts`, `client/depot.ts`) |
| `kenney/cars` | `cars-tractor` | a farm's extras at level 2 |
| `kenney/suburban`, `kenney/commercial`, `kenney/industrial`, `kenney/made` | every building and extra a modern town uses (`allModernPictures()` in `shared/modernLooks.ts`) | `client/modernBuildings.ts` |
| `kenney/roads` | straight, bend, T junction, crossroads, rounded end | `client/modernRoads.ts` |

They're rendered by the sheet's `buildings` section (`node scripts/render-models.ts --only buildings`), which
takes the list from `shared/modernLooks.ts`, so adding a picture there is enough. With python3 and Pillow,
the copies are shrunk to 256 colours (`scripts/render/shrink.py`): about 7 times smaller, looking the same
(all of them come to about 2.6 MB).

Turn 0 faces +y (down-left on screen), 1 +x, 2 -y, 3 -x.

## Adding art

Download the pack, add the pieces to the lists in `scripts/copy-art.ts` and
`client/art.ts`, run the script (its top comment lists the flags), and add
the credit to `README.md` and this doc.
