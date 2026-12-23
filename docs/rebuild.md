# The rebuild: saved towns on the city plan

Step 8.6E, started 2026-12-22. [City store](city-store.md) · [City planning](city-planning.md) · [What a town keeps](migration-review.md)

**Status: the rebuild, growth, switch and undo are built and rehearsed on copies, and the first real switch was made on 2026-12-22. On a computer that has not been switched, the server does nothing with any of this.**

## What it does

`rebuild(town)` in `server/city/rebuild/` takes a saved town and gives its plan and its city. It writes nothing and uses no clock, so the same save always gives the same city.

| Step | File |
|---|---|
| Read a save of any age, repair a copy of it | `prepare.ts` |
| One row per folder, the hall first, the world's building styles, the plan | `rebuild.ts` |
| A hall site where the plan has none | `hall.ts` |
| Addresses, annexes, upgrades, suites | `addresses.ts`, with `frontage.ts` and `ferries.ts` |
| Parking | `parking.ts` |
| Harbour, yards, depot, structures, bridges, street upgrades, off the railway | `carry.ts` |
| District levels | `districts.ts` |
| Every rule checked, before saving and after reading back | `check.ts` |

The rules are those approved in the [access](access-review.md), [migration](migration-review.md) and [crossing](crossing-review.md) reviews. Tests hold four of the eight review towns to exactly the results shown there.

## Older saves

| Save | What happens |
|---|---|
| No files in the project root, or no buildings | The hall's site is kept, with nothing built on it |
| A folder with several buildings | One address. The others become annexes of the same kind and style near it. Edits count once |
| Edits in a folder with no building | Kept in the totals and listed |
| Island town (version 1) | Rebuilt from its folders at level 0, with the yards, depot and structures the app gives a town of that size today. No bridges |
| Saved before work, the depot or a yard existed | The app's usual repairs, on the copy |
| Project folder gone | Rebuilt from the save and marked. The rebuild itself never opens a project folder; the switch lists its files |
| Broken, or from newer code | Refused with the reason. The file stays as it is |

## Rules added here

- **Styles.** Each world gets a main and a second building style from its seed, for the city plan's 60/30/10 mix. Experimental designs stay rare accents. The generated review towns keep traditional and contemporary.
- **Contents.** A folder whose name says nothing gets its kind of building from what most of its files are, as approved for the catalogue.
- **A full city.** Buildings under the drawn railway normally move after placing. Where one has nowhere to go, the whole town is placed again with the track kept clear from the start. If the hall's only plot is under the track, a clear civic plot is cut for it first.
- **Unused parking.** A lot no building uses any more gives its land back.

## Rehearsing

```sh
TINY_FOREMEN_DIR=<throwaway folder> node scripts/rehearse-rebuild.ts <backup folder>
```

It refuses to run on the real saves folder. It restores the backup into the throwaway folder, rebuilds each town twice and compares, saves the cities in a test database, reads them back and checks them again. The comparison pages go to `assets/rendered/rehearsal/`, which is git-ignored because they show project names: keep them and their pictures out of `docs/`.

`prepare()` also takes the project's `.tinyforemenignore` list, so files it leaves out are left out of the new city.

## A saved city grows

`follow(plan, city, town, files)` in `server/city/grow.ts` brings a saved city in step with its town. It writes nothing itself; `updateCity()` saves only the rows that changed.

| What happened | What the city does |
|---|---|
| New folder | An address by the rebuild's rules: own plot, then a suite, then its parent's building. Never under the railway |
| Folder gone | Its land is free again. Its edits stay in the totals, and count again if it comes back |
| Edits | Levels rise at the building's own door. Parking comes where there is room |
| The town built a harbour, bridge, yard, structure or annex | The city gets it too, or lists it as finding no room |
| Nothing new | Nothing changes |

What is built never moves and levels never go down. Counting twice gives the same as counting once, so a missed update is made up by the next.

## The running server

The page shows the city ([city-view.md](city-view.md)). When a project is opened, grows or saves its work, `server/city/keeper.ts` sends its town to a worker thread (`worker.ts`) that updates the city in `city.db`. A failure is logged and never stops the server.

**A project without a city gets one then, `city.db` or not.** Its railway is laid in a thread of its own and the city is saved when that is done. The saved town is only read.

| The new city starts with | When |
|---|---|
| everything: people, farms and industry, services, the air and land choices | it is the first city there |
| what any of the other cities has turned on | there are others |
| kerb bays, savings, the laid railway | always |

`tiny-foremen restore <backup folder>` puts a backup of the town saves back, backing up what it replaces.

`switchWorlds()` (`server/city/switch.ts`) plans many saved towns at once: all or nothing, with a checked backup first. Until 2026-12-23 it was the `tiny-foremen city` command, with `city undo`; both are gone, as there is no old view to go back to. The tests still use it.

## Known

- Today's modern town gives a folder no building when its map has no plot left. The new city gives every folder an address, so a large project can gain many folders at the switch.
- A folder's further buildings (annexes) can find no room near it. They are listed; the folder keeps its main building.

Streets are built to every door, and to both ends of the ferry of each island somebody is on (`upgrade()` in `carry.ts`, `support.ts`): without them nobody could reach the boat.

A project's first city (`server/city/first.ts`): every folder there is gets its place, then the homes and shops, then folders that found no land look once more along the new streets. A grown city keeps some plots downtown and in the commercial districts free for folders to come (`keptPlots()` in `support.ts`: 15% of the folders, at most 60). A zone that is over its share of buildings stops only what would add to it, not the rest of the city (`valid()` in `placement.ts`).
