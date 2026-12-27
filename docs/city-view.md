# The new city on screen

What a city shows and by which rules: land, sea, streets, railway, bridges, stations and every building. How it is drawn, in 3D,
is in [city-3d.md](city-3d.md). It only shows what is saved: no address or level changes.

Drag to move, wheel to zoom, click a building or an agent. The buttons, keys, alerts and maps are in
[interface.md](interface.md).

## In the app

| Part | Where | What it does |
|---|---|---|
| The page | `client/main.ts`, `client/city/view.ts` | asks for the project's city and shows it; while it is being planned, the blueprint waits ([map.md](map.md)) |
| The city | `client/city/app.ts` | the scene, the interface, live events, and a new view when the city grows |
| What draws it | `client/three/open.ts` | the city in 3D; `client/city/shown.ts` lists what the interface asks of it ([city-3d.md](city-3d.md)) |
| The view | `GET /api/city`, `server/city/{keeper,worker}.ts` | how the saved city looks now; `event: city` says when that changes |
| The art | `client/public/art/` | the 3D models (`models`, put there by `node scripts/city-app-art.ts`), the people's sheets (`cast`), plants; 21 MB, and a page fetches only what its city uses |

- Another city loads the page again behind the blueprint ([map.md](map.md)), so nothing of the last one stays in memory.
- A project without a city gets one the first time it is opened. Its land, streets and buildings are there after one to seven seconds. The railway takes longer, from a few seconds to over a minute, in threads of its own: until then the page shows the city without (`unlaid`, `viewBeforeRailway` in `server/city/view.ts`). When it comes, its track, stations and the streets that go round it are simply there; crews only build what is new later on.
- There is no other view: the old town was removed on 2026-12-23, the city in pictures (Phaser) on 2026-12-27.

## From a saved city to the screen

| Step | Where | What it does |
|---|---|---|
| 1 | `server/city/view.ts` | the saved plan and city as one `CityView` (`shared/city/view.ts`), packed small for the page |
| 2 | `shared/city/scenery.ts` | what stands where: streets, bridges, flyovers, harbour, railway, stations, fields, trees |
| 3 | `client/three/groundWorker.ts` | plans the above and paints the land in squares, in the background |
| 4 | `modelsOf()` in `client/city/turn.ts` | which model stands where, turned how |
| 5 | `client/three/city.ts`, `scene.ts` | everything on the screen, the camera and the turn |

A quarter turn takes 0.2 s and needs nothing new: the land is painted from straight above and models have all their sides.
When the city grows, the painters compare the ground and the wild plants with those of the city before, and only the squares
where something is different are painted again.

## The railway (`shared/city/laidTrack.ts`)

The lines come from the saved plan. Where two meet, the later one runs on until it is exactly on the
earlier one's track, and the last stretch is a junction on shared sleepers: nothing is drawn twice and
nothing ends loose. Lines nearly touching and running the same way are drawn in, so junctions stay short.
Two tracks side by side are about two thirds of a street wide; from far away they are drawn finer.

The rails are painted from the very lines the trains ride (`shared/city/rails.ts`), so a train is always on them. Each rail
lies on plates on timber sleepers in gravel (`client/city/sleepers.ts`); at a switch long sleepers lie under both tracks,
and the rails have the gap the wheels pass through.

### Hills beside the track (`shared/city/cuttings.ts`)

A hill is cut back where the railway or a flyover passes: flat under and beside it, then rising no steeper
than 11 pixels a tile, so it never lies on the track or hides it, from any side. Only the drawing changes;
the city is planned on the land as it is. A new city's railway comes a little after its page opens: its hills are cut then
(`landKey()`, `client/three/{open,groundWorker}.ts`). There are no tunnels: the highest hills are about three trains high,
and narrow there.

### Level crossings (`shared/city/levelCrossings.ts`)

Where a street goes over the railway it does so on a flyover (`shared/city/flyover.ts` is its shape,
`client/three/raised.ts` builds it). It matches its road, and changes when the road is upgraded:

