# The town

> **The old town is no longer drawn** (removed 2026-12-23). A town is what the server keeps for each project: its
> files, folders and work, and the first plan its city grows from ([rebuild.md](rebuild.md)). For what is on
> screen see [city-view.md](city-view.md). Where a look is described below, it is how it was meant, for the record.

## Modern towns (`server/town/planned.ts`)

Every town is now built on its world's master plan (see [world.md](world.md), "Modern worlds").
The older layout below is still in the code and its tests, but no new town uses it.

| What | How |
|---|---|
| The world | `modernWorld(seedOf(project))`: big from the start, its islands not joined |
| The hall | the plot nearest the plan's start (a city plot if there's one), kept for the hall even while the root has no files |
| The gate | the stop where workers arrive and leave: the middle of the road cell in front of the hall's plot |
| A folder | takes the best free plot on the home island: nearest its parent folder's building (or the hall), plus 45 if the plot's character doesn't suit it (`wanted()`: big folders want city or industry, data want industry or farms, scripts and tests want industry, suburb or city). With the home island full, the nearest free plot on an island the plan has a bridge to |
| Its building | fills the plot but a ring of lawn; solid (`solid`), its door in the middle of the side facing the street (`front`); `desks` only lists its files, all at its middle |
| Streets | built when a plot is taken: from the road cell in front of it, along the plan's roads, to the nearest street already built (breadth first; over bridges on water too). A street runs through the cells' middle tiles |
| The next island | when the islands joined so far have fewer than 8 free plots, the plan's bridge to the next one is built (`addBridges()`; see world.md, "Modern bridges"); folders go there once the home island is full, then to any joined island |
| Joined up | everything built is joined to the stop by road. A street to a plot on another island goes over the plan's bridge (built ahead, or with it in a town saved before). Only plots you can drive to are given out, so an island only a ferry could reach stays empty, and in a very big project folders past the last such plot have no building |
| Paths | from the doorstep straight out to the street, then along it to the front cell's middle |
| Yards | each on a free plot facing south (gates are at the bottom), one tile in. The testing ground nearest the hall; the farm yards on big plots (industrial or farm), on a farm if that's at most 50 tiles further; a world with no big plot facing south gives them a small one |
| The outside road | after the yards: the plan's outside road is built from where it leaves the home island, joined to the streets, straight out over its bridge to the map's edge (`map.outside`, its middle line; also in `roads`) |
| The depot | the free plot nearest the outside road's start (a small one unless a big one is 30 tiles nearer), one tile in (`map.depot`: `rect`, `front`, `gate`); a path from outside its gate to the street. The walking grid blocks it. Drawn by `client/depot.ts`: concrete yard, wire fence, a loading shed with roller doors, a parked van |
| Structures and landmarks | earned as buildings go up (one for every third building, a landmark for every 60, `structuresEarned()` and `landmarksEarned()` in settle.ts), each on the free plot nearest the building that earned it, one tile in, facing its street (`front`), with a path to it; only while at least 25 free plots are left for folders. A landmark goes up to 150 tiles further for a big plot. See "Modern structures" |
| Growing | `growTown()` (grow.ts) does desks and emptied buildings as before, then `raiseModern()` for folders that need a building, and the structures they earn |
| Ferries | only the city has them ([sea.md](sea.md)) |
| Saved before the outside road | `withOutside()` adds the outside road and depot when the town is opened, on free land: nothing built moves |
| Saved with something missing | `mendTown()` runs when a town is opened: a yard that never found a plot gets one, whatever isn't joined to the stop gets its street, and the structures it has earned go up (if there's land to spare). Nothing built moves |

Saved towns from before (`TOWN_VERSION` 1) are laid out afresh, once (now 2).

## From files to a town (`server/town/layout.ts`)

- One building per folder that directly holds files; one desk per file, plus
  a few spare desks so new files fit (about one in five, at least one; a new
  folder made while you watch gets four).
- The town settles into the project's own natural island (see [world.md](world.md)):
  things are placed one at a time by `server/town/settle.ts`, each on the best free
  site near its relatives. Order: the pier and the harbour round it, the hall at the
  centre, the road between them, a statue, the yards, then each top-level folder's buildings (biggest first), each
  near its parent folder's.
- A site costs its distance, plus extra for water to fill and deep forest; never on a hill.
- Roads and paths wander (see world.md, "Ways"). Roads serve the hall, the yards and
  each top-level folder's first building; everything else gets a footpath.
