# The world

Every project gets its own natural island (`shared/terrain.ts`), and the town is
built into it.

## Rules of the land

| Tile | Build on it? | Road or path over it | Walk on it |
|---|---|---|---|
| flat land | yes, its trees are cut down | yes | yes, except trees, rocks and props |
| water (lake, river, sea) | yes, but avoided: the lot is filled in | yes: it becomes a bridge | only on a bridge or a filled lot, once it's laid |
| hill | never: the town goes round | never | no |

- A **lot** is a thing's rectangle plus one tile all round (`lotOf()`). Buildings,
  yards and structures have one. Lots are cleared of trees; water in them is filled.
- A road or path tile on water is a bridge, unless it's inside a lot (then it's filled land).
- Nothing about this is stored: it's worked out from the map and the terrain.
- `map.world` is the seed, centre and radius. Same folder, same world, always.
- Coordinates: whole tiles, (0,0) top left, never negative. The map may only get
  bigger at its right and bottom edges. Nothing built ever moves.

## Who does what

| File | Does |
|---|---|
| `shared/terrain.ts` | hills, water, forests, biome of a world |
| `shared/wilds.ts` | which wild thing (tree, rock, flower...) stands on each tile |
| `shared/route.ts` | finds the way for a new road or path over the land |
| `server/town/settle.ts` | picks sites for buildings, yards and structures; lays roads and paths |
| `client/palette.ts` | colours per biome |
| `client/ground.ts` | the painted ground and water |
| `client/hills.ts` | hills as lit slopes |
| `client/nature.ts` | loads, recolours and places the nature kit's pieces |
| `client/structures.ts` | statues, windmills, lighthouses... |
| `client/groundwork.ts` | before a building goes up: felling, filling, laying the way |
| `client/crew.ts` | the builders who do it |
| `client/ways.ts` | roads, paths and bridges as smooth, worn, curving tracks |

## Ways

Roads and paths must look trodden, not planned: they wander a little, bend round
hills, trees and ponds, cut corners diagonally, and cross rivers square on where they're narrow.

- A `Way` is a chain of tiles, one step at a time (no diagonal steps), from a
  doorstep to the older way it joins. The drawing smooths it into a curve, at most
  about 0.7 tile from the tiles' middles.
- A road is drawn about 1.5 tiles wide, a path about 0.8. Only the chain's own tiles
  count as way (bridge over water, walkable). Trees beside a road are cleared too, and
  nothing is built on a tile next to a road.

## New islands (`server/town/isles.ts`)

When a growing town finds no site that's at most a quarter water (`MOST_WET` in `settle.ts`),
a new island rises next to one it has, instead of building on filled-in sea.

| What | How |
|---|---|
| Kept in | `map.world.isles` (seed, centre, radius each); all share the first one's biome |
| Size | radius 34 to 72: room for about half as many buildings again as the town has |
| Place | open sea, at least 9 tiles from any other coast, clear of everything built and of the ships' way in; the nearest to the middle of town |
| Kind | never watery, so there's land to build on |
| Old land | unchanged: a corner belongs to the oldest island it's on (`nearestIsle()` in `shared/terrain.ts`) |
| What goes there | new top-level folders start on the newest island; others go as near their relatives as there's land |
| Direction | right and down the map only: it can't grow up or left without renumbering tiles |

About one new island in three lies further off (at least 38 tiles of sea all round) and has no
bridge; so does any for which no bridge can be found. It gets a port (`map.ports`): a harbour of
its own random design and size on the best stretch of its coast, with a road from its pier
inland. A ferry (`map.ferries`) links it to another harbour: the one with a berth to spare (one is
always left for other ships) and the shortest way over the sea, at most 320 tiles. No later
island or bridge may shut a ferry in or send it a longer way round than that. The roads of such an island
join up among themselves and end at its port. See [workers.md](workers.md), "Ferries".

If there's no place for an island, it fills in sea as before. A brand-new town never
needs one: its first island is made big enough. Towns saved before this simply have one island.

## Big bridges (`client/bigBridges.ts`)

Most new islands are joined by a stone bridge (`map.bridges`): straight along x or y, three
tiles wide, 6 to 32 tiles of water. Arches on piers, parapets, towers at both ends, lamps that
glow at night. A road runs over its middle; nothing else may cross or join it. The crew lays
it tile by tile like any way.

