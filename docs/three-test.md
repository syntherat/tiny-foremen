# The 3D test

A small test of drawing the city in 3D all the time (three.js) instead of from pictures (Phaser), made in December 2026 to
compare looks, speed and memory. It stands beside the city: nothing in the city uses it, and it is not in the npm package
or the extension.

Open it while the app runs from a clone of this repository: `http://127.0.0.1:4000/three/?project=<folder>`

| Control | What it does |
|---|---|
| Drag, wheel | move and zoom |
| Q and E | turn; pressed again on the way, it goes on from where it is |
| S | shadows on or off |
| `&hour=22` `&snow=1` `&traffic=0` | the time, how much snow lies (0 to 1), how busy the streets are |
| `&sharp=2` | four times the pixels, for smooth edges |
| `&x=300&y=300&zoom=1&turn=1` | a place (in tiles), how near, and which side |
| `&quiet` | without the panel |

## How it works (`client/three/`)

| File | What it does |
|---|---|
| `main.ts` | the page, the camera, and what is drawn: models near the view, and none smaller than a few pixels |
| `ground.ts`, `groundWorker.ts` | the land, painted once from straight above in squares, so a turn needs no new ones; the hills, their shade and the level crossings |
| `cars.ts` | the city's own traffic with the 3D models its pictures were made from |

Everything else is `LiveTurn` in `client/city/turn.ts`, which already stood the whole city in 3D for the turn: the same
models, light, night and snow. Trees stay flat pictures that face you. The hills' shape comes from `shapeHills` in `client/hills.ts`.

## What it showed

One after the other on the same Mac, 1468 by 819 pixels. The city has everything in it, the test has not (see below), so
the test's numbers would go up somewhat.

| About 900 buildings | The city | The 3D test |
|---|---|---|
| Ready after | 4.3 to 4.6 s; in snow 6 s | 4 s; in snow 3.9 s |
| A turn, until all is sharp | 0.4 to 2.1 s | 0.37 s, every time |
| Longest pause in a turn | 100 to 217 ms | 19 ms: none to be seen |
| Longest pause while moving | 33 ms; in snow 117 ms | 18 ms |
| Pictures a second | 60 | 60 |
| The page's memory | 2.6 GB; in snow 3.8 GB | 1.5 GB; in snow 1.7 GB |
| The graphics card's memory, on top of the rest | about 1.6 GB; in snow 2.1 GB | about 0.6 GB; in snow 1 GB, at `sharp=2` |
| Art loaded | 26 to 29 MB | 2 MB |
| One picture, with the graphics card's work | 5 ms near, 7.5 ms from afar | 8 to 10 ms near, 12 to 14 ms from afar |

| A new project, 16 plots | The city | The 3D test |
|---|---|---|
| Ready after | 2.2 s | 2.1 s |
| A turn | 0.2 s, pauses of up to 83 ms | 0.37 s, no pause |
| The page's memory | 1.8 GB | 1 GB |

Not tried: Windows, a weak graphics card, a phone.

## What is still different

| | In the test |
|---|---|
| Not there | people, agents, trains, ships, Christmas decorations, festivals and building sites, names and cards |
| Windows at night | lit in random pieces instead of pane by pane |
| Lights at night | car lights are missing |
| Work for the graphics card | about twice as much; simpler models from afar would bring it down |
| New | shadows of buildings, sharp from every angle and at every zoom |
