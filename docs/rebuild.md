# The rebuild: saved towns on the new city plan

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

## The server after the switch

The page shows the new city ([city-view.md](city-view.md)), with a button to the old town. When a town is opened, grows or saves its work, `server/city/keeper.ts` sends it to a worker thread (`worker.ts`) that updates the city in `city.db`. A failure is logged and never stops the town. A project first started after the switch gets its city then, with the new railway if the other cities have it: that is laid in a thread of its own and saved when it's done. With no `city.db`, the keeper does nothing.

## The switch and the undo

Run with the server stopped. Each asks first (`--yes` skips the question).

| Command | What it does |
|---|---|
| `tiny-foremen city` | Backs up the saves and compares each with its original, builds every city in a draft database, adds what changed since the save, reads all of it back and checks it, then puts `city.db` in place in one move. If anything fails, there is no `city.db` |
| `tiny-foremen city undo` | Sets `city.db` aside as `city.db.undone-<time>`. The towns were never touched and keep the work done since |
| `tiny-foremen restore <backup folder>` | Puts a backup of the town saves back, backing up what it replaces |

A save that cannot be read is named and left alone; the others still move.

`node scripts/rehearse-switch.ts <backup folder> <new throwaway folder>` rehearses all of it on a copy: the real command, the real server with hook messages, a restart, the undo and the restore. It also rewrites the private comparison pages with the switched cities. It only reads the projects.

## Known

- Today's modern town gives a folder no building when its map has no plot left. The new city gives every folder an address, so a large project can gain many folders at the switch.
- A folder's further buildings (annexes) can find no room near it. They are listed; the folder keeps its main building.
