# Road and rail crossings (8.6D review, 2026-12-22)

Every place a road meets the railway in the eight generated towns. The rules were **approved by the user on 2026-12-22 and are built in the test rebuilds only**. The findings below are from before the rules.

Run `node scripts/render-crossings.ts` (Node 24, Chrome). It writes `built.html` and `towns.html`, both after the rules, to `assets/rendered/crossings/`.

## As built

![Crossings after the rules](images/crossings/built.png)

[Every crossing on the town maps](images/crossings/towns.png)

| Town | Places | Barriers | Full barriers | Bridge | Fence | With traffic lights | Buildings moved |
|---|---:|---:|---:|---:|---:|---:|---:|
| Pine | 35 | 21 | 5 | 0 | 9 | 14 | 0 |
| Delta | 62 | 42 | 6 | 0 | 14 | 28 | 0 |
| Quarry | 67 | 46 | 5 | 0 | 16 | 28 | 1 |
| Harbour | 38 | 26 | 1 | 1 | 10 | 14 | 0 |
| Knollwick | 56 | 39 | 4 | 2 | 11 | 21 | 3 |
| Heath | 33 | 21 | 3 | 0 | 9 | 14 | 1 |
| **All** | **291** | **195** | **24** | **3** | **69** | **119** | **5** |

Thirteen groups of close crossings share one set of barriers. 23 crossings beside platforms are marked for trains to stop clear.

**Compared with the rebuilds before the rules:** the railway, its lines, stations and sites are identical in all eight towns. No address changed except the five below. Harbours and street upgrades are the same. Knollwick's streets differ near the bridge (45 cells, one plot).

| Moved building | From | To |
|---|---|---|
| Knollwick, carried fountain | (138, 146) | (138, 162), same island |
| Knollwick, `src/unit-69` | (145, 149) | (147, 150), same island |
| Knollwick, `src/unit-57` | (147, 150) | (53, 156), another island |
| Quarry, `src/unit-18` | (143, 72) | (172, 182), another island |
| Heath, `src/u5` | (124, 138) | (26, 119), another island |

Positions are door cells. Three went to another island because their home island has no free lot that suits them, the same order new addresses follow. Each keeps its design, size and level. Each of those moves adds one entry to the lower district comparisons in Quarry, Knollwick and Heath: the old district keeps its level in its largest piece. `src/u5` was also one of the six doors on a track, so five of those remain.

**Road bridges on other worlds.** On 80 seeds with a long bridge allowed, 39 of 58 bridges are now two cells clear, 45 share nothing with the railway, and 3 (seeds 12, 16 and 73) still lie on it for their whole length: no better crossing was found there. Before, 10 did. None of the eight towns is one of them.

**Not built yet.** Barriers, lights, bridges and train signals are recorded in the plan data and drawn on the review maps. They are not drawn in 3D and nothing moves until trains arrive (step 11). A road bridge needs a check against a real train's height then. Two of the three have one cell of ramp a side.

# Findings before the rules

![Awkward crossings before the rules](images/crossings/awkward.png)

## Counts

Touching road and rail cells are one place. The drawn curve of a line can leave its marked rail cells by up to about a cell, so cells the curve runs over count too.

| Town | Marked cells | Places | Level crossing is fine | Main road over 3+ tracks | Share a strip | Touch only | Awkward |
|---|---:|---:|---:|---:|---:|---:|---:|
| Pine | 63 | 35 | 21 | 5 | 0 | 9 | 12 |
| Delta | 100 | 62 | 42 | 6 | 0 | 14 | 22 |
| Quarry | 130 | 67 | 46 | 5 | 0 | 16 | 26 |
| Harbour | 51 | 38 | 26 | 2 | 0 | 10 | 16 |
| Knollwick | 104 | 54 | 38 | 6 | 1 | 9 | 20 |
| Heath | 56 | 33 | 21 | 3 | 0 | 9 | 7 |
| Vale, Knollhaven | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **All** | **504** | **289** | **194** | **27** | **1** | **67** | **103** |

