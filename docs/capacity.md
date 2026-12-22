# Why Quarry shares addresses

**Decision, 2026-12-21.** The approved direction combines more employment land near connected centres, compact workplaces, named suites with independent progress and destinations, and improved island connections. Preserve spacing and open land. Residential conversion is excluded. See the [placement and parking comparison](access-review.md) and `shared/city/compact.ts`. All nine designs and footprints were approved and merged on 2026-12-21.

Run `node scripts/inspect-capacity.ts` with Node 24. This compares only the [three generated migrations](migration-review.md). It has no input path. Each probe gets a separate placement object. No option is active in the planner, migration or app.

## Where plots drop out

| Check | Pine | Delta | Quarry |
|---|---:|---:|---:|
| All ordinary plots | 337 | 605 | 609 |
| Street frontage reachable from the centre | 337 | 160 | 224 |
| Zone permits a starting source folder | 10 | 4 | 7 |
| Source folder fits on an otherwise empty plan, one plot at a time | 7 | 4 | 7 |
| Actual distinct addresses for all folder types, including the root | 2 of 2 | 7 of 11 | 6 of 98 |

The last row is a separate workload test. Delta has specialist folders that can use other zones. Quarry has a root, src and 96 src/unit folders. All 97 non-root folders request offices or workshops at level 0. Towers unlock later. Existing levels are applied after the starting addresses are chosen. The fallback repeats the same two starting kinds for source folders.

1. **Access removes 385 Quarry plots.** Three islands require ferries. The road planner looks for straight crossings over up to 11 wet cells. Rail has different crossing rules. A rail line or planned ferry does not join the walking graph used by placement.
2. **Use removes another 217.** The 224 reachable plots include 164 residential, 48 farmland, four urban residential and one education plot that cannot take a starting source building. The remaining seven are one downtown, three commercial, one civic edge and two industrial. Every one works alone. Style ranks choices and does not exclude them.
3. **The seven compete.** Clock Hall takes downtown. Two 3 × 3 Glass Blocks need three and five extra cells. The third commercial plot at (135, 78) would need three cells already occupied by the first office. A civic edge takes the third office. Two industrial plots take Coach Houses. Six buildings remain, including the hall.

## Capacity and road continuity after the approved parking pass, 2026-12-21

Measured on the approved row of the [access comparison](access-review.md). "Home network" means streets that reach the centre by road.

| | Pine | Delta | Quarry | Harbour | Vale |
|---|---:|---:|---:|---:|---:|
| Folders with their own building | 2 of 2 | 11 of 11 | 98 of 98 | 6 of 6 | 6 of 6 |
| On original plots / extra frontage | 2 / 0 | 9 / 2 | 13 / 85 | 6 / 0 | 6 / 0 |
| Reached across water | 0 | 0 | 29 | 0 | 0 |
| Road cells on the home network | 1,790 of 1,790 | 895 of 2,666 | 937 of 2,589 | 1,600 of 1,932 | 1,600 of 1,600 |
| Reached by a ferry crossing | 0 | 1,371 | 1,213 | 213 | 0 |
| Reached by neither | 0 | 400 (73 pieces) | 439 (75 pieces) | 119 (30 pieces) | 0 |
| Plots reached by neither | 0 | 113 | 108 | 25 | 0 |
| Bridges | 0 | 0 | 0 | 0 | 0 |

**Every unreached road is on a ferry island.** The planner joins or removes cut-off street pieces on islands it can reach by road, but it keeps all streets on a ferry island as they are. One ferry landing serves the island's largest network, so the other pieces (up to 38 cells each) are stranded with their plots. No test world has a bridge: every other island is more than 11 water cells away, so all links are ferries.

**Room left for new workplaces** (level 0, added one after another to a copy of the approved city until none fits: offices, then workshops, then mixed use):

| | Pine | Delta | Quarry | Harbour | Vale |
|---|---:|---:|---:|---:|---:|
| Offices | 60 | 68 | 19 | 78 | 0 |
| Workshops | 60 | 82 | 39 | 84 | 0 |
| Mixed use | 18 | 26 | 26 | 8 | 28 |
| Of these on the home network | 138 | 42 | 0 | 145 | 28 |

