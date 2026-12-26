# Traffic

Step 9: vehicles in the new cities. They stand parked everywhere (part 9.1), can drive every street
(part 9.2), obey the rules at junctions (part 9.3), park (part 9.4) and follow the time of day (part 9.5). Agents drive to their work (part 9.6). It is on in every new city.

To try something else, add to the page's address: `?traffic=0.5` for half as many cars, `?traffic=0` for parked cars only
(they stay where they are), `hour=8.5`, `weekend=1` (or `0`), and `pace=60` for a minute every second.

| File | Does |
|---|---|
| `shared/vehicles.ts` | every vehicle: where it drives, its colours, how the picture sheet is laid out |
| `scripts/render/carModels.ts` | the models, all our own |
| `client/city/vehicle.ts` | shows one vehicle: the picture for its heading, and its lamps |
| `shared/city/lanes.ts` | the lanes of a city: every line a car can drive |
| `shared/city/junctions.ts` | what each junction has, when its lights change, where signs, lights and lines stand |
| `client/city/trafficLights.ts` | the lit lamps |
| `scripts/render/ruleModels.ts` | the models: stop sign, light on a post, light on an arm, stop line |
| `shared/city/traffic.ts` | the cars, and how each one drives |
| `shared/city/parking.ts` | every space, its way in and out, and what stands on a car park |
| `shared/city/parkers.ts` | who parks where, and when they come and go |
| `shared/city/day.ts` | the day: how busy each hour is, where people want to be, what drives |
| `shared/city/trips.ts` | the way to a place from everywhere, worked out with numbers in arrays: a big city asks for dozens at once when it grows |
| `shared/city/drivers.ts` | the agents' own cars |
| `shared/city/buses.ts` | the buses' lines and stops ([buses.md](buses.md)) |
| `shared/city/dropOff.ts` | cars, taxis and people before an airport's doors ([airport.md](airport.md)) |
| `client/city/traffic.ts` | shows the cars near the camera |
| `scripts/render-vehicles.ts` | draws the sheet, then the review pictures |
| `scripts/render/vehicles.{html,ts}` | the review page |

## Vehicles