- Vale and Knollhaven have no railway: neither found room for Central.
- "Touch only": the road and track share a cell, but the road never gets to the other side. No crossing is needed, only a clear edge.
- Of the 222 real crossings, 170 are on main roads. Main roads are laid before the railway, while streets stop at it.
- No crossing is flatter than 30 degrees: 89 are nearly square (75 or more), 36 are 60 to 74 and 97 are 30 to 59.

## Awkward cases

One crossing can have several.

| Problem | Crossings |
|---|---:|
| Junction on the track (72 more have one in the next cell) | 46 |
| Another crossing within two road cells | 40 |
| Beside a platform, where a standing train blocks the road | 23 |
| Road turns on the track | 21 |
| Within three cells of Central | 11 |
| Runs along the track for two steps or more | 7 |
| A door opens onto the track (six addresses) | 5 |
| Over water | 4 |
| Bridge landing within three cells | 1 |

The six doors: Delta `scripts`, Knollwick `src/unit-51`, Heath `src/u5` and `src/u6`, and Quarry's carried fountain and playground.

**Knollwick's bridge is on the railway, not beside it.** The road bridge (175, 116 to 97) and the Blue Line's viaduct use the same 20 cells. The planner lays road bridges first and the railway later picks the same narrow strait. On 80 other seeds, with a long bridge allowed between the first two islands, 10 of the 58 bridges in worlds with a railway shared every cell with it. A straight road bridge would fit at x 170: 20 cells of water, three cells clear of the railway, no building at either end.

**Track drawn over buildings.** Placement avoids marked rail cells, not the drawn curve. In five places the curve runs over a building's cell: Quarry `folder-11`, Knollwick `folder-54`, `folder-67` and its carried fountain, Heath `folder-27` (test ids).

## Room for ramps

A ramp needs straight, dry, flat road with no junction, door or other crossing. Today's flyover uses one cell of ramp a side and stands half a cell high. There is no train model yet, so whether a train fits under that is unknown.

| Clear cells on the shorter side | Main road over 3+ tracks | Other main roads |
|---|---:|---:|
| None | 24 | 103 |
| 1 | 2 | 23 |
| 2 or more | 1 | 17 |

An underpass needs the same ramps. 18 of the 27 busy crossings are within 12 cells of Central. Raising the track there instead was not measured.

## Rules (approved 2026-12-22)

| Case | Rule |
|---|---|
| Street or lane, or a main road over one or two tracks | Level crossing with barriers and lights |
| Main road over three or more tracks | A bridge where both ramps fit (3 of 27). Elsewhere a level crossing with full barriers |
| Junction on the track or in the next cell | Traffic lights tied to the barriers, so no queue stands on the track |
| Crossings within two road cells | One set of barriers for both |
| Beside a platform | Barriers stay down only while a train moves, trains stop clear of the road |
| Touch only | No crossing, a fence along the track |
| Doors | No new address opens onto a track. The existing ones keep their address |
| Shared bridge | Move the road bridge at least two cells clear of the railway, or as far as the strait allows. The railway stays |
| Drawn curve | Counts as railway when placing buildings. The five buildings above move |

### Asked for by the user, 2026-12-22

To build with the trains (step 11). The plan holds only track and stations today.

- **Train signals.** Where tracks merge or cross, one train goes through while any other waits at a red light.
- **Road barriers.** At a level crossing, lights flash and barriers come down on both sides before a train arrives. Cars wait until it has passed.

## Files

| File | Job |
|---|---|
| `shared/city/railCrossings.ts` | Finds and measures the crossings (`railCrossings`) and gives each its treatment (`treatments`) |
| `shared/city/drawnTrack.ts` | The cells the drawn curves run over |
| `shared/city/cityPlan.ts` | `clearBridges`: road bridges move off the railway |
| `shared/city/placement.ts` | `noDoors`, `move` and `release` |
| `server/city/rebuild/carry.ts` | `offTheTrack`: moves the buildings under the track after everything else is placed |
| `scripts/migration/crossingStudy.ts`, `crossingStudy.test.ts` | One town's crossings, and the tests |
| `scripts/render-crossings.ts` | The two pages |
