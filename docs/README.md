# Docs

Tiny Foremen is designed and made by [syntherat](https://github.com/syntherat). "Approved" in these docs means approved by syntherat, with the date.

How each part of Tiny Foremen works. New here? Read [architecture.md](architecture.md)
first, then [CONTRIBUTING.md](../CONTRIBUTING.md).

| Doc | Covers | Update it when you change |
|---|---|---|
| [city-architecture.md](city-architecture.md) | approved city architecture, extensions and performance targets | simulation and storage decisions |
| [access-review.md](access-review.md) | workplace and parking comparisons, ferry access and suite rules | `scripts/render-access.ts`, `scripts/migration/`, `shared/city/compact.ts`, placement |
| [crossing-review.md](crossing-review.md) | where roads meet the railway, the approved rules and what they changed | `scripts/render-crossings.ts`, `shared/city/railCrossings.ts`, `shared/city/drawnTrack.ts`, `scripts/migration/crossingStudy.ts` |
| [capacity.md](capacity.md) | synthetic plot diagnostics and unapproved alternatives | `scripts/inspect-capacity.ts`, `scripts/migration/capacity*.ts` |
| [migration-review.md](migration-review.md) | generated save rehearsals, district progress, what a town carries over and comparison sheets | `scripts/migration/`, `scripts/render-migration.ts` |
| [rebuild.md](rebuild.md) | how a project gets its city: the rebuild, older saves, growth, the running server | `server/city/rebuild/`, `server/city/persistence/cities.ts`, `server/city/{grow,keeper,worker,switch}.ts`, `scripts/rehearse-rebuild.ts`, `scripts/migration/rehearsalPage.ts` |
| [test-city.md](test-city.md) | generated 8.6C test city, inspection and work history | `scripts/testCity.ts`, `scripts/render-test-city.ts`, `scripts/render/testCity.html`, `shared/city/` |
| [showcase.md](showcase.md) | demonstration gallery, controls, verification and status | `scripts/showcase/`, `shared/city/` |
| [city-planning.md](city-planning.md) | the city planner (step 8.6B): rings, zones, spacing rules, reserved sites, open land, roads, rail, plots, plan sheet and 8.6C comparison sheets | `shared/city/designs.ts`, `scripts/render-proposed.ts`, `scripts/render/cityBuildings.ts`, `shared/city/cityPlan.ts`, `shared/city/planGrid.ts`, `scripts/render-city-plans.ts` |
| [railway-layout.md](railway-layout.md) | laying a city's railway round its buildings: tracks without needless rings, stations, crossings, flyovers, land for later (test cities only) | `server/city/railway/`, `scripts/render/relaidCity.ts` |
| [population.md](population.md) | people, jobs, demand and supporting buildings (8.7): capacities, rules, test cities | `shared/city/{capacity,population}.ts`, `server/city/{support,people}.ts`, `scripts/render-population.ts`, `scripts/rehearse-people.ts` |
| [money.md](money.md) | what a city earns and spends in a day, its savings, and their card | `shared/city/money.ts`, `server/city/money.ts`, `client/city/ui/money.ts` |
| [goods.md](goods.md) | farms, food plants, warehouses and factories: what a city needs and where it goes; who brings what to whom | `shared/city/goods.ts`, `shared/city/freight.ts`, `server/city/supply.ts` |
| [utilities.md](utilities.md) | power, water, recycling and substations: what a district uses and gets, where they go, the rubbish trucks | `shared/city/utilities.ts`, `server/city/utilities.ts` |
| [emergency.md](emergency.md) | police and fire stations, their cars, ambulances, fire hydrants, small emergencies | `server/city/{emergency,hydrants}.ts`, `shared/city/{hydrants,patrols,emergencies}.ts`, `client/city/emergency.ts` |
| [weather.md](weather.md) | the sky of the cities: where the weather comes from, rain, wet streets, snow on everything, snowploughs, and what weather does to people, cars and power | `shared/city/{sky,roofs,verges,ploughs,day,renewables}.ts`, `client/city/{sky,snow,snowPainter,snowStrips,treeSnow,umbrellas}.ts`, `scripts/render-roofs.ts` |
| [terminal.md](terminal.md) | the real Claude Code beside the city: new agents, typing, the plan's limits, keys, safety | `server/terminal/`, `hooks/limits.mjs`, `client/city/ui/{work,crewCards,terminalView,tanks}.ts`, `client/terminalKey.ts`, `scripts/pretend-claude.mjs` |
| [phone.md](phone.md) | the page on your own phone: letting it in over Tailscale, safety, the layout for small screens, the lighter city | `server/{phone,packedPage,send}.ts`, `client/{device,artAt,artBundles}.ts`, `client/city/phone.css`, `client/city/ui/{phoneSheet,qr}.ts` |
| [editor.md](editor.md) | the extension for VS Code: the city in a tab, agents in the editor's terminals, starting the server, safety, building it | `editor/`, `shared/editor.ts`, `client/editor.ts`, `scripts/build-editor.ts` |
| [releasing.md](releasing.md) | how updates reach people, what happens after one, making a release, setting up the stores | `.github/workflows/publish.yml`, `scripts/pack-editor.ts`, `shared/version.ts`, `server/version.ts`, `cli/newer.ts` |
| [chats.md](chats.md) | the project's conversations left of the city: list, search, reading, carrying on, accounts | `server/chats/`, `shared/chats.ts`, `client/city/ui/{chats,chatView,chatTime,sides}.ts` |
| [pulled-work.md](pulled-work.md) | teammates' commits that were pulled: what counts, who is you, their crews, boards and alert | `server/town/pulled.ts`, `shared/pulled.ts`, `client/city/guests.ts` |
| [christmas.md](christmas.md) | the snow season, Christmas and New Year decorations, Santa, both firework shows, and how to try another date | `shared/city/{season,ornaments,festiveWorks,deco}.ts`, `client/city/{christmas,fairyLights,fireworks,santa}.ts`, `scripts/render/{christmas,newYear}Models.ts` |
| [building-works.md](building-works.md) | how buildings go up; large projects in stages |
| [events.md](events.md) | matches, films, markets and festivals: which a city has, when, and how many come; match day at a stadium: crowds, stands, match, big screen, lights | `shared/city/{events,crowds,audience,stands}.ts`, `client/city/{stadium,audience,screen}.ts`, `server/city/stadiums.ts` |
| [land.md](land.md) | how clean the air is and what land is worth, on the map, where new homes, gardens and works go by it, and the smoke over chimneys | `shared/city/{land,chimneys}.ts`, `server/city/choices.ts`, `client/city/smoke.ts`, `client/city/ui/land.ts` |
| [bays.md](bays.md) | kerb parking and loading bays (8.8): where they go, how they look, turning them on | `shared/city/bays.ts`, `server/city/bays.ts`, `scripts/render/bayModels.ts` |
| [traffic.md](traffic.md) | vehicles of the cities (step 9): kinds, lights, the picture sheet, lanes, driving, junctions | `shared/vehicles.ts`, `shared/city/{lanes,junctions,traffic}.ts`, `client/city/{vehicle,traffic}.ts`, `scripts/render-vehicles.ts` |
| [characters.md](characters.md) | our own twelve characters: names, looks, how they are built their moves and picture sheets, and how they play the agents | `scripts/render/castModels.ts`, `shared/city/people.ts` |
| [townspeople.md](townspeople.md) | the people on the pavements of the cities: when, where and how they walk | `shared/city/{folk,strollers,day}.ts`, `client/city/townspeople.ts` |
| [sea.md](sea.md) | our own ferries and ships, where they call, sail and lie, the ferries' timetable; road bridges between islands, `tiny-foremen city bridges` | `shared/city/{ships,landings,roadBridges,chart,shipping,ferryTimes,lifts}.ts`, `server/city/roadBridges.ts`, `client/city/{boats,afloat,modelPics,roadSpans}.ts`, `scripts/render/{shipModels,roadBridgeModels,seaTraffic,seaSheet}.ts`, `scripts/render-sea.ts` |
| [trains.md](trains.md) | the trains of the cities: one for each age, how they run and keep apart, and the barriers at level crossings | `shared/city/{trains,barriers}.ts`, `client/city/trains.ts`, `scripts/render-trains.ts` |
| [airport.md](airport.md) | the airport: kinds, levels, land, planes, the tower's rules, lamps, `tiny-foremen city airport` | `shared/city/{airport,airportSite,airportWorks,airportLights,taxiways,tower,dropOff}.ts`, `server/city/airport.ts`, `client/city/{airfield,airportLamps,planes,dropOff,models}.ts`, `scripts/render/{plane,terminal,grand,village,airport}Models.ts` |
| [riders.md](riders.md) | townspeople going by bus and train: stops, platforms, getting on and off | `shared/city/riders.ts` |
| [buses.md](buses.md) | the buses of the cities: lines, stops, school buses, by the hour | `shared/city/buses.ts`, `scripts/render/busStopModels.ts` |
| [city-view.md](city-view.md) | the city on screen and in the app: land, streets, railway, stations and their roads, turning, day and night, names and details | `client/city/`, `shared/city/{view,scenery,laidTrack,stations,forecourt,turned}.ts`, `scripts/render-city-{art,view}.ts` |
| [city-3d.md](city-3d.md) | the city in 3D all the time, being built beside the one in the app: how to open it, how it works, how fast it is | `client/three/`, `client/city/turn.ts`, `shared/city/plants.ts` |
| [interface.md](interface.md) | the cities' interface: name plate, tools, names, job sheet, alerts, map, plan drawer, keys | `client/city/ui/`, `client/city/{labels,card}.ts`, `client/city/city.css` |
| [growing-up.md](growing-up.md) | how a city goes from village to modern city with the work done: old and modern buildings, paving, stations, lines and sea bridges (test cities only) | `shared/city/starters.ts`, `shared/city/railAge.ts`, `shared/city/seaBridges.ts`, `scripts/render/starterModels.ts`, `server/city/view.ts` |
| [city-store.md](city-store.md) | the city database: world identity, saved plans, history, migrations, backups and restores (step 8.6A) | `server/city/persistence/`, the `backup` command |
| [city-details.md](city-details.md) | every approved table and list from the city design discussion: traffic, scale, visibility, planning, simulation features | any approved city detail |
| [city-plan.md](city-plan.md) | modern city progress, approved decisions, roadmap and simulation scope | development plans and milestones |
| [catalogue-review.md](catalogue-review.md) | approved families, zones, architectural styles and level thresholds | catalogue properties |
| [buildings.md](buildings.md) | scale study and 138 approved building designs with footprints | approved artwork and catalogue |
| [installation.md](installation.md) | setting up, commands, hooks, updating, troubleshooting | the commands, settings or hooks in `cli/` and `hooks/` |
| [architecture.md](architecture.md) | the data flow, the server, the formats, every file's job | anything in `server/`, `shared/`, `cli/`, the hooks, the page setup |
| [town.md](town.md) | what the server keeps for each project: files to a town, building kinds, work and levels, growth, saves | `server/town/`, `shared/{kinds,work,modernLooks,modernRoads,decor,daylight,weather}.ts` |
| [world.md](world.md) | the natural island: land, water, hills, plants, structures, modern worlds and bridges | `shared/{terrain,wilds,route,curve,worldShape,masterPlan,modernBridges,outside}.ts`, `server/town/{settle,isles}.ts`, `client/{groundPainter,hills,nature,structures,modernBridges,crew,palette}.ts` |
| [workers.md](workers.md) | how events become agents and what they do, the harbour, the bell | `server/adapters/`, `server/roster.ts`, `shared/{commands,diff,stuck,plan,harbour,harbourDesign,seaLanes,journey}.ts`, `client/{agentLooks,harbour,bell}.ts` |
| [map.md](map.md) | all your projects: which ones have a city, the blueprint between them | `server/registry.ts`, `server/unexplored.ts`, `shared/chart.ts`, `client/{main,blueprint,projects}.ts`, `client/city/ui/drawer.ts` |
| [art.md](art.md) | the art packs, how pieces are placed, credits, rendering the modern kits, the README's pictures | `client/art.ts`, `client/public/art/`, `scripts/copy-art.ts`, `scripts/copy-rendered.ts`, `scripts/render-models.ts`, `scripts/render-scale.ts`, `scripts/render/` (`shrink.py` too) |

When a pull request changes how something works, it updates the matching doc too.