- Isometric tiles are 32 by 16 pixels; a tile's depth is `x + y` (nearer is bigger).

## Growing (`server/town/grow.ts`)

Nothing built ever moves. A new file takes a free desk in its folder's
building; a full or new folder gets a new building, placed the same way as at the
start, with its own path; a deleted file frees its desk; an emptied building goes and
its lot stays cleared (it can be built on again). With no good land left, a new island opens,
joined by a big bridge, and the map gets bigger at its right and bottom edges (see world.md, "New islands"). The harbour's land is kept free,
as at the start (`Land.keepHarbour()` in `settle.ts`).

## Saved towns (`server/town/saved.ts`)

Each project's town is saved, so a restart never moves anything either.

| What | How |
|---|---|
| Where | `~/.claude/tiny-foremen/towns/<folder name>-<hash of its path>.json` (`TINY_FOREMEN_DIR` replaces `~/.claude/tiny-foremen`), outside the project so its git never sees it |
| When | when a town is first laid out, and each time it grows |
| On start | the saved town is loaded and grown by whatever changed while the server was off |
| Folder can't be read | the saved town is shown as it was, and not saved over |
| Broken file, or another `TOWN_VERSION` | a new layout, saved over it |
| Start afresh | stop the server, then `tiny-foremen fresh [path]` deletes the file |

Only the map is in the file (with its islands, bridges and harbour design). The land and the harbour are worked out again from it, so a
change to how either looks needs `TOWN_VERSION` raised, or old towns would stand in new
lakes. A test in `saved.test.ts` fails when they change, as a reminder. A folder that is
moved or renamed has a new path, so it gets a new island and a new town.

## Building kinds (`shared/kinds.ts`)

| Kind | When | Looks like |
|---|---|---|
| hall | the project root | stone, red hipped roof, clock tower with a flag |
| keep | code: server, api, hooks, routes, services, adapters... | grey stone, flat roof with battlements, flag |
| market | code: client, ui, web, components, pages... | light wood, bright gable roof, banners |
| guild | code: shared, lib, common, core, utils, types... | cream stone, mansard roof, two chimneys |
| workshop | other code | wood, gable or hipped roof, smoking chimney |
| library | mostly docs | cream stone, steep slate roof, bell turret |
| barn | mostly data or config | red wood, two-pitch roof, weathervane, hay outside |
| gallery | mostly media | warm stone, flat roof with skylights |
| shed | scripts, bin, tools | wood, lean-to roof |
| lab | tests, specs, e2e | pale stone, flat roof, observatory dome, aerial |

## Modern buildings (`shared/modernLooks.ts`)

A modern town's buildings are pictures rendered from Kenney's City Kit (and farm buildings made in its
style), picked by three things:

| What | From | Picks |
|---|---|---|
| use | the folder's kind (`shared/kinds.ts`): hall, code (keep, market, guild, workshop), docs, data, media, scripts, tests | which building |
| character | the district its plot is in (the master plan): farmland, village, suburb, city, industrial | its style |
| level | the work on its folder (`shared/work.ts`), 0 to 4 | how big and modern |

So a busy code folder in a city goes from a low brick block to a glass tower; in a village from a
cottage to a shop; on a farm it stays a barn, a bigger one. Round it, extras by character and level:
fields (bare, then young, grown, ripe), hay, a tractor, silos, a greenhouse, solar panels and a wind
turbine on a farm; trees, planters and parasols in villages, suburbs and the city; containers, tanks,
chimneys and solar panels in industry.

The picture is turned so its door faces the street (`pictureTurn`: the commercial and industrial kits
face the other way from the houses). Old props (barrels, crates) are left out round it.

**Where things go on the plot** (`shared/plotLayout.ts`). Each picture's ground (`base` in `origins.json`,
measured from the 3D model) says how much room it takes, so nothing overlaps:

1. The main building is scaled to fit its share of the plot (`ROOM` in `shared/modernLooks.ts`), at most 1.25 times its own size.
2. Each extra goes on the free ground nearest to where it would like to be (`u`, `v`), a bit smaller if it
   doesn't fit, left out if it can't.
3. All are drawn back to front.

Tests check every character, use, level and front: nothing touches, everything fits, no extra is left out.