| Streets at its two ends | Drawn as |
|---|---|
| Both paved | A concrete flyover, as wide as the street, with lane marks |
| Both dirt | A country bridge, as wide as the dirt road: earth banks with stone ends, a timber deck, railings and posts |
| One of each | The country bridge, with the asphalt running out in a worn edge at its paved end |

Either way it has up to three cells of smooth climb each side, curves where the way
turns, and piers only on ground clear of every track. No tree or lamp stands under one, and
people on it are as high as the road.

The track is painted on top of the street, on its own gravel, with a deck level with the rails:

| Street | Crossing |
|---|---|
| Paved | concrete panels, and a white stop line on each side where there is room |
| Dirt | timber boards, no markings |
| Only runs beside the track | plain track, no way over |

Barriers with flashing lights stand on both sides: [trains.md](trains.md).

### Signals (`shared/city/signals.ts`, `scripts/render/signalModels.ts`)

A post with three lamps stands beside the track for each way trains run, on their right and facing them:

| Where | Light |
|---|---|
| 4 tiles before a station | red |
| 5 tiles before a junction, on every track that leads to it | red |
| Every 34 tiles or so along open track without one for 48 | green |

It stands on open ground only: never on a street, building, platform, water, another track, or under a
flyover. Where there is no room it stands up to 12 tiles further back, or is left out. At night the lit
lamp glows in its own colour, seen only from the side it faces. The table is how they start;
then they change with the trains ([trains.md](trains.md)). Signals are worked out when the city is drawn, not saved.

## Stations (`shared/city/stations.ts`, `scripts/render/stationModels.ts`)

This is the finished station. A young city has a wooden halt, then a brick one (docs/growing-up.md).

A world has one of eight looks, by its seed: four shapes of shed and hall (vault, wave, fold, wing) in two
colourings. How many tracks and platforms it has comes from its plan. Central has a great shed over all its
tracks, a long hall and a footbridge.

## Streets round the stations, and dead ends (`shared/city/forecourt.ts`)

Central's building goes in the middle of its platforms wherever any kind of street can reach it there.

The street comes first and the hall turns to face it. All of it is on land with no address, reserved
site, hill or track, and follows the plan's own streets where it can. In order of choice:

| Form | What it is |
|---|---|
| Through street | straight past the doors, joined to other streets at both ends |
| Loop (Central) | an avenue up to a ring of street round a garden, for taxis and buses |
| Avenue | a straight street up to the middle of a short one in front of the doors |
| Turning circle | a short straight street, where nothing better fits |
| Platforms only | no street close enough yet |

- Central has a square between its hall and the street: trees, benches, taxis, a bus stop. Its street may cross a pond on a low bridge. An avenue leads straight away from it where there is room.
- A car park goes on one of the streets close by, never at the end of a stub.
- Where the plan has two streets side by side, they are drawn as one avenue: two carriageways, joined at both ends and where a side street meets them.
- A new street never runs right beside another, which would make one double-wide street.
- Streets in use that stop short run on along the plan's streets (up to 16 cells), or straight over free land (up to 8), to the next street, so blocks close. The rest stay as closes and farm lanes.

| | Halls | Street goes on | Turning circle | Dead ends before, after |
|---|---|---|---|---|
| Island city | 16 | 14 | 2 | 45, 38 |
| Crowded city | 9 | 8 | 1 | 39, 32 |
| Small town | 5 | 5 | 0 | 5, 8 |

These streets are worked out when drawn; they are not saved in the plan.

Its roads grow with it. They are as good as the best district within five cells: dirt at first, then
paved, then lit. That covers the way from the doors to the nearest good street. Central's are as
good as the city's own level, with every street around it. The street of a modern building is always
paved ([growing-up.md](growing-up.md)).

## Day and night (`client/city/lightNow.ts`)

The light follows the real clock (`shared/daylight.ts`). Colours are darkened, lights are not.

