# Workers

## Events to actions

| Claude Code event | `WorldEvent` | The worker |
|---|---|---|
| `SessionStart` | enter | the lead walks in from the gate to the root building |
| `SubagentStart` | enter | a helper walks in to its lead |
| `PreToolUse` Read, Grep, Glob | read | walks to the file's desk, reads (📖) |
| `PreToolUse` Edit, Write, NotebookEdit | edit | walks to the file's desk, builds (🔨) |
| `PreToolUse` Bash, a test command | test | goes to the testing ground (🧪) |
| `PreToolUse` Bash, a build | build | goes to the pasture, tends the animals (🐑) |
| `PreToolUse` Bash, an install | install | a ship brings the packages: waits on the pier beside it (⚓) |
| `PreToolUse` WebSearch, WebFetch | research | a small boat brings the page: waits on the pier beside it (⚓); in a modern town with no harbour yet, a van goes out on the outside road and it waits at the depot (🚚) |
| `PreToolUse` TodoWrite, TaskCreate, TaskUpdate, `update_plan` | plan | goes to the farmland and sows its to-do list (🌱) |
| `PreToolUse` Bash, anything else | run | types it where it stands (⌨️) |
| `PostToolUse` / `PostToolUseFailure` | done (`ok` true / false) | finishes; a failure shows ❌ |
| `PermissionRequest` | ask | hand up (✋) |
| `Stop` | idle | the lead rests (💤) |
| `SubagentStop` / `SessionEnd` | leave | a helper / the whole team walks out |

Which commands count as tests, installs or builds: `shared/commands.ts` (tests: jest,
pytest, `npm test`, `go test`...; installs: `npm install`, `pnpm add`, `pip install`,
`uv sync`, `cargo add`, `go get`, `brew install`...; builds: `cargo build`, `make`, `tsc`,
`npm run build`...). A chained command counts if any part does. An install's size
picks its ship (`installSize()`): named packages, fewer than three, are medium;
a whole install (`npm install`, `npm ci`, `pip install -r ...`) or three or more
names is large. A web search or fetch is small.

## Modern towns

- Buildings are solid: for a file, a worker goes to its building's doorstep (`doorstepOf()` in
  `shared/town.ts`), or the tiles beside it, and doesn't go in. The walking grid blocks the whole building.
- Workers arrive at and leave from the stop on the hall's street (the map's gate).
- There's no harbour until the agents build it (`harbourOf()` gives none for a modern map
  without `harbour`), so no ships come in for work: installs and web research go by road (below).

## The outside road's trucks (`client/trucks.ts`, `shared/outside.ts`)

Until a modern town has its harbour, what comes from outside comes by road.

- The worker walks to the depot (`map.depot`, see [town.md](town.md), "Modern towns") and waits
  beside its gate (`Targets.atDepot()`: the tiles either side of it, not in the gateway), with 🚚 in its bubble.
- A truck leaves the gate the moment the job starts: a van for a search or fetch, a box truck for
  a few packages, a flatbed for a whole install (the same sizes as the ships). `truckRoute()`:
  out of the gate, down the depot's path, along the streets (breadth first) to the outside road,
  over its bridge, and 16 tiles past the map's edge, where it fades out.
- It stays away while the job runs (at least 1.5 s), then drives back on the other side of the
  road. At the gate a crate hops to its worker if it's still waiting, and the truck drives into
  the yard. A worker's next job sends a new truck; the old one comes back on its own.
- 9 tiles a second, up to speed in 1.2 s, slowing for the last stretch home. Each page has its
  own trucks: nothing is stored. A replay jumping ahead puts the truck straight out of sight.
- The pictures are Kenney's Car Kit, rendered (see [art.md](art.md)); the right one of four
  turns for the way it heads.
- The roaming ships keep clear of the bridge's part past the map's edge (`shared/seaLanes.ts`).

## A modern town's harbour, built by the agents (`server/town/planned.ts`, `grownTo()` in `shared/harbour.ts`)

A modern town starts with none. The first time the harbour's level reaches 1 (`shared/work.ts`: the
project's edits plus three for every outside trip, 50 in all), the server builds it (`withHarbour()`,
run with the levels in `server/project.ts`):

