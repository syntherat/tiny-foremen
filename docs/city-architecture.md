# City architecture and development decisions

Approved 2026-12-20. All seventeen architecture decisions and all three extensions are part of the intended product. Approval covers the full [city plan](city-plan.md) with its [detailed tables](city-details.md), the [designs](buildings.md) (117 then, 138 now) and the work order below.

**This page keeps the decisions as they were made.** Most of it is built: which steps are, is in the [city plan](city-plan.md#roadmap-and-simulation). Since 2026-12-22 the cities are kept in SQLite ([city store](city-store.md)); the towns they grow from are still JSON files. How the app runs today: [architecture](architecture.md).

## 1. One local application, three layers

Keep the existing Node application, TypeScript, Phaser (three.js since 2026-12-27) and server event stream. No cloud service or separate database installation. A server project owns one city, however many tabs are open. Each layer runs at its own rate.

| Layer | Responsibility | Update and persistence |
|---|---|---|
| Permanent world | Land, roads, sites, reservations, levels, construction and history | Server changes on work and physical events. Save permanent decisions. |
| Simulation | Residents, jobs, demand, operating accounts, transport, utilities and goods | Server recalculates on relevant events and periodic ticks. Persist meaningful totals. |
| Visible world | Camera, lighting, weather, cars, crowds, animation and effects | Browser draws visible activity per frame. Regenerate incidental movement locally. |

Tabs share permanent events and city totals. Two tabs cannot multiply work, income or construction. A closed application runs no simulation and earns no catch-up. Synchronise actual file changes separately from simulation growth. Direct edits, renames and deletion need explicit tests when no agents are active. Only real qualifying agent activity earns development.

Organise shared rules under `shared/city/` by buildings, districts, development, population, economy, transport, utilities, environment, construction and events. Keep scheduling, planning, persistence, migration, history and region coordination under `server/city/`. Rendering, buildings, traffic, pedestrians, lighting, construction, camera, overlays and dashboard live in `client/city/`. Keep offline model work in `scripts/render/`. Introduce each module alongside its feature.

## 2. SQLite and recovery

Adopt one local SQLite database outside the repositories, partitioned by permanent world ID. Prefer built-in Node SQLite once compatibility has been verified across supported Node versions. Use transactions for related changes, automatic backups and explicit schema migrations. A small change should only update affected records. Continue using existing JSON until the migration stage.

Model worlds, districts, plots, buildings, building history, infrastructure, population, employment, finances, transport, construction, regional transfers and historical statistics. Keep durable records independent of temporary scene objects. Transactions must prevent partial updates and duplicated regional transfers. Test rollback, interrupted writes, backups and restoration.

## 3. Save the original plan

Persist world identity, geography, seed, character, architectural mix, district boundaries, plots, roads, centres, bridge approaches, harbour site, railway corridors and future airport land. Generating a reservation must leave the land visibly natural until construction. A forest can eventually host an airport. A lone small office may be the first trace of a future downtown. Later generation algorithms must respect the original decisions.

## 4. Central building catalogue

Describe each approved design once. Define stable design ID, kind, silhouette, dimensions, real and displayed floor counts, compatible districts, minimum development, capacities, utility and service requirements, parking, freight, transit demand, entrances, night treatment and upgrade possibilities. Add properties when the relevant rules arrive. Separate the type from each constructed instance. Never persist a sheet position as the building identity.

For example, Skybridge Twins uses a 5 × 3 plot. A possible late downtown office could employ 2,400 people, demand high parking, transit, power and water, have low freight needs and support an annex. These are illustrations for balancing. The approved scale references show 18 storeys for 40 floors and 30 for 80. Individual model geometry varies.

## 5. Building history

Each built site keeps a permanent ID, name, district, construction date, design, level, occupancy, jobs, optional folder association, original design and later additions. Link milestones to the work and agents that earned them. An inspection panel should explain how a small office became a landmark tower. Preserve history through upgrades and legitimate removal.

## 6. Supporting development and site selection

Project buildings are real agent destinations. Supporting buildings meet demand for homes, food, shopping, hotels, health, education, recreation and parking. Infrastructure includes utilities, emergency response, depots, stations, airports and harbours. Supporting sites require no invented files. A 100-folder project could support several hundred buildings. Let demand and physical space govern the count.

Select sites using the eleven permanent characters, access, land, terrain, surrounding uses, employment, services, infrastructure, transport, environmental conditions, architecture, level and seeded variation. Use compatibility and clearance checks before ranking. For a hospital, illustrative weights are 25% local population, 20% distance from other hospitals, 20% road access, 15% district fit, 10% transit, 5% expansion and 5% variation. Factories prioritise freight and separation from homes, stadiums prioritise space and access, and hotels may favour waterfronts. Once built, leave the winner in place. Further demand can justify another site.

## 7. Development capacity and finance

Keep existing work counts and extend them with saved development capacity. File edits develop buildings, creation can increase capacity, new folders require real destinations, sustained work improves districts and outside operations support logistics. Milestones can unlock infrastructure and concurrent agents can support several crews. Balance the rates separately from money.

Earned development permits permanent decisions. The planner considers actual needs and financial capacity. A housing shortage with congestion and scarce parking might lead to apartments and a garage, followed later by a bus route. No compulsory building ratios. Maintain minimum funding for recovery through work. Finances can change optional priorities and must never block coding or destroy progress.

## 8. Population and named people

Simulate groups assigned to actual housing, jobs, schools, routes and destinations. A city of 125,000 might include 48,000 workers, 17,000 students, 12,000 industrial employees, 8,000 inter-island commuters and 3,500 stadium visitors. These groups may overlap. Sample visible pedestrians from real local routines and demand.

**Extension A is approved.** Persist a selection of named citizens with homes, appearances, workplaces, occupations and routines. Include ordinary residents, shopkeepers, drivers, harbour staff, public servants, firefighters, police, supervisors and a mayor. The same baker can open the same shop each day. Start small and expand with measured performance. Keep citizens distinct from real agents.

## 9. Transport

Calculate citywide trip demand and congestion on the server, including offscreen districts. Draw representative local movement in the browser. Keep permanent decisions independent of the number of visible cars. The flat walking grid cannot describe flyovers.

| Network | Connections and rules |
|---|---|
| Walking | Doorways, pavements, crossings, footbridges and stops |
| Driving | Driveways, kerb spaces, garages, loading bays, US right-hand lanes, turns, speeds, queues, lights, yielding, emergency priority, alternative routes and elevation |
| Rail | Stations, platforms, tracks and switches |
| Marine | Harbours, ferry terminals, water routes and bridge clearance |
| Air | Airport access, runways and flight corridors |

Join networks at physical destinations. A commuter can walk to a station, ride across town and walk to an office. A truck can collect goods at a factory, unload at a warehouse and later supply a shop. Use appropriate vehicles by district, working lights at night, roundabout priority, lane changes and deadlock prevention. Upper and lower flyover roads connect only by valid approaches.

## 10. Idle behaviour and ledger

Agent work is the sole development driver. While idle, continue commuting, shopping, schools, scheduled events, ships, congestion, weather and lighting. Crews may finish the animation of already earned work. Freeze the permanent treasury, population growth, upgrades, construction decisions, expansions and new infrastructure. Operating forecasts can vary while idle. No automatic bankruptcy or destructive decline.

Account for residential, commercial, industrial and trade revenue and for transport, healthcare, education, utilities and maintenance costs. Show available funds, daily operating amounts and surplus. Automatic management requires no manual taxes. For example, 690,700 in revenue and 533,500 in expenses would display a 157,200 surplus. An idle weekend cannot change saved wealth.

## 11. Three time scales

Real local time supplies dates and seasonal context. Simulation time controls schedules, weekends, rush hours, events and business routines. Default to local time and offer 5×, 15×, 60×, pause and return to current time. Development progresses only through earned work. Advancing a day visually must never grant extra projects.

## 12. Rendering and visibility

**Changed (decided 2026-12-26, in the app since 2026-12-27):** the cities are drawn in 3D all the time instead of from pictures ([the city in 3D](city-3d.md)). This is what was decided first.

Keep Phaser with offline isometric artwork. Draw detailed visible sections, prepare neighbours and unload distant detail while retaining simulation data. Include silhouettes extending beyond a section's ground bounds. World map shows islands and silhouettes, regional view adds districts and highways, city view adds construction and vehicles, street view adds people and entrances, and close-up shows window lights, machinery and characters.

Plan separate ground, structure, upper floors, rooftop, window, animation and construction layers. Preserve entrances through smart fading. Agent and inspection occlusion matter, passing cars do not trigger it. Keep lit floors, rooftop equipment, helipads, blinking beacons, lifts and visible construction stages in scope. The demonstration uses a simpler clipped sprite approximation. V cycles city, street cutaway and planning views.

## 13. Quarter-turn rotation

Q/E rotate the camera in four pre-rendered directions. Approved 2026-12-21: the turn between them plays in live 3D from the same models, camera angle and lights (0.2 s, soft but quick start and end), then the pictures take over again. Proven in the Harbour City demo, and in the app since 2026-12-22. (Since 2026-12-27 the city is drawn in 3D all the time, [city-3d.md](city-3d.md), and the pictures are gone.) Keep coordinates, IDs, entrances and routes fixed. Test draw order, selection, camera anchoring, tall occluders, night lighting, memory use and artwork size in all directions. Adjust details by zoom. Preserve the approved 20% character reduction relative to existing workers.

## 14. Historical simulation and replay

**Extension B is approved.** Store significant timestamped events and periodic snapshots for future dated inspection, graphs, economic records and city timelapses. Include new sites, construction starts and completions, expansions, upgrades, services and routes. Replay recorded agent work and significant journeys against historical city state. Recreate incidental people and cars. Keep live state separate during replay and seeking. Existing transcripts cannot reconstruct every historical detail. Preserve the limits of old records.

## 15. Regional worlds and personality

**Extension C is approved.** Give each world a permanent underlying personality shaped by its seed, geography, project and evolving work. A coastal tourist city, manufacturing region, university town, farming island or technology metropolis should develop differently. Evolving specialisation respects fixed district character and built sites.

Worlds function independently. Later connect them through optional simulated trade, communication, shipping and flight routes. Farms can supply food, industry manufactured goods, technology cities services and coastal ports logistics. Use unique transfer IDs, atomic accounting and safe retries. Inactive projects suffer no penalties. Never transfer project files.

## 16. One controlled rebuild

1. Back up each old save untouched and verify it can be restored.
2. Build expanded layouts separately, preserving earned work and folder history where recorded.
3. Carry district progress and infrastructure forward as geography permits. Report differences.
4. Validate sites, doors, roads, parking access, bridges, crossings, utility reservations and reachability.
5. Show migrated test copies and obtain visual approval before switching real worlds.
6. Activate once with rollback. Later format changes migrate explicitly, preserving cities.

The original version 2 loader can regenerate mismatched layouts. Do not trigger it by simply bumping a version number.

## 17. Demonstration and work order

| Stage | Deliverable |
|---|---|
| 8.5A | Central design catalogue and render mapping |
| 8.5B | Four views and smaller people |
| 8.5C | Smart fading, cutaway and plan views |
| 8.5D | Section rendering and performance measurements |
| 8.5E | Separate demonstration, review it before any integration (approved 2026-12-20) |
| 8.6A | Permanent world identity, SQLite, backup and migration framework (built 2026-12-20, [city store](city-store.md)) |
| 8.6B | Expanded geography, permanent plots and eleven district types (built and approved 2026-12-20, [city planning](city-planning.md)) |
| 8.6C | Selection, upgrades, campuses and construction (approved 2026-12-21, [Cedar Bay](test-city.md)) |
| 8.6D | Test migrations and visual comparison (approved 2026-12-22, [review](migration-review.md)) |
| 8.6E | Approved one-time switch (made 2026-12-22, [rebuild](rebuild.md)) |
| 8.7 onward | [Population through regional simulation](city-plan.md#roadmap-and-simulation) |

Performance targets for representative hardware are 60 FPS normally, 30 FPS during heavy activity, under three seconds for initial loading, 100,000+ simulated residents, 5,000+ buildings, 100 to 300 visible vehicles and 200 to 500 visible pedestrians. Minimise background CPU. Test cold loads, memory, long sessions, zoom, rotation, tab duplication, idle time, reloads, replay, deletion, expansion and rollback. These are targets.