- **Windows** light up at night, about six in ten: [city-3d.md](city-3d.md#windows-at-night).
- **What counts as a window** in the models made here is decided by the material: upright panes, light or dark, and clear glass at any angle. By colour alone, teal roofs would light up.
- **Street lamps** have a glow at the head and a pool on the road. Dirt roads have none.

## Names and details (`client/city/labels.ts`, `card.ts`)

How they look: [interface.md](interface.md).

Names are HTML above the picture: one size, always sharp. Where two would touch, the more important one
shows: the town hall, stations (in blue), then folders by level and work. More appear as you zoom in.

Clicking gives the building under the pointer, or a yard by its land. The card shows only
what is saved: folder, level, work done, files, the folders sharing the building, and how many people it
has room for ([population.md](population.md)). A click that slips more than 6 pixels is a drag.

## Landmarks of the older town (`server/city/view.ts`)

A town earns a fountain, monument or playground as it grows, and older plans often put them side by side.
The view shows one of a kind within 14 cells; the others are drawn as small gardens (`GARDENS` in
`shared/modernLooks.ts`), on the same land. The old "Bus stop" with its toy bus is always a garden: the
city has real stops. Nothing saved changes. New ones are also placed further apart (`crowding()` in
`server/city/rebuild/carry.ts`).

## Clear of the railway (`bedCells()` in `shared/city/drawnTrack.ts`)

Nothing new is built where the gravel under the track lies, also where only its edge does, as beside a
bend. Before, only the track's middle line counted, so some older plots touch it. A brand-new city's first
layout still goes by the middle line: with the gravel its railway came out worse.

Those plots keep their place. A new city has none of them: its buildings never touch the track
(`docs/railway-layout.md`, "A new project").

## Seeing past buildings (`client/three/stands.ts`)

| When | What fades to 22% |
|---|---|
| A building is picked | the ones that really hide it or its land |
| V is on | every building standing more than 60 pixels above its land |

Whole buildings fade. A cut through them may come later.

## Speed and memory

Both are in [city-3d.md](city-3d.md#measured); a phone's in [phone.md](phone.md). What helps beside the drawing itself:

| What makes it so | Where |
|---|---|
| When the city grows, its cars' parking places are worked out once and beforehand (`placesOf`) | `shared/city/parking.ts` |
| The festival ground stays where it is while nothing round it changes, instead of being looked for at every change | `shared/city/fair.ts` |
| The project's files are listed in a thread of their own, so terminals and chats never wait for git | `server/town/scanner.ts` |

Memory the browser has given back still counts in `ps`; look at the footprint (`vmmap --summary <pid>`).

## Agents and growing

| Part | Where | What it does |
|---|---|---|
| Ways | `shared/city/walking.ts` | routes on pavements, footpaths, bridges and ferries, to every door |
| Agents | `client/city/everybody.ts`, `agent.ts`; shown by `client/three/people.ts`, their names by `client/city/tags.ts` | each event sends its agent to the right place: a file's building, a yard, the harbour or depot. They come and go by Central |
| Who they are | `shared/city/people.ts`, `client/city/moves.ts` | the twelve characters ([characters.md](characters.md)) |
| Ferries and ships | `client/city/ferries.ts`, `client/three/ships.ts` | ferries carry agents between islands, about 6 s; ships lie in the harbour ([sea.md](sea.md)) |
| What to build | `client/city/growth.ts` | compares the last city with the new one; never decides what is earned |
| Crews | `client/three/{works,crews,scaffold,crane}.ts` | scaffold and builders: about 18 s for a new building, 11 s for a level, 45 s where the old one is taken down first |
| Road works | `client/three/sites.ts`, `shared/city/roadWorks.ts` | a street's new surface, lane by lane ([building-works.md](building-works.md#road-works)) |
| Large projects | `client/city/siteBuild.ts`, `client/three/{sites,cut,siteWorker}.ts` | minutes long, in stages ([building-works.md](building-works.md)) |

- Trips of more than 36 tiles go by car ([traffic.md](traffic.md)). Whoever can't drive runs, so the longest takes about 5 s on foot.
- Buildings hiding an agent fade; one with an agent at work glows at its door.
- `scene.tell(event)` is an event, `scene.setView(view)` the city after it grew. The new one is made a
  little per frame and swapped in whole.
- **Where somebody works**: a warm light at the door, and one lit floor in anything that rises more than 45 pixels above the
  far corner of its plot.
