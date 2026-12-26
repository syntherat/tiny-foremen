# The new city on screen

How the new city plans are drawn: land, sea, streets, railway, bridges, stations and every building,
from four sides. The app shows it for every project (see "In the app").
It only draws what is saved: no address or level changes.

**The app now draws the city in 3D** ([city-3d.md](city-3d.md)). What this page says about pictures, sides, painters and Phaser
(`client/city/scene.ts`, `flat.ts`) is the city in pictures from before: still in the repository, not opened any more, and going next.

```bash
node scripts/render-city-art.ts     # the pictures, into assets/rendered/city/art (git-ignored); names redraw only those
node scripts/render-roofs.ts        # where snow can lie on them (docs/weather.md)
node scripts/render-city-view.ts    # three test cities in one page: assets/rendered/city/still-city.html
```

Drag to move, wheel to zoom, click a building or an agent. The buttons, keys, alerts and maps are in
[interface.md](interface.md). "Watch agents" plays a made-up session.

## In the app

| Part | Where | What it does |
|---|---|---|
| The page | `client/main.ts`, `client/city/view.ts` | asks for the project's city and shows it; while it is being planned, the blueprint waits ([map.md](map.md)) |
| The city | `client/city/app.ts` | the scene, the interface, live events, and a new view when the city grows |
| What draws it | `client/three/open.ts` | the city in 3D; `client/city/shown.ts` lists what the interface asks of it ([city-3d.md](city-3d.md)) |
| The view | `GET /api/city`, `server/city/{keeper,worker}.ts` | how the saved city looks now; `event: city` says when that changes |
| The art | `client/public/art/{city,models}` | put there by `node scripts/city-app-art.ts`, about 66 MB; a page fetches only what its city uses |

- Another city loads the page again behind the blueprint ([map.md](map.md)), so nothing of the last one stays in memory.
- A project without a city gets one the first time it is opened. Its land, streets and buildings are there after one to seven seconds. The railway takes longer, from a few seconds to over a minute, in threads of its own: until then the page shows the city without (`unlaid`, `viewBeforeRailway` in `server/city/view.ts`). When it comes, its track, stations and the streets that go round it are simply there; crews only build what is new later on.
- There is no other view: the old town, its button (T) and its replays were removed on 2026-12-23.

## From a saved city to a picture

| Step | Where | What it does |
|---|---|---|
| 1 | `server/city/view.ts` | the saved plan and city as one `CityView` (`shared/city/view.ts`), packed small for the page |
| 2 | `shared/city/scenery.ts` | what stands where: streets, bridges, flyovers, harbour, railway, stations, fields, trees |
| 3 | `client/city/worker.ts` | paints the land in squares, in the background |
| 4 | `client/city/side.ts` | one side of the city: squares, and pictures from `structures.ts` |
| 5 | `client/city/scene.ts` | the camera, the four sides and the turn |

`shared/city/turned.ts` turns positions first, so every side uses the same code. Three more sides are
prepared after the first. While the view rests, the two sides a turn can go to get everything they would show from here:
sharp land, trees and snow (`lookAhead` in `scene.ts`; not on a phone). The last picture of a turn stays until the land
under it is there, so a turn right after opening a big city takes longer, but never shows bare sea. A turn asked for
during a turn comes right after it. A turn is a live 3D quarter turn of 0.2 s (`client/city/turn.ts`), standing
on a coarse picture of the whole land with the sharp squares on top; then the new side's pictures take over.
Cars and trains turn with their road or track, and the turn goes by the screen's own clock, so every step is even.

Each painter has one square at a time and takes what is on screen first, sharp before coarse.

When the city grows, the painters compare the ground and the wild plants with those of the city before (`Flats.parts()`,
`changed`). Only the squares where something is different are painted again; the new sides take over all others, with
their snow (`takeLand` in `side.ts`). The ground for the turn is laid once and mended the same way (`layFloor`).

## The railway (`shared/city/laidTrack.ts`)

The lines come from the saved plan. Where two meet, the later one runs on until it is exactly on the
earlier one's track, and the last stretch is a junction on shared sleepers: nothing is drawn twice and
nothing ends loose. At a switch the earlier line's sleepers run on and the later one's stop at its gravel. Lines nearly touching and running the same way are drawn in, so junctions stay short.
Two tracks side by side are about two thirds of a street wide; from far away they are drawn finer.

### Hills beside the track (`shared/city/cuttings.ts`)

A hill is cut back where the railway or a flyover passes: flat under and beside it, then rising no steeper
than 11 pixels a tile, so it never lies on the track or hides it, from any side. Only the drawing changes;
the city is planned on the land as it is.

### Level crossings (`shared/city/levelCrossings.ts`)

Where a street goes over the railway it does so on a flyover (`shared/city/flyover.ts` is its shape,
`client/city/flyover.ts` draws it). It matches its road, and changes when the road is upgraded:

