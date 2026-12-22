# Architecture

For the future simulation, see [approved city architecture](city-architecture.md) and [isolated demonstration](showcase.md). This page describes the current runtime.

## Data flow

```
Claude Code ──POST /hooks/claude──> server ──SSE /api/events──> browser (Phaser)
   (http hooks, one per event)        │                            │
                                      ├─ adapter: hook -> WorldEvent
                                      └─ a Project per folder:
                                           ├─ town: files -> TownMap (grows as files change)
                                           ├─ roster: who's in the town now
                                           └─ replay: saved transcripts -> the same hooks
```

1. Claude Code sends each hook event (JSON) to `http://127.0.0.1:4000/hooks/claude`.
   The server always answers `204` at once, so it never slows Claude down or
   changes what it does. If the server is down, the hook fails quietly.
2. `server/adapters/claude.ts` turns the payload into a `WorldEvent`
   (`shared/events.ts`). It's the only file that knows Claude's field names.
3. `server/main.ts` finds the event's project (see "Projects" below) and hands
   it over; `server/stream.ts` pushes it, as Server-Sent Events, to the pages
   showing that project.
4. The page (`client/townScene.ts`) moves workers, lights buildings, and so on.

The server listens on `127.0.0.1` only: hook payloads contain your code and commands.
It also refuses (403) any request whose `Host` isn't this computer (`server/localHost.ts`), so a website can't
point its own name at `127.0.0.1` and read your towns (DNS rebinding).

## Projects

One server shows every project Claude works in, a town each.

- Only projects the user started have a town (`server/registry.ts`, see [map.md](map.md)).
  The folder the server was started for is always one, and is the first project.
- A session's first `cwd` names its folder. The event goes to the deepest started
  project holding that folder (`projectOf()` in `server/stream.ts`), so a session
  in a subfolder joins its project. If none holds it, the event is ignored.
- Each project (`server/project.ts`) has its own town, file watcher, 5,000-file
  scan, roster and replay player, so a replay in one town doesn't stop another's.
- A project is opened when a page shows it or a session works in it, and closed when it goes quiet.
- A page shows one project, named by `?project=<folder>` on `/api/` calls
  (`client/projects.ts`). Without it the server uses the first project, and the page
  puts the real one in its URL. A folder that isn't started gets a 404, and the page opens the map.
- Going to another project swaps the scene behind a blueprint of the next city, without loading the page again ([map.md](map.md)).

## Server endpoints

The `/api/` paths about a town take `?project=<folder>` (default: the first project).

| Method and path | What |
|---|---|
| `POST /hooks/claude` | a Claude Code hook payload |
| `GET /api/map` | the town (`TownMap`), or the replay's town while one plays |
| `GET /api/city` | the project's new city: `{folder, version, view}`; 202 while its first plan is being made, 404 without one. `?look=1`: as last saved, without opening the project |
| `GET /api/events` | the SSE stream (see below) |
| `GET /api/projects` | every started project: `{folder, name, workers, asking}` |
| `POST /api/projects` | `{folder, state}`: `started` (the default), `fog` or `hidden`. Refused from other sites' pages |
| `GET /api/chart` | the map: started projects and the ones in the fog (`Chart` in `shared/chart.ts`) |
| `GET /api/island` | a started project's saved town without its files, to draw it small |
| `GET /api/sessions` | this project's saved sessions (for replay) |
| `POST /api/replay` | `{id, speed}`: play a saved session |
| `POST /api/replay/control` | `{action: pause, resume, step}`, `{action: 'speed', speed}`, `{action: 'jump', index}` |
| `POST /api/replay/stop` | stop the replay |
| anything else | the page (`server/page.ts`): Vite in middleware mode from the source, the built files in the npm package |

## SSE messages

