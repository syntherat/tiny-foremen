# The town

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
| Not yet | ferries, new islands |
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

## Building kinds (`shared/kinds.ts`, drawn by `client/buildings.ts`)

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

What each kind keeps (its topper, and for most its roof shape) says what it is. The rest
varies (`client/looks.ts`), so a big town isn't 200 copies of one house:

- By quarter: the island is split into quarters about 32 tiles across (the nearest of
  points scattered one per 32-tile square). Each quarter has its own two roof colours, wall
  material and tint, and one or two favourite roof shapes, so neighbourhoods differ but
  belong together. Not by top-level folder: the layout puts each one in a ring round the
  last, so folders make rings, not neighbourhoods.
- By land: colours and habits that suit it. Meadow reds, browns, moss and slate; autumn
  rust and ochre; boreal dark slate and pine, steep roofs; desert terracotta and sand,
  adobe walls, many flat roofs, low pitch; tropics thatch colours, steep hipped roofs;
  blossom pastels.
- By the folder's name: which of the quarter's colours (and a touch of weathering), and
  for workshops which roof: gable, hipped, steep, saltbox (ridge to the back), cross gable
  (a second gable facing you), or flat. Extras: dormers (only on roofs steep enough, along
  the front slope), a tower at the back corner (about 1 in 8 workshops and markets), an
  awning over the door, and where the chimney stands.

Workshops (code folders whose name says nothing) vary most; the other kinds vary in colour
and extras only. Storeys: 1, 2 from 12 files, 3 from 30 (hall and keep at least 2).
Inside, one item per file by kind: code a workbench, docs a bookcase, data a
crate, media a display case, other a barrel.

## Modern buildings (`shared/modernLooks.ts`, drawn by `client/modernBuildings.ts`)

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
tree painted in front of it is left dark (`paintedOver()` in `client/townScene.ts`). None while it's being built.

**Smoke.** The chimneys that smoke are listed in `CHIMNEYS` (`shared/modernLooks.ts`), in the models' own
units, and turn with the picture (`chimneysOf`). A building with several puffs from one at a time.

## Modern structures (`shared/modernLooks.ts`, drawn by `client/modernStructures.ts`)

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
builds them: each picture rises from the ground in turn. Old towns' structures are drawn as before
(`client/structures.ts`).

## Modern streets (`shared/modernRoads.ts`, drawn by `client/modernRoads.ts`)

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
cell is paved too, so there's never a hard cut (the user's rule). Main roads get curved lamps, streets square ones.

On the page (`client/townScene.ts`), a district that goes up a level keeps its old streets until its crew
comes (`streetLevels`, a site `streets:<district>`); then the cells whose look changed (`streetsChanged()`
in `client/modernRoads.ts`) are re-laid by the groundwork, from the first, signs and lights with them.

After dark, square and curved lamps cast a warm halo at the bulb and a soft pool towards the middle
of the road. Each glow follows its post's position and visibility during construction. The glows stay
live when the distant view is cached, so the clock and N key still control them.

### Permanent level 4 streets

The server checks the plan on opening, growth and level changes (`withAvenues` in
`server/town/avenues.ts`). It adds decisions by cell to `map.streetUpgrades`. A busier
crossing later can earn its own upgrade without moving an earlier one. Version 2 saves
without this field keep their layout. Replays use the saved pieces when their district reaches 4.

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
project closes. A level that goes up sends the map to the pages again.

On the page, a building's name has a star a level (`docs ★★`), and the tooltip says its
level. What each level looks like: see "Modern buildings" above.

## Building it (`client/construction.ts`)

First the land is made ready, over about 12 seconds (`client/groundwork.ts`): a crew of
small builders, the cast's `worker` in its own hard hat (`client/crew.ts`, not agents: no name tags; they hammer at trees and buildings, and bend down with a shovel to fill and lay) lays the
way there, felling the trees in front of it and laying bridges plank by plank, clears
the lot, and fills in any water on it. Props and flower beds come when the building is done.

Workers can't walk on a bridge plank or a filled tile before it's laid: the scene keeps a
second walking grid with those tiles closed (`Groundwork.unlaid()`, `closeTiles()` in
`shared/grid.ts`). A worker goes round them if there's another way; if not, it walks up to
the last finished tile and waits there, standing, until the next one is down.

Then it goes up in stages over about 18 seconds (faster in a fast
replay): rope and pegs, the floor, walls storey by storey inside scaffolding,
the roof, then its items. Several new buildings queue one after another.
A new file in a standing building drops in with a bounce.