| Streets at its two ends | Drawn as |
|---|---|
| Both paved | A concrete flyover, as wide as the street, with lane marks |
| Both dirt | A country bridge, as wide as the dirt road: earth banks with stone ends, a timber deck, railings and posts |
| One of each | The country bridge, with the asphalt running out in a worn edge at its paved end |

Either way it has up to three cells of smooth climb each side, curves where the way
turns, and piers only on ground clear of every track. It's drawn in pieces a cell long, each at the
depth of the ground under it, so buildings behind stay behind. No tree or lamp stands under one, and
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

## Day and night (`client/city/night.ts`)

The light follows the real clock, as in today's town (`shared/daylight.ts`). Every picture is darkened by
itself, not the screen as a whole, so lights stay bright and still pass behind the buildings in front.

- **Windows** come from each picture's list (`manifest.json`, see [art.md](art.md)). About six in ten are lit. Large glass, such as a station's front, glows softly.
- **What counts as a window** in the models made here is decided by the material: upright panes, light or dark, and clear glass at any angle. By colour alone, teal roofs would light up.
- **Street lamps** have a glow at the head and a pool on the road. Dirt roads have none.
- The live turn uses the same light, windows and lamps.

## Names and details (`client/city/labels.ts`, `card.ts`)

How they look: [interface.md](interface.md).

Names are HTML above the picture: one size, always sharp. Where two would touch, the more important one
shows: the town hall, stations (in blue), then folders by level and work. More appear as you zoom in.

Clicking gives the building whose picture is under the pointer, or a yard by its land. The card shows only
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

Those plots keep their place, and only the picture changes (`client/city/trim.ts`), from every side:

| What | How |
|---|---|
| walls nearer than 0.3 of a tile to the gravel | the building is drawn further back on its own plot, and smaller if it has to be (0.75 of its size at the least so far, never under 0.6) |
| lawn or paving nearer than 0.12 of a tile | left out of the full picture |

Zoomed far out the small pictures keep their lawn: it can't be seen there. A new city needs none of this: its
buildings never touch the track (`docs/railway-layout.md`, "A new project").

## Seeing past buildings (`Structures.seeThrough`)

| When | What fades to 22% |
|---|---|
| A building is picked | the ones whose picture really covers it or its land |
| V is on | every building standing more than 60 pixels above its land |

Whole buildings fade. A cut through them may come later.

## Speed (Chrome, on an Apple laptop)

| | Small town | Island city | Crowded city |
|---|---|---|---|
| City on screen | 0.9 s | 1.2 to 1.7 s | 1.3 s |
| Fully sharp | 2.2 s | 2.8 to 3.2 s | 3.8 s |
| Moving and zooming | 60 fps | 60 fps | 60 fps |
| A turn | 0.2 to 0.3 s | 0.2 to 0.3 s | 0.2 to 0.3 s |

Night is as fast: 60 fps in the island city.

The largest city (some 1,500 buildings, 30,000 pictures on a side), snow lying, December 2026, a window of 1512 x 860:

| | Before | Now |
|---|---|---|
| Painting one picture at night, zoom 1 | 11 ms | 4 ms |
| Pieces sent to the graphics card for it, zoom 1 / 0.25 / 0.1 | 836 / 1,044 / 1,117 | 98 / 332 / 588 |
| Longest pause while moving about for 12 s | 282 to 373 ms | about 50 ms |
| Longest pause in the first half minute | 670 ms | about 280 ms |
| Longest pause at the first turn to a side | 770 ms | about 140 ms |

While five made-up agents work in a very large project (some 900 buildings) and a new building starts every few seconds,
on a busy laptop, December 2026:

| | Before | Now |
|---|---|---|
| A turn to a side that is ready | sharp after 0.7 to 1.4 s the first time | 0.07 to 0.15 s, and sharp at once |
| A turn just after opening or after the city grew | up to 8 s, when it met the city growing | 0.5 to 2 s |
| Longest pause when the city changes | 480 to 600 ms, at every change during a festival, concert or market | about 300 ms, only when it grows |
| The server's slowest answer, with a git as slow as on Windows (150 ms a call) | 337 ms | about 110 ms |

