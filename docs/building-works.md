# Building works

A small building goes up in about 18 seconds, a new level takes 11 (`client/city/growth.ts`, `scaffold.ts`). A large one takes minutes, in stages. Only the look: what agents earned is saved and counts at once.

## Large projects

| | Takes |
|---|---|
| Towers, big offices, campuses, hospitals, arenas, power stations | 10 minutes |
| Stadiums | 20 minutes |

| Stage | Share | What you see |
|---|---|---|
| Digging | 14% | a hoarding round the plot, excavators, a bulldozer, tippers, site huts |
| Footing | 10% | concrete in its boards, rods, the tower crane |
| Frame and walls | 69% | bare floors and columns go up, the walls follow behind nets and scaffolding. A stadium first gets a low ring in bare concrete, then stand after stand |
| Clearing up | 7% | the building stands, the last materials go |

- Which designs are large, how long they take and the stages: `shared/city/bigWorks.ts`.
- When one began is a line in the city's history (`works-begun`, `server/city/begun.ts`). So it goes on by the clock: a reload or a closed page changes nothing.
- It begins when a plot gets a large building, or its building becomes another, large one. What was there first makes way. Four at once in a city; any more go up like a small one.
- Buildings that already stood are never rebuilt for it.
- A click on the site says how many minutes are left.

## How it is drawn

`client/city/siteShot.ts` draws the building's own 3D model cut off where the walls end, with the frame, machines and scaffolding of `scripts/render/siteModels.ts`. It runs in a thread of its own (`siteWorker.ts`), started only when a city has a large project. `client/city/bigSite.ts` asks for a new picture every 6 seconds while the site is on screen, and draws the moving crane itself.

Tests: `shared/city/bigWorks.test.ts`, `server/city/begun.test.ts`, `client/city/growth.test.ts`.
