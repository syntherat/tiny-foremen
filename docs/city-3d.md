# The city in 3D

The city the app shows, drawn in 3D all the time (three.js): in the browser, the VS Code extension and on a phone. The city in pictures
that was there before (Phaser) isn't opened any more; its code and pictures are still in the repository, and go next.

It needs a browser that draws in 3D (WebGL 2), as all of today's do. One with graphics acceleration switched off says so on the
blueprint, with a button to try again.

The buttons, keys, cards, chats and terminal are in [interface.md](interface.md). For trying things out, the address takes (`&hour=22`, `&date=2026-12-24`, `&event=match`,
`&emergency=fire`, `&weather=rain`), and:

| Also | What it does |
|---|---|
| `&snow=1` `&wet=1` | how much snow lies and how wet the streets are (0 to 1) |
| `&sharp=2` | four times the pixels, for smooth edges |
| `&x=300&y=300&zoom=1&turn=1` | a place (in tiles), how near, and which side |

## What is there

| Step | What | State |
|---|---|---|
| 1 | land, everything built, cars and night | built |
| 2 | people, trains, ships, planes | built |
| 3 | clicking, names, following, the city growing live in the app | built |
| 4 | weather, seasons, building sites, events, emergencies | built |
| 5 | the app shows this city | built. Tried on Windows; not on a weak computer or a real phone |
| 6 | the city in pictures goes: its code, its engine and its art | next |

People stay drawn pictures that stand in the 3D city and always face you: the agents, everybody on foot, crews, crowds and
players. Trains, planes, ships, machines, stages and stalls are the 3D models their pictures were made from.

## How it works (`client/three/`)

| File | What it does |
|---|---|
| `open.ts` | fetches what the city is made of, and opens it |
| `city.ts` | all that stands and moves, what is drawn and when, and the city growing |
| `scene.ts` | the city as you use it: moving, turning, clicking, following, names and cards, crews. The interface asks it the same things as the city in pictures (`client/city/shown.ts`) |
| `kept.ts` | the picture of all that stands still, kept from one moment to the next |
| `solids.ts` | makes light shapes of the models, simpler ones for afar, with their windows; the one material they share |
| `stands.ts` | what stands where: what is clicked, what is in the way and is seen through, what is only partly there |
| `ground.ts`, `groundWorker.ts` | the land, painted from straight above in squares on two or three other threads, so a turn needs no new ones; hills, level crossings. They also plan the city, each a part of it, and tell each other |
| `drawn.ts` | what the app's city draws by hand and has no model for: river bridges, the harbour, the depot's yard, fences |
| `raised.ts` | roads over the railway, and the railway's bridges over the sea |
| `moving.ts` | what moves on its spot: barriers, signals, traffic lights, opening bridges, container cranes; and it keeps trains, ships and planes going |
| `stock.ts` | whatever drives, sails, flies or rolls: every kind is one shape, drawn once for all of its kind in view |
| `cars.ts`, `trains.ts`, `ships.ts`, `planes.ts` | the traffic, the trains (each car bends into the curve by itself), ships and ferries with their foam, the airport |
| `cards.ts`, `people.ts` | pictures that stand in the city and face you, one order to the graphics card for each sheet; everybody on foot |
| `lights.ts` | lamps with their glow and their pools of light, beams, little clouds |
| `puddles.ts`, `weather.ts`, `smoke.ts`, `dust.ts` | puddles on wet streets; clouds' shadows, mist, rain, snowfall, lightning; chimneys; dust |
| `works.ts`, `crews.ts`, `scaffold.ts`, `crane.ts`, `words.ts` | what goes up, who builds it, and the words that float up |
| `shapes.ts`, `siteWorker.ts`, `models.ts` | makes the shapes of all that stands and moves on up to four other threads. A thread with nothing to do for 20 seconds stops, and its memory is free again |
| `sites.ts`, `cut.ts` | large projects and road works; half-built buildings are cut from the finished model |
| `feast.ts`, `festive.ts`, `fairy.ts`, `shines.ts` | Christmas and New Year, fetched only then |
| `shows.ts` | matches, concerts and markets: the audience, players, band, stage, stalls, screens and lamps |
| `trouble.ts` | small emergencies |

What decides where everybody goes and what they do is the same code for both cities: `shared/city/`, and in `client/city/`
`ferries.ts`, `onField.ts`, `everybody.ts`, `moves.ts`, `overhead.ts`, `siteBuild.ts`, `siteCrew.ts`, `field.ts` and
`lightNow.ts`, with `client/builders.ts`. The land, buildings, trees, light and snow come from `LiveTurn` in
`client/city/turn.ts`, which already stood the whole city in 3D for the turn; `client/city/merged.ts` puts each model together. Trees stay flat pictures that face you. Where the
wild plants stand comes from `shared/city/plants.ts`.

### Why it is fast

