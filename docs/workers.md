# Agents: from events to what they do

How Claude Code's hooks become agents at work in the city. Who they are and how they move:
[characters.md](characters.md). The page's side: `client/city/{everybody,agent}.ts`, `client/three/people.ts`, `shared/city/walking.ts`.

## Events to actions

| Claude Code event | `WorldEvent` | The worker |
|---|---|---|
| `SessionStart` | enter | the lead arrives at Central station. Claude Code sends it to commands only, not to an address: the server says it for sessions started from the city, any other lead arrives with its first tool |
| `SubagentStart` | enter | a helper arrives at Central station |
| `PreToolUse` Read, Grep, Glob | read | goes to the door of the file's folder, reads (📖) |
| `PreToolUse` Edit, Write, NotebookEdit | edit | goes to the door of the file's folder, builds (🔨) |
| `PreToolUse` Bash, a test command | test | goes to the testing ground (🧪) |
| `PreToolUse` Bash, a build | build | goes to the pasture, tends the animals (🐑) |
| `PreToolUse` Bash, an install | install | goes to the harbour's quay, or the depot while there is no harbour (⚓) |
| `PreToolUse` WebSearch, WebFetch | research | the same (⚓) |
| `PreToolUse` `mcp__...`, a connected service's tool | flight | types it where it stands while a plane takes the question away and brings the answer (✈️, [airport.md](airport.md)); the Claude app's own `mcp__ccd_...` tools aren't flights |
| `PreToolUse` TodoWrite, TaskCreate, TaskUpdate, `update_plan` | plan | goes to the farmland (🌱) |
| `PreToolUse` Bash, anything else | run | types it where it stands (⌨️) |
| `PostToolUse` / `PostToolUseFailure` | done (`ok` true / false) | finishes; a failure shows ❌ |
| `PermissionRequest` | ask | hand up (✋) |
| `Stop` | idle | the lead rests (💤) |
| `SubagentStop` / `SessionEnd` | leave | a helper / the whole team walks out |

Which commands count as tests, installs or builds: `shared/commands.ts` (tests: jest,
pytest, `npm test`, `go test`...; installs: `npm install`, `pnpm add`, `pip install`,
`uv sync`, `cargo add`, `go get`, `brew install`...; builds: `cargo build`, `make`, `tsc`,
`npm run build`...). A chained command counts if any part does. An install has a size
(`installSize()`): named packages, fewer than three, are medium;
a whole install (`npm install`, `npm ci`, `pip install -r ...`) or three or more
names is large. A web search or fetch is small.

## To-do lists, stuck agents, edits

- **To-do lists** (`shared/plan.ts`): Claude Code keeps one with TodoWrite (the whole list each time), TaskCreate
  and TaskUpdate (one item at a time), or, in the desktop app, `mcp__ccd_turn__update_plan`. The adapter turns each
  call into a `PlanChange`; the server's `PlanBook` (one per project) puts the whole list on the event as `todos`.
- **Stuck** (`shared/stuck.ts`): the last 3 tool calls failed (`FAILS_IN_A_ROW`), or one has run for 3 minutes
  (`SLOW_MS`). A success clears it.
- **Lines changed** (`shared/diff.ts`): `added` and `removed` on an `edit` event. Edit strips the lines its old and
  new text share at the start and end and counts the rest; MultiEdit sums its edits; Write counts every line as added.

## The harbour (`shared/harbour.ts`, `shared/harbourDesign.ts`, `server/town/planned.ts`)

- None at first. The server builds it once the harbour's level reaches 1 (`shared/work.ts`: the project's edits plus
  three for every outside trip, 50 in all), on the plan's kept site, with a road to it (`withHarbour()`).
- Its design comes from the world's seed: size, piers, docks behind, breakwaters. It grows with its level: a jetty at 1,
  up to 2 finger piers at 2, 4 at 3, all of them at 4. What fitted is saved, so it never changes later.
- Built by `client/three/drawn.ts`; the city's boats are in `client/three/ships.ts`.

## The bell (`client/bell.ts`)

When a worker raises its hand (a new one, not a page catching up):

- a soft two-note chime, made with Web Audio (no sound files);
- with "alerts" on and the tab in the background, a desktop notification;
- while anyone waits, the tab title blinks "✋ 2 waiting · Tiny Foremen".

The bell button cycles off, bell, bell + alerts (kept in
`localStorage`, `tiny-foremen-bell`; default bell). Turning alerts on asks the
browser for permission; if it says no, the button moves on to off.

## A page opened mid-session

The server remembers each worker's recent events (`server/roster.ts`) and
sends them on connect; the page puts everyone in place at once. Sessions
quiet for over an hour are dropped.