**Lit windows.** Each picture's windows are in `windows.json` (see [art.md](art.md), "Windows and footprints").
At night about half of an idle building's are lit (`LIT_LATE`, the same ones every time), and all of a
busy one's. The lights are drawn over the night shade, so a window with another building, an extra or a
tree painted in front of it is left dark. None while it's being built.

**Smoke.** The chimneys that smoke are listed in `CHIMNEYS` (`shared/modernLooks.ts`), in the models' own
units, and turn with the picture (`chimneysOf`). A building with several puffs from one at a time.

## Modern structures (`shared/modernLooks.ts`)

What a modern town puts up besides buildings and yards, picked by its plot's district, in turn:

| District | Structures | Landmarks |
|---|---|---|
| farmland | wind turbines, water tower | botanic garden, stadium |
| village | bus stop, playground, water tower, fountain | botanic garden, stadium |
| suburb | playground, bus stop, fountain | stadium, botanic garden |
| city | fountain, monument, bus stop | TV tower, stadium |
| industrial | tank farm, radio mast, water tower, wind turbines | TV tower, stadium |

Each is a look (`lookOfStructure()`): a main picture and a few extras (trees, a parked bus, smaller
turbines or tanks), laid out on the plot as a building's are (`shared/plotLayout.ts`). The water
tower, turbines and tanks are City Kit pictures; the rest are made in `scripts/render/made.ts`. The crew
builds them: each picture rises from the ground in turn. They are drawn by
`client/structures.ts`.

## Modern streets (`shared/modernRoads.ts`)

Each road cell (3 by 3 tiles) the town has built gets a City Kit road piece, picked by which sides
its street goes out of: a rounded dead end, straight on, a bend, a T junction or a crossroads
(`pieceFor`). Two cells are linked where a road in `map.roads` steps from one into the other. Cells
on water are left to the bridges. Footpaths from doors and gates are paved strips. Nothing wild
grows on a street cell (`shared/decor.ts`).

**Streets upgrade with their district** (`streetsOf()` in `shared/modernRoads.ts`). Each street cell takes
the level of its district (`map.levels.districts`; a cell between districts takes the first one next to it),
up to its character's top (`STREET_TOP`: farmland 1, village 2, the rest 4):

| Level | Streets | Junctions |
|---|---|---|
| 0 | gravel (`made-gravel-*`, `scripts/render/made.ts`) | plain gravel |
| 1 | the kit's asphalt, kerbs and pavements | stop lines (`-line`), a stop sign on a corner |
| 2 | a street light every other cell (every cell on a main road) | zebra crossings (`-path`) |
| 3 | a street light on every cell, alternating sides | traffic lights at crossroads, stop signs at T junctions |
| 4 | two lanes each way on suitable main roads | busy crossroads can earn roundabouts or flyovers, others keep level 3 controls |