| Message | Data |
|---|---|
| (default) | a `WorldEvent` |
| `event: map` | a new `TownMap` (files came or went, or a replay's town) |
| `event: city` | the version of the project's new city, when it looks different and on connect: the page fetches it |
| `event: snapshot` | on connect: who's in the town now, as their recent events |
| `event: replay` | replay progress (`ReplayStatus`), or `null` |
| `event: jump` | a replay jumped: the town and the replayed team at that point |
| `event: projects` | every project (`ProjectInfo[]`): on connect, and whenever one is added or its worker count changes. Every page gets it. |

## Formats

- `WorldEvent` (`shared/events.ts`): `kind` (enter, leave, read, edit, test,
  build, install, research, plan, run, done, ask, idle), `sessionId`, `agentId` ('main' for
  the lead), `agentType`, optional `file`, `command`, `tool`, `cargo` (install and
  research: small, medium or large), `plan` (from the adapter) and `todos` (from the
  server: the session's whole to-do list, see `shared/plan.ts`), `ok` (on done:
  false if the tool call failed).
- `TownMap` (`shared/town.ts`): size, `buildings` (folder, rect, door, desks,
  optional `planned` in replays, `level`), `work` and `levels` (see `town.md`, "Work and levels"), the three yards (`testingGround`,
  `farmland`, `pasture`), `world` (the islands' seeds, centres, radiuses), `bridges` between them, `harbour` (its design), `ports` (harbours of islands without a bridge), `ferries`, `gate`, `roads` and `paths` (chains of tiles), `structures`, `cleared` lots, file count.
- `ReplayStatus`, `ReplayControl`, `ReplayJump` (`shared/replay.ts`).
- `ProjectInfo` (`shared/town.ts`): `folder`, `name`, `workers` (in its town now).

## Files

| File | Job |
|---|---|
| `server/main.ts` | the server: routes, the projects, which project a hook belongs to |
| `server/page.ts` | serves the page: through Vite from the source, as built files in the npm package |
| `server/localHost.ts` | is a request meant for this computer? Others are refused |
| `server/registry.ts` | which projects are started or hidden, kept on disk |
| `server/unexplored.ts` | the folders Claude has worked in, for the islands in the fog |
| `server/project.ts` | one project: its town (grown as files change), roster, to-do lists, replay player |
| `server/adapters/claude.ts` | Claude hook payload to `WorldEvent` |
| `server/stream.ts` | SSE to the pages, each only its project's; `forProject()`, `projectOf()` |
| `server/roster.ts` | who's in the town now, and each session's latest to-do list, for pages that connect mid-session |
| `server/town/scan.ts` | list the project's files (git, else a walk), minus `.tinyforemenignore`, up to 5,000 |
| `server/town/layout.ts` | files to a town (see `town.md`) |
| `server/town/settle.ts` | finds sites and lays ways on the island (see `world.md`) |
| `server/town/grow.ts` | grow the town in place as files change |
| `server/town/isles.ts` | new islands for a town that has used up its land, and where their bridges go (see `world.md`) |
| `server/town/harbours.ts` | a harbour design for towns saved before there were any |
| `server/town/saved.ts` | keep each town on disk, so a restart never moves it (see `town.md`, "Saved towns") |
| `server/city/rebuild/` | works out a saved town's city on the new plan (see `rebuild.md`) |
| `server/city/{grow,keeper,worker,switch}.ts` | keep a saved city in step with its town, off the main thread; the switch and its undo. Idle until the switch |
| `server/city/support.ts` | supporting buildings for the city's people (see `population.md`); `people.ts` turns them on and off, off by default |
| `server/city/persistence/` | the city database (SQLite): world identity, saved plans, history, migrations, backups; not used by the server until the switch (see `city-store.md`) |
| `server/town/watch.ts` | notice file changes (`fs.watch`, waits for quiet) |
| `server/replay/*` | see `replay.md` |
| `shared/chart.ts` | the map's format, its sort orders, a town without its files |
| `shared/events.ts`, `shared/town.ts`, `shared/replay.ts` | the formats |
| `shared/commands.ts` | is a shell command a test run, an install (and how big), or a build? |
| `shared/plan.ts` | to-do lists: what a to-do tool call changes, and each session's list (`PlanBook`) |
| `shared/harbourDesign.ts` | what each harbour is like, from a seed: size, piers, docks, breakwaters |
| `shared/seaLanes.ts` | where roaming ships and ferries may sail, their routes, and which bridges open for them |
| `shared/journey.ts` | a worker's way from one place to another, by ferry where there's no bridge |
| `shared/harbour.ts` | the harbour, from its design and the map: piers, quay, frontage, berths, where ships tie up and queue |
| `shared/kinds.ts` | file kinds and building kinds |
| `shared/decor.ts` | way tiles, bridges, filled land, wild plants, props, worked out from the map |
| `shared/terrain.ts`, `wilds.ts`, `route.ts`, `curve.ts`, `noise.ts` | the natural island, and ways over it (see `world.md`) |
| `shared/worldShape.ts`, `shared/masterPlan.ts` | modern worlds: their islands, and the plan of districts, roads and plots (see `world.md`, "Modern worlds") |
| `server/town/avenues.ts` | saves permanent level 4 street layouts in `TownMap.streetUpgrades` and adds short flyover connections on planned streets |
| `server/town/planned.ts` | lays out and grows a town on its master plan, with the outside road and the depot (see `town.md`, "Modern towns") |
| `shared/modernBridges.ts` | where a modern town's roads cross water, and the kind of bridge for each (see `world.md`, "Modern bridges") |
| `shared/outside.ts` | the trucks' route from the depot, over the outside road, off the map (see `workers.md`) |
| `shared/work.ts` | work counted from events, and the levels it gives buildings, districts, the town and the harbour (see `town.md`) |
| `shared/grid.ts` | walkable tiles, cheapest paths (A*, keeps to the ways) |
| `shared/walk.ts` | the smooth line a worker walks along its path, and which way it faces |
| `shared/daylight.ts` | the clock to the light: tint, phase, window glow |
| `shared/targets.ts` | where a worker stands for each event |
| `shared/diff.ts` | lines added and removed by an edit, from the tool's input |
| `shared/stuck.ts` | is a worker stuck (failing again and again, or slow)? |
| `shared/weather.ts` | recent test and build results to the weather, and its tint |
| `shared/ruins.ts` | where deleted files and folders leave rubble |
| `client/main.ts` | the page: the panel, and off to the first town |
| `client/travel.ts` | going from town to town: starts Phaser, swaps the scene behind the blueprint, history, keys M and L |
| `client/atlas.ts` | the map of all projects |
| `client/islandPicture.ts` | an island drawn small, for the map |
| `client/blueprint.ts` | the blueprint that covers the page while travelling |
| `client/clouds.ts` | the cloud pictures over foggy projects on the map |
| `client/projects.ts` | the page's project (`?project=`, `api()`), asking the server about projects, the panel's name and Map button |
| `client/townScene.ts` | the scene: draws the town, handles events, camera, effects |
| `client/farView.ts` | zoomed far out: one baked picture of the town instead of all its images |
| `client/worker.ts`, `client/hats.ts`, `client/people.ts` | a worker, its hat, the cast's sheets played as animations |
| `client/buildings.ts`, `client/construction.ts`, `client/farm.ts` | buildings, building them, the farm yards |
| `client/looks.ts` | what each building looks like: by kind, quarter of the town, land and name |
| `client/bigBridges.ts` | the bridges between islands, and opening them for ships (`Gates`) |
| `client/modernBridges.ts` | a modern town's bridges: suspension, cable-stayed, arches, trusses, girders, viaducts |
| `client/trucks.ts`, `client/depot.ts` | the outside road's trucks for research and installs; the depot they go from |
| `shared/modernLooks.ts`, `client/modernBuildings.ts` | a modern town's buildings: which City Kit picture by kind, district and level, and drawing it (see `town.md`) |
| `shared/modernRoads.ts`, `client/modernRoads.ts` | a modern town's streets: a road piece per road cell, paved footpaths (see `town.md`) |
| `client/rovers.ts` | ships that roam the open sea |
| `client/ferries.ts` | the ferries to islands without a bridge, and who's aboard |
| `client/vessel.ts` | a ship that sails in any direction: steering and drawing, for both of those |
| `client/minimap.ts` | the minimap: the town, worker dots, the view box; click to look there |
| `client/summary.ts` | counts what each session did; the card when it ends |
| `client/bell.ts` | the bell: chime, desktop notification, blinking tab title, its button |
| `client/storm.ts`, `client/weather.ts`, `client/ruins.ts` | a stuck worker's cloud; rain and lightning; rubble |
| `client/replay.ts` | the replay controls |
| `client/iso.ts`, `client/art.ts` | isometric maths; loading and placing art |
| `cli/main.ts` | the `tiny-foremen` command: offers the hooks, starts the server, opens the page |
| `cli/hooks.ts` | what's missing from a settings file, and merging our hooks in (found by URL) |
| `scripts/demo.ts` | fakes a Claude session (same JSON as real hooks) |
| `scripts/build.ts`, `tsconfig.build.json` | builds the npm package's files into `dist/` |
| `scripts/copy-art.ts` | copies the art pieces used out of the downloaded packs |
| `scripts/copy-rendered.ts` | copies the rendered pictures the page uses (the trucks) into `client/public/art/kenney/` |
| `scripts/render-models.ts`, `scripts/render/` | renders the modern 3D kits into isometric pictures and the parts sheet (`npm run render`, see [art.md](art.md)) |
| `scripts/render-plans.ts`, `scripts/render/planView.ts` | draws modern worlds and their master plans from above (`npm run plans`, see [world.md](world.md), "Modern worlds") |
| `hooks/claude-settings.json` | the hooks to merge into `~/.claude/settings.json` |

## Running

- `npm start -- /path/to/project` (Node 24+) runs `cli/main.ts`: it checks
  `~/.claude/settings.json` for our hooks (by URL, and each matcher's tools), asks
  before adding what's missing (backup: `settings.json.bak-tinyforemen`), imports
  `server/main.ts` with the project as its argument, and opens
  `http://127.0.0.1:4000` once `/health` answers. In a server already running,
  the project is started (`POST /api/projects`) and its town opened. Without a terminal it only prints what's missing.
- `tiny-foremen fresh [path]`: forget a project's saved town, so the next start lays it out
  afresh (refuses while the server runs, which would save it again).
- `tiny-foremen backup`: copy the saved towns and project list (and `city.db`, if any) into
  `~/.claude/tiny-foremen/backups/`, checked against a manifest (see `city-store.md`).
- `tiny-foremen hooks`: only the hooks step. `PORT` changes the port (and the hook URL),
  `NO_OPEN=1` skips the browser. `npm install -g tiny-foremen` puts the command on the PATH.
- `npm test` (node's test runner), `npm run check` (TypeScript), `npm run demo`.
- Hook changes apply to new Claude Code sessions.
- Dependency updates arrive monthly as Dependabot pull requests (`.github/dependabot.yml`).
- The npm package holds only `dist/` (`npm run build`): the command and the server as plain JavaScript, since
  Node won't run TypeScript inside `node_modules`, and the page bundled with Phaser. It has no dependencies.
  To release: raise `version` in `package.json` (`npm version`), then `npm publish`, which checks, tests and builds first.
- Server code doesn't hot-reload: restart it after changing `server/` or `shared/`.
  Client code reloads in the page by itself (Vite).