A building that goes up a level is upgraded the same way, on the building as it stands
(`Construction` with `upgrade`): the crew comes, scaffolding goes up round it, the roof
comes off, the top storey is re-laid piece by piece in puffs of dust, and the roof settles
back on. Its name shows `⬆️` and how far along it is. Upgrades queue with the new buildings.
A modern building's old look stands while the scaffolding goes up, then the new look fades in over
it and rises from its lower 40%; what stands round it hops into place last.

A building that goes up several levels is built through each of them, one after another with a short
breather, so every look is seen (`Upgrade` and `climbsBetween()` in `client/townScene.ts`). Work done
while it's going up adds to the levels left. It shows its old level until the crew starts.
Not when a replay starts or ends, or on a jump: those towns show the levels of another time.

## Yards

| Yard | For | Looks like |
|---|---|---|
| testing ground | test runs | planks, low fence; flashes green or red with the result |
| farmland | to-do lists | a crop row per item: seedlings, young corn, ripe golden corn, withered; a scarecrow (`client/farm.ts`, see [workers.md](workers.md), "The plan field") |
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

## The minimap (`client/minimap.ts`)

Bottom right: the town (ground, roads, yards, roofs in their colours), a dot
per worker in its team colour, and a box for what the camera shows. Click or
drag on it to look there (this turns follow mode off; W turns it back on).

## Seeing through

A building goes see-through only while its drawn walls or roof would cover a
worker, or while it's under the mouse.

- What it covers: `boxOutline()` (`client/iso.ts`), a six-sided outline of the
  building on screen (its raised top diamond joined to the base's near corners),
  up to the roof's top. Tighter than a bounding rectangle, which also took in
  the empty corners beside the building. Hovering uses the same outline.
- A worker is covered when its feet, middle or head (`WORKER_HEAD`) is inside the
  outline and it stands inside or behind the building. A covered worker in front
  is drawn over the roof instead.
- It fades to `FADED_ALPHA` (0.4, so the roof's shape stays readable) quickly,
  stays faded `FADE_HOLD_MS` after it last hid someone, then comes back slowly
  (`FADE_IN_SPEED`), so a worker walking past doesn't make it flicker.
  (`fadeBuildings()` in `client/townScene.ts`.)

## Weather (`shared/weather.ts`, drawn by `client/weather.ts`)

The sky follows the last 6 test runs and builds this page saw (a page opened
fresh starts sunny):

| Results | Weather |
|---|---|
| none, or all passed | ☀️ sunny |
| the last passed, an earlier one failed | ⛅ cloudy |
| the last failed | 🌧️ rain |
| the last two or more failed | ⛈️ storm (lightning every 4 to 9 s) |

- `weatherTint()` multiplies the daylight tint, so clouds darken day and night alike.
- Rain is a pool of streaks over the camera's view, the same size on screen at
  any zoom, fading in and out over a second. It's drawn just above the night shade.
- The panel shows the weather next to the worker count.

## Ruins (`shared/ruins.ts`, drawn by `client/ruins.ts`)

A deleted file leaves a pile of rubble on its desk's spot; a deleted folder,
rubble across its building's lot. Ruins last 90 s, then fade. Hover one for
"ruins of ...".

- Worked out by `ruinsBetween(before, after)` when a new map arrives.
  `ruinCovered()` says when the land is reused: a new desk on the tile, or a
  building of another folder over it. (A deleted file's rubble sits inside its
  own building, which still stands, so that alone doesn't clear it.)
- More than 40 spots at once (`MAX_RUINS`) is a branch switch, not a deletion: no ruins.
- Not when a replay starts or ends (its town leaves out files it will build;
  `isReplayTown()` in `client/townScene.ts` spots it by `planned`), and a
  replay jump clears them.

## Day and night

The light follows the real local time (`shared/daylight.ts`, `lightAt()`):

| Time | Phase | Tint | Idle windows |
|---|---|---|---|
| 20:30 to 5:00 | night | dark blue | glow |
| 5:00 to 8:00 | dawn | blue to warm to none | fade out |
| 8:00 to 17:30 | day | none | dark |
| 17:30 to 20:30 | dusk | none to warm to blue | fade in |

- Between the times in `KEYS` the colour and the glow change smoothly.
  The scene checks the clock once a minute.
- The tint is one rectangle over the camera's view, with a MULTIPLY blend
  (white changes nothing). It sits above the town and workers, below puffs,
  labels, bubbles and the panel (`SHADE_DEPTH` in `client/townScene.ts`). The
  minimap is not tinted.
- Window lights: a busy building's are full and flicker; at night an idle
  building's shine at `NIGHT_WINDOWS` times the glow. While it's dark they're
  drawn above the tint, so they glow instead of being darkened.
- N cycles auto, day, night. The choice is kept in the browser's
  `localStorage` (`tiny-foremen-light`), so it stays across reloads and
  trips. The panel's hint shows the mode (and the phase, on auto).
