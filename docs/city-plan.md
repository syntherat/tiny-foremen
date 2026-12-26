# Modern city plan

The plan of the cities as approved in December 2026. Steps 8 to 17 below are built: every project has had such a city since
2026-12-22, and the old towns are gone. How each part works today is in its own page; this one keeps what was decided and why.

| Page | What it keeps |
|---|---|
| [City architecture](city-architecture.md) | the seventeen decisions and three extensions |
| [Approved details](city-details.md) | every table and list from the design discussion: vehicles by district, traffic by level, visibility, plot classes, upgrade paths, jobs, supply chains, utilities, the daily schedule, events, and [structure and spacing](city-details.md#6-city-structure-and-spacing-approved-2026-12-20) |
| [All 138 approved designs](buildings.md), [their properties](catalogue-review.md) | pictures and exact plots. Keep them as a reference, also when drawing new versions |
| Harbour City (gone since 2026-12-27), [Cedar Bay](test-city.md) | the two made-up cities the plan was approved with |
| [Access](access-review.md), [what a town keeps](migration-review.md), [crossings](crossing-review.md) | the reviews before the switch |

Rules for streets that still hold:

- Four lanes only on straight runs with room for transitions at both ends. Divided roads and large roundabouts where space allows, compact versions elsewhere.
- Busy crossings vary by seed, main branches and routes served. There is no quota. A busier crossing can earn another upgrade without displacing an existing one.
- Ramps stay clear of doors, and there has to be another way between two roads before one goes over the other. See `server/town/avenues.ts` and its tests.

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
7. **Keep the result.** Existing worlds were rebuilt once for the larger layout (2026-12-22). Since then a new ranking, changed seed logic or newly opened road must leave built sites and earned improvements in place.

### Roadmap and simulation

The city is managed by itself. These are the agreed stages after the street upgrades, and what became of them.

| Step | Scope as approved | Today |
|---|---|---|
| 8.5 | Scale, variety and visibility. All sheets approved. The demonstration was approved on 2026-12-20. | built; the demonstration went with the city in pictures |
| 8.6 | Larger plots, district character, expansion space, multiple centres, section rendering and the one layout migration. | built: [planning](city-planning.md), [store](city-store.md), [rebuild](rebuild.md) |
| 8.7 | Population and employment from housing and jobs. Track demand for homes, commerce, industry, education, health, entertainment and transport. Use it to guide supporting construction when work is earned. | built: [population](population.md) |
| 8.8 | Functional parking at kerbs, driveways, surface lots and garages. Provide entrances and loading bays. | built: [bays](bays.md), [parking](traffic.md) |
| 9 | US right-hand traffic. Destination trips, lanes, turns, signals, queues, roundabout priority, bridges, grade separation and deadlock prevention. Headlights and tail lights at night. Longer agent journeys can use vehicles. | built: [traffic](traffic.md) |
| 10 | Pedestrians with daily routines distinct from agent workers. Local-time rush hours, lighter idle activity and an optional accelerated clock. | built: [townspeople](townspeople.md). The clock is the real one |
| 11 | Progressively introduce buses, taxis, trams, metro, ferries and trains. Connect transport to actual destinations. Trains run on the planned rail network: each line its own loop out of the central junction and back another way, so trains never reverse, reaching other islands over rail bridges; each line with its own trains, times and route (designed by syntherat, 2026-12-20). | trains, buses and ferries built: [trains](trains.md), [buses](buses.md), [riders](riders.md), [sea](sea.md). No trams or metro |
| 12 | Simulated currency, revenue and expenses. No manual tax management, bankruptcy or destructive decline. Farms supply factories, warehouses and shops, with harbour imports and exports. | built: [goods](goods.md), [money](money.md) |
| 13 | District utility capacity, public services and rare, non-destructive emergencies. | built: [utilities](utilities.md), [emergencies](emergency.md) |
| 14 | Pollution, weather and land value influence future choices. Preserve agent-related effects. | built: [land](land.md), [weather](weather.md) |
| 15 | Festivals, stadium crowds and other events create temporary travel demand. | built: [events](events.md) |
| 16 | More advanced municipal construction and visible crews for large projects. | built: [building works](building-works.md) |
| 17 | Airport and regional links. Vary airfields, terminals, runways, aircraft and freight facilities by world. Decide what work travels by air. Cross-project trade and communications use simulated goods and messages only. Never transfer project files. | the airport built: [airport](airport.md). No links between projects |

Later steps, outside this plan: [chats](chats.md) and [the terminal](terminal.md) (18), [teammates' work](pulled-work.md) (19), [the phone](phone.md) (20),
[VS Code](editor.md) (21), [road bridges and ships](sea.md) (22), [updates](releasing.md) (23), and [the city in 3D](city-3d.md).

For example, a stadium can draw evening crowds, fill nearby parking and cause queues while agents are idle. If those trips reveal a transport shortage, the next earned development can address it. Leaving the city open overnight cannot build a station.

## Approved architecture

See [city architecture](city-architecture.md) for the complete decisions and performance targets, and [architecture](architecture.md) for the app as it runs.
