# The railway, laid round the city

Built 2026-12-22. [City planning](city-planning.md) · [City view](city-view.md) · [Crossing review](crossing-review.md)

**Status: every new project's city gets its railway this way by itself ([below](#a-new-project)).** A city from before 2026-12-22 keeps the one it was planned with until [the switch below](#the-switch-and-the-undo) is run.

The city plan lays its railway before any building stands, so tracks cross streets at any angle and run under plots. `relay(plan, city, town)` in `server/city/railway/relay.ts` lays it again once the buildings are known. It gives back a new plan and city and changes nothing it was given. No building, address or level changes. A station moves where that puts it beside its own straight track. The same city always gets the same railway.

## Steps

| Step | File |
|---|---|
| The planned lines lie across each other. Two lines that cross do so twice: between those places they trade the stretch, with its stations, until as few as possible cross. Never on a bridge, nor in Central | `untangle.ts` |
| What the land holds, cell by cell | `land.ts` |
| Every line finds a new way past the same stations, in the same order. It looks for straight track with room for the station beside it | `tracks.ts` |
| Each station moves beside its line, where it isn't served well already | `stations.ts` |
| Bad crossings close; what that cuts off is joined again | `streets.ts` |
| Each stretch slides clear of the plots beside it, like a sprung rail | `slide.ts` |
| Where its gravel lies over the edge of a road it doesn't cross, all rails close by move off it together, if nothing is in the way | `offRoads.ts` |
| Where that leaves a crossing slanted, the streets are fitted once more, to the track as it lies now; the better of the two stays. The rounds learn from the track before these two steps; only the three best of each search are finished, and lines laid again that may beat the best | `relay.ts` |
| No track turns on the spot: a bend sharper than 16 degrees within 0.6 of a cell is drawn afresh, gently, as clear of the plots as it can. Also for a saved city as it is read (its save stays as it is) | `shared/city/smoothTrack.ts`, `gentle.ts` |
| Rails end only on other rails or at a buffer stop: each branch bends gently onto the track it joins and runs along it, short gaps close, and a young line never stops just past a junction. Also for a saved city as it is read | `reach.ts` |
| What is still wrong, measured on what the page draws | `faults.ts` |
| Bad spots are made dearer and it is laid again; the best round counts; plots are trimmed | `relay.ts` |

It tries three sets of costs, six rounds each, and then lays the worst lines again one by one; the best counts: about a minute a city, once. A slanted crossing or track under a building counts most against a round, and so does a line much longer than it was.

## Rules

| What | Rule |
|---|---|
| Track | Headings 45 degrees apart, at least 4 straight cells between two bends, every bend the same curve |
| Lines and lines | They run side by side and part at switches. Rails straight over other rails, or a line that crosses another, cost much; the test cities have none to six places left, one of 270 folders has 14 |
| Never on | Buildings, stations, big sites kept for later, the harbour, ferry footpaths |
| Stations | Straight track along the whole platform if there is a spot within 18 cells, the nearest one that serves the most of its lines. Same name, lines and order along each line. A platform may get shorter (3 cells at least) if nothing longer fits. Central never moves |
| Crossing a street | Square (within 12 degrees), no bend on it, no door at it, 3 cells from a station and 5 from Central |
| Coming past a street | Its gravel stays off the road and its kerb (`shared/city/roadSurface.ts`) where nothing is in the way; gravel left on the road counts as a slanted crossing |
| A crossing that can't be like that | Closes. Its two sides are joined along streets, planned streets or free land, squarely over the track, or by a flyover |
| Flyover | 3 cells up, over the tracks, 3 cells down. It may curve. Nothing joins it half way, no door opens onto it, and it keeps a cell from stations |
| Nobody is cut off | Every door, bridge and ferry landing that could be reached still can |
| The airport | A layout that leaves no way from the airport's street to the town costs as much as a station with no place, and the track in the way gets dearer in the next round (`sealed()` in `relay.ts`) |
| The old track | Its land and its gravel are free again for the new one |
| Land for later | A plot with track, a flyover or a new street on it keeps its largest clear part with a street in front, or goes |
| Freight | A freight line keeps its land and stays clear of buildings, though it is drawn only once its yard is built |
| Lines | A line lists each station once |
| No rings | A line that comes back to its own track after going all the way round costs as much as 150 cells of track, counted while looking for the way. If the best way still has a ring, the whole line is planned again with many more ways kept open. A wide sweep, or a way out and back past stations, is no ring |

## What is saved

A plan laid this way has `rules: 5` (4 and lower: its lines still ran across each other), its finished tracks in `laid` and its flyovers in `flyovers`; `lines` are the routes over those tracks. Both are part of the saved plan ([city store](city-store.md)). A plan without `laid` behaves as before.