About 6 in 10 of those at least 16 tiles long, with open sea on both sides, open for ships
(`opens`, `openingOf()` in `shared/town.ts`), like Tower Bridge: between two pairs of taller
towers on piers in the sea, two 3-tile leaves tip up. They're painted by the same code
as the bridge that's down, so it looks the same all the way. `Gates` runs it: a ship asks, the road closes, whoever is on it gets
off, it opens in 3.5 s, the ship sails through without stopping, it closes. Workers wait at the edge
(`mayStep()` in `townScene.ts`). It stays down at least 40 s between ships. Zoomed far out it still moves.

## The pier and the harbour

The pier runs straight out from the shore along x or y (towards the bottom of the
screen), 7 tiles past the last land, and ends at the gate. Round it is the harbour
(quays, finger piers, warehouses, different in every world: see [workers.md](workers.md), "The harbour").
`pierOf()` in `server/town/layout.ts` tries every line across the island along x and
along y and keeps the one whose harbour scores best (`planHarbour()`: berths, then
frontage, minus hills by the road in), the nearest to the shore at the bottom of the
screen among equals. Its land is kept before anything else is placed. (Until
2026-12-19 the pier was 4 tiles, straight down from the shore below the centre.)

## The land

- Six kinds: meadow, autumn, boreal, desert, tropics, blossom, picked by the folder's
  path. Each has its own colours, plants, and share of lakes, hills and forest.
- A wetness, also from the seed (`wetnessOf()`, `WETNESS` in `shared/terrain.ts`), scales the
  lakes and says whether there's a river:

  | Wetness | Islands | Lakes | River | Water inside the coast (median, radius 56) |
  |---|---|---|---|---|
  | dry | 6 in 10 | a few small ones, sometimes none | never | about 1% |
  | medium | 3 in 10 | some | half of them | about 5% |
  | watery | 1 in 10 | as many as the land allows | always | about 15% |

  Before this (until 2026-12-19) every island was "watery": median 14%, 9 in 10 above 8%.
- Values sit on tile corners (`Terrain`): water (above 0 is wet) and height, so shores
  and slopes are smooth. The sea goes on past the map: the background is its colour.
- The same folder always gets the same land. The island is sized when its
  town is first laid out, and keeps that size (the town is saved, see town.md, "Saved towns"); a
  project that outgrows it spreads to new islands.
  If hills shut in the very centre, the seed is moved by 1000: use `map.world.seed`.

## Structures (`client/structures.ts`)

A statue by the hall, then one structure for every third building or so, picked to suit
the land, of a kind the town has fewest of. Each has its own path. Sizes
(`STRUCTURE_SIDE` in `shared/town.ts`):

| Size | Kinds, and where they go |
|---|---|
| small, 2 by 2 | shrine (forest or hills), well (near the middle), beehives (open land) |
| 3 by 3 | lighthouse (sea), pavilion (lake or river), mine, watchtower, smithy (hills), stone circle, camp (forest), fountain, statue (near the hall), windmill, obelisk, greenhouse, smithy (open land) |
| landmark, 5 by 5 | one for every 60 buildings, a little further out: colossus (by the sea), castle (by hills), great tree (in forest), pyramid (desert) or amphitheatre (anywhere else) |
| docks, 4 by 4 | not put up by the town: the harbour's frontage blocks are drawn as docks (warehouse, container yard or transit shed, by where they stand). See [workers.md](workers.md), "The harbour" |

Sails turn, water falls, bees buzz, flags wave, the smithy's forge and chimney smoke; at
night lighthouses, runes, candles, lanterns and the colossus's torch glow. A replay leaves
out the structures and landmarks the town hadn't earned yet.

## Speed

Land, hills and nature art are painted once into textures. `skipUnseen()` in
`client/townScene.ts` leaves out what's off screen, small plants and floors when zoomed far
out, and the inside of closed buildings.

