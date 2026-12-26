# Synthetic migration review (8.6D)

This rehearsal uses generated version 2 saves only. No live town is read or changed. Run `node scripts/render-migration.ts` with Node 24, development dependencies and Chrome. Open the HTML files in `assets/rendered/migration/`. Focus a folder row or move the pointer over it to mark its address on both maps. Scroll the folder list for the full crowded case.

| Test world | Edits | Folders | Own sites | Shared | Lower district levels |
|---|---:|---:|---:|---:|---:|
| [Pine](images/migration/Pine.png) | 0 | 2 | 2 | 0 | 0 |
| [Delta](images/migration/Delta.png) | 708 | 11 | 7 | 4 | 4 |
| [Quarry](images/migration/Quarry.png) | 2,105 | 98 | 6 | 92 | 3 |

All 111 folders have a reachable address. The left map shows existing streets and project sites. The right map shows the expanded plan, including unbuilt routes and reservations. Each map fits its own extent. A planned route does not confer an earned upgrade.

## Trial and decisions

- `scripts/migration/fixtures.ts` builds the small, developed and crowded examples, verifies and restores their [backups](city-store.md) and removes only the temporary trial directory.
- `trial.ts` uses the restored seed and the [approved planner](city-planning.md). It follows the [Cedar Bay](test-city.md) style mix, places folders in saved order, then applies credited edits. Its milestones reconstruct a possible development sequence from totals. They are not dated historical events.
- The trial saves the plan and a separate synthetic review event in one temporary SQLite transaction, reopens the database and compares both records. The event carries file membership, edit and trip totals, source levels, site assignments and review results. This is a test format only. No production schema or loader change.
- Each shared folder retains its own level and edits and waits for a separate site. Its edits do not raise the host building. No extra work accrues during a rehearsal. Repeating the idle fixture leaves it at level zero.
- `districts.ts` (`server/city/rebuild/`) counts edits once per folder at its new district, including shared addresses. It compares each distinct old and new district pair and flags lower levels and old earned districts without destinations. Since 2026-12-21 the new district with the largest share of an old earned district's edits keeps the old level (see [district losses](access-review.md#district-losses-reviewed-2026-12-21)). Delta's remaining four flags are the smaller pieces of its level 3 district, which keeps level 3 in its largest piece. Old levels remain available for review.
- Existing infrastructure, yards and supporting structures are inventoried separately from proposed facilities. The review leaves replacements unresolved. A reserved harbour does not replace an earned one.
- `maps.ts` and `review.ts` make the offline comparison. Checks cover footprint bounds, overlap, protected land, street frontage and a road path to the centre. Chrome checks both map markers for every addressed folder.

See the [capacity study](capacity.md) for the causes of sharing and isolated comparisons.

The [access comparison](access-review.md) tests the 126-design baseline, 12 parking additions and new routes separately from these historical results.

## Existing infrastructure (reviewed 2026-12-22)

What a saved modern town can already have, and whether the expanded plan has a place for it. Measured on the five generated worlds of the [access comparison](access-review.md), plus 80 seeds for bridges and harbour sites and eight busy generated towns for street upgrades. The review itself changed nothing. The rules that followed are in the next section.

| Already in the town | Place in the new plan | Result |
|---|---|---|
| Yards (testing, farm, pasture) | No assignment yet | Room in all five. The 4 x 4 yards need open farmland beyond a single plot's edge |
| Depot | No assignment yet | Room in all five |
| Structures and landmarks | No assignment yet, and most have no catalogue design | Room for all, including Quarry's 27. Keep their present models |
| Harbour | Site reserved in all 80 seeds | Fits, but a pier at the middle of the site shrinks two of four harbours |
| Bridges | Mostly lost | 9 of 80 old plans have a bridge site, 1 of those 9 has one in the new plan |
| Street upgrades | Main roads and crossings exist, no assignment | Cannot keep positions, because the streets differ. None of the five worlds has any |
| Outside road | Planned in all five | Fits |
| Cleared lots | None | Nothing to carry: empty land. None of the five worlds has any |
| Work, building and district levels | Carried by the trial | See the district rule above |

The room check places yards, depot and structures together on land left free after folders and parking, using the placement land rules. It does not apply the zone share limits or choose good locations.

**Harbours.** Piers and berths, at the town's level and at level 4:

| World | Level | Old | New, middle of site | New, best spot on site | Old at 4 | New at 4, middle | New at 4, best |
|---|---:|---|---|---|---|---|---|
| Delta | 3 | 2 / 4 | 2 / 4 | 3 / 6 | 2 / 4 | 2 / 4 | 3 / 6 |
| Quarry | 4 | 3 / 6 | 4 / 8 | 4 / 8 | 3 / 6 | 4 / 8 | 4 / 8 |
| Harbour | 2 | 3 / 6 | 2 / 4 | 3 / 6 | 5 / 10 | 2 / 4 | 5 / 10 |
| Vale | 2 | 2 / 4 | 1 / 1 | 3 / 6 | 3 / 6 | 1 / 1 | 5 / 10 |

Pine has no harbour. Choosing the pier's spot along the reserved shore avoids every loss. One spot suits both levels in every town tried (below).

**Bridges.** The expanded worlds are 1.6 times wider, so the water is wider too, but the longest bridge was still 11 cells. See the measured result of the longer limit below. An old plan's bridge site is not a built bridge: towns build one only when fewer than 8 free plots remain.

**Street upgrades.** Three of the eight busy towns earned some (avenues and their merges, no roundabouts or flyovers). The new plans have 1 to 12 four-way main crossings each. Only Delta (6) and Harbour (1) have clear corners for a full roundabout.

## Carry-over rules (approved 2026-12-22)

`server/city/rebuild/carry.ts` applies these to the test rebuilds, after folders and parking, which never move for them. The one exception, approved 2026-12-22: a building under the drawn railway moves (last row).

| Earned | Rule |
|---|---|
| Harbour | The pier takes the spot on the reserved shore where nothing shrinks, at the town's level and at level 4. Its footprint stays clear of streets, rail and buildings. A ferry route in the way goes round it |
| Yards | Same size, near the hall, on a street to the south. Farm yards settle for nearer land when farms are over 17 cells further, as in the older towns |
| Depot | Same size, near where the outside road comes in, not among homes if there is other land |
| Structures | Same size and model, near the folder that earned them, on land that suits them if there is any. Tank farms, masts, turbines and water towers have only farmland to fall back on |
| Bridges | Up to 32 cells of water, as rail bridges may be, only for a town that already built one: the same islands if they reach, else another island, always joined to home (raised from 18, 2026-12-22) |
| Railway | Road bridges stand two cells clear of it. Buildings under the drawn track move, five in all: see the [crossing review](crossing-review.md) |
| Street upgrades | Earned again by the same rules on the streets the rebuilt town uses, from the kept district levels. Never on a level crossing |

Three towns were added to the [comparison pages](access-review.md), each with a "Carried over" table and marks on the map: [Knollwick](images/access/Knollwick.png) (a built bridge), [Knollhaven](images/access/Knollhaven.png) (a long bridge) and [Heath](images/access/Heath.png) (avenues already earned).

| World | Yards, depot, structures | Harbour berths, old to new | At level 4 | Bridge | Street upgrades, old to new |
|---|---:|---|---|---|---|
| Pine | 5 of 5 | none | none | none | 0 to 0 |
| Delta | 8 of 8 | 4 to 6 | 4 to 6 | none | 0 to 0 |
| Quarry | 31 of 31 | 6 to 8 | 6 to 8 | none | 0 to 0 |
| Harbour | 7 of 7 | 6 to 6 | 10 to 10 | none | 0 to 0 |
| Vale | 7 of 7 | 4 to 6 | 6 to 10 | none | 0 to 0 |
| Knollwick | 36 of 36 | 4 to 6 | 4 to 6 | kept, same island, 20 cells | 0 to 8 |
| Knollhaven | 20 of 20 | 6 to 6 | 6 to 6 | kept, same island, 28 cells | 0 to 0 |
| Heath | 15 of 15 | 4 to 6 | 4 to 6 | none | 9 to 9 |

**Bridges, measured.** Of 27 old plans with a bridge site, 24 keep a bridge to the same island, 2 keep one to another island and 1 (Elmbridge, 37 cells apart) gets none and uses a ferry. At 18 cells it was 9, 4 and 14. Knollhaven's 28-cell bridge was drawn with the app's own bridge code at each of its three grades: a girder bridge, a wider lit one, then a suspension bridge between viaducts.

## Before the switch

The switch was made on 2026-12-22 ([rebuild.md](rebuild.md)). This is how it stood before.

Reviewed: [road and rail crossings](crossing-review.md) (rules approved and built in the test rebuilds, 2026-12-22), [parking and district levels](access-review.md), [capacity and road continuity](capacity.md), and existing infrastructure (above).

Still open:

- **Loading access** came later, with the [kerb bays](bays.md).
- **Capacity.** Quarry's home street network is full and Vale has no room for more offices or workshops.
- Older save shapes are covered by [the rebuild](rebuild.md) since 2026-12-22.