The outside road and the bridges are paved from the start. Where gravel meets asphalt there's a join piece
(`made-gravel-join`: gravel one side, the kit's asphalt the other): on the gravel cell if it runs straight on
into gravel, else on the asphalt cell if that runs straight on into asphalt; where neither can, the gravel
cell is paved too, so there's never a hard cut (a fixed rule). Main roads get curved lamps, streets square ones.

### Permanent level 4 streets

The server checks the plan on opening, growth and level changes (`withAvenues` in
`server/town/avenues.ts`). It adds decisions by cell to `map.streetUpgrades`. A busier
crossing later can earn its own upgrade without moving an earlier one. Version 2 saves
without this field keep their layout.

- A straight run needs at least three eligible main-road cells in one district. The first
  and last taper to two lanes total. Short blocks, future side streets, bends, water and
  gravel joins keep their existing pieces. With another three clear cells inside the run,
  two tapers spread the road into paired carriageways. Both verges must be free of buildings,
  reserved plots, streets, paths, hills and water.
- Until traffic arrives, a crossing's score counts main branches, up to twelve nearby path
  ends within five cells (one point per six), and a fraction fixed by the world seed and
  coordinates. At least two main branches and three points qualify. Higher scores get
  first pick. Leave three cells clear around special junctions. There is no quota.
- From 3.6 points, a through main road can pass over another main road or a busy through
  street. Both ramps must be straight and clear of door paths. The two roads must also
  connect around the crossing within nine cell steps. The crew can finish that route on
  dry planned roads in the same district (`Way.connector`). Groundwork lays surface roads
  before ramps and decks. The raised road uses the kit's slopes, four pillars and a deck.
- Other qualifying sites use the kit roundabout if its four approach cells are straight and
  the corners are clear. The kit picture covers all four arms. Otherwise a mini-roundabout
  stays within the crossing. Neither type has a traffic light.

These are street layouts. Vehicle routing through the junctions is future work.

## Work and levels (`shared/work.ts`)

The more work is done on something, the more developed it gets. The server counts the work
from the same events that move the workers (`server/project.ts`), keeps it in the saved
town (`map.work`), and puts the levels on the map for the page.

| Work | Counted from | Gives the level of |
|---|---|---|
| per folder | each edit (or write) of a file in it | its building (`building.level`) |
| per district (modern towns) | the highest level earned by the buildings standing in it, kept after demolition | the district (`map.levels.districts`), for its streets |
| the whole project | every edit | `map.levels.town`: the bridges and the next island, later |
| the whole project and outside trips | every edit, and each web research or install as `TRIP_WORK` edits | `map.levels.harbour`, later |

### Work done before (`server/town/past.ts`)

A project that was already big opens as a grown city. When its town is opened for the first time, the
work done before is counted once and `map.past` says from where. Each folder gets the larger of:

| From | Counts | For |
|---|---|---|
| history | one edit for each file changed in each commit (the newest 5,000, no merges) | a project in git; also repositories in its folders, or one that starts above it |
| size | one edit per file, and one more for every 2,500 bytes, up to 8 a file; pictures, lock files and other generated files count as one | no git, no commits yet, or one big import |

On top of that the whole project, not any one folder, gets 10 edits for each day it was worked on after the
first. That is its development age. A day counts if it has a commit, or if a file was last changed on it,
whichever gives more days. Time that merely went by counts for nothing.

Teammates' commits that are pulled later count too: [pulled-work.md](pulled-work.md).

What was measured is saved with the town as `map.measured`: files, folders, kilobytes, commits and days.
It happens by itself when a project is first opened, so there is nothing to set.

Only folders that are still there count. If git is missing, broken or takes over 10 seconds, size alone
decides. Nothing leaves the computer. A town saved before this gets it the next time it's opened: the larger of
its counted edits and its past stands, so no edit counts twice. After that only new work counts.

A level is 0 to 4 (`MAX_LEVEL`), and starts at these amounts of work (tune them in `shared/work.ts`):

| Level | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| a building (`BUILDING_STEPS`) | 10 | 40 | 120 | 300 |
| a district (`DISTRICT_STEPS`) | 40 | 150 | 500 | 1200 |
| the town, the harbour (`TOWN_STEPS`) | 50 | 200 | 600 | 1500 |

Work only goes up, so levels do too. A folder whose building goes and comes back keeps its
work. The work is saved 2 seconds after the last edit (not on every one), and when the
project closes.


## Yards

| Yard | For | Looks like |
|---|---|---|
| testing ground | test runs | planks, low fence; flashes green or red with the result |
| farmland | to-do lists | a crop row per item: seedlings, young corn, ripe golden corn, withered; a scarecrow (see [workers.md](workers.md)) |
| pasture | builds | meadow, tall fence, wandering sheep, cows, chickens |

In a modern town (`client/modernStructures.ts`, `YARD_LOOKS` in `shared/modernLooks.ts`) the testing ground is a
sports pitch with goals and floodlights, the farmland keeps its crop rows with a tractor parked in the back corner,
and the pasture has a livestock shed and hay at its back (`PASTURE_BACK`, a third of it: animals and workers
keep in front of it). A low metal fence goes round each, with a gap at the gate.

Installs and web research go to the harbour instead: quays, piers, warehouses and
ships (see [workers.md](workers.md), "The harbour").

Each yard has one gate (middle of its front side) with a path to the road.

## Decor (`shared/decor.ts`)

Worked out from the map alone, the same way every time, so the page and the
walking grid agree: way tiles, bridges, filled land, the wild things left standing
(`shared/wilds.ts`, minus lots, ways, and trees beside a road), small plants on the
open parts of lots, props against walls and in yard corners (block walking).

## Weather and light

`shared/weather.ts` turns the last 6 test runs and builds into a weather, which takes over the city's sky
([weather.md](weather.md)). `shared/daylight.ts` gives the light by the clock.
