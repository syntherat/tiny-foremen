# Docs

How each part of Tiny Foremen works. New here? Read [architecture.md](architecture.md)
first, then [CONTRIBUTING.md](../CONTRIBUTING.md).

| Doc | Covers | Update it when you change |
|---|---|---|
| [installation.md](installation.md) | setting up, commands, hooks, updating, troubleshooting | the commands, settings or hooks in `cli/` and `hooks/` |
| [architecture.md](architecture.md) | the data flow, the server, the formats, every file's job | anything in `server/`, `shared/`, `cli/`, the hooks, the page setup |
| [town.md](town.md) | how files become a town: layout, roads, building kinds, yards, decor, growth | `server/town/`, `shared/kinds.ts`, `shared/decor.ts`, `shared/daylight.ts`, `shared/weather.ts`, `shared/ruins.ts`, `client/buildings.ts`, `client/weather.ts`, `client/ruins.ts`, `client/farm.ts` |
| [world.md](world.md) | the natural island: land, water, hills, plants, ways, structures, clearing | `shared/terrain.ts`, `shared/wilds.ts`, `shared/route.ts`, `shared/curve.ts`, `server/town/settle.ts`, `client/ground.ts`, `client/hills.ts`, `client/nature.ts`, `client/structures.ts`, `client/ways.ts`, `client/groundwork.ts`, `client/crew.ts`, `client/palette.ts`, `server/town/isles.ts`, `client/bigBridges.ts` |
| [workers.md](workers.md) | how events become workers and what they do; hats, effects | `server/adapters/`, `shared/commands.ts`, `shared/targets.ts`, `shared/diff.ts`, `shared/stuck.ts`, `shared/plan.ts`, `shared/harbour.ts`, `shared/harbourDesign.ts`, `shared/seaLanes.ts`, `client/worker.ts`, `client/ships.ts`, `client/rovers.ts`, `client/ferries.ts`, `client/vessel.ts`, `shared/journey.ts`, `client/harbour.ts`, `client/farm.ts` (the plan field), `client/hats.ts`, `client/storm.ts`, `client/bell.ts`, effects in `client/townScene.ts` |
| [map.md](map.md) | the map of all projects, which ones have a world, travelling between them | `server/registry.ts`, `server/unexplored.ts`, `shared/chart.ts`, `client/atlas.ts`, `client/islandPicture.ts`, `client/clouds.ts`, `client/travel.ts`, `client/projects.ts` |
| [replay.md](replay.md) | replaying saved sessions: transcripts, the player, rebuilding, the timeline | `server/replay/`, `client/replay.ts` |
| [art.md](art.md) | the art packs, how pieces are placed, credits | `client/art.ts`, `client/public/art/`, `scripts/copy-art.ts` |

When a pull request changes how something works, it updates the matching doc too.