| Idea | How |
|---|---|
| What stands still is drawn once | land and buildings are kept as a picture with a margin of 256 pixels round the screen, and how far away each point is. While the view rests or slides, that picture is laid down and only cars, arms and lamps are drawn over it. It is drawn anew when you zoom, turn, or slide past the margin |
| A slow graphics card doesn't draw every step of a zoom | if pictures come clearly later while all is drawn anew than while the view rests (`client/three/pace.ts`), the kept picture is stretched between two new ones, at most to 1.25 times or 0.7, and only while it fills the screen. Sharper land that arrives meanwhile, and the margin, wait till the zoom is over. It is sharp again about 0.2 s after the last step: the notches of a mouse wheel come closer together than that. A card that keeps up draws every step, as before; every 30 s it is tried again |
| Less detail from afar | every model has six versions; parts smaller than about a pixel are merged. One is chosen for the zoom |
| One material | all models share it, their colours are in the shapes, so many of one model are one order to the graphics card |
| People in one go | each sheet of pictures is one order to the graphics card. A stadium's audience is worked out a part at a time, 14 times a second near and twice from afar |
| Off the page's thread | every shape is made on other threads: buildings, vehicles, trains, ships, planes, half-built sites, stages, Christmas models |
| All at once while it opens | the threads start as soon as the city's data is there. One plans streets and railway, one the land's colours, one the hills. The cars' shapes are made meanwhile, the buildings' as soon as the plan says which there are. Planes and ships come after the first picture |
| Only what changed | when the city grows, the thread that paints works out what changed; only those squares of land are painted again. The rest of the work is spread over many pictures. A road bridge that stands as it did is kept, and the level crossings keep their material: with its last user three.js forgets a drawing program, and making it again takes a slow card a quarter of a second |
| Lanes come over as numbers | a big city's lanes have 115,000 points. The painter sends them in one array, not as small objects, which the page took 35 ms to unpack (`sent` and `back` in `shared/city/lanes.ts`) |

### Windows at night

Each pane is split into rooms. Six in ten are lit, in four warm colours, others in every house. Panes too narrow for a room
(under 0.055 cells) stay dark, or they would show as ragged slivers. A soft glow lies round the lit ones.

## Measured

On one Mac (4 fast cores and 6 slow ones), December 2026, a city of about 900 buildings, 1468 by 819 pixels. A real phone is not measured
yet, only a page of its size on a computer ([phone.md](phone.md)).

### Opening and memory, with steps 1 to 4

The page as users get it, packed, opened again and again. The Mac was busier in one round than in the other, so only compare within a row.

| | The app's city | In 3D |
|---|---|---|
| Opens after, one round | 7.1 to 7.7 s | 5.4 to 5.6 s |
| Opens after, a slower round | 9.9 to 10.6 s | 6.6 to 7.0 s |
| The page stands still meanwhile, in all | 3.3 to 5.6 s | 2.0 to 2.7 s |
| Longest of these | 1.0 to 1.5 s | 0.3 to 0.8 s |
| The page's memory while it opens | 2.6 GB | 2.2 GB |
| 40 s later | 2.2 GB | 1.5 GB |

A picture took 3.9 ms near and 4.2 to 6.4 ms from afar at rest, 7 to 12 ms in a turn, on the busier Mac.

### Zooming on a slow card

The same zoom step by step, with and without stretching, on the same Mac with stretching switched on by hand.

| | All drawn anew | Stretched between |
|---|---|---|
| Slow zoom (1.2% a step), steps that draw the whole city | 440 of 440 | 30 of 440 |
| Quick zoom (4% a step) | 240 of 240 | 38 of 240 |
| A step of the slow zoom, on average, with the card's work | 12.1 ms | 4.3 ms |

A stretched picture lies exactly over the same view drawn anew, only softer.

On a Windows PC with a slow graphics card, zooming for 20 s in a city of 1081 buildings: 36 to 49 pictures took over 50 ms when all was drawn anew,
18 to 28 with stretching, 6 to 9 since what arrives meanwhile waits.

### With step 1 only

One picture, in ms, with the graphics card's work (there are 16.7 for 60 a second):

| Zoom | First test | View rests | Slides, drawn anew | Turns |
|---|---|---|---|---|
| 1 | 10.8 | 3.3 | 10.2 | 6.7 |
| 0.4 | 12.8 | 4.4 | 7.4 | 6.8 |
| 0.15 | 14.0 | 3.1 | 8.0 | 7.4 |
| 0.08, the whole city | 14.2 | 3.6 | 7.2 | 6.6 |

| Also | |
|---|---|
| App's city, to compare | 5 ms near, 7.5 ms from afar |
| At night | 3.2 to 4.1 at rest, 6.9 to 8.3 in a turn |
| With shadows | at rest the same; up to 14 in a turn and 17.2 in a slide, so they stay off at first |
| At `sharp=2` | 4.3 to 4.5 at rest, 10.8 to 13.6 in a turn |
| Sliding, zooming and turning for 18 s at night | 60 pictures a second, none late |
| Land sharp after going elsewhere | 0.13 to 0.24 s |
| The city grows | no pause over 50 ms, also with agents at work (before: up to 200 ms on this Mac, 263 on a Windows PC with a slow card). The longest piece of work, telling the traffic and the people, takes about 38 ms; a changed field paints 7 of 98 squares again |

### The first test against the app's city

What decided for 3D.

| | The app's city | The first 3D test |
|---|---|---|
| A turn, until all is sharp | 0.4 to 2.1 s | 0.37 s, every time |
| Longest pause in a turn | 100 to 217 ms | 19 ms |
| Longest pause while moving | 33 ms; in snow 117 ms | 18 ms |
| The page's memory | 2.6 GB; in snow 3.8 GB | 1.5 GB; in snow 1.7 GB |
| The graphics card's memory, on top of the rest | about 1.6 GB; in snow 2.1 GB | about 0.6 GB; in snow 1 GB, at `sharp=2` |
| Art loaded | 26 to 29 MB | 2 MB |