- on the plan's kept harbour site (`shared/masterPlan.ts`): its main pier runs out to sea from the
  middle of the site's shore (`map.harbourAt`: `landing`, `out`), and its design is picked from the world's
  seed (`map.harbour`);
- a road runs from the pier's end back over the site to the nearest street (built if it isn't yet),
  so it's joined to everything else;
- its design (`map.harbour`) is medium, large or massive: what it can grow into. It grows with the harbour's level: a jetty at 1, up to 2 finger piers at 2, 4 at 3, all its design's
  at 4, with more quay and a second row of warehouses at 3 and breakwaters at 4, always within
  13 tiles of the main pier (the site's width);
- the crew builds it, and each time it grows (`client/townScene.ts`, the site `harbour`): first the road to it (groundwork),
  then the stone laid in 12 pieces from the landing outwards (an upgrade lays only what's new), then its warehouses go up,
  then bollards, lamps and breakwaters (`build()` and `crewJob()` of the harbour's view, `client/harbour.ts`);
- its ships are modern (`client/ships.ts`): speedboats, workboats and fishing boats for searches; tugs and tow boats for
  a few packages; feeder, container and cargo ships for an install: the Watercraft Kit's, as pictures turned the four
  ways a ship lies in the harbour, as long as their size says and no broader than clears their pier. No smoke.
  The kit's ships point their bows to +y in their own turn 0 (the pointed end; the cargo ships' bridge is forward);
- its frontage is modern too (`drawModernDock()` in `client/modernStructures.ts`, `DOCK_LOOKS` in `shared/modernLooks.ts`):
  a long warehouse with loading doors (City Kit industrial `s`), a container crane with its stacks (`made-container-crane`),
  a curved-roof transit shed (`j`), a sawtooth timber shed (`k`), or tanks, facing the quay, with shipping containers.
  A container crane's picture is its portal and boom only: its trolley, ropes, spreader and load are drawn in code
  (`CraneLoad`), in kit units so they're in proportion. While a ship unloads, every 7 s: out along the boom, down,
  up with a container, back, down onto the quay, up empty; idle, it parks part way out; The harbour's paving (`pavedOf()` in `shared/harbour.ts`) has no road pieces on it: the street
  stops where the stone starts, and the road in's own tiles are paved where no road piece covers them;
- ships out at sea are modern too (`client/rovers.ts`, `MODERN_ABOUT`): fishing cutters, speedboats, workboats, tugs,
  tow boats and cargo ships, drawn from 8 pictures an eighth of a turn apart (the `-h<n>` half turns, rendered for ships
  only), so they sail any way. An old town keeps its steamers;
- a ship's wake (`client/wake.ts`, both in the harbour and at sea) is drawn as a real one looks from above: a soft, paler
  band of churned water behind the stern with foam streaming out of it and scattering as it thins, the arms of the V
  (about 20 degrees) as uneven rows of short feathered crests, faint transverse arcs across the track, and a curl at the
  bow; all of it longer, brighter and with its waves further apart the faster the ship goes;
- from then on, research and installs go by ship as below, and the trucks stop; the main pier is
  paved stone like the quay (not a bridge), and a replay of a time before it was built shows none.

- once it's built, the trucks keep the small jobs when it's full: a search or fetch goes by road (the worker waits at the
  depot) if every berth has a working ship or a queue (`Fleet.full`; a parked ship makes way, so it doesn't count).
  Packages and installs still wait for a ship.

Not yet: modern ferries (a modern town has none yet). A lamp's glow can show at night on a pier still to be laid.

## The harbour (`shared/harbour.ts`, `client/harbour.ts`, `client/ships.ts`)

Whatever comes from outside comes by sea, to a working harbour built round the pier.

- Every harbour is different, from a seed (`shared/harbourDesign.ts`), and kept on the map (`map.harbour`):

  | Size | Share | Piers | Docks behind |
  |---|---|---|---|
  | jetty | 16% | the main one only | none or a shed |
  | small | 24% | 2 or 3 | one row |
  | medium | 28% | 4 or 5 | one row, sometimes two |
  | large | 20% | 6 to 8 | often two rows |
  | massive | 12% | 9 to 11 | two rows |

  It also picks: how many piers go each side, how far apart (5 to 8 tiles) and how long (7 to 11),
  by one idea (all alike, longer or shorter outwards, by turns, any); how long the quay is; timber or
  stone piers; how light the stone is; which docks, and which places stay open yards; and
  breakwaters of boulders with a beacon at the end.
- The layout, in tiles (k) out from the shore and (j) along it, from the main pier's
  landing: the main pier (the gate road's last 7 tiles, planks, ending at the gate); the
  finger piers, wherever there's open sea for them and their ships; a quay 2 tiles deep
  joining them; and behind it one or two rows of frontage blocks (4 by 4) either side of the
  road in. `planHarbour()` works it all out from the design, the pier and the land, and
  `pierOf()` in `server/town/layout.ts` tries every line across the island and keeps
  the pier whose harbour has the most berths and frontage. What fitted is what's saved
  (`settled()`), so a harbour never changes later.
- A town saved before designs gets one when it's next opened (`server/town/harbours.ts`): same
  pier, clear of everything built, never fewer berths than it had; else it keeps its old one (`CLASSIC`).
- Berths: each side of each pier with open sea, 3 tiles deep, for its whole length.
  From 2 at a jetty to about 22.
- Frontage blocks are drawn as docks structures (`client/structures.ts`), one of five
  kinds: a timber yard with a swinging derrick, a tank yard with a pump house, a brick warehouse with a steam crane, a container yard
  with a yellow gantry crane whose trolley runs over the stacks, or a saw-tooth
  transit shed with loading doors and a hand crane. Their cranes work hard while a
  ship unloads for a worker.
- The quay and fingers (`client/harbour.ts`) are dressed stone paving, with stone walls
  dropping into the water on the sides you see, a weedy waterline, bollards along the
  piers, and a lamp at each pier's end that glows at night. Workers walk on them
  (`shared/grid.ts` opens them); the frontage blocks walking; no trees grow in the
  harbour, and the server keeps its land for it (`Settler.addHarbour()`).
- Ships, the age of steam and early motor ships (about 1900 to 1930), no sailing
  ships. The job's size picks the size, the job itself which ship
  of that size: small: steam launch, motor runabout, pilot boat; medium: steam tug,
  steam lighter, paddle steamer; large: coastal steamer, tramp freighter, cargo liner.
  Drawn in code, scaled up from base drawings (`SCALE`): 2.8, 3.9 and 6 tiles long,
  with portholes, a painted sheer line, real paddle wheels on the paddle steamer (rims, spokes and boards, turning faster the faster it sails, still when tied up), deck planking and rails, cabin windows, an
  anchor, and lifeboats on the big ones.
- About 40% of the berths have a ship lying at them (parked), from the outermost in.
  Every 15 to 35 s one of them puts to sea or another comes in to park, so the
  harbour is never still. A berth always stays free for work.
- When an install or web research starts, its ship sails in from 18 tiles out (fading
  in), to a free berth nearest the main pier; if none is free, a parked ship makes way;
  if all are working, it waits in a queue out past the piers.
- The worker walks along the quay and out onto that berth's pier, and waits beside the
  ship (⚓), facing it. While it's tied up, crates hop from its deck onto the pier.
- When the tool ends, the ship stays at least 1.5 s, then turns about and sails out:
  unloaded if it went well, with its cargo still on deck if it failed. A job done
  before its ship's turn came: the ship leaves the queue and goes. The worker carries
  a crate of what came in to wherever it goes next.
- Other ships and boats roam the open sea, with no job here (`client/rovers.ts`): 3 to 12 of them,
  by how much sea there is, of all kinds, and fishing boats, which stop to fish. They sail the
  sea lanes (`shared/seaLanes.ts`: 3-tile squares of sea, clear of land, the harbour and bridges,
  also a little past the map's edge), bear right to pass each other, and 4 trips in 10 go through a
  bridge that opens, if there is one (see [world.md](world.md), "Big bridges").
- An island without a bridge has a harbour of its own (`harboursOf()`), with its own ships (a `Fleet`
  each). A worker's ship comes to the harbour on the land it's on, and a worker that
  goes home leaves by the nearest pier.
- Steamers puff smoke while they move; moving ships leave a wake. Hover a ship, a
  pier, the quay or a frontage block for what it is.

## Ferries (`client/ferries.ts`, `shared/journey.ts`)

Paddle steamers that carry workers to the islands with no bridge, one for each (`map.ferries`).

- A journey (`planJourney()`) is a walk, then perhaps a ferry and another walk, and so on: the fewest
  crossings between lands (`landsOf()`: islands joined by bridges are one land).
- The worker walks to the ferry's berth and waits, looking out to sea. The ferry takes everyone there
  aboard, backs out past the piers, crosses over the sea lanes (`ferryLinks()` in `shared/seaLanes.ts`),
  and docks bow first. If it's at the other end it comes over for whoever waits.
- With somebody aboard or waiting it hurries: about 7 seconds over the open sea, at 9 to 26 tiles a second.
  With nobody it still crosses now and then (every 40 to 90 s), slowly.
- A new order while aboard: it lands first, then goes on from there (back by the same ferry, if need be).
- It doesn't sail before the crew has laid both piers; workers wait on the pier till then.
- Ferries and roaming ships share their drawing and steering (`client/vessel.ts`).

## The plan field (`shared/plan.ts`, `client/farm.ts`)

The farmland shows a session's to-do list. Claude Code keeps it with TodoWrite (the
whole list each time), TaskCreate and TaskUpdate (one item at a time, by id), or, in
the desktop app, `mcp__ccd_turn__update_plan` (the whole list, or a step on:
`advance`, `done`, `start`). The adapter turns each call into a `PlanChange`; the
server's `PlanBook` (one per project) applies it to the session's list and puts the
whole list on the event as `todos`, so a page always gets a full list. The roster keeps
each session's latest plan event for pages that connect later.

- Each item gets a run of tiles inside the fence, in order from the back row (every
  other item a shade darker): pending is sown (seedlings), in progress is growing
  (young corn), completed is ripe (tall golden corn), dropped is withered (brown).
- Dropped: an item that's gone from a new list without being done, or a task deleted.
  It shows until the next new list.
- The yard's label says how far through the plan is ("plan 3 of 7 done"); hover a
  crop for its item. The farmland shows the latest list any session wrote; when that
  session ends, another's, or none (it lies fallow).
- The worker bends over the crops (🌱) while it writes the list; its bubble says the
  item in progress.

Where workers stand: `shared/targets.ts`; paths: `shared/grid.ts`. A bridge or filled land
still being laid is closed: workers go round it, or wait at its edge until it's down
(see [town.md](town.md), "Building it").

## Walking (`shared/grid.ts`, `shared/walk.ts`, `client/worker.ts`)

- The route: `findPath()` is A* over the tiles, with diagonal steps where both tiles beside
  the diagonal are open (never past the corner of a wall or tree). A step off the roads and
  paths costs 1.6 steps on one, so workers keep to the ways unless the way round is long.
- The line: `walkLine()` smooths the route the way a track is drawn (`smoothLine()`,
  `wander()` in `shared/curve.ts`): on a road or path it follows the drawn track, nudges and
  all; over grass and floors it rounds the corners off. Bridges run straight. Any bit that
  would come within 0.22 tiles of a blocked tile goes back towards the straight line between
  the tile middles, which is always clear.
- A worker is on the next tile half way to it; it checks it may step there (a bridge being
  laid) before leaving a tile's middle, and arrives at the end of the line.
- Facing: all 8 directions (`directionOf()` in `client/art.ts`, `facingOf()`), from a point a
  little ahead on the line. It turns only once the heading is well past the edge of its
  direction and has held there 0.12 s, so curves and wobbles don't make it flick.
- Measured on the demo (`scripts/demo.ts`): no point of any walk on a blocked tile; the lead
  turned back and forth 2 times in 25 s of walking (was over 60), the helpers never.

## Looks (`client/worker.ts`)

In the old towns. The new cities have twelve characters of their own: [characters.md](characters.md).

- A character of the cast (`shared/cast.ts`: 13 of Kenney's Mini Characters), picked from the session and agent
  ids, so the same agent always looks the same. No tint: a coloured ring under its feet says the team.
- Its move and face follow what it does (`client/people.ts` plays them):

  | Doing | Move (face) |
  |---|---|
  | walking | walk; carry, with a crate, after a delivery |
  | reading, testing | read (focused) |
  | editing | hammer (determined) |
  | running a command | type (focused) |
  | planting, tending | tend, bent down (happy); in a modern pasture, in front of the shed |
  | waiting at the ship, the truck or a bridge | stand |
  | hand up | ask, facing you (expectant) |
  | a test run or build passed | cheer, for 1.6 s (happy) |
  | anything failed | upset, for 1.6 s (frustrated) |
  | stuck, resting | worry (worried) |
  | its turn over | sleep (sleepy) |
- Hats (`client/hats.ts`): lead a crown, Explore an explorer's hat, Plan a
  wizard's hat, general-purpose a hard hat, other helpers a beanie. The hat
  follows the head frame by frame (the heads in `cast.json`, measured when the sheets are drawn).
- Helper colours by type: Explore teal, Plan purple, general-purpose yellow, others spare colours.
- A dashed line on the ground from each helper to its lead.
- Each trip takes at most 2 seconds, so workers keep up with fast agents. They walk the
  smooth line described under "Walking", facing the way they go.

## Effects (`client/townScene.ts`)

- Lit windows: a building with someone at a desk inside glows. At night every
  building's windows glow a little too (see "Day and night" in `town.md`).
  A building still going up has no lights until its roof is on.
- Results: a finished test run or build flashes its yard green with ✅ or red with ❌.
  Installs count for the weather like builds do.
- Work puffs: wood chips (editing), dust (builds), clods of soil (planting). They grow
  as you zoom out (`puffScale()` in `client/iso.ts`: 1 / zoom, at least 1, at most
  3), so they stay readable on screen, and are drawn over the town (like chimney
  smoke), so the roof of the building a worker is in doesn't hide them.
- Chimney smoke on workshops.
- Diff pop: when an edit lands (its `done` is ok), "+12 -3" floats up from the
  desk, green and red, sized like the work puffs. The numbers ride on the `edit`
  event (`added`, `removed`, from `shared/diff.ts`): Edit strips the lines its
  old and new text share at the start and end and counts the rest; MultiEdit
  sums its edits; Write counts every line as added (the old file is unknown);
  NotebookEdit counts the new source. `replace_all` counts once.
- Storm cloud (`shared/stuck.ts`, drawn by `client/storm.ts`): a worker whose
  last 3 tool calls failed (`FAILS_IN_A_ROW`), or that has been on one tool call
  for 3 minutes (`SLOW_MS`), gets a raining cloud over its hat and "⛈ keeps
  failing" or "⛈ stuck a while" by its name. A success clears it; asking you or
  ending the turn is not "stuck". Checked every frame against the clock.

## The bell (`client/bell.ts`)

When a worker raises its hand (a new one, not a page catching up):

- a soft two-note chime, made with Web Audio (no sound files);
- with "alerts" on and the tab in the background, a desktop notification;
- while anyone waits, the tab title blinks "✋ 2 waiting · Tiny Foremen".

The panel's bell button cycles off, bell, bell + alerts (kept in
`localStorage`, `tiny-foremen-bell`; default bell). Turning alerts on asks the
browser for permission; if it says no, the button moves on to off.

## The summary card (`client/summary.ts`)

When a lead leaves (its session ended, or a replay finished), a card
bottom-centre says what the session did: files read and edited, buildings
built, test runs and builds passed and failed, web searches, other commands,
helpers by type, permission asks, failed tool calls, and how long it took.
It's counted from the events this page saw: a page opened partway, or a
replay jump, marks the card "seen from partway". It closes after 25 s or on ✕.

## A page opened mid-session

The server remembers each worker's recent events (`server/roster.ts`) and
sends them on connect; the page puts everyone in place at once. Sessions
quiet for over an hour are dropped.
