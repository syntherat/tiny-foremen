# The sea: road bridges, ferries and ships

Status, 2026-12-25: our own ferries sail to a timetable and our own ships go out and come back. Cities can build road
bridges, once they are turned on (below): cars and people cross them, and one of them opens for ships. How railway bridges over the sea look is in [growing-up.md](growing-up.md).

## The models

| File | What it makes |
|---|---|
| `scripts/render/shipModels.ts` | our own ferries, ships and boats, in metres: `ship(kind, color)`, sizes in `SHIP_SIZES` |
| `scripts/render/roadBridgeModels.ts` | road bridges in tiles, along +x: `roadBridge({ kind, long, wet, body, rise, paint, open })`. `triangles(of, line)` gives the page the same model bent along its line |
| `scripts/render/seaTraffic.ts` | the cars on the bridges and the car ferry |
| `scripts/render/seaSheet.{html,ts}` | the page that lays out a sheet; `?bridges` for the bridges, `?tools` only hands out the models |

- Ferries: foot ferry, car ferry, fast catamaran, big ferry. Ships: coaster, container ship, barge, tug,
  fishing boat, sailing boat, yacht. Every one is our own.
- Bridges: beam, deep girder, arch, truss, cable-stayed, suspension, and one that opens for ships. The roadway climbs from street level and comes
  down to it again; low parts on land stand between stone walls, higher ones on columns.
- `laidAlong(bridge, line)` bends a bridge along a line on the ground, so its ends can meet a street squarely.
- At its very ends a bridge is exactly level with the street and has no railing, so no edge shows where they meet.

## The sheets

`node scripts/render-sea.ts` writes `ships.png` and `bridges.png` to `assets/rendered/sea/` (not in git).

## In the cities

Every ferry, ship and boat is drawn from its 3D model in the page, as the planes are: 128 headings, each picture made when
it is first needed and dropped when it hasn't been for a while (at most 90 pictures and 60 MB, on a phone 40 and 16 MB). The
live turn shows the models themselves, made ready beforehand. Nothing of this is saved, and no ship ever changes a city.

| Part | File | What it does |
|---|---|---|
| Sizes, kinds, colours | `shared/city/ships.ts` | how long and wide each is in metres; which ferry sails where; what lies in a harbour |
| Landings and ways | `shared/city/landings.ts` | where each ferry calls, and its way over |
| The timetable | `shared/city/ferryTimes.ts` | when a ferry leaves, by the hour and with or without a bridge beside it |
| How the ferries sail | `client/city/ferries.ts` | by the timetable, or at once when an agent waits |
| Ferries and ships drawn | `client/city/boats.ts` | who is aboard and where they stand on deck; every ship where the sea has it |
| Where a ship can go | `shared/city/chart.ts` | room round every place at sea, the ways between, the gaps under bridges, curves a ship can steer |
| Ships' trips | `shared/city/shipping.ts` | `fleetOf` works out each ship's trips (in the painter), `Sea` sends them out and says where each is |
| One thing afloat | `client/city/afloat.ts` | the ship cut off at the water, its shadow, lit windows by night, foam behind it |
| Its pictures | `client/city/{modelPics,modelShot}.ts` | shared with the planes |

- **Ferries.** A foot ferry (18 m) by default. In a grown city (level 3 on) a crossing of 60 tiles or more gets the fast
  catamaran (36 m). All of a city's ferries wear one colour. The car ferry and the big ferry wait for landings that
  cars can drive onto.
- **The timetable.** A ferry leaves its two landings by turns, by the clock: it lies 26 seconds at each by day, 75 in the
  evening and before dawn, 260 at night, and 2.5 times that where a finished road bridge joins the same islands. It sails
  calmly, whether or not anybody works. When an agent waits, the ferry comes at once and fast; if it had just left, it
  hurries over and back (at most about 25 seconds). Before it leaves it looks ahead, and waits if a ship would be in its way.
- **Ships** go out by the clock too, fewer at night and in a storm, 2 to 6 under way by day. The container ship goes to the
  open sea and back; the coaster, the sailing boat and the yacht go round by other shores; the barge calls at another
  shore; the tug goes out to a ship at anchor; fishing boats go to their ground. Others only pass: two for each bridge that opens,
  a barge, yacht or fishing boat under each other bridge where one fits, one or two past the city. A ship at a pier goes out
  bow first, swings round where it has room and comes back stern first. Every trip is known 100 seconds before, so
  no two ships meet, and a bridge can open in time. One without room to turn or a way out stays where it lies.
