# Trains

The trains of the new cities, which run by the clock. The railway they run on:
[railway-layout.md](railway-layout.md), [growing-up.md](growing-up.md).

| Train | When | What it is |
|---|---|---|
| Steam | a new city | a small engine with side tanks, five timber carriages |
| Late steam | from 50 edits | a long engine with its tender, three carriages in cream and the line's colour |
| Diesel | from 200 edits | a round nose, three ribbed steel carriages |
| Electric | from 600 edits | four cars with wide doors, a cab at each end |
| Modern | from 1500 edits | four cars with a long nose at each end |
| Goods | the freight line | an orange shunter with box, gravel, tank and container wagons, six in all |

- Each line's trains wear its colour on the map.
- A passenger train is about 4 road cells long (the user asked for longer ones), as most platforms. At the shortest, 3
  cells, its ends stand a little past the platform. A carriage is 0.67 tiles wide; two tracks lie
  1.12 apart, so trains pass each other.
## How they run (`shared/city/trains.ts`)

Worked out in the page from the clock. Nothing is saved and no city changes.

| Rule | How |
|---|---|
| Which way | Round their line on the right-hand track, one way on a single track. A line not finished yet has one train, there and back; it never turns round |
| Stops | Every station of its line: 6 s, Central 10 s, 9 s at the end of an unfinished line. Its middle stops at the platform's middle |
| People | Get on and off where a platform touches the track ([riders.md](riders.md)). The train waits for those who are getting on |
| How many | About one for every 450 tiles of track, fewer at night. They come and go where nobody looks |
| Goods train | From 600 edits, where there is more than one finished line: on the longest, 10:00 to 15:30 and at night. It doesn't stop at stations |
| Speed | 3.4 tiles a second with steam, up to 6 for the modern ones |
| Signals | Red while the track behind them is taken, green when it's free for the next train |

**Never two in one place, and never stuck:** a train waits only at a *berth*, a place clear of every other line,
mostly at a signal. It leaves when all the track to its next berth is free, and takes that track for itself; what
it has passed is free again, all of it once it stands. Every way keeps one berth more than it has trains, so somebody can always move.

The way of each line comes with the city's view (`ways` in `server/city/railway/reach.ts`, `way` in
`shared/city/view.ts`): points half a cell apart along the finished track.

## Level crossings (`shared/city/barriers.ts`)

| When | What happens |
|---|---|
| A train is about 10 s away (4 s if it gets its track late) | the lights flash; nobody new may go on |
| 2 s later, once everybody is off | the arms come down on both sides, in 1.7 s |
| All down | the train may come. If somebody is still there it brakes and waits |
| The train has passed | the arms go up; traffic goes on when they are three quarters up |

- **Never down on anybody.** Before the arms move, and while they do, the crossing asks who is on it or can't stop
  any more: cars, agents' cars, agents and townspeople on foot. If somebody is, the arms go up again.
- **Agents go first.** While the train can still stop, a crossing stays open for an agent who is about to cross, and
  opens for one who waits, for up to 12 s for each train. In simulations their cars waited 11 s at the most.
  An agent's car that waits there doesn't count as stuck.
- Tracks with one cell of street or less between them share their barriers. Where a road only runs beside the track
  there are none.
- Trains wait clear of level crossings where there is room for it, so a waiting train doesn't close a road.
- Townspeople already between the arms hurry off, or stop before the track.
- On dirt roads the posts are of timber. The posts are pictures (`scripts/render/crossingModels.ts`, drawn with
  `npm run render -- --only barriers`, then `node scripts/copy-rendered.ts`); the page draws the arms and lamps
  (`client/city/barriers.ts`), in the live turn too.
- With `?trains=0` they stay open.

## How they are drawn (`client/city/trains.ts`, `trainArt.ts`)

- A sheet for each age has every car seen from 32 headings, uncoloured; the page colours it for each line.
  A second sheet has the lit windows, for the night.
- Beside a platform a car goes behind or before each slice of the platform's picture (`shared/city/slices.ts`).
- In the live turn trains and cars show the picture for how they are seen at that moment, fitted to their exact heading
  with their walls upright (`head()` in `client/city/turn.ts`), with their lamps.
- `?trains=0` in the address leaves them out.

## How they look

- The electric trains take their power from a rail beside the track: the cities have no overhead wires.

| File | Does |
|---|---|
| `scripts/render/trainModels.ts` | the models, and which cars make a train (`TRAINS`) |
| `scripts/render/carModels.ts` | the parts they share with the cars: skins, glass, wheels |
| `scripts/render-trains.ts`, `render/trainSheet.{ts,html}` | the app's sheets, `client/public/art/trains/` |
| `scripts/render-trains.ts --review`, `render/trains.html`, `render/trainsPage.ts` | the review sheet, `assets/rendered/trains/trains.png` |
