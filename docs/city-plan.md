# Modern city plan

## Resume here, 2026-12-21

**All plans and architecture approved. Step 8.5 demonstration approved 2026-12-20; the [8.6C test city](test-city.md) was approved on 2026-12-21. Step 8.6D, test rebuilds on generated worlds, was reviewed and approved in parts by 2026-12-22: [access and parking](access-review.md), [what a town keeps](migration-review.md) and [road and rail crossings](crossing-review.md). 8.6E has started: [the rebuild](rebuild.md) is built and was rehearsed on copies on 2026-12-22. The switch waits for approval.** See [Harbour City and remaining checks](showcase.md) and [all seventeen decisions and three extensions](city-architecture.md). Steps 0 through 8 are live through `ef00777`. Real towns, saves and traffic are unchanged.

- [Catalogue properties](catalogue-review.md), step 8.6C. The designs and footprints are approved. The catalogue rules are approved for a test city.
- [City planning](city-planning.md), step 8.6B, approved 2026-12-20: the new planner and its review sheet. Not used by towns yet.
- [City store](city-store.md), step 8.6A, built 2026-12-20: world IDs, saved plans, history, migrations and backups in SQLite, not yet used by the running server. `tiny-foremen backup` copies the saves today.
- [City structure and spacing](city-details.md#6-city-structure-and-spacing-approved-2026-12-20), approved 2026-12-20: rings out from each centre, industry, utilities, harbour, airport and rail yards on the outskirts at minimum distances, buffers between zones, and 25 to 35% of every world left natural. Applies from 8.6B.
- [Full approved details](city-details.md) keeps every table and list from the design discussion that this page summarises: vehicles by district, traffic by level, visibility rules, folder buildings, plot classes, upgrade paths, residents and jobs, supply chains, utilities, the daily schedule, events and what is left out on purpose.
- [Scale study and all 138 approved designs](buildings.md) includes the exact plot dimensions, in picture order. All sixteen sheets are approved. Preserve these images as a reference even when rendering new iterations.
- [Art pipeline](art.md#building-scale-study) explains how to regenerate previews. Show new parts on a sheet before using them in towns. Verify each addition on screen in throwaway worlds, then review actual town screenshots.
- [Architecture](architecture.md), [town growth](town.md), [islands and bridges](world.md), [workers](workers.md), [project map](map.md) and [replay](replay.md) describe the running system. The sections below describe future work unless explicitly marked as built.

## What exists today

The modern world has a parts sheet, seeded islands and street plans, persistent folder buildings, a town hall and depot, work levels, modern workers, yards and landmarks, a working harbour with ships and cranes, and bridges built as space runs low. Modern ferry service to isolated islands and bridges that open for ships are outstanding. A complete bridge build still needs observation from start to finish.

Step 8 added gravel, asphalt, signs and stop lines, crossings, night lamps with pools of light, signals and crew resurfacing. Level 4 saves widened main roads, roundabouts and flyovers. Keep their geometry when planning traffic.

- Allow four lanes only on straight runs with room for transitions at both ends. Use divided kit roads and large roundabouts where space allows, compact versions elsewhere.
- Busy crossings vary by seed, main branches and routes served. There is no quota. A busier crossing can earn another upgrade without displacing an existing one.
- Keep ramps clear of doors. Require another way between the two roads before separating their grades. The crew can finish a short planned connection first. Vehicles cannot turn directly between the upper and lower roads. See `server/town/avenues.ts` and its tests.

## Approved city design

The living city combines automatic development with selected simulation features. **Real agent work earns permanent growth. When agents are idle, only ordinary daily life continues.** People still commute, shops open, vehicles travel and lights change. Waiting, accelerating the clock or reopening a world earns no construction, upgrades or offline progress. The simulation must never prevent agent work or destroy earned progress.

### Building scale and visibility

Use the approved scale study. A road cell spans 3 × 3 tiles. Keep car and street scale and reduce people by 20%. Option B compresses upper storeys, showing 18 for a 40-floor skyscraper and 30 for an 80-floor landmark. Keep the real floor count distinct from the drawn height. Include lit floors, rooftop equipment, helipads, antennas, warning lights and visible lifts where appropriate.

Keep the skyline visible in the city view. Fade tall obstructions when they hide a worker or an inspection target. Passing cars should never cause repeated fading. Cycle city, street cutaway and planning views with V, and rotate in quarter turns with Q/E. Render the world in sections so expanded islands and tall silhouettes remain manageable. Check doors, occlusion, selection and depth order from every side.

### Where buildings go and how they grow

1. **Plan the land first.** Give each world a seeded mix of districts that fits its terrain and connections. Allow multiple downtown clusters. Expand dimensions by roughly 1.5 to 2 times if the larger blocks need it. Preserve open land and reserve future roads, bridge approaches and large sites.
2. **Keep district character permanent.** Use soft boundaries. Neighbouring streets can share compatible uses. Prosperity changes quality and capacity within a district. The original five characters expand to eleven.

   | Character | Direction as work accumulates |
   |---|---|
   | Farm | Farmhouses and sheds grow into productive farms with silos and greenhouses |
   | Village | Cottages, a local main street, shops and a school |
   | Residential | Houses, villas, gardens and neighbourhood services |
   | Urban residential | Walk-ups, apartment blocks and terraces |
   | Commercial | Shops, offices, restaurants, hotels and malls |
   | Downtown | Dense offices, groups of towers and occasional skyline landmarks |
   | Industrial | Workshops, factories, warehouses and freight campuses |
   | Entertainment | Studios, theatres, arenas and stadiums |
   | Education | Local schools through to larger campuses |
   | Civic | Public facilities, hospitals, police and fire stations |
   | Waterfront | Harbour activity, freight and compatible waterside uses |

3. **Place each folder deliberately.** Combine folder purpose and size, district fit and prominence, accumulated work and the world seed. Keep a stable folder destination with a reachable door. Files belong to their folder building. Supporting city buildings can eventually outnumber folder buildings without creating fictitious folders.
4. **Fit the actual design.** Compare the available street frontage and depth with the [catalogue](buildings.md), from a 1 × 1 cottage to a 9 × 7 stadium or tank terminal. Leave room for access, parking, loading and expansion. Every site needs a road connection. Never widen through neighbours.
5. **Vary the architecture.** Give the world a dominant style, a complementary style and rarer accents, roughly 60/30/10. Mix traditional, contemporary, local and occasional experimental silhouettes. This is a visual balance across the world. Three variants of a kind may have different footprints.
6. **Upgrade in place.** Use five development levels, 0 through 4. Preserve identity and character. Grow vertically or into reserved land, then use annexes or a secondary campus when needed. A prosperous farm remains a farm. Show crews at work, subtle aging and lasting improvements. Actual deletions can leave rubble before clearance. Changing demand never demolishes a neighbourhood.
7. **Keep the result.** One future rebuild of existing worlds is approved for the larger layout. After that, a new ranking, changed seed logic or newly opened road must leave built sites and earned improvements in place. Decide how to preserve progress and validate the migration before touching saves.

### Roadmap and simulation

Expose city statistics and overlays as each system arrives. Keep the city automatically managed. These are the agreed stages after the street upgrades.

| Step | Scope |
|---|---|
| 8.5 | Scale, variety and visibility. All sheets approved. The isolated demonstration is approved (2026-12-20). Runtime integration follows in 8.6. |
| 8.6 | Larger plots, district character, expansion space, multiple centres, section rendering and the one layout migration. |
| 8.7 | Population and employment from housing and jobs. Track demand for homes, commerce, industry, education, health, entertainment and transport. Use it to guide supporting construction when work is earned. |
| 8.8 | Functional parking at kerbs, driveways, surface lots and garages. Provide entrances and loading bays. |
| 9 | US right-hand traffic. Destination trips, lanes, turns, signals, queues, roundabout priority, bridges, grade separation and deadlock prevention. Headlights and tail lights at night. Longer agent journeys can use vehicles. |
| 10 | Pedestrians with daily routines distinct from agent workers. Local-time rush hours, lighter idle activity and an optional accelerated clock. |
| 11 | Progressively introduce buses, taxis, trams, metro, ferries and trains. Connect transport to actual destinations. Trains run on the planned rail network: each line its own loop out of the central junction and back another way, so trains never reverse, reaching other islands over rail bridges; each line with its own trains, times and route (the user's design, 2026-12-20). |
| 12 | Simulated currency, revenue and expenses. No manual tax management, bankruptcy or destructive decline. Farms supply factories, warehouses and shops, with harbour imports and exports. |
| 13 | District utility capacity, public services and rare, non-destructive emergencies. |
| 14 | Pollution, weather and land value influence future choices. Preserve agent-related effects. |
| 15 | Festivals, stadium crowds and other events create temporary travel demand. |
| 16 | More advanced municipal construction and visible crews for large projects. |
| 17 | Airport and regional links. Vary airfields, terminals, runways, aircraft and freight facilities by world. Decide what work travels by air. Cross-project trade and communications use simulated goods and messages only. Never transfer project files. |

For example, a stadium can draw evening crowds, fill nearby parking and cause queues while agents are idle. If those trips reveal a transport shortage, the next earned development can address it. Leaving the city open overnight cannot build a station.

## Approved architecture

See [city architecture](city-architecture.md) for the complete decisions, implementation order and performance targets. The [current application](architecture.md) still uses JSON saves. Keep the new catalogue and demonstration isolated until review.
