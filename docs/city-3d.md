# The city in 3D

The city drawn in 3D all the time (three.js) instead of from pictures (Phaser). It is being built step by step beside the city
you see in the app: nothing in the app uses it yet, and it is not in the npm package or the extension. The app's city stays as
it is until this one has everything.

Open it while the app runs from a clone of this repository: `http://127.0.0.1:4000/three/?project=<folder>`

| Control | What it does |
|---|---|
| Drag, wheel | move and zoom |
| Q and E | turn; pressed again on the way, it goes on from where it is |
| S | shadows on or off (off at first) |
| `&hour=22` `&snow=1` `&wet=1` `&traffic=0` | the time, how much snow lies and how wet the streets are (0 to 1), how busy the streets are |
| `&sharp=2` | four times the pixels, for smooth edges |
| `&x=300&y=300&zoom=1&turn=1` | a place (in tiles), how near, and which side |
| `&quiet` | without the panel |

## What is there

| Step | What | State |
|---|---|---|
| 1 | land, everything built, cars and night | built |
| 2 | people, trains, ships, planes | not yet |
| 3 | clicking, names, following, the city growing live in the app | not yet |
| 4 | weather, seasons, building sites | not yet |

People will stay drawn pictures that stand in the 3D city and always face you.

## How it works (`client/three/`)

| File | What it does |
|---|---|
| `main.ts` | the page, the camera, what is drawn and when, and the city growing |
| `kept.ts` | the picture of all that stands still, kept from one moment to the next |
| `solids.ts` | makes light shapes of the models, simpler ones for afar, with their windows; the one material they share |
| `ground.ts`, `groundWorker.ts` | the land, painted from straight above in squares on another thread, so a turn needs no new ones; hills, level crossings |
| `drawn.ts` | what the app's city draws by hand and has no model for: river bridges, the harbour, the depot's yard, fences |
| `raised.ts` | roads over the railway, and the railway's bridges over the sea |
| `moving.ts` | what moves on its spot: barriers, signals, traffic lights, opening bridges, container cranes |
| `lights.ts` | lamps with their glow and their pools of light |
| `puddles.ts` | puddles on wet streets |
| `cars.ts` | the city's own traffic, ploughs and the agents' cars, with their lamps |

Everything else is `LiveTurn` in `client/city/turn.ts`, which already stood the whole city in 3D for the turn: the same
models, light, night and snow. Trees stay flat pictures that face you. Where the wild plants stand comes from
`shared/city/plants.ts`, for both cities.

### Why it is fast

| Idea | How |
|---|---|
| What stands still is drawn once | land and buildings are kept as a picture with a margin of 256 pixels round the screen, and how far away each point is. While the view rests or slides, that picture is laid down and only cars, arms and lamps are drawn over it. It is drawn anew when you zoom, turn, or slide past the margin |
| Less detail from afar | every model has six versions; parts smaller than about a pixel are merged. One is chosen for the zoom |
| One material | all models share it, their colours are in the shapes, so many of one model are one order to the graphics card |
| Only what changed | when the city grows, the thread that paints works out what changed; only those squares of land are painted again. The rest of the work is spread over many pictures |

### Windows at night

Each pane is split into rooms. Six in ten are lit, in four warm colours, others in every house. Panes too narrow for a room
(under 0.055 cells) stay dark, or they would show as ragged slivers. A soft glow lies round the lit ones.

## Measured

On one Mac, December 2026, a city of about 900 buildings, 1468 by 819 pixels. Not tried yet: Windows, a weak graphics card, a phone.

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
| Ready after | 4 to 5.5 s, a few times over 6 s (the app's city: 4.3 to 4.6 s) |
| Land sharp after going elsewhere | 0.13 to 0.24 s |
| The city grows | longest pause 50 to 83 ms; a changed field paints 7 of 98 squares again |

### The first test against the app's city

What decided for 3D. Memory was measured with the first test and not again since.

| | The app's city | The first 3D test |
|---|---|---|
| A turn, until all is sharp | 0.4 to 2.1 s | 0.37 s, every time |
| Longest pause in a turn | 100 to 217 ms | 19 ms |
| Longest pause while moving | 33 ms; in snow 117 ms | 18 ms |
| The page's memory | 2.6 GB; in snow 3.8 GB | 1.5 GB; in snow 1.7 GB |
| The graphics card's memory, on top of the rest | about 1.6 GB; in snow 2.1 GB | about 0.6 GB; in snow 1 GB, at `sharp=2` |
| Art loaded | 26 to 29 MB | 2 MB |