- **An install or a web search** sends a tug, barge or fishing boat out at once.
- **Landings** stand where the plan's footpath meets the sea. If a bridge is nearer than 4 tiles to the pier, the boat or the
  water in front of it, the landing moves along the shore to the nearest place that is clear of bridges, buildings,
  track, the harbour, the airport's land and other landings, and the footpath leads there. It stays on the same water, never in a lake. Land where a building may come
  some day is used only where there is no other way.
- **The way over** is the shortest that keeps off the shore and 4 tiles off every bridge, pulled straight. Only where there is
  no other way does it pass under a bridge.
- **The harbour** fills as it grows: fishing and sailing boats, then a tug and a yacht, then a barge at the piers and
  a coaster at anchor, then a container ship. Each lies only where the water is open, off the ferries' ways and off every bridge, and
  one at anchor has 13 tiles of open water before and behind it, so it can leave.

## Road bridges in the cities

| Part | File | What it does |
|---|---|---|
| Rules, places, looks | `shared/city/roadBridges.ts` | what a city has earned, where a bridge fits, and how each one runs and looks |
| Building and saving | `server/city/roadBridges.ts` | the next one a city builds; turning them on and off |
| Streets, trees, ferries round them | `shared/city/{scenery,landings}.ts` | the junctions, paved streets, cleared trees, piers that move aside |
| Pictures | `client/city/{roadSpans,modelShot,models}.ts` | each bridge in pieces, back and front, made from its model in the worker |
| The live turn | `client/city/turn.ts` | the same model, lamps and snow |

- **Where.** A bridge joins two streets in use on two islands. It leaves each squarely, bends (56 degrees at most), and
  runs straight over the water. It never lies over a building, street, car park, station, railway, hill or the airport's
  land, and nothing that stands moves. Where nothing fits, the ferry stays the only way over.
- **Ferries.** A place that leaves the piers alone is preferred. Otherwise a pier moves aside, and a place where a pier can't
  get clear of the bridge isn't used.
- **Its ends.** The road is down on the ground before the street, which gets a real T junction and is paved on to the next
  paved street.
- **How many.** At most one between two islands and three in a city. Half the cities like bridges (a town's first level
  earns none, then one each); the others earn one every two levels.
- **Which kind.** To 14 cells beam or girder; to 24 arch, truss or girder; longer, cable-stayed or suspension. No two in a
  city have the same kind or paint. Its towers, arch or truss stand on the straight part over water only.
- **One that opens.** In every city one of them opens for ships if there is room: the second it builds, in some cities the
  first. It needs 30 tiles of open water on both sides, clear of railway bridges, or no ship could use it. Two leaves of 6
  tiles, each at a pair of stone towers with lit windows, and barriers across the road. Open, the container ship (25 m
  high) fits through; under the other bridges only a barge, a yacht or a fishing boat does.
- **How it opens** (`shared/city/lifts.ts`). A ship never stops, waits or slows down for it. The lights turn red 24 seconds
  before the leaves move; nobody may start over who wouldn't be off in time; the barriers come down, the leaves take 9
  seconds, and are up 3 seconds before the bow is there. Once the stern is through they come down, unless
  the next ship comes within 30 seconds. Only cars and people wait, behind the barriers. `client/city/liftArt.ts` draws that
  stretch anew from the model for every moment of it, in the worker; shut, it is ordinary pictures again.
- **Cars and people** use every finished bridge: one lane each way (`Lanes`, a path with `span`), a footway on each side
  (`Walking.bridgeAt`, `heightAt`). Ploughs clear it. Agents walk or drive over where that is the way.
- **Building.** One at a time, ten minutes, from both shores at once.
- **Saved** are only the two ends and when its crew began (`roadBridges` in `city_infrastructure`), and the land it stands on
  is kept clear. The rest is worked out when drawn.

Cities have none until `tiny-foremen city bridges` turns them on, with the server stopped. It asks first and keeps a
checked copy; each city gets those it has earned at once. `tiny-foremen city bridges undo` takes them out again.
New cities build them as soon as the others do.

Tests: `shared/city/shipping.test.ts` (ships on the water, clear of piers and of each other; ferries' times; cars and people
over a bridge; a bridge open in time with nobody on it), `shared/city/roadBridges.test.ts` (places, junctions, kinds), `server/city/roadBridges.test.ts` (building, saving, on
and off), `scripts/render/roadBridgeModels.test.ts` (a clear road, and room for the biggest ship),
`shared/city/landings.test.ts` (landings, ways, ships in the harbour), `scripts/render/shipModels.test.ts` (sizes).
