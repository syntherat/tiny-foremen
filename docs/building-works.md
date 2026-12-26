# Building works

A new small building goes up in about 18 seconds, a new level takes 11 (`client/city/growth.ts`, `scaffold.ts`). One that becomes another building takes 45: the old one is taken down first. A large one takes minutes, in stages. Only the look: what agents earned is saved and counts at once.

## Large projects

| | Takes |
|---|---|
| Towers, big offices, campuses, hospitals, arenas, power stations | 10 minutes |
| Stadiums | 20 minutes |

| Stage | Share | What you see |
|---|---|---|
| Digging | 14% | a hoarding round the plot, excavators that fill tippers, bulldozers, heaps of soil that grow |
| Footing | 10% | concrete in its boards, rods, a pump and a mixer, the tower crane. A stadium's ground is rolled instead |
| Frame and walls | 69% | bare floors and columns go up, the walls follow behind nets and scaffolding. A stadium first gets a low ring in bare concrete, then stand after stand |
| Clearing up | 7% | the building stands, the last materials go |

- Which designs are large, how long they take and the stages: `shared/city/bigWorks.ts`.
- When one began is a line in the city's history (`works-begun`, `server/city/begun.ts`). So it goes on by the clock: a reload or a closed page changes nothing.
- It begins when a plot gets a large building, or its building becomes another, large one. What was there is [taken down first](#taking-down-the-old-building). Four at once in a city; any more go up like a small one.
- Buildings that already stood are never rebuilt for it.
- A click on the site says how many minutes are left.

## Taking down the old building

| Part | Share of the time | What you see |
|---|---|---|
| Down | large: the first 12% (72 seconds of a tower's 10 minutes, 2 and a half minutes of a stadium's 20); small: the first 40% of 45 seconds | a hoarding and scaffolding, the walls go from the top, then the bare floors, heaps of rubble by the fence |
| Up | the rest | a large one's stages as above, squeezed into what is left; a small one goes straight to its frame and walls |

- It is the old building's own 3D model, cut off lower and lower (`fallen` in `shared/city/bigWorks.ts`). Until the first picture is there, the old building stands.
- What stood there is kept with `works-begun` in the city's history, and reaches the page as `ViewSite.was`. Works that began before 2026-12-24's change have none: they begin with the digging.
- Meanwhile tippers fetch the rubble of a large one.
- A small one is drawn every 1.5 seconds from near and every 6 from afar, has a crane only if it is tall, and stands at once after a reload.
- Only the same building with a new level keeps standing, behind scaffolding. Car parks and stations change behind scaffolding too: down to the ground floor, then up again (17 seconds for a station).

The trees and the year on the squares at Christmas and New Year are built and taken down in the same way: [christmas.md](christmas.md#coming-and-going).

## Who works there

All of it goes by the clock (`shared/city/siteWork.ts`), so every side of the city shows the same and a reload carries on.

| | Does |
|---|---|
| Excavator | digs, swings round, fills the tipper beside it: four scoops, then the tipper drives off and tips its load on the heap |
| Bulldozer, roller | to and fro over their own lane |
| Pump | its arm goes over the footing |
| Tower crane | fetches a load from the pile by the fence and sets it down on the top floor (26 seconds) |
| Hoist | its cage goes up and down |
| Builders | 6 or 7 on a tower: on the footing, then on the top floor, and by the fence. Up to 12 on a stadium |

The machines that never leave the site (excavator, bulldozer, roller) are drawn 40% bigger than their models, the lorries 15%, as in the streets.

## Lorries

While a large site is under way it has 1 to 4 lorries of its own in the city's traffic, more where the way is long (`shared/city/siteTrucks.ts`). About every 40 seconds one stops at its gate.

| Stage | Comes | Leaves |
|---|---|---|
| Taking down | an empty tipper | with rubble |
| Digging | an empty tipper | with soil |
| Footing | mixers with concrete, flatbeds with steel rods | empty |
| Frame and walls | mixers, flatbeds with steel beams; later delivery trucks with windows and panels, for a stadium with seats | empty |
| Clearing up | an empty tipper | with rubble |

- They come from the nearest place by road: out of town, the harbour, a ferry landing or a depot. Soil goes to a depot only where there is nothing else.
- They keep to the traffic's rules, stop at the kerb by the gate with their hazard lights on, and a builder comes out to them. With no room by the gate they stop anywhere along the plot. A site no lorry can reach gets none.
- A new stage sends those that are no longer needed away. Like all traffic they are never saved.
- Nobody brings groceries to a shop that is still a building site.
- A click on one says what it has, from where and to where; the site's card says what it gets and sends.

## Road works

When a street gets a new surface, up to four stretches of 3 to 5 road cells in a city are dug up lane by lane; the rest of the streets change at once, as before. Never closed: one lane is always open.

| Step | What you see |
|---|---|
| 1 | cones and a barrier close one lane, a light stands at each end |
| 2 | a planer takes the old road off, into a tipper before it |
| 3 | a paver lays the new road, a roller goes over it |
| 4 | the cones go, and the other lane is next |

- A lane takes 22 seconds and 14 more for each cell, so a stretch of five takes about three minutes.
- The lights let the two ways take turns, 11 seconds each while others wait. A car goes in only when there is room for it behind the works. Agents' cars and emergency cars claim the way first.
- A lane is closed or opened only while nobody is on the stretch.
- No works at a crossing, a bus stop, a level crossing or a parking space, and none while traffic is off.
- Like all traffic it is only the page's: nothing is saved, and after a reload the new street lies there.
- Where: `shared/city/roadWorks.ts` (where, when, who may pass), `client/city/roadSite.ts` (what is seen), `client/city/side.ts` (the old and the new street, half and half).

## How it is drawn

`client/city/siteBuild.ts` puts it together and `siteShot.ts` draws it: the building's own 3D model cut off where the walls end, with the frame, machines and scaffolding of `scripts/render/siteModels.ts`. It runs in a thread of its own (`siteWorker.ts`), started only when a city has a large project. `client/city/bigSite.ts` asks for a new picture every 6 seconds while the site is on screen, and draws the moving crane itself.

What moves is drawn once, in the same thread, on one sheet for each side of the city: the parts of the machines in every direction they need. `client/city/siteCrew.ts` says which machines and gangs are at work at each stage, `siteLife.ts` moves them. Each picture of a site comes with a second one of what stands before them (the fence, a stadium's near stands), so they pass behind it, and says where there is work: the footing, the top floor, the hoist.

Tests: `shared/city/bigWorks.test.ts`, `shared/city/siteWork.test.ts`, `shared/city/siteTrucks.test.ts`, `shared/city/roadWorks.test.ts`, `server/city/begun.test.ts`, `client/city/growth.test.ts`.
