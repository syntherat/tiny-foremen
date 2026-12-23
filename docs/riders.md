# Riding buses and trains

Townspeople go by bus and by train (step 11.5). Worked out in the page: nothing is saved and no city changes.

| File | Does |
|---|---|
| `shared/city/riders.ts` | where people wait, where each stop or platform can take them, getting on and off |
| `shared/city/strollers.ts` | walks them there and on, like everybody on foot ([townspeople.md](townspeople.md)) |
| `shared/city/buses.ts`, `shared/city/trains.ts` | what they ride on ([buses.md](buses.md), [trains.md](trains.md)) |
| `client/city/townspeople.ts` | shows them, on a platform or by a shelter at the right depth |
| `shared/city/riders.test.ts` | the rules below, on test cities |

## A trip

| | By bus | By train |
|---|---|---|
| 1 | out of a door, along the pavement to the stop | the same, over the forecourt and in at the station's doors |
| 2 | waits at the kerb, before the shelter if there is one | comes out on the platform a few seconds later, and waits on its open part |
| 3 | gets on at the front | walks to the train and gets on |
| 4 | rides unseen, at most two thirds of the way round | the same |
| 5 | gets off behind the front door and walks to a door near by | gets off, walks in under the roof, comes out of the station and walks on |

## The rules

- **How many:** about one party at a stop and four or five on a platform at the busiest hour, fewer by the hour like
  everybody on foot (`afootAt`). At most 55 percent of those on foot are on their way to one or waiting there.
- **Where to:** where people want to be at that hour (`pull`), 5 cells at most from a stop, 14 from a station.
- **Spots:** 5 at a stop, up to 7 on a platform, one party to each.
- **Which platforms:** only where one is right beside the track the train stops at, with a street to the station's
  doors. On two tracks with one platform, only the trains on the near track take people.
- **Under a roof** nobody could be seen, so they wait beside it. Under Central's great roof they are seen through the glass.
- **Getting on:** the bus or the train waits for those who have started to. Nobody starts in its last 2 seconds or so.
- **Nothing comes:** after 260 seconds, or 15 once no bus or train runs there any more, they walk to a door near by.
- **School buses:** in the morning a grown-up brings a child to the stop and walks home again. In the afternoon the
  children ride back and walk the last bit alone. Nowhere else does a child go alone.
- **When the city grows:** who waits, waits on, if the stop is still there. Those aboard a bus go with it, as buses start anew.
- `?people=0`: nobody. `?traffic=0`: nobody goes by bus.

## Checked

On copies of four real cities, at every age from village to modern city, 4 to 5 minutes of the rush at a time: nobody
jumped, got lost or was left standing. They wait about a minute and a half, with 5 parties at one platform at the most. No car stood still for longer than it does without them. In the biggest city it
takes about 0.05 ms more of each frame.

Known: about one party in ten gives up waiting, mostly where only one bus comes by. A child who gets off a school bus is alone.