Zoomed out far (past the scale of the far view's picture, at most 0.45), the town is drawn
from one baked picture instead (`client/farView.ts`): walls, roofs, ways, trees, props and
hills, at up to 4096 pixels a side, never blurrier than the screen. Its tens of thousands of
images are hidden. What moves or glows stays live on top: workers, labels, window lights,
puffs, the night shade, the weather, structures' sails, water, flags, flames and lamps
(`StructureView.live`), and any building site, with its new way and filled tiles. A finished
site, or a changed map, makes the picture again (about 50 ms, once).

Measured for 220 buildings (75,000 objects), work per frame:

| View | Before | Now |
|---|---|---|
| Close up | about 10 ms | about 10 ms |
| Whole island | about 22 ms | about 7 ms |
| Whole island, a building going up | | about 8 ms (99% under 11 ms) |

This project (11 buildings): about 2 ms.

## Limits

- The far view's picture is still: a roof made see-through by a worker inside shows as it was
  when the picture was made, until the next change.
- Things right behind a tall hill are partly hidden by it.

## Modern worlds

Every town is now built on a modern world, big from the start and planned like a real
place (the town on it: [town.md](town.md), "Modern towns").

Level 4 streets use the existing master plan. The ground decoration pass in `shared/decor.ts`
keeps wild plants and rocks off the extra width of divided roads and full-size roundabouts.
See [Modern streets](town.md#permanent-level-4-streets).

### Shapes (`shared/worldShape.ts`)

`modernWorld(seed)` gives a `World` (with `modern: true`) and the map's size. The seed picks a shape:

| Shape | Share | Islands (radius in tiles) |
|---|---|---|
| one big | 25% | 140 |
| big and small | 25% | 122, 64 |
| two medium | 20% | 104, 96 |
| several medium | 15% | 84, 78, 72, 66 |
| big and a chain | 15% | 112, 48, 42, 36 |

- The first island is home: the town starts at its middle. The others are placed round it (a
  chain goes on from the last), 12 to 30 tiles of open sea from every other coast
  (`clearOfAll()` checks every point near enough to matter), as compact as they'll go.
- The map is moved so it starts at 0, with 12 tiles of sea beyond the furthest headland.
  About 380 by 380 tiles for one big island, up to about 540 a side.
- `modern` makes the land gentler: `Terrain` takes 0.7 off the biome's `hills`, so there are far
  fewer hills, and no island is wetter than "medium" (fewer lakes; rivers stay).

### The master plan (`shared/masterPlan.ts`)

`masterPlan(world, terrain)` draws the whole plan; `planOf(map, terrain)` keeps the last few. It also gives each cell's island (`isle`). Like the land it's worked
out the same way every time, so nothing is stored. It works on cells of 3 by 3 tiles: one
cell is one road piece of the kits (`TILES_PER_UNIT` in `scripts/render/scene.ts`).

| Step | How |
|---|---|
| Districts | seeds about 11 cells apart over the flat land, the start first; every buildable cell joins the nearest seed it can reach on its island, so hills and lakes make district edges |
| Character | the world's flavour (`flavourOf()`: mixed 60%, rural 20%, metro 10%, scattered 10%) and how far a district is from the start. Mixed: city at the start (and every district within 16 cells), suburbs next, then villages and suburbs, then farmland with villages. One industrial estate (two in metro), mid-way out, by the coast if it can be. Other islands: a village or suburb core, farms and villages. A mixed world always has farms |
| Main roads | a tree joining the districts' seeds, nearest first, found over the land (straight runs preferred, never hills; at most 5 cells of lake or river bridged, or 11 if nothing shorter will do) |
| Bridge sites | each other island joined by the shortest straight crossing (3 to 11 cells of water) to one already joined; one that can't be is left for a ferry (`ferried`) |
| Outside road | straight out from the home island to the nearest map edge, over open sea (to the mainland, off the map), joined to the main roads: the best such place that can be joined (a bit of coast cut off by hills would leave the town with no roads at all) |
| Harbour site | 10 by 4 cells on the home island's coast, open sea in front, about 25 cells from the start; kept free of streets and plots |
| Streets | a lattice per district by character, some stretches left out: city every 3 cells (blocks), industrial every 4, suburb every 4 (30% left out), village every 5 (half), farm lanes every 9 (half). Roads that don't join the outside road (or, on a ferried island, its main roads) are taken out |
| Plots | along every road, on one district's flat land, their whole front on the road: city, suburb and village 2 by 2 cells, industrial 3 by 3, farmyards 4 by 4. Each has the side it faces (`front`) |

About 300 to 400 plots a world, in about 50 ms.

`modernWorld(seed, grow)` takes an optional growth factor (1 for towns today; the new city planner uses 1.6, see `city-planning.md`).

`npm run plans` (`scripts/render-plans.ts`) draws eight worlds from above into
`assets/rendered/plans/` and `plans.html`: districts coloured by character, roads, plots with
their front, bridge sites, the outside road, the harbour's site and the start.
`--seeds 1,2,3` or `--project <folder>` draws others.


### Modern bridges (`shared/modernBridges.ts`, `client/modernBridges.ts`)

Where a modern town's roads cross water in a straight line, a modern bridge carries them (a bend
over water keeps the plank bridge of `client/ways.ts`). `crossingsOf(map, terrain)` finds them;
nothing is stored. The kind, length of the main span, towers and paint come from where the
crossing is, so every world has its own.

| Crossing | Bridge |
|---|---|
| the outside road (the big one) | a main span over the middle of the water, concrete viaducts either side, out past the map's edge (`BEYOND`, 16 tiles) where it fades into the haze; 2.6 tiles wide, four lanes, street lights, red lights on its towers at night |
| a street over a river or lake (small) | one kind end to end, 1.6 tiles wide |
| a link to another island (`link`: a street's crossing over the sea) | built by the agents, its look by the town's level (below) |

**Links to other islands, built by the agents.** When the islands joined so far have fewer than 8 free plots
(`BRIDGE_AHEAD`), the server builds the plan's next bridge site (`addBridges()` in `server/town/planned.ts`): the
street from its near end to the town, then straight over the water to the far shore. So it stands before anyone
needs it, and folders go across once the home island is full. It's built whatever the work done: the town needs
the land. What it looks like follows the town's level (`map.levels.town`, the project's edits), through
`bridgeTier()` and `designLink()`:

| Town level | Tier | Bridge |
|---|---|---|
| 0, 1 | 0 | two lanes, 1.6 tiles wide: a `beam` bridge up to 6 tiles of water, else a `boxGirder` |
| 2 | 1 | four lanes (`wide`, 2.6 tiles), street lights: a `boxGirder`, or a `truss` on some from 8 tiles |
| 3, 4 | 2 | its landmark: a main span (stayed, suspension, arch, truss or box girder, by length) with viaducts either side, as the outside road's |

The design at each tier comes from the crossing's place, so it's the same every time. On the page
(`client/townScene.ts`): a new link gets a site of its own (`bridge:` and `crossingKey()`), and the crew lays it
with the groundwork as any way. When the tier goes up, every link gets an upgrade site: it keeps its old look
(`bridgeLevel`) until its crew starts, then the new bridge goes up over the open deck from one end to the other
(`build()` and `crewAt()` of the view), the crew working at its front. Not on a replay's start or end, or a jump.

Not yet: lifting or swinging links for ships, and a harbour and ferry for an island no bridge can reach (`ferried`).

| Kind | What | Picked for |
|---|---|---|
| `suspension` | two portal towers, main cables, hangers, anchorages | the outside road, 18 or more tiles of water |
| `stayed` | cables fanned straight from towers (`h`, `a`, or one `mast` on a small one) | the outside road; small ones from 9 tiles |
| `tiedArch` | steel arches either side over the road, hangers, braces across | both, from 5 tiles |
| `truss` | steel trusses either side, a zigzag between two chords, pier to pier | both, from 5 tiles |
| `boxGirder` | a deep painted steel box on a few big piers (the whole crossing) | the outside road |
| `viaduct` | a concrete deck on pairs of columns | the outside road's approaches |
| `deckArch` | a concrete arch under the deck, thin columns up to it | small, up to 14 tiles |
| `beam` | low concrete beams on wall piers | small (always under 4 tiles) |

Steel is painted one of seven colours (`PAINTS`). Where the deck meets land there's a concrete
abutment. The trucks drive the big one in their lanes; the big one never gets a middle mast.

Drawing: places are (a, c, z), tiles along the line, tiles across (+ faces you), pixels up. Each
tile of the line gets its own pieces in layers: what's under the deck and the deck itself lie
flat (behind everything standing), the far side is behind a truck on the deck and the near side
in front. Long things (cables, chords, arches) are cut tile by tile. The pieces are filed under
their tile like the old bridges', so the groundwork lays them bit by bit.
