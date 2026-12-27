# The airport

Step 17: every city has land for an airport, and in time an airport on it, with planes that come and go by day and night.

![An airport with a wave of a terminal and planes at its gates; below, a great one at night](images/airport.jpg)

| File | Does |
|---|---|
| `shared/city/airport.ts` | the layouts: eight kinds, six levels |
| `shared/city/airportSite.ts` | one of them turned and put on its land in a city |
| `shared/city/airportWorks.ts` | what stands there now, and what is being built |
| `shared/city/airportLights.ts` | the lamps |
| `shared/city/taxiways.ts` | every trip of a plane: from the sky to its stand and back, with its tug |
| `shared/city/tower.ts` | the control tower: who may go when; the trucks on the apron |
| `shared/city/dropOff.ts` | cars, taxis and people before the doors |
| `server/city/airport.ts` | its land, its street, its level, and `tiny-foremen city airport` |
| `client/city/airfield.ts` | the ground |
| `client/three/{planes,moving,people}.ts` | what flies and rolls, the lamps, the people before the doors |
| `scripts/render/{planeModels,terminalModels,grandModels,villageModels,airportModels}.ts` | the models, all our own. Planes have lit windows at night |

## Which airport a city has

Kind, terminal and colours come from the city's seed, so they differ from city to city. One airport has one style of terminal:
the main building in the middle, and other parts in the same style that go on from it without being copies.

| Kind | What it is |
|---|---|
| shore | two runways side by side, terminals in a row |
| midfield | terminals between the runways |
| cross | a second runway across the first |
| satellite | planes stand round discs out on the apron |
| curve, star, horseshoe, canopy | a great terminal with a shape of its own |

The first four have one of six terminals: garden, bird, sails, crystal, bloom or ribbon.

## How it is earned

`airportLevel()` in `shared/work.ts`. Points are the project's edits, and three for every flight. Its size counts too, so a large old
project has a proper airport from its first day, whether it uses connected services or not. A small one gets its airstrip
with its first flight. The steps are far apart: the airport comes long after most other upgrades.

| Level | Name | Points | or files |
|---|---|---|---|
| 1 | Airstrip | the first flight | |
| 2 | Airfield | 800 | 300 |
| 3 | Town airport | 2,500 | 1,000 |
| 4 | City airport | 6,000 | 3,000 |
| 5 | International airport | 12,000 | 5,000 (the most that are counted) |
| 6 | Great hub | 20,000 | |

- **The airstrip** is a village airfield of old wood in the middle of the land: mown grass, a barn, a shelter, a hut, a log gate, small propeller
  planes. At level 2 all of it is taken down and the paved airport begins in its proper places.
- **Then it grows from the middle:** the main building first, one side at level 5, the other at level 6. The airfield behind grows at the same
  levels: longer runways, more of them, taxiways, aprons, hangars, freight.
- **It goes up in stages, by the clock** (`airportNow()`): the old is taken down, the ground laid, the buildings rise, 1.5 to 8 minutes each.
  Meanwhile planes go on using what is open. The airport of a brand new city stands from the start.

## Its land

- Kept from the first day for the biggest airport it can ever be, about 55 by 30 to 62 by 43 cells, with its street side to the town, clear of homes under the runways' ends.
  Nothing else is built on it, and nothing high under the planes' way in and out (`Placed.low`).
- New cities are planned with it (`cityPlan.ts`), at their full size. The railway may not close it off: a layout of the track that leaves no way from
  its street to the town counts as a bad one (`sealed()` in `server/city/railway/relay.ts`). Where nothing else is left, the street passes under the planes' way,
  at least 10 cells behind the runway (`ROAD_UNDER`): they are more than a street's width up there.
- In a city from before, the main island is made larger and rounder once, so that the airport lies inside its coast (`withAirport()` in `server/city/spread.ts`). No land is lost and nothing
  that stands moves.
- Its street is laid when it opens, and paved from level 2.

## Planes

| Plane | Size | From |
|---|---|---|
| light, one propeller | 8.3 m | level 1 |
| courier, two propellers | 14.2 m | level 2: the agents' own |
| commuter | 22.7 m | level 2 |
| jet | 27 m | level 3 |
| airliner, cargo | 33.8 m | level 4 |

All in true proportion to the cars.

**Agents.** A call to a connected service (an MCP tool, a connector, or a plugin that brings one) is a flight: an agent's plane leaves with the question
and comes back with the answer. Only the service and the tool's name are kept, never what was asked. The Claude app's own tools don't count.
**Everyday flights** come and go by themselves, more by day than by night, so no airport looks empty. They save nothing.

## The rules of the airfield

- Planes follow the yellow lines: pushed back by a tug, along the taxiways, a stop at the hold line, along the runway and up; the other way round when they land. Big
  jets take their bends slowly. Where there is no room to push the tail aside the tug swings the plane round on the spot.
- The tower knows a whole trip before it starts, a place for every quarter of a second, and lets it begin only if it will meet nobody from first to last: planes,
  tugs, trucks, buildings. One plane at a time on a runway. Agents' planes go first; one that has waited 45 seconds holds the others back.
- Fuel trucks and carts keep to the marked road and wait only where no plane passes.
- On the street side a one-way road passes the doors. Cars and taxis pull into the bays, let people out and leave by the other end. The car park is a
  block of its own, with crossings and, once it has storeys, a skywalk.

`shared/city/tower.test.ts` checks for every kind that each stand has its way in and out, that nothing touches anything in 700 seconds, and that nothing slides, jumps or flips.
`dropOff.test.ts` does the same for the cars.

## How it looks

Terminals carry their name over the main doors and have lamps, benches and posts along the kerb; hangars and cargo halls have walls of folded metal
with their names on them; the towers' rooms are furnished and lit (`scripts/render/{airportModels,terminalModels,grandModels}.ts`).

## At night

White lamps along the runways, green where one begins and red where it ends, approach lights before them, blue along the taxiways and green down their middle, amber
at the hold lines, floodlights over the aprons, a beacon on the tower that turns white and green. Planes have a red and a green light at
the wing tips, a flashing one, and landing lights. A village airstrip has a few oil lamps.

## Turning it on for cities from before

`tiny-foremen city airport`, with the server stopped. It asks first and keeps a checked copy. `tiny-foremen city airport undo` takes the airports, their land and
their streets away again, unless something has been built on them since. New projects have theirs if other cities do, or if they are the first.