| Where | What |
|---|---|
| Farms | pickup, work pickup, flatbed truck, two tractors, harvester |
| Villages | sedan, hatchback, van, pickup, work pickup, delivery truck |
| Homes and suburbs | sedan, hatchback, sports car, SUV, large SUV, van, pickup, rubbish truck |
| Downtown | sedan, hatchback, sports car, SUV, large SUV, van, taxi, delivery truck, rubbish truck |
| Industry | van, work pickup, delivery truck, flatbed truck, tanker, container truck |
| Buses | city bus, school bus: on their own lines ([buses.md](buses.md)) |
| Building sites | tipper, concrete mixer, also flatbeds and delivery trucks of their own, while a large project goes up ([building-works.md](building-works.md#lorries)) |
| Snowplough | only while snow lies ([weather.md](weather.md)) |
| Stations and hospitals | police car, fire engine, ambulance: each from its own place ([emergency.md](emergency.md#their-cars)); with its lights on the others pull over ([small emergencies](emergency.md#small-emergencies)) |

- 25 vehicles, 53 with their colours (the tipper and the flatbed also with and without a load), in real proportions: smooth bodies, glass and pillars, lamps, grilles, door
  lines, mirrors, spoked wheels. A car is a curve along its length (roof, bonnet, sides), so a new one is a few numbers.
- Each is drawn in 16 headings, 22.5 degrees apart, so it turns smoothly through a bend. All are on one sheet
  (about 1.6 MB), twice as sharp as the buildings, so many cars are drawn at once and stay crisp close up.
- Headlights and tail lights come on as it gets dark, with a beam on the road. Brake lights and indicators
  show by day too. The model's own lamps say where each light goes.
- A model is baked into a few meshes with its colours in the corners: quick to draw in the live quarter turn, and
  its glass and paint never light up like a window at night.

## Parked vehicles

In the kerb bays and most car parks they are real cars that can drive off (see Parking). Garages, taxi ranks, bus stands, farm fields, the depot, and the yards of factories
and warehouses have the same vehicles as part of their pictures. The designs still name the Car Kit's cars;
`ourCars()` in `carModels.ts` puts ours in their places.

## In bad weather

Cars slow down in rain, storms and on snow, and a fifth stay at home in a storm (`careful()` and `busyAt()` in `day.ts`). Near an agent's own car nobody does. See [weather.md](weather.md).

## Lanes

Worked out in the page from the streets (about 25 ms for the biggest city), never saved. A lane leaves a street cell
through a gate; a path is the line from one gate to the next. Paths that share a gate meet in the same place,
heading the same way, so a car never jumps.

| Where | The lane |
|---|---|
| Straight street | right-hand side, 0.45 tiles from the middle, 0.5 next to a bend, where a car's nose swings out |
| Beside a kerb bay | moves over with the middle line |
| Bend, junction | a quarter circle, wide to the left and tight to the right |
| Avenue | the outer side, widening and narrowing with the road |
| Roundabout, big or mini | in, round anticlockwise, and out by any arm |
| Dead end | round the end and back. Big trucks keep out when they are only passing |
| Bridge | its own lanes, rising gently onto the deck |
| Flyover | one path from end to end, up and down again |
| The road out of town | off the map's edge, and in again a little later |

## Driving

- Cars at rush hour: one to 100 street cells at level 0, 40 at 1, 15 at 2, 8 at 3 and 5 at 4, at most 300.
- What drives suits the district it starts in. Tractors, harvesters, rubbish trucks and sports cars are rarer.
- A car speeds up and brakes smoothly, slows for bends, and keeps its distance. It takes the shortest way to where
  it is going, rather by bigger streets, sometimes a slightly longer one.
- The same city gives the same traffic every time.
- On a slope a car tilts with the road, and is drawn over every piece of road it touches.
- Zoomed out, a small copy of the picture sheet is used, so cars do not shimmer.
- While the view turns, cars wait where they are.

## Road works

Where a street is dug up lane by lane ([building-works.md](building-works.md#road-works)), cars take turns past it in the open lane, by lights. `RoadWorks` in `shared/city/roadWorks.ts` decides who may go in; `drivers.ts` stops a car before the works and moves it over, `traffic.ts` keeps cars from stopping, parking or pulling aside there.

## The day

The city goes by the page's clock, as its light does. Nothing is saved. The `N` key changes only the light.

| Time | Streets, next to rush hour | Where to |
|---|---|---|
| 7:30 to 9 | full | work: downtown, industry, schools |
| 10 to 16 | about half, a little more at midday | shops, deliveries |
| 17 to 19 | full | home |
| 20 to 23 | half, falling to a quarter | evenings out, then home |
| 0 to 4:30 | a fifth | home, a few trucks |
| Weekend | no rush hours: 0.2 in the morning, 0.65 in the afternoon | shops, parks, evenings out |

- A quarter fewer drive while no agent is working.
- Every trip goes somewhere: to a space where people want to be at that hour, with goods from one door to another (trucks, [goods.md](goods.md#goods-on-the-road)), or out
  of town (1 in 20). Then the car parks, stays, and leaves for somewhere else. So homes fill up at night and
  offices by day.
- Fewer trucks at rush hour, more at night. Rubbish trucks only on weekday mornings (their rounds: [utilities.md](utilities.md#rubbish-trucks)), tractors only by day, more taxis late.
- The number changes slowly. Most cars come out of a space and go into one. The rest come and go by the road out of
  town, or on a street nobody is looking at: never on the screen.
- A car that has stood still for a minute is taken away, also only out of sight. In the simulated days nobody stood longer than 33 seconds.
- How busy a street is follows from its level and where people go. `PER` in `traffic.ts` has the numbers at rush hour,
  `day.ts` everything about the hours.

## Agents' cars

An agent with work more than 36 tiles (12 street cells) away walks to its car, drives, gets out at the kerb by the door and walks on.
Closer by it walks. Its name stays above the car, which is about its own colour. It takes a car on both sides of a ferry.

| | |
|---|---|
| How fast | its real work doesn't wait: about 7 seconds for a usual trip in rush hour, under 10 or so for most; 17 the slowest seen, behind slow cars at a roundabout. Much faster than the other cars, which need a minute |
| Its lane | it keeps to it, about nine tenths of the way. It crosses the line only to go round a car in front, then goes back |
| Others | a car in front pulls over 0.32 tiles, like for an ambulance; one coming the other way only where it goes round somebody |
| Before a roundabout or a dead end | there is no room to go round anybody: it waits behind them, and they go first |
| Junctions | nobody else is let in for the 4 seconds before it comes. It waits for those already inside who cross its way |
| In the way | it brakes for everything it would touch. Another agent head on: both keep to their lanes |
| Held up for 3 seconds | the agent gets out and runs the rest. The same if there is no free kerb for 2 seconds |
| New work on the way | the car goes there instead, without stopping |
| Afterwards | the empty car stands a second and fades away. It doesn't take a parking space |
| The city grows | the car carries on, or if its street changed the agent gets out |

- Cars brake for agents and [townspeople](townspeople.md) on foot who cross the street in front of them.
- It works with `?traffic=0` too. Nothing is saved.
- Known: at rush hour, about one trip in seventeen ends on foot; one in five with three agents driving at once. With three at once on a small
  city's streets two cars can, rarely, brush at walking pace.

## Junctions

Worked out from the streets, never saved. Junctions that touch count as one, and so do two with only a bend between them.

| Junction | Rule |
|---|---|
| Dirt road | no signs: whoever is there first |
| Paved T | the road that ends has a stop sign; the other goes first |
| Paved crossroads | the smaller road stops; if both are the same size, everybody stops |
| Busier ones (street level 2 and up) | traffic lights, at least 3 cells apart |
| The biggest (level 3 and 4) | lights lying sideways on an arm over the road, red to the driver's left |
| Roundabout | wait for a gap, then go. Cars see each other all round it, also those bound for another exit |
| Level crossing | nobody waits on the track; when a train comes, everybody waits at the barriers ([trains.md](trains.md)) |

- The two directions take turns: green 8 seconds, yellow 1.8, then red for everybody 1.4.
- A car drives in only with leave: its light is green or it has stopped at the sign, nobody is in its way, and there
  is room for all of it on the far side. With leave it never has to stop in the middle, so junctions can't jam.
- Oncoming cars go before those turning left. After 9 seconds at a line a car gets the next turn; after 6 with no room
  ahead it picks another way.
- Every sign and light faces the drivers it is for, with a stop line on their lane. From behind you see its back.
- Known: in the 0.2 s of a live turn the traffic lights and indicators are out. Head and tail lamps stay on.

## Parking

Worked out from the streets, never saved.

| Place | Spaces | How a car gets in |
|---|---|---|
| Kerb bay | 2 | slides in at an angle: a space is hardly longer than a car |
| Loading bay | 1, trucks and vans only | the same |
| Pocket pair, office side bay | 2, 1 | stops just past it, then reverses in off the street |
| Garden lane, solar court, workshop court | 3, 3, 2 | in by the drive, then reverses in |
| Street lot, tree-lined lot, solar car park | 10, 32, 66 | a drive in the middle and an aisle: past the space, then reverses in |

- A car takes a free space in the place it is going to, or one just before it. The space is kept for it. With none free
  it goes somewhere else; after 200 seconds any space will do. It stays 30 to 150 seconds, longer where people want to be.
- One car at a time moves in each bay or car park. Those behind it on the street stop where it needs room.
- It comes out only into a gap that nobody has to brake for; after 14 seconds a small one will do. Right in, right out.
- In a kerb bay the front car can only leave or arrive past an empty space, so it sometimes waits for the other.
- Cars leave only while the streets have fewer than belong to the hour. How many spaces start full goes by the hour and
  the district; with driving off about half are full.
- A stadium's own car park goes by what is on there, not by the hour: nearly empty without a match or a concert ([events.md](events.md)).
- Whoever waits for a gap stops nobody: the street behind it drives on.
- A way in or out may begin beside a kerb bay, on a bend, at a dead end or just past a junction. It never goes through a
  junction or over the oncoming lane (only at a dead end). With little room before a junction a car comes out slowly.
- A space no lane reaches keeps its car, or stays empty: its drive meets grass or a junction, or it is the half of a
  pocket pair next to a junction or a bend.
- Nobody parks in a car park or bay the crews are still building. Once it stands, cars come by themselves; with traffic
  off they just stand there.
- Car parks are drawn in two layers: the empty ground, which lies flat, and what stands on it (sign, trees, roof,
  house). `PARTS` in `parkingParts.ts` says where each part goes. Cars pass in front of and behind them.

### How they look

| | |
|---|---|
| Ground | the streets' own colours, kerbs, planted beds, thin lines, wheel stops, blue and green spaces |
| Entrance | the street's pavement ends in two round corners and the road runs in, so no car crosses a kerb. The car park's own ground covers that bit of the street's edge |
| On a bend or at a dead end | the street opens towards the drive, as at a junction (`openGates` in `parking.ts`). Only its picture changes: links and traffic stay |
| One cell past the street | a station's car park beside a bend: the street runs on to its drive (`spurs` in `scenery.ts`), if the land is free or station land nothing stands on, and no track runs through it. Worked out each time, never saved |
| Middle rows | tree-lined lot: one row, 32 spaces. Solar car park: a double row under solar roofs, 66 spaces (`rows(w, d, true)`) |
| Street lot | no middle row: at two cells deep its middle is the only aisle |
| On a dirt road | a rough dirt lot in the same place, with as many spaces: a worn patch the road curves into, ruts where the cars really drive, puddles, logs, a crooked sign, a hut, an old sofa. Cars stand askew (`DIRT` in `parking.ts`) |

- Dirt or paved follows the road at the drive (`surfaceOf`) and is never saved. With no road there, one paved street
  beside it is enough to be paved.
- When its street is paved a crew paves the car park too: the cars are gone while they work, and it opens when they are
  done. A new one on a paved street is paved from the start.
- The office side bay and the workshop court have no dirt look: their modern buildings never stand on a dirt road.
- Models: `scripts/render/parkingPaved.ts` and `parkingDirt.ts`. `node scripts/render-parking-look.ts [design ...]` draws
  each with its street and a few cars, from four sides, into `assets/rendered/parking-look/`.

## Drawing them again

| Change | Run |
|---|---|
| any vehicle | `node scripts/render-vehicles.ts` (`--review`: only the review pictures, in `assets/rendered/vehicles/`) |
| a car park cars drive into, or a part of one | `node scripts/render-city-art.ts <design ...>`, then `node scripts/city-app-art.ts` |
| parked in fields or the depot | `node scripts/render-models.ts --only bays`, then `node scripts/copy-rendered.ts` |
| parked in a design | `node scripts/render-city-art.ts <design ...>`, then `node scripts/city-app-art.ts` |

They need Chrome, and all but the first the kits ([art.md](art.md)). Check: `node --test shared/vehicles.test.ts shared/city/day.test.ts shared/city/drivers.test.ts shared/city/lanes.test.ts shared/city/parking.test.ts`.

## Sizes

Vehicles are drawn 15% bigger than on their sheet, but no wider than 0.8 tile, their half of a street (`drawnAt` in `shared/vehicles.ts`; `shared/vehicleSizes.test.ts`). Where they drive and park goes by the sheet's own size. A person is about 22 pixels tall at most (`UNIT` in `client/city/moves.ts`), a townsperson 18, so a car is clearly bigger than whoever walks by.

## Road bridges

Cars drive over a finished road bridge between two islands like over any street, on their own side, and stop at the barriers
while it is open for a ship. Half of the cars that look for somewhere to go choose another island then: see [sea.md](sea.md).
