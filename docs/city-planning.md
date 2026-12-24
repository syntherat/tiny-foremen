# City planning (step 8.6B)

[City structure rules](city-details.md#6-city-structure-and-spacing-approved-2026-12-20) · [City plan](city-plan.md) · [Architecture](city-architecture.md) · [City store](city-store.md)

**Status, 2026-12-20: built, tested and approved by the user (layout and every number below).** Nothing here is used by towns yet. Today's towns keep `shared/masterPlan.ts`. The new planner replaces it in the approved one-time rebuild (8.6E), after test migrations are reviewed (8.6D).

![City plan sheet](images/city-plans/sheet.png)

Close-ups: [seed 777, two islands](images/city-plans/777.png) · [seed 5150, one island](images/city-plans/5150.png)

## Streets on ferry islands

Approved 2026-12-21. `dropUnjoined` treats the largest street network on each ferry island as that island's anchor, the way the outside road anchors the rest. Other pieces are linked to it (level crossings allowed outside sites) or dropped if under six cells or unreachable. Before, every street on a ferry island was kept as drawn, which stranded 30 to 75 pieces per world.

## Plots on cut-off stretches

Approved 2026-12-21. Districts are flood-filled stretches of one zone from seeds about 10 cells apart, so a stretch cut off by a road or another zone can be left without a district. A plot there takes the nearest district of the same zone within 10 cells, else the nearest of any zone (`joined` in `makeDistricts`). The per-cell `district` map is unchanged, so frontage and district sizes are too. A test checks every plot on eight seeds.

## Early hall reservation in synthetic comparisons

The [access study](access-review.md) reserves a reachable hall before allocating other folders. For generated worlds without a viable root, `server/city/rebuild/hall.ts` searches the street network for a legal central civic parcel. `planWithHall` repeats planning with the parcel protected before cutting vacant plots. A 3 × 3 Clock Hall occupies 60% of a 15-cell parcel. The other six cells are open. The original planner entry point and saved plan rules remain unchanged.

## How a plan is made

`shared/city/cityPlan.ts`, `cityPlan(world, terrain)`, on a grid of cells (one road piece, 3 by 3 tiles), in this order:

1. **Centres.** The main centre on the home island, where there is room. A big home island in a mixed or metro world gets a second downtown at least one city's width away. Every other island large enough gets a town. The centre's size follows the world's flavour (metro 1.15, mixed 1, scattered 0.65, rural 0.45) and personality.
2. **Rings.** Distance over the land from each centre (so the coast and hills bend the rings), divided by its size, slightly varied: core under 8 cells, inner 15, middle 24, outer 33, outskirts 45, then countryside.
3. **Zones.** Core: downtown. Inner: shops and flats, with a civic sector and an entertainment sector. Middle: neighbourhoods, flats near the inner ring, an education sector. Outer: suburbs. Outskirts: industry in one sector, the rest farmland. Countryside: farmland. City land by the sea becomes waterfront. Small towns have a main street, homes and farms. The industry sector faces the way the wind blows, with the most outskirts land and coast; the other sectors turn away from it.
4. **Spacing.** Industry within 6 cells of downtown becomes farmland. Homes within the approved distances of industry, the harbour, the freight yard, heavy utilities or runway ends become green belt. Industry too near the hospital or university becomes green belt.
5. **Villages** in the countryside, more than 8 cells from any city land, 18 cells apart.
6. **Reserved sites,** each searched over the whole map and scored: harbour (on the coast, open sea in front, out of downtown, by industry), airport (far out or on another island, runway line clear of downtown), power plant, water works and recycling (more than 8 cells from homes), stadium (edge of downtown, entertainment), hospital (central, away from industry), university (education, away from industry), central station (edge of downtown), freight yard (industry, near the harbour). A site is kept free until it is built; a site that finds no room is listed as missing.
   The airport's land is for the biggest it can ever be, inside the main island, with its street side to the town. Sites, stations and buildings keep off it and from under its planes ([airport.md](airport.md)).
7. **Open land.** Countryside coast becomes beach, then forest spreads over farmland until 30% of the land is natural (hills and green belts count).
8. **Roads.** The outside road, six radials and a ring road round each city centre, every centre, village and site joined in, bridges between islands (up to 11 cells of water, or 32 for a rebuilt town that had already built a bridge). Freight avoids neighbourhoods.
9. **Railway network** (the user's design, 2026-12-20): see [The railway](#the-railway) below.
   Then any road bridge within 2 cells of the railway moves to a clear crossing between the same islands (approved 2026-12-22, `clearBridges`). The railway never moves for it.
10. **Streets** by zone (every 6 or 12 cells, lined up from the main centre, some stretches dropped). A street network cut off by hills, rail or green belts gets a road joining it to the rest, crossing the railway on the level if it must; anything still unreachable is removed.
11. **Plots** along every street, sizes drawn from each zone's list. A zone over its built share gives plots back as parks (on farmland, as fields).
12. **Districts:** each stretch of one zone, cut into districts about 10 cells across.

## The railway

**Approved by the user on 2026-12-20**, as drawn on the sheet: loop lines through the Central junction, rail viaducts, gentle curves, railway size by world.

The user's design (2026-12-20): no line circles the city. Each line is a loop of its own, out of the central station to different places and back by another way, so trains always run forward and never reverse. Lines reach other islands over proper rail bridges. Central is a junction with tracks side by side. Track is curved, never at right angles. How many tracks and how big the stations are varies from world to world. The plan lays track and stations now; trains, times and timetables per line come with public transport (step 11).

| Line | Route |
|---|---|
| Airport Express | Out of Central to a turning loop beside the airport's terminal, back by another way |
| One line per other town | To every other town, on any island, over rail bridges where needed; the loop turns round the town |
| Lines to the countryside | To villages and far parts of the island, spread round the compass (about 4 in a city of size 1, 2 in a small town, one more in a metro), named by colour: Red, Blue, Green, Orange, Teal, Pink |
| Harbour Freight | From the coast where the outside road leaves, straight through the freight yard (in one end, out the other), into the network; goods only |

- **A loop per line.** A line leaves Central from one end of its own platform, runs out past a point to one side of the straight way, circles its destination on a turning loop about 7 cells across, comes back past a point on the other side and enters the other end of the same platform. Away from Central most of its track is its own; lines cross each other rather than run together.
- **Central is the junction** (`railScale`, varies by world): 3 to 8 platform tracks side by side (2 + 3.5 x city size, one more in a metro, a little seeded variation), 7 to 12 cells long. Lines leave and enter straight for a few cells before curving, fanning out on the side of their destination. Central is placed with open ground beyond both ends of its platforms, and keeps 3 cells from the city centre (where the main roads start). A world with no room for the full size gets a smaller junction.
- **Rail bridges.** An island is reached at its narrowest straight crossings (up to 32 cells of water or rough shore, `RAIL.bridge`; longer than road bridges). A line goes out on one crossing and comes back on another; with only one crossing it comes back on a second bridge built 2 cells alongside, so it never reverses. Only crossings the track can reach and return from are used.
- **Curves** (`RailLine.curve`, `radius`; fixed at the user's request, 2026-12-20): track is routed the way real track is built (`Grid.railRoute`). It moves cell by cell in eight headings and may turn only 45 degrees at a time, and only after `RAIL.straight` (4) cells straight since its last turn. Every line carries its heading from leg to leg, leaves its platform and arrives at the other end straight for 4 cells, enters and leaves each bridge on the bridge's line, and joins the network straight. So every corner has room for an arc of at least 4.8 cells (4 / 2 / tan 22.5 degrees); the curve is the routed corners rounded with the widest arc that fits (up to `RAIL.wide`, 12). Over 8 test worlds all 46 lines keep every curve at 4.8 cells or wider. The routing never crosses open sea (bridges are laid on their own), may cross lakes and hills at a cost (bridges, cuttings and tunnels), and never crosses a reserved site.
- **Track counts** (varies by world): lines are double track in cities of size 0.7 or more, single track in smaller ones; the Airport Express is always double, freight single. **Station sizes** (varies by world): 4x2 cells in big cities, 3x2 in smaller ones; interchanges 5x3 or 4x2. Each station records its platform tracks.
- **Stations** sit beside the track: one about every 14 cells (`RAIL.every`), never nearer than 12 to another (`RAIL.apart`), one at each turning loop. Where a line passes an existing station it stops there, making an interchange (filled black on the sheet). Every station has a street to its door, crossing the track on the level if it must.
- Station names: a landmark within 9 cells (Airport, University, Stadium, Hospital, Harbour), else the line and a number (Red 3, Airport 1).
- Each line (`plan.lines`) keeps its cells, its curve, its tightest radius, its platform at Central, its track count and its stops in calling order.

- **What makes room for gentle curves:** Central is placed before the stadium, hospital and university, within 6 cells of downtown and touching it, with 6 clear cells straight out of both ends on most platforms and mostly open ground 10 cells beyond each end; that ground is then kept free of other sites. Turning loops and the points lines bend through need 4 clear cells all round; a loop that can't fit round a town on the coast moves up to 12 cells inland. Far ends of the countryside lines are chosen with room to turn. Waypoints are areas (any open cell within 3), so the track can come in the way it can turn.
- **Rail bridges, in detail:** crossings run in any of the eight headings, start from the home island, span the island's own shore and spits if needed, need straight land (no sea) past both ends, and must land where the track can go on to the destination. The way back is another crossing, a twin built alongside, or the other track of the same viaduct, chosen before any track is laid.

**Known limit:** on 2 of 8 test worlds the freight line finds no gentle way to join the network and is left out (its track is removed). Passenger lines are unaffected.

## Step 8.6C: buildings on the plan (decided 2026-12-20)

The user's choices before 8.6C started:

| Question | Decision |
|---|---|
| How a building changes as it levels up (0 to 4) | **Grow, then a larger sibling.** Low buildings first gain wings and floors; at higher levels they become a larger design of the same kind and the same architectural style (a brick villa becomes a brick estate, never a glass one). Towers gain floors. The building's history records every step. |
| Building types the 81 designs lack | **Design them, sheets first.** About 12 kinds, 3 variants each, in the style of the 81: laboratory (tests), library or archive (docs), data centre (data), workshop or garage (scripts), administrative building (config), town hall or headquarters (project root), barn, silo, farmhouse, greenhouse, church, motel. Shown on comparison sheets; used only after the user approves. |

### Comparison sheets

**Approved and merged, 2026-12-20.** All 36 designs and footprints are in the [138-design catalogue](buildings.md). Each row compares three alternatives at one zoom, with dimensions in road cells. These original comparison sheets retain their review labels. Harbour City still exhibits the first 81 designs.

| Sheet | Rows |
|---|---|
| [01 Research and records](images/proposed/proposed-research.png) | Laboratory, library or archive, data centre |
| [02 Workshops and civic buildings](images/proposed/proposed-works.png) | Workshop or garage, administrative building, town hall or headquarters |
| [03 Farmsteads](images/proposed/proposed-farm.png) | Barn, silo, farmhouse |
| [04 Market gardens and village streets](images/proposed/proposed-village.png) | Greenhouse, church, motel |

Run `node scripts/render-scale.ts` for all sixteen sheets or `node scripts/render-proposed.ts` for the historical comparison. Both use the approved rows in `shared/city/designs.ts` and builders in `scripts/render/cityBuildings.ts`. The full render reproduced all 36 added model images byte for byte and the original eleven PNGs including the scale study pixel for pixel.

**Test city approved by the user, 2026-12-21.** See [Cedar Bay](test-city.md) for the implementation, choices, limits and screenshots. The test follows the approved order. (1) Design approval and merge. (2) [catalogue properties](catalogue-review.md) for every design (zones, kind, family, style, level range, footprints); (3) choosing a design for each folder and supporting site from the folder preferences, zone, plot and the world's 60/30/10 style mix; (4) levels: growth, larger siblings, annexes and campuses, recorded in history; (5) a generated test city to review before 8.6D.

## Numbers

| Rule | Value |
|---|---|
| World size | `CITY_GROW` 1.6 times wider islands (about 2.5 times the land), within the approved 1.5 to 2 |
| Spacing (`RULES`) | Industry more than 6 cells from downtown and 3 from homes; heavy utilities 8 from homes; harbour 6 from downtown; airport 15 from downtown; runway ends 6 from homes; villages 8 from the city; hospital and university 6 from industry |
| Natural land | 25 to 35% (the planner aims for 30%) |
| Built share, at most | Downtown 85%, commercial and urban residential 70%, residential 55%, industrial 60%, village 35%, farmland 10%. Not set by the rules, to tune on the sheet: entertainment 60%, civic 60%, waterfront 55%, education 50% |
| Plot sizes (cells) | Downtown 3x3 to 5x5; commercial 2x2 to 4x4; urban residential 2x2 to 3x4; residential 1x1 to 3x2; entertainment 3x3 to 5x5; education 3x3 to 5x5; civic 3x3 to 5x5; waterfront 2x2 to 4x3; industrial 3x3 to 5x7; village 1x1 to 2x2; farmsteads 2x2, 3x3 |
| Railway | Stations about every 14 cells of track, at least 12 apart; rail bridges up to 32 cells in any of 8 headings; turns of 45 degrees at least 4 cells apart, so curves of 4.8 to 12 cells; Central 3 to 8 platforms by world |
| Sites (cells) | Harbour 10x4, airport 55x30 to 62x43 by its kind ([airport.md](airport.md)), central station 7 to 12 by 3 to 8 (by world), other stations 3x2 to 5x3 (by world), freight yard 6x2, stadium 10x8, hospital 5x5, university 9x8, power plant 6x6, water works 5x5, recycling 4x4 |
| Personalities | Balanced, coastal resort (wider waterfront and entertainment), manufacturing (wider industry), university town (bigger education), farming region (smaller city, more villages), technology metropolis (bigger city) |

`PLAN_RULES` (1) is saved with each world (`worlds.rules` in the [city store](city-store.md)). Changing these rules raises it, and saved plans keep theirs.

## Files

| File | Job |
|---|---|
| `shared/city/cityPlan.ts` | The planner |
| `shared/city/planGrid.ts` | Land cells, exact distances (a Euclidean distance transform), routing |
| `shared/city/cityPlan.test.ts` | Every spacing rule checked cell by cell on 8 seeds, natural and built shares, plots, joined roads, sites; the railway joined up, every line a loop through Central, every town reached, turning points apart, no line circling the city, stations beside their lines with streets, 12 apart, every curve at least the minimum radius, railway size varying by world |
| `shared/worldShape.ts` | `modernWorld(seed, grow)`; towns still use grow 1 |
| `scripts/render-city-plans.ts`, `scripts/render/cityPlanView.ts` | The review sheet |

## The review sheet

```sh
node scripts/render-city-plans.ts
node scripts/render-city-plans.ts --seeds 1,42
```

Writes `assets/rendered/city-plans/<seed>.png`, `city-plans.html` and `city-plans.png` (needs Chrome). Colours: downtown slate, commercial amber, urban residential coral, residential sand, entertainment magenta, education blue, civic teal, waterfront aqua, industrial lilac, village ochre, farmland cream, green belts dark green with trees, forest and hills mid green, parks light green. Main roads black, streets grey, lanes brown, railway dotted dark red, reserved sites dashed and labelled, the main centre a red ring, other centres white, villages brown dots, the wind arrow top right.

## Known limits of this version


- Rural worlds may have no university (seed 1); a small town has no room or need for a campus.
- Labels of sites close together overlap on the sheet.
- Section rendering, the eleven zones' buildings and upgrades come with 8.6C; the plan only says where things may go.
