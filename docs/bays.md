# Kerb parking and loading bays

Bays cut into the pavement of a new city's paved streets, with planted ends (step 8.8).

| File | Does |
|---|---|
| `shared/city/bays.ts` | which straight stretches can have bays, and how a street with them is drawn |
| `server/city/bays.ts` | which kerbs get one and whom it serves; turning them on and off |
| `scripts/render/bayModels.ts` | the models: bays, the cells beside a row, signs, meter, tree |

## Rules

1. Loading first: factories, warehouses, industrial campuses, workshops, malls and supermarkets. Alongside the building if possible, else shared within 2 street cells of its door, up to 4 buildings a bay.
2. Then parking: workplaces with no car park (within 4 cells), then apartments, shops, hotels, restaurants and theatres (within 2). Two buildings share a bay, which has two spaces.
3. Only on straight asphalt: never on a junction, bend, bridge, flyover, rail crossing, ramp, or where gravel meets asphalt, and never in front of the door of the building beside it.
4. One side of a stretch only, and at most half of its usable kerb.
5. A stretch's first and last cells never have a bay: the middle line slants over there, so it never jumps and both lanes stay the same width.
6. No building, street or car park moves. The same city always gets the same bays, and a bay stays unless its street changes.

| Street level | Bay |
|---|---|
| 0 (gravel) | none |
| 1 | plain; loading has a white edge line and a sign |
| 2 | marked spaces, a sign, hedges at both ends; loading is yellow and hatched |
| 3 and up | meters and a tree too |

Street lamps on the bay's side stand across the street instead. People walk behind the parked cars. Who parks there: [traffic.md](traffic.md), Parking.
The cars and trucks stand still and fill only some of the spaces: they start moving with traffic (step 9).

## Saving, and turning them on

The bays are saved with the city (`bays`, in `city_infrastructure`): cell, side, use and the buildings served.
New ones come only when work has built something or raised a district.

| | |
|---|---|
| a new project | has them from the start |
| a city from before | none until `tiny-foremen city bays` (stop the server first; it asks, and backs up the city database) |
| `tiny-foremen city bays undo` | takes them away; everything else stays as it was |

Checks: `node --test server/city/bays.test.ts server/city/switch.test.ts`. Pictures: `npm run render -- --only bays`, then `node scripts/copy-rendered.ts`.