Growth keeps to it (`server/city/grow.ts`): nothing new stands on the track, no new door opens onto a crossing or a flyover, and a new street follows the ones in use before it opens another crossing. `checkRailway()` in `server/city/rebuild/check.ts` holds this after every change.

Each finished run of track also keeps which line it belongs to, and each station where its house stands,
so the railway can open bit by bit (docs/growing-up.md).

## Results on the test cities

| | Level crossings | Slanted | By a station | Buildings with track under them | Stations without straight track along a whole platform | Flyovers |
|---|---|---|---|---|---|---|
| Knollwick | 42 to 13 | 35 to 0 | 13 to 1 | 21 to 0 | 30 to 5 of 35 | 3 |
| Quarry | 31 to 6 | 26 to 0 | 7 to 0 | 15 to 0 | 34 to 2 of 43 | 5 |
| Pine | 8 to 2 | 7 to 0 | 4 to 0 | 0 to 0 | 21 to 0 of 22 | 2 |

Stations moved: 26, 32 and 16, by 6 to 8 cells on average and 18 at most. 30 new folders in each city open no new crossing.

## The switch and the undo

`server/city/railway/switch.ts`. Run with the server stopped; each asks first (`--yes` skips the question).

| Command | What it does |
|---|---|
| `tiny-foremen city railway` | Backs up the town saves and `city.db`, compares both with the originals, lays every railway in a draft database (each in its own thread, `layer.ts`), reads all of it back and checks it, then puts the draft in place in one move. A city whose railway was laid by older rules gets a new one too |
| `tiny-foremen city railway undo` | Puts the database from before back, and keeps the one it replaces as `city.db.railway-undone-<time>` |

- **If anything fails, nothing has changed.** That includes the server running at the start or again by the end, the database changing meanwhile, and a city that would get more slanted crossings or more track under buildings than it had.
- **Folders' buildings never move in a saved city.** Homes and shops the new track touches go, and the city builds as many again elsewhere; a layout that touches no folder's building always comes first.
- **The copy for the undo** is `city.db.before-railway-<time>`, beside the database, so it's never pruned with the older backups.
- **Work done in between is not lost by an undo.** The town saves have it, and a city catches up when its town is next opened. Homes and shops turned on or off since stay that way.
- **Projects started later** need no command (see below). Run again, the command leaves cities whose railway is by today's rules alone. Each run is undone in turn.
- A project's first plan (`server/city/worker.ts`) runs this too, so no city ever starts with a track through a building.
- A city whose town save can't be read is named and left alone.
- So is one where the new track would have to run over a folder's building: it keeps the railway it has, and the others go on.

## A new project

However big the project already is when it is first opened, its city is worked out in a thread of its own (`server/city/worker.ts`, `railway/layer.ts`), in a few seconds or up to over a minute:

1. Its buildings are placed. The page shows the city from here on, without its railway ([city view](city-view.md)); a building that gets another plot in step 3 is seen to change place.
2. The railway is laid round them.
3. Any building the track or its gravel still touches gets another plot (`railway/offTrack.ts`): folders' buildings and structures all together, or else each that can; homes and shops go and are built again elsewhere.
4. Only then is the city saved, and shown with its railway.

Nearly all of the time goes into `route()` in `railway/tracks.ts`. What a step costs is kept for each line, distances are looked up, and the large arrays are used again, so nothing is made anew in its loop. That made it about twice as fast with exactly the same railways.

What is built later keeps off the gravel too (`clearOfTrack()` in `grow.ts`). `offTrack.test.ts` holds this for three projects, also after more work. Twenty-seven made-up projects were tried as well: none had a building on the gravel in the end. If a building ever found no other plot, the page would still draw it clear of the rails (`docs/city-view.md`).

## Trying it on a copy of saved cities

`node scripts/rehearse-railway.ts <copy of the saves folder>` runs the real command on a **copy** and checks that no building, address, level, district, bridge or harbour changed, and adds 30 folders to each city. Then, on a copy of that copy: the real server with 320 edits a city, a restart, the undo, and the work coming back. It refuses the real saves folder. `node scripts/render-city-view.ts <copy>` then writes a page with each city before and after, in the git-ignored `assets/rendered/rehearsal-railway/`: it shows real project names, so don't share it.

## Known

- 7 of 100 stations have no straight track along a whole platform: buildings, water or other track leave no room near them. Some stations with two or three lines are served well by only one of them.
- Flyovers have no street lamps.
- A few rings are left (one to three a city), nearly all a line's own way round past its stations. Now and then one is a plain turning loop, where a line comes to a station and has no other way back.
- Some lines are longer than before, to keep clear of buildings and cross streets squarely.

Land kept for a town hall that isn't built yet counts as a building here, so no track or street is laid over it.
