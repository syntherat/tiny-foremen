# Workplace access and parking comparison

**Approved 2026-12-21.** Early parking is now the default in synthetic comparisons. Reserve the hall before other folders. On a generated plan without a viable root, try the nearest reachable 3 × 3 civic site with six adjacent open cells before allocating ordinary plots. Preserve prior parks, roads, rail, buffers and reservations. Vale now has six separate sites. Four parking requests remain unmet.

Step 8.6D, generated worlds only. Run `node scripts/render-access.ts` with Node 24, Chrome and the project dependencies. Open `assets/rendered/access/Quarry.html`. Choose a world and a comparison, then select a folder. Filter by **Linked** to see its lot and walk, **Unmet** to inspect missing parking or **Suites** to see individual destinations. The initial view shows early reservations for review. A parking link says nothing about free spaces.

[Quarry](images/access/Quarry.png) · [Delta](images/access/Delta.png) · [Pine](images/access/Pine.png) · [Harbour](images/access/Harbour.png) · [Vale](images/access/Vale.png)

Since 2026-12-22 the pages also cover Knollwick, Knollhaven and Heath and list what each older town carries over: see the [carry-over rules](migration-review.md#carry-over-rules-approved-2026-12-22).

![Quarry hall and the walking route to its garage](images/access/Quarry-parking.png)

## Approved parking comparison, 2026-12-21

The fifth row opens by default. Compare it with row four. The 126-design run fixes addresses and early reservations. The 138-design pass tries integrated parking first, then sharing and separate parking. Pink marks an integrated building and orange a separate lot or garage. Muted purple is the railway. An integrated replacement must match kind and primary style, retain the door and occupied cells and stay within the plot. Tests compare every prior plot and entrance, folder destination, work record and level. Spacing and open land rules remain in force.

| Generated world | Requests | Linked before | Linked now | Separate lots now | Integrated now | Unmet |
|---|---:|---:|---:|---:|---:|---:|
| Pine | 2 | 0 | 0 | 0 | 0 | 2 |
| Delta | 7 | 2 | 6 | 3 | 0 | 1 |
| Quarry | 98 | 30 | 36 | 7 | 4 | 62 |
| Harbour | 3 | 3 | 3 | 3 | 0 | 0 |
| Vale | 4 | 0 | 0 | 0 | 0 | 4 |
| Total | 114 | 35 | 45 | 13 | 4 | 69 |

Quarry integrated three rear courts and one office side bay. No new multi-storey design was selected.

**Share only without edits (approved 2026-12-21).** A building whose folders have no edits never gets integrated parking or a new lot. It may share a lot built for a busier building within the same four-cell walk. Otherwise it is listed as "Unmet · no edits, shares only". Delta's `assets` keeps its Coach house and now shares the src lot. Pine's two requests are of this kind. Quarry, Harbour and Vale are unchanged. Links measure access, with capacity deferred to 8.8.

None of these towns has a shopping mall. In a disposable copy for each design, test the whole mall and its attached parking at the design's minimum level. Try intact available plots and unused eligible frontage with the same access, land and protection checks. No 8 × 9, 10 × 11 or 12 × 13 site fit in any world. All 15 probes leave the main comparisons unchanged. This does not test reserving mall land earlier.

### Visual review, 2026-12-21

All five pages and ten screenshots were inspected. Comparison switching, the Linked filter and route drawing work. Addresses, doors and footprints match row four. Findings:

- **Colour clash.** The railway and integrated parking were both purple. Fixed: integrated parking is now pink and the legend names the railway. Walks of one cell now read "1 cell".
- **Zero-edit folders.** Delta's `assets` (level 0, no edits) had become a Workshop rear court. Resolved by the share-only rule above.
- **Why the 69 requests are unmet** (diagnosis of the approved row):

| World | Unmet | No plot within four street cells | Only wrong-zone or reserved plots nearby | Nearby plots too small without extra land | Unexplained |
|---|---:|---:|---:|---:|---:|
| Pine | 2 | 0 | 2 | 0 | 0 |
| Delta | 1 | 0 | 1 | 0 | 0 |
| Quarry | 62 | 32 | 17 | 13 | 0 |
| Vale | 4 | 1 | 1 | 2 | 0 |

Pine's hall sits downtown at level 0. Surface lots are not zoned for downtown and the first garage unlocks at level 1, so no approved design could serve it. **Approved 2026-12-21:** for a level 0 request, the Pocket pair (1 × 1) and Garden lane (1 × 2) may also use downtown plots. From level 1 garages take over and downtown keeps its original zones. All other rules are unchanged. Pine's own requests stay share-only until its folders have edits; a test gives both buildings edits and finds a Pocket pair within four cells for each. 48 of Quarry's 62 unmet requests are level 1 workplaces. **Decided 2026-12-21:** the walk stays at four street cells. The 32 requests with no plot in range stay unmet until kerb parking in step 8.8. In the four Quarry cases that first looked unexplained, the only nearby land that fits belongs to a reserved hospital site (one) or university site (three). The selector correctly keeps reserved sites for their own kind, so these are counted as wrong-zone cases.

## District losses, reviewed 2026-12-21

A district's level comes from the edits of the buildings standing in it (40, 150, 500 and 1,200 edits for levels 1 to 4). The new plan has many smaller districts, so the folders of one old district spread over several new ones. No edits are lost, but they are divided. The page lists every old and new district pair that comes out lower, so one split district appears several times.

| World | Lower pairs listed | Old earned districts | Kept their level somewhere | Lost their level everywhere |
|---|---:|---:|---:|---:|
| Pine | 0 | 0 | 0 | 0 |
| Delta | 5, now 4 | 2 | 1 | 1 (level 3, 563 edits over 5 districts, best 323 edits at level 2) |
| Quarry | 19 | 12 | 12 | 0 |
| Harbour | 5, now 4 | 1 | 0 | 1 (level 3, 565 edits over 5, best 305 at level 2) |
| Vale | 5, now 4 | 1 | 0 | 1 (level 3, 565 edits over 5, best 185 at level 2) |

Only three districts really drop: the level 3 hall district in Delta, Harbour and Vale. Quarry's 19 pairs are minor destinations of districts whose main destination keeps or exceeds the old level. Separately, two Quarry folders (20 edits, `src/unit-17` and `src/unit-89`) stand on plots the planner left outside any district, shown as `#-1`. Their edits count towards no district.

**Approved 2026-12-21: such plots join the nearest district.** The planner cuts districts from connected stretches of one zone, so a stretch separated from its zone's seed by a road or another zone was left without one (1 to 2% of zoned cells, 4 to 6 plots per world). A plot on such a stretch now joins the nearest district of the same zone within 10 cells, otherwise the nearest district of any zone. Only plots use this. The cell map, street frontage and district sizes stay as they were, because joining the cells too would open new frontage and moved five Quarry folders. Every address, design, door and parking count in the five worlds matches the previous run, and the plan sheets are byte-identical. Both Quarry folders now count towards a district.

**Approved 2026-12-21: the largest piece keeps the level.** For each old earned district, the new district that receives the largest share of its edits never falls below the old level (ties go to the lower district id, and plots outside any district never inherit). It still rises normally with new work. Other pieces recount from their own edits, so no level is copied. Delta's district #78, Harbour's #147 and Vale's #125 now keep level 3, so no old earned level is lost in any world. The lists on the pages now show only the smaller pieces below their old district's level. Quarry was already covered, so its 19 lines are unchanged. The rule is in `server/city/rebuild/districts.ts` with a test in `trial.test.ts`.

## Where folders go

The numbers in each cell are separate sites / independent suites / overflow at a parent. The original [migration trial](migration-review.md) used 117 designs and had six separate sites in Quarry. The following comparisons use 126. They replay the same saved folder order and credits on temporary plans. No changes reach the live server, old saves or permanent city schema.

| World | Compact only | Extra frontage | Ferries, parking last | Ferries, parking early |
|---|---|---|---|---|
| Pine | 2 / 0 / 0 | 2 / 0 / 0 | 2 / 0 / 0 | 2 / 0 / 0 |
| Delta | 9 / 2 / 0 | 11 / 0 / 0 | 11 / 0 / 0 | 11 / 0 / 0 |
| Quarry | 11 / 29 / 58 | 80 / 18 / 0 | 98 / 0 / 0 | 98 / 0 / 0 |
| Harbour | 6 / 0 / 0 | 6 / 0 / 0 | 6 / 0 / 0 | 6 / 0 / 0 |

- **B.** The approved [compact rows](buildings.md) extend Office and Workshop or garage and add Mixed use. Folders below 20 files prefer compact designs within the existing purpose and size rules. After the preferred kinds, non-root folders try office, workshop and mixed use in order. The full style and unlock table is in [catalogue properties](catalogue-review.md).
- **A.** After original local plots, retry folders on unused street frontage in downtown, commercial and industrial zones. Only flat, dry, unprotected cells in the existing zone qualify. No existing plot is subdivided. New frontage cannot expand outside the candidate rectangle. Existing spacing, zone budgets, open land, railway and reservations remain in force.
- **D.** Try remote addresses only after local choices. Use the largest reachable street network per ferry island, then the shortest verified water crossing. Check both walks tile by tile on flat land clear of lots, rails and reservations. The sailing path uses contiguous water clear of rail, roads and reservations. Hold approach paths clear of new buildings. These are route tests only. No permanent docks, service schedules, bridge changes or new construction. A walk may traverse undeveloped land without building on it. The comparison does not model vessel clearance or sailing times.
- **C.** After applying credited upgrades, find the nearest available office, workshop or mixed-use host from the parent address by network distance. One folder per occupied footprint cell including the host. Each suite has a name, destination ID, host door, independent level, work and reconstructed milestones. Overflow stays at the parent and retains its own credit. Recount districts at the actual destinations. No idle work or extra host levels.

## Parking

| World | Last, lots / linked buildings | Early, lots / linked buildings | Early unmet |
|---|---|---|---:|
| Pine | 0 / 0 | 0 / 0 | 2 |
| [Delta](images/access/Delta-parking.png) | 0 / 0 | 1 / 2 | 5 |
| [Quarry](images/access/Quarry-parking.png) | 1 / 2 | 6 / 30 | 68 |
| [Harbour](images/access/Harbour-parking.png) | 3 / 3 | 3 / 3 | 0 |

Early reservations follow the first round of local original plots and precede extra frontage. Both cases check parking after placement, starting with the busiest sites by edits. Only the hall and workplace hosts request parking. Use approved surface lots and garages unlocked at the requesting building's level, with normal zone and street checks. Prefer a shared boundary at the side or rear for a new lot. Share nearby lots where possible. Never displace an existing building. Every linked entrance needs a continuous walk of at most four street cells. Zero means both entrances reach the same street cell. Capacity and vehicle operation wait until 8.8.

**Review limits.** These are independent synthetic alternatives. Early reservations retained the same separate building counts on these examples, but particular addresses can differ. Quarry still has 19 lower district comparisons, Delta five. See the expandable list under each map. Unmet requests remain visible. The early policy applies only to the generated tests. The final row adds the [approved designs](art.md#parking-comparison-sheets). Harbour is an additional six-folder parking example, separate from Harbour City. [Vale](images/access/Vale.png) tests the approved civic fallback. The comparison stops if even this site cannot fit.

## Files and checks

`scripts/migration/study.ts` runs each case from a restored synthetic trial. `addresses.ts`, `frontage.ts`, `ferries.ts` and `parking.ts` in `server/city/rebuild/` build the alternatives in memory ([the rebuild](rebuild.md) uses the same code). `check.ts` there checks occupied cells, preserved plots, street entrances, zone budgets, original credits, suite limits, ferry paths and every parking link. `studyPage.ts` draws offline inspection maps. `study.test.ts` covers catalogue additions, route dependence, work accounting and parking. The 117-design baseline and Cedar Bay remain reproducible.
