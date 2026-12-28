# Architecture

How the app runs. Why it is built this way: [the decisions about the cities](city-architecture.md).

## Data flow

```
Claude Code ──POST /hooks/claude──> server ──SSE /api/events──> browser (three.js)
   (http hooks, one per event)        │                            │
                                      ├─ adapter: hook -> WorldEvent
                                      └─ a Project per folder:
                                           ├─ town: files -> TownMap (grows as files change)
                                           ├─ roster: who's at work now
                                           └─ city: the saved city, kept in step with the town (worker thread)
```

1. Claude Code sends each hook event (JSON) to `http://127.0.0.1:4000/hooks/claude`.
   The server always answers `204` at once, so it never slows Claude down or
   changes what it does. If the server is down, the hook fails quietly.
2. `server/adapters/claude.ts` turns the payload into a `WorldEvent`
   (`shared/events.ts`). It's the only file that knows Claude's field names.
3. `server/main.ts` finds the event's project (see "Projects" below) and hands
   it over; `server/stream.ts` pushes it, as Server-Sent Events, to the pages
   showing that project.
4. The page (`client/city/`) shows the project's city and moves the agents in it.

The server listens on `127.0.0.1` only: hook payloads contain your code and commands.
It also refuses (403) any request whose `Host` isn't this computer (`server/localHost.ts`), so a website can't
point its own name at `127.0.0.1` and read your towns (DNS rebinding).
The one exception is your own phone, if you let it in ([phone.md](phone.md)).

## Projects

One server shows every project Claude works in, a town each.

- Only projects the user started have a town (`server/registry.ts`, see [map.md](map.md)).
  The folder the server was started for is always one, and is the first project.
- A session's first `cwd` names its folder. The event goes to the deepest started
  project holding that folder (`projectOf()` in `server/stream.ts`), so a session
  in a subfolder joins its project. If none holds it, the event is ignored.
- Each project (`server/project.ts`) has its own town, file watcher, 5,000-file
  scan and roster.
- A project is opened when a page shows it or a session works in it, and closed when it goes quiet.
- A page shows one project, named by `?project=<folder>` on `/api/` calls
  (`client/projects.ts`). Without it the server uses the first project, and the page
  puts the real one in its URL. A folder that isn't started gets a 404, and the page says so.
- Going to another project loads the page again behind a blueprint of the next city ([map.md](map.md)).

## Server endpoints

The `/api/` paths about a town take `?project=<folder>` (default: the first project).

| Method and path | What |
|---|---|
| `POST /hooks/claude` | a Claude Code hook payload. Ignored from other sites' pages |
| `GET /api/map` | the project's town (`TownMap`): its files and work, for scripts such as `scripts/demo.ts` |
| `GET /api/city` | the project's city: `{folder, version, view}`; 202 while its first plan is being made, 404 without one. After a new start of the server it is the city as saved; what changed since comes with the next version (`server/city/worker.ts`). `?look=1`: as last saved, without opening the project |
| `GET /api/events` | the SSE stream (see below) |
| `POST /api/projects/name` | a city's own name ([interface.md](interface.md#a-citys-own-name)) |
| `POST /hooks/limits` | how much of the Claude plan is used, from agents started here ([terminal.md](terminal.md)) |
| `POST /api/pulled` | `{who, me}`: whether an address of pulled commits is the user's ([pulled-work.md](pulled-work.md)). Refused from other sites' pages |
| `/api/chats` | the project's conversations with Claude Code ([chats.md](chats.md)) |
| `/api/terminals`, WebSocket `/terminal` | Claude Code in a terminal on the page ([terminal.md](terminal.md)) |
| `GET /api/projects` | every started project: `{folder, name, workers, asking}` |
| `POST /api/projects` | `{folder, state}`: `started` (the default), `fog` or `hidden`. Refused from other sites' pages |
| `GET /api/chart` | for the plan drawer: started projects and the ones not started (`Chart` in `shared/chart.ts`) |
| anything else | the page (`server/page.ts`): Vite in middleware mode from the source, the built files in the npm package |

## SSE messages

| Message | Data |
|---|---|
| (default) | a `WorldEvent` |
| `event: city` | the version of the project's city, when it looks different and on connect: the page fetches it |
| `event: terminals` | another terminal runs, or one less: the page fetches the list |
| `event: pulled` | teammates' work that was pulled: the newest pull, whose work took which folder's building to which level, addresses to ask about; on connect, and when it changes ([pulled-work.md](pulled-work.md)) |
| `event: snapshot` | on connect: who's in the town now, as their recent events |
| `event: projects` | every project (`ProjectInfo[]`): on connect, and whenever one is added or its worker count changes. Every page gets it. |

## Formats