| What makes it so | Where |
|---|---|
| Each side has a painter of its own in place of Phaser's: only what is in view, pictures of one kind together, lights in the same go as everything else. The result is the same to the pixel, but for a few that differ by a shade | `client/city/painter.ts` |
| What never moves is kept in order, with its place on the map; only the rest is sorted anew for each picture | `painter.ts`, `inOrder.ts` |
| Snow lies on a few large sheets instead of hundreds of small pictures; when all of it lies, its two layers are one | `sheets.ts`, `snow.ts` |
| Opacity and colour are set only when they change (`showing`) | `snow.ts` |
| Building pictures are made ready beside the page's own work, then sent, two a frame | `pictures.ts`, `readied` in `sheets.ts` |
| Long jobs are cut up: ground squares, small copies, hills' snow, 3D models, new snow and lights (`Allowance`) | `scene.ts`, `side.ts`, `turn.ts`, `structures.ts` |
| The turn's ground, sheets and shaders are ready before it starts and stay for the next | `turn.ts` (`relay`, `warm`, `spent`), `scene.ts` (`snowFloor`) |
| When the city grows, its cars' parking places are worked out once and beforehand, with a picture in between (`placesOf`) | `scene.ts`, `shared/city/parking.ts` |
| The festival ground stays where it is while nothing round it changes, instead of being looked for at every change | `shared/city/fair.ts` |
| Pictures and streets are made in larger portions while somebody waits for a turn (`hurry`, `awaited`) | `pictures.ts`, `scene.ts` |
| The project's files are listed in a thread of their own, so terminals and chats never wait for git | `server/town/scanner.ts` |
| The land from another side takes over the corners that are known, instead of working them out again | `shared/city/turned.ts` |

## Memory (`client/hills.ts`, `client/city/{worker,scene,side}.ts`)

Measured in the largest city, some 1,500 buildings, as the footprint that Activity Monitor shows, half a minute after
all four sides were ready:

| | Before | Now |
|---|---|---|
| The page | about 8.2 GB | about 3 GB |
| The graphics card's pictures | about 2.8 GB | 2 to 2.4 GB |

| Rule | Why |
|---|---|
| The hills are as sharp as the ground, a pixel to a pixel (`SHARP`) | twice as sharp took four times the memory, and looks the same even at the nearest zoom |
| A painter keeps the hills `SMALLER` times smaller, and of their shadow only the blocks with something in them | it only draws them from afar. For the page, and for the snow on them, it paints the full ones again: half a second at most |
| Big pictures are handed over, not copied, and given back at once (`free`) | the browser is slow to collect them, and hundreds of MB pile up |
| Hills, their snow and trimmed buildings go straight to the graphics card, and the page keeps no copy (`addPixels` in `sheets.ts`) | so if the card ever loses its pictures, the page loads again (`client/city/flat.ts`) |
| Phaser's extra copy of every drawn picture is dropped (`preload` in `scene.ts`) | it is there for `getPixel`, `getPixels` and `setPixel`, so those don't work here |

A phone keeps one side and smaller pictures: [phone.md](phone.md).

Memory the browser has given back still counts in `ps`; look at the footprint (`vmmap --summary <pid>`).

## Agents and growing

| Part | Where | What it does |
|---|---|---|
| Ways | `shared/city/walking.ts` | routes on pavements, footpaths, bridges and ferries, to every door |
| Agents | `client/city/everybody.ts`, `agent.ts`; drawn by `agents.ts`, `agentDrawn.ts`, their names by `tags.ts` | each event sends its agent to the right place: a file's building, a yard, the harbour or depot. They come and go by Central |
| Who they are | `client/city/foreman.ts` | the twelve characters ([characters.md](characters.md)) |
| Ferries and ships | `client/city/{boats,afloat}.ts` | ferries carry agents between islands, about 6 s; ships lie in the harbour ([sea.md](sea.md)) |
| What to build | `client/city/growth.ts` | compares the last city with the new one; never decides what is earned |
| Crews | `client/city/scaffold.ts`, `structures.ts`, `side.ts` | scaffold and builders: about 18 s for a new building, 11 s for a level, 45 s where the old one is taken down first |
| Road works | `client/city/roadSite.ts`, `shared/city/roadWorks.ts` | a street's new surface, lane by lane ([building-works.md](building-works.md#road-works)) |
| Large projects | `client/city/bigSite.ts`, `siteBuild.ts`, `siteShot.ts`, `siteWorker.ts` | minutes long, in stages ([building-works.md](building-works.md)) |

- Trips of more than 36 tiles go by car ([traffic.md](traffic.md)). Whoever can't drive runs, so the longest takes about 5 s on foot.
- Buildings hiding an agent fade; one with an agent at work glows at its door.
- `scene.tell(event)` is an event, `scene.setView(view)` the city after it grew. The new picture is made a
  little per frame and swapped in whole.
- The old picture takes everything on it away. So whatever is not part of one side (agents, cars, trains, people, sky,
  smoke) moves to the side in view first: `side.take()`.
- Growing costs one or two frames of 70 to 100 ms; the rest stays at 60 fps.
- **Where somebody works** (`Structures.work`): a warm light at the door, and one lit floor in anything that rises more than
  45 pixels above the far corner of its plot. The lit floor is in the same slices as the building, each just over its own,
  so people and trees in front of the wall stay in front of it.

## Not here yet

The app itself: live updates come from a made-up session so far. Ships and trucks for installs. At night, yards, the depot and harbour buildings have no lit windows yet.
In the live turn itself, harbours, road bridges and hills are simple stand-ins; the railway's sea bridges are whole (docs/growing-up.md).
The saved track curves run under the corners of up to 24 plots in a big test city (the double track is wider
than the gap where two plots meet at a corner): to be settled before trains run.