**Approved 2026-12-21: ferry islands join their streets.** On a ferry island the largest street network now plays the part of the outside road: every other piece is linked to it by the same rule as on the home island, or dropped if it is under six cells or cannot be reached. After the change no road cell or plot is stranded in any world:

| | Delta | Quarry | Harbour |
|---|---:|---:|---:|
| Road cells reached by ferry | 1,371 to 1,808 | 1,213 to 1,793 | 213 to 354 |
| Road cells reached by neither | 400 to 0 | 439 to 0 | 119 to 0 |
| Plots | 605 to 592 | 609 to 605 | 346 to 346 |
| Plots reached by neither | 113 to 0 | 108 to 0 | 25 to 0 |

Pine and Vale have no ferry islands and are unchanged. In Quarry's two early-parking rows five ferry-island folders (`src/unit-87` and `src/unit-92` to `95`) now take different plots, because the joined streets offer a better one first. No other folder in any world moved, and parking counts are unchanged. These are fresh synthetic placements, not saved addresses. The plot cutter works across the whole map, so new ferry-island plots also shift a few unused home-island plots (Quarry: two farmland plots gone, one house plot added, 224 to 223 reachable). Four of the six plan sheets changed (the seeds with ferry islands); the previous copies are kept in `assets/rendered/archive/city-plans-before-ferry-streets/`.

Quarry's home network is full: every further workplace would go to a ferry island. Vale has no office or workshop room at all, only mixed use, because its employment land is taken by the civic fallback and protected land. These are space estimates only, not capacity or demand.

## Options to review

Counts are separate starting buildings, capped at folder demand. Each row starts from scratch. No additional residents, upgrades or trips are simulated.

| Scenario | Pine | Delta | Quarry | Interpretation |
|---|---:|---:|---:|---|
| Current | 2 | 7 | 6 | Reproduced from the trial |
| Prefer workshops first for eligible requests | 2 | 7 | 6 | Reordering alone gives no gain |
| Access to every road component | 2 | 11 | 13 | Disconnected roads ranked last, no actual ferry service or timing |
| Extra administrative sites | 2 | 7 | 6 | No further compatible sites |
| Extra shop-sized workspaces | 2 | 9 | 11 | Uses shop footprints and zone rules as a proxy |
| All roads plus shop proxy | 2 | 11 | 46 | 52 Quarry folders still share |
| Residential home-office proxy | 2 | 11 | 98 | Uses house rules, would consume 92 of 164 reachable residential plots |

The access experiment assigns every unreachable road the same high distance after the root is placed. The proxy tests add ordinary catalogue requests to unused land after initial folder placement. They estimate space only. They do not establish that a shop or house is an approved source office. Results depend on order and seed and are not mathematical maxima.

**Original recommendation before the access comparison.** Keep protected land and the housing supply. Test small mixed-use workspaces on commercial and village streets alongside several independently named suites per office or workshop. Suites can spread the load across buildings but still share a physical entrance and cannot count as separate buildings. Keep folder work independent. Compare this with a plan reserving more employment plots near connected centres if separate buildings are the priority. Neither design has been implemented. Service, architecture, occupancy limits and changes to zoning or plot supply require review first.

## Compact buildings

[Street entrances](images/compact/front.png) · [Rear elevations](images/compact/rear.png)

| Family | 1 × 1 | 1 × 2 | 2 × 2 |
|---|---|---|---|
| Office | Ledger House | Copper Fin Offices | Grove Terraces |
| Workshop | Lane Garage | Kiln Works | Sawtooth Yard |
| Mixed use | Shopkeeper’s Loft | Balcony Studios | Market Court |

Dimensions are frontage by depth in road cells. Both sheets use the same scale. The gallery and current test catalogue include all nine. The historical comparison above and Cedar Bay explicitly use the original 117 designs. Copper Fin Offices uses a low planter beside its entrance. The tree at Balcony Studios stands clear of the door. Ledger House, Shopkeeper’s Loft and Market Court use windows on upper masonry floors without street doors.
