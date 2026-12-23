# Docs

How each part of Tiny Foremen works. New here? Read [architecture.md](architecture.md)
first, then [CONTRIBUTING.md](../CONTRIBUTING.md).

| Doc | Covers | Update it when you change |
|---|---|---|
| [city-architecture.md](city-architecture.md) | approved city architecture, extensions and performance targets | simulation and storage decisions |
| [access-review.md](access-review.md) | workplace and parking comparisons, ferry access and suite rules | `scripts/render-access.ts`, `scripts/migration/`, `shared/city/compact.ts`, placement |
| [crossing-review.md](crossing-review.md) | where roads meet the railway, the approved rules and what they changed | `scripts/render-crossings.ts`, `shared/city/railCrossings.ts`, `shared/city/drawnTrack.ts`, `scripts/migration/crossingStudy.ts` |
| [capacity.md](capacity.md) | synthetic plot diagnostics and unapproved alternatives | `scripts/inspect-capacity.ts`, `scripts/migration/capacity*.ts` |
| [migration-review.md](migration-review.md) | generated save rehearsals, district progress, what a town carries over and comparison sheets | `scripts/migration/`, `scripts/render-migration.ts` |
| [rebuild.md](rebuild.md) | the new city plan for saved towns (8.6E): the rebuild, older saves, growth, the switch and its undo, the rehearsals | `server/city/rebuild/`, `server/city/persistence/cities.ts`, `server/city/{grow,keeper,worker,switch}.ts`, `scripts/rehearse-rebuild.ts`, `scripts/rehearse-switch.ts`, `scripts/migration/rehearsalPage.ts` |
| [test-city.md](test-city.md) | generated 8.6C test city, inspection and work history | `scripts/testCity.ts`, `scripts/render-test-city.ts`, `scripts/render/testCity.html`, `shared/city/` |
| [showcase.md](showcase.md) | demonstration gallery, controls, verification and status | `scripts/showcase/`, `shared/city/` |
| [city-planning.md](city-planning.md) | the city planner (step 8.6B): rings, zones, spacing rules, reserved sites, open land, roads, rail, plots, plan sheet and 8.6C comparison sheets | `shared/city/designs.ts`, `scripts/render-proposed.ts`, `scripts/render/cityBuildings.ts`, `shared/city/cityPlan.ts`, `shared/city/planGrid.ts`, `scripts/render-city-plans.ts` |
| [railway-layout.md](railway-layout.md) | laying a city's railway round its buildings: tracks without needless rings, stations, crossings, flyovers, land for later (test cities only) | `server/city/railway/`, `scripts/render/relaidCity.ts` |
| [population.md](population.md) | people, jobs, demand and supporting buildings (8.7): capacities, rules, test cities | `shared/city/{capacity,population}.ts`, `server/city/{support,people}.ts`, `scripts/render-population.ts`, `scripts/rehearse-people.ts` |
| [money.md](money.md) | what a city earns and spends in a day, its savings, and their card | `shared/city/money.ts`, `server/city/money.ts`, `client/city/ui/money.ts` |
| [goods.md](goods.md) | farms, food plants, warehouses and factories: what a city needs and where it goes; who brings what to whom | `shared/city/goods.ts`, `shared/city/freight.ts`, `server/city/supply.ts` |
| [utilities.md](utilities.md) | power, water, recycling and substations: what a district uses and gets, where they go, the rubbish trucks | `shared/city/utilities.ts`, `server/city/utilities.ts` |
| [emergency.md](emergency.md) | police and fire stations, their cars, ambulances, fire hydrants, small emergencies | `server/city/{emergency,hydrants}.ts`, `shared/city/{hydrants,patrols,emergencies}.ts`, `client/city/emergency.ts` |
| [weather.md](weather.md) | the sky of the new cities: where the weather comes from, rain, wet streets, snow on everything, snowploughs, and what weather does to people, cars and power | `shared/city/{sky,roofs,verges,ploughs,day,renewables}.ts`, `client/city/{sky,snow,snowPainter,snowStrips,treeSnow,umbrellas}.ts`, `scripts/render-roofs.ts` |
| [land.md](land.md) | how clean the air is and what land is worth, on the map, and the smoke over chimneys | `shared/city/{land,chimneys}.ts`, `client/city/smoke.ts`, `client/city/ui/land.ts` |
| [bays.md](bays.md) | kerb parking and loading bays (8.8): where they go, how they look, turning them on | `shared/city/bays.ts`, `server/city/bays.ts`, `scripts/render/bayModels.ts` |
| [traffic.md](traffic.md) | vehicles of the new cities (step 9): kinds, lights, the picture sheet, lanes, driving, junctions | `shared/vehicles.ts`, `shared/city/{lanes,junctions,traffic}.ts`, `client/city/{vehicle,traffic}.ts`, `scripts/render-vehicles.ts` |
| [characters.md](characters.md) | our own twelve characters: names, looks, how they are built their moves and picture sheets, and how they play the agents | `scripts/render/castModels.ts`, `shared/city/people.ts` |
| [townspeople.md](townspeople.md) | the people on the pavements of the new cities: when, where and how they walk | `shared/city/{folk,strollers,day}.ts`, `client/city/townspeople.ts` |
| [trains.md](trains.md) | the trains of the new cities: one for each age, how they run and keep apart, and the barriers at level crossings | `shared/city/{trains,barriers}.ts`, `client/city/trains.ts`, `scripts/render-trains.ts` |
| [riders.md](riders.md) | townspeople going by bus and train: stops, platforms, getting on and off | `shared/city/riders.ts` |
| [buses.md](buses.md) | the buses of the new cities: lines, stops, school buses, by the hour | `shared/city/buses.ts`, `scripts/render/busStopModels.ts` |
| [city-view.md](city-view.md) | the new city on screen and in the app: land, streets, railway, stations and their roads, turning, day and night, names and details | `client/city/`, `shared/city/{view,scenery,laidTrack,stations,forecourt,turned}.ts`, `scripts/render-city-{art,view}.ts` |
| [interface.md](interface.md) | the new cities' interface: name plate, tools, names, job sheet, alerts, map, plan drawer, keys | `client/city/ui/`, `client/city/{labels,card}.ts`, `client/city/city.css` |
| [growing-up.md](growing-up.md) | how a new city goes from village to modern city with the work done: old and modern buildings, paving, stations, lines and sea bridges (test cities only) | `shared/city/starters.ts`, `shared/city/railAge.ts`, `shared/city/seaBridges.ts`, `scripts/render/starterModels.ts`, `server/city/view.ts` |
| [city-store.md](city-store.md) | the city database: world identity, saved plans, history, migrations, backups and restores (step 8.6A) | `server/city/persistence/`, the `backup` command |
| [city-details.md](city-details.md) | every approved table and list from the city design discussion: traffic, scale, visibility, planning, simulation features | any approved city detail |
| [city-plan.md](city-plan.md) | modern city progress, approved decisions, roadmap and simulation scope | development plans and milestones |
| [catalogue-review.md](catalogue-review.md) | approved families, zones, architectural styles and level thresholds | catalogue properties |
| [buildings.md](buildings.md) | scale study and 138 approved building designs with footprints | approved artwork and catalogue |
| [installation.md](installation.md) | setting up, commands, hooks, updating, troubleshooting | the commands, settings or hooks in `cli/` and `hooks/` |
| [architecture.md](architecture.md) | the data flow, the server, the formats, every file's job | anything in `server/`, `shared/`, `cli/`, the hooks, the page setup |
| [town.md](town.md) | how files become a town: modern towns on a plan, layout, roads, building kinds, work and levels, yards, decor, growth | `server/town/`, `shared/kinds.ts`, `shared/work.ts`, `shared/modernLooks.ts`, `shared/modernRoads.ts`, `client/modernBuildings.ts`, `client/modernRoads.ts`, `shared/decor.ts`, `shared/daylight.ts`, `shared/weather.ts`, `shared/ruins.ts`, `client/buildings.ts`, `client/weather.ts`, `client/ruins.ts`, `client/farm.ts`, `client/depot.ts` |
| [world.md](world.md) | the natural island: land, water, hills, plants, ways, structures, clearing | `shared/terrain.ts`, `shared/wilds.ts`, `shared/route.ts`, `shared/curve.ts`, `server/town/settle.ts`, `client/ground.ts`, `client/hills.ts`, `client/nature.ts`, `client/structures.ts`, `client/ways.ts`, `client/groundwork.ts`, `client/crew.ts`, `client/palette.ts`, `server/town/isles.ts`, `client/bigBridges.ts`, `shared/worldShape.ts`, `shared/masterPlan.ts`, `shared/modernBridges.ts`, `client/modernBridges.ts`, `scripts/render-plans.ts` |
| [workers.md](workers.md) | how events become workers and what they do; hats, effects | `server/adapters/`, `shared/commands.ts`, `shared/targets.ts`, `shared/diff.ts`, `shared/stuck.ts`, `shared/plan.ts`, `shared/harbour.ts`, `shared/harbourDesign.ts`, `shared/seaLanes.ts`, `client/worker.ts`, `client/ships.ts`, `client/rovers.ts`, `client/ferries.ts`, `client/vessel.ts`, `shared/journey.ts`, `client/harbour.ts`, `client/farm.ts` (the plan field), `client/hats.ts`, `client/storm.ts`, `client/trucks.ts`, `shared/outside.ts`, `client/bell.ts`, effects in `client/townScene.ts` |
| [map.md](map.md) | the map of all projects, which ones have a world, travelling between them | `server/registry.ts`, `server/unexplored.ts`, `shared/chart.ts`, `client/atlas.ts`, `client/islandPicture.ts`, `client/blueprint.ts`, `client/clouds.ts`, `client/travel.ts`, `client/projects.ts` |
| [replay.md](replay.md) | replaying saved sessions: transcripts, the player, rebuilding, the timeline | `server/replay/`, `client/replay.ts` |
| [art.md](art.md) | the art packs, how pieces are placed, credits, rendering the modern kits | `client/art.ts`, `client/public/art/`, `scripts/copy-art.ts`, `scripts/copy-rendered.ts`, `scripts/render-models.ts`, `scripts/render-scale.ts`, `scripts/render/` (`shrink.py` too) |

When a pull request changes how something works, it updates the matching doc too.
