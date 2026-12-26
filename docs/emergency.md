# Police, fire and ambulances

Steps 13.3 and 13.4, built 2026-12-23: stations near most people, their cars, fire hydrants, and small emergencies. [Power, water and recycling](utilities.md) · [Traffic](traffic.md) · [People and needs](population.md)

**Status: stations and hydrants come with a city's works (`city.utilities`): from the start in a new project's city, with `tiny-foremen city services` in one from before** ([utilities.md](utilities.md), "Turning it on"). The cars, and the emergencies they drive to, show wherever a station or hospital already stands.

| Part | File |
|---|---|
| Where the next station goes | `server/city/emergency.ts` |
| Building it, with everything else a city needs | `server/city/support.ts` |
| How many hydrants, and on which streets | `server/city/hydrants.ts` |
| Where on the pavement a hydrant can stand | `shared/city/hydrants.ts` |
| A station's cars: their rounds | `shared/city/patrols.ts` |
| Their places in front of it, and the way in and out | `placesOf()` in `shared/city/parking.ts` |
| Who may stand there | `shared/city/parkers.ts` |
| What happens, where, and who helps | `shared/city/emergencies.ts` |
| How they drive with their lights on, and how others pull over | `rush` in `shared/city/drivers.ts` |
| The people, the fire, the hose, the steam | `client/city/emergency.ts` |
| The lights on the roof | `client/city/vehicle.ts` |
| The hydrant model | `scripts/render/hydrantModels.ts` |
| Tests | `server/city/emergency.test.ts`, `shared/city/{patrols,ways,emergencies}.test.ts` |

## Stations

- A city wants another police or fire station when at least 300 residents, and more than 5% of all, wait longer than 2 minutes for help. The drive is counted along the streets, as on the [map](utilities.md#on-the-map).
- It goes where it reaches the most of them. It may stand in any zone, on free land beside a street.
- An island joined only by a ferry gets its own, where there is room. If no plot lies along a street there, a short new street leads to free land.
- Nothing that stands moves. After the first ones, each station is a building the city's work has earned.

## Fire hydrants

- **None before the first fire station.** Each new fire station brings 8, the nearest streets first. After that the city's workers put up one more for each edit, in rounds of five, until there are enough.
- At least 7 cells apart, on the pavement: never before a door, at a junction or stop, by a parking bay, or where a station's cars swing out.
- Those that stand keep their places.
- In the page the crew walks from one to the next and puts each up in 3.5 seconds.

## Their cars

| Car | Where | What it does |
|---|---|---|
| Police car | police station | stands 80 to 300 seconds, drives by 2 to 4 streets, comes home |
| Fire engine | fire station | stands ready |
| Ambulance | hospital | stands ready |

- The largest design of each has two; the others one.
- Each has its own place in front of the building, and nobody else parks there. The place is the one it was drawn for, or else the nearest along the front that it can drive into and out of. Where the simple way in or out doesn't fit, it may back up a little first, drive past and back in, or turn round at the street's end. On the four copies all 48 places have a way in and out (41 before), and no building, street or car park moved for it.
- On the street they are cars like any other: same rules, and they count in the city's traffic.
- One that is stuck, or away longer than 15 minutes, is back at its station when nobody looks.
- With traffic off they all stand at home. Nothing about them is saved.

## Small emergencies

| What | Who comes | What there is to see |
|---|---|---|
| A car breaks down | police car | it rolls to the kerb with its hazard lights on, steam from the bonnet, the driver beside it |
| Somebody feels ill | ambulance | somebody lies on the pavement; a nurse helps them up and takes them along |
| A litter bin burns | fire engine | flames and smoke, then a hose and water |

- **How often:** the first after 10 to 30 minutes with the page open, then every 20 to 40. Never two at once. If a kind finds no good place, it is another kind's turn.
- **Where:** only before the city's own buildings and on its streets, never in or beside the land of a project's folder. Not at junctions, level crossings, bus stops, parking bays, dead ends, or where a truck is about to call.
- **Near where you look:** most look for a place in view first, then just round it, then anywhere (`inView`, answered by `client/city/traffic.ts`). In a page on a copy a little over half happened in view or right beside it, the rest all over the city.
- **In sight:** rather where no building stands before it, from the side the city is seen from (`hidden`, answered by `client/city/side.ts`).
- **The drive:** the nearest vehicle that stands ready comes, faster than the traffic, its red and blue lights flashing. Others pull over. It passes them as agents' cars do, waits behind them where there is no room, and edges to the kerb, or a little further out, where it can't quite pass. It never drives through anybody.
- **After it:** 9 to 11 seconds of help, then the lights go out and it drives home like any other car.
- On the way home it turns in the first time it comes by its place, unless somebody is in the way.
- Nobody there after 150 seconds: it is called off.
- No sound and no message. It is worked out in the page, saves nothing and changes nothing in the city. The vehicles are the stations' own, so there are no more cars than before. With traffic off nothing happens.
- A city with only a hospital has only the ill; police and fire need their stations.
- `?emergency=fire`, `ill` or `breakdown` in the address starts one after five seconds, to look at (a breakdown may take a few minutes to find a car that suits).

Tried on copies of the four cities: 311 one after another at 2:00, 11:00 and 17:00. 95 in 100 were helped, usually within 12 to 40 seconds, and no car was left stuck.

## At night

The stations' windows light up one by one, as everywhere. The police's blue paint is not taken for glass (`PAINT` in `scripts/render/windows.ts`). Hydrants have no light of their own.
