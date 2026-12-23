# Buses

The buses of the new cities (step 11.4). Worked out in the page from the streets, the people along them and the
clock. Nothing is saved and no city changes. Who rides them: [riders.md](riders.md).

| File | Does |
|---|---|
| `shared/city/buses.ts` | the lines and stops (`planBuses`, `postStops`), and who drives where now (`Buses`) |
| `shared/city/traffic.ts` | drives them like any other car |
| `shared/city/day.ts` | how many run at each hour (`busesAt`, `schoolRuns`) |
| `scripts/render/busStopModels.ts` | the models: three signs, two roofs |
| `client/city/traffic.ts` | shows them |

The buses themselves were drawn in step 9 (`docs/traffic.md`, Vehicles).

## Lines

| Rule | How |
|---|---|
| City line | A round trip: Central, work, Central again, homes, and back. Each new line goes where most people have no bus yet |
| How many | One from 60 street cells, one more for every 320, six at most |
| Without a station | It goes by the busiest place instead |
| School bus | Up to three schools, 12 cells apart or more: each round up to five stops at homes near it, by the shortest way |
| Which streets | Rather big ones, rather paved ones; turning at a dead end only when all else is much further |
| Too short | A round trip under 120 tiles is no line |

The same city always gives the same lines. When it grows they are worked out again, and the buses start anew along them.

## Stops

- On a straight, plain street cell, on the right: never in a junction, on a bridge or level crossing or beside
  one, at a kerb bay, at a car park's street, or where a lamp stands.
- Every 8 to 14 cells, where most people live or work. None where nobody does.
- Lines share a stop: never two for the same way within 4 cells.
- A blue sign at the kerb, a wooden one on a dirt road, a yellow one where only a school bus stops. Where the
  land behind the pavement is free there is a roof too, with a bench. It goes when something is built there.
- `Stop.wait` is where people stand: on the pavement, before the roof. The roof is just higher than a person.

## On the road

| Rule | How |
|---|---|
| Driving | Like every car: keeps its distance, waits at junctions, lights and barriers. It never leaves its line |
| At a stop | Blinks, pulls over against the kerb, stands 5 to 7 s (9 at its first stop, 12 at a school), blinks and goes. Not before those getting on are in |
| Those behind | Wait. An agent's car goes round |
| Close behind another | It stands 6 s longer, so they spread out |
| How many | One for every 360 tiles of its line at rush hour, three at most |
| By the hour | All at rush hour, two thirds by day, few late, none from 1:00 to 5:00. A night bus or two on weekend nights |
| School buses | 7:00 to 8:48 and 14:30 to 16:18, not at the weekend |
| Coming and going | At their line's first stop, softly |
| `?traffic=0` | No buses. The stops stay |

Simulated on copies of four cities, 10 to 30 minutes at a time: no jams, every stop served, no car standing over a
minute, agents' trips about as quick as before, though
a few more end in a queue and are finished on foot. Two buses that meet in a tight bend may brush for a moment.