- `WorldEvent` (`shared/events.ts`): `kind` (enter, leave, read, edit, test,
  build, install, research, plan, run, done, ask, idle), `sessionId`, `agentId` ('main' for
  the lead), `agentType`, optional `file`, `command`, `tool`, `cargo` (install and
  research: small, medium or large), `plan` (from the adapter) and `todos` (from the
  server: the session's whole to-do list, see `shared/plan.ts`), `ok` (on done:
  false if the tool call failed).
- `TownMap` (`shared/town.ts`): size, `buildings` (folder, rect, door, desks,
  `level`), `work` and `levels` (see `town.md`, "Work and levels"), the three yards (`testingGround`,
  `farmland`, `pasture`), `world` (the islands' seeds, centres, radiuses), `bridges` between them, `harbour` (its design), `ports` (harbours of islands without a bridge), `ferries`, `gate`, `roads` and `paths` (chains of tiles), `structures`, `cleared` lots, file count.
- `ProjectInfo` (`shared/town.ts`): `folder`, `name`, `workers` (in its town now).

## Files

| File | Job |
|---|---|
| `server/main.ts` | the server: routes, the projects, which project a hook belongs to |
| `server/page.ts` | serves the page: through Vite from the source, as built files in the npm package and to the phone |
| `editor/` | the extension for VS Code: the city in a tab, agents in its terminals ([editor.md](editor.md)) |
| `server/packedPage.ts` | packs the page for the phone when the source has changed ([phone.md](phone.md#opening-it)) |
| `server/send.ts` | answers with text and JSON, packed for the phone |
| `server/folders.ts` | one name for a folder on Windows, paths with `/`, and putting a saved file in place while a scanner has it open |
| `server/oldNames.ts` | on Windows, at the start: what is saved under another spelling of a folder gets its one name |
| `server/localHost.ts` | is a request meant for this computer? Others are refused |
| `server/phone.ts` | your own phone, let in over Tailscale: who asks, its key, on and off (`/api/phone`) |
| `server/registry.ts` | which projects are started or hidden, kept on disk |
| `server/unexplored.ts` | the folders Claude has worked in, for the plan drawer's "Not started yet" |
| `server/project.ts` | one project: its town (grown as files change), roster, to-do lists |
| `server/adapters/claude.ts` | Claude hook payload to `WorldEvent` |
| `server/stream.ts` | SSE to the pages, each only its project's; `forProject()`, `projectOf()` |
| `server/roster.ts` | who's in the town now, and each session's latest to-do list, for pages that connect mid-session |
| `server/town/scan.ts` | list the project's files (git, else a walk), minus `.tinyforemenignore`, up to 5,000 |
| `server/town/{scanner,scanWorker}.ts` | the same list after every change, in a thread of its own: terminals, chats and events never wait for git or the disk |
| `server/town/layout.ts` | files to a town (see `town.md`) |
| `server/town/settle.ts` | finds sites and lays ways on the island (see `world.md`) |
| `server/town/grow.ts` | grow the town in place as files change |
| `server/town/isles.ts` | new islands for a town that has used up its land, and where their bridges go (see `world.md`) |
| `server/town/harbours.ts` | a harbour design for towns saved before there were any |
| `server/town/saved.ts` | keep each town on disk, so a restart never moves it (see `town.md`, "Saved towns") |
| `server/city/rebuild/` | works out a saved town's city on the new plan (see `rebuild.md`) |
| `server/city/{grow,keeper,worker,switch}.ts` | keep a saved city in step with its town, off the main thread; a project's first city is planned here too (see `rebuild.md`) |
| `server/city/support.ts` | supporting buildings for the city's people (see `population.md`); `people.ts` turns them on and off |
| `server/city/persistence/` | the city database (SQLite): world identity, saved plans, history, migrations, backups (see `city-store.md`) |
| `server/town/watch.ts` | notice file changes (`fs.watch`, waits for quiet) |
| `shared/chart.ts` | the plan drawer's list of projects |
| `shared/events.ts`, `shared/town.ts` | the formats |
| `shared/commands.ts` | is a shell command a test run, an install (and how big), or a build? |
| `shared/plan.ts` | to-do lists: what a to-do tool call changes, and each session's list (`PlanBook`) |
| `shared/harbourDesign.ts` | what each harbour is like, from a seed: size, piers, docks, breakwaters |
| `shared/seaLanes.ts` | where roaming ships and ferries may sail, their routes, and which bridges open for them |
| `shared/harbour.ts` | the harbour, from its design and the map: piers, quay, frontage, berths, where ships tie up and queue |
| `shared/kinds.ts` | file kinds and building kinds |
| `shared/decor.ts` | way tiles, bridges, filled land, wild plants, props, worked out from the map |
| `shared/terrain.ts`, `wilds.ts`, `route.ts`, `curve.ts`, `noise.ts` | the natural island, and ways over it (see `world.md`) |
| `shared/worldShape.ts`, `shared/masterPlan.ts` | modern worlds: their islands, and the plan of districts, roads and plots (see `world.md`, "Modern worlds") |
| `server/town/avenues.ts` | saves permanent level 4 street layouts in `TownMap.streetUpgrades` and adds short flyover connections on planned streets |
| `server/town/planned.ts` | lays out and grows a town on its master plan, with the outside road and the depot (see `town.md`, "Modern towns") |
| `shared/modernBridges.ts` | where a modern town's roads cross water, and the kind of bridge for each (see `world.md`, "Modern bridges") |
| `shared/work.ts` | work counted from events, and the levels it gives buildings, districts, the town and the harbour (see `town.md`) |
| `shared/city/{airport,airportSite,airportWorks,airportLights,taxiways,tower,dropOff}.ts`, `server/city/airport.ts` | the airport (see `airport.md`) |
| `shared/grid.ts` | walkable tiles, cheapest paths (A*, keeps to the ways) |
| `shared/walk.ts` | the smooth line a worker walks along its path, and which way it faces |
| `shared/daylight.ts` | the clock to the light: tint, phase, window glow |
| `shared/diff.ts` | lines added and removed by an edit, from the tool's input |
| `shared/stuck.ts` | is a worker stuck (failing again and again, or slow)? |
| `shared/weather.ts` | recent test and build results to the weather, and its tint |
| `client/main.ts` | the page: the blueprint, then the project's city |
| `client/city/` | the page round the city, and what the 3D city is made from (see `city-view.md`, `interface.md`) |
| `client/three/` | the city you see, in 3D (see `city-3d.md`) |
| `client/blueprint.ts` | the blueprint that covers the page while travelling |
| `client/projects.ts` | the page's project (`?project=`, `api()`), asking the server about projects |
| `shared/modernLooks.ts`, `shared/plotLayout.ts` | which City Kit piece for each kind of place, and placing one on the map |
| `shared/modernRoads.ts` | a town's streets: a road piece per road cell |
| `client/bell.ts` | the bell: chime, desktop notification, blinking tab title, its button |
| `client/iso.ts`, `client/art.ts` | isometric maths; the 8 directions |
| `client/agentLooks.ts` | the agents' colours, icons and bubble texts |
| `client/{groundPainter,hills,nature,greenery}.ts` | land, hills, plants and their shapes |
| `cli/main.ts` | the `tiny-foremen` command: offers the hooks, starts the server, opens the page |
| `cli/demo.ts`, `cli/demoCrew.ts`, `demo/`, `scripts/pack-demo.ts` | `tiny-foremen demo`: a server of its own on a packed, invented city; what its pretend crew does; the city; making those files ([installation.md](installation.md#the-demo)) |
| `cli/newer.ts`, `server/version.ts`, `shared/version.ts` | which version this is, and whether there is a newer one ([releasing.md](releasing.md)) |
| `cli/hooks.ts` | what's missing from a settings file, and merging our hooks in (found by URL) |
| `scripts/demo.ts` | `npm run demo`: fakes one Claude session in a running server (same JSON as real hooks) |
| `scripts/pack-editor.ts` | the extension's files for the stores, one for each kind of computer ([releasing.md](releasing.md)) |
| `scripts/build.ts`, `tsconfig.build.json` | builds the npm package's files into `dist/` |
| `scripts/copy-rendered.ts` | copies how big each piece of the kits is on the ground into `client/public/art/kenney/` |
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
- `npm run check:page` (`scripts/check-page.ts`): opens a made-up city in two headless Chrome pages, one of them turned a
  quarter, sends made-up edits so it grows, and fails if a page throws, misses a file, stands still, shows an empty picture, shows a building finished before it is built, or loses the rain or a building.
  It uses a throwaway folder and its own port. CI runs it as a job of its own (`page`).
- Hook changes apply to new Claude Code sessions.
- Dependency updates arrive monthly as Dependabot pull requests (`.github/dependabot.yml`).
- The Sponsor button on GitHub reads `.github/FUNDING.yml`; "Sponsorships" must be on in the repository's settings.
- The npm package holds only `dist/` (`npm run build`): the command and the server as plain JavaScript, since
  Node won't run TypeScript inside `node_modules`, and the page as Vite packs it. Its few dependencies are for the terminal ([terminal.md](terminal.md)): `ws`, `@xterm/headless`, `@xterm/addon-serialize` and, optional, `@lydell/node-pty`.
  Releases and updates: [releasing.md](releasing.md).
- Server code doesn't hot-reload: restart it after changing `server/` or `shared/`.
  Client code reloads in the page by itself (Vite).
