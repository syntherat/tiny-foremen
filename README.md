<h1 align="center"><img src="docs/images/readme/heading.webp" alt="Tiny Foremen: your codebase is a city, your agents are the crew" width="100%"></h1>

<p align="center">
Watch Claude Code work, live, as little people in a city built from your project's folders.
</p>

<p align="center">
<a href="https://github.com/syntherat/tiny-foremen/actions/workflows/ci.yml"><img src="https://github.com/syntherat/tiny-foremen/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<a href="https://www.npmjs.com/package/tiny-foremen"><img src="https://img.shields.io/npm/v/tiny-foremen.svg" alt="npm version"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-blue.svg" alt="Licence: MIT"></a>
</p>

<p align="center">
<a href="https://tiny-foremen.sounakpal.dev"><b>Website</b></a> ·
<a href="#quick-start">Quick start</a> ·
<a href="#what-the-crew-does">The crew</a> ·
<a href="#the-city">The city</a> ·
<a href="#controls">Controls</a> ·
<a href="#privacy">Privacy</a> ·
<a href="docs/README.md">Docs</a> ·
<a href="#contributing">Contributing</a>
</p>

![A new agent called Rook is given a task, walks to the orders building, reads and edits a file, asks to push, gets a yes and has a nap](docs/images/readme/demo.webp)

Every project gets its own island. Folders are buildings, and each agent is a worker who walks to the
folder it is reading or editing. The more work a folder gets, the bigger its building grows. It all runs on
your own computer, in a browser tab.

> [!NOTE]
> **This is a very early version.** We're still exploring ideas and designs, so expect things to change.
> Some of it doesn't fit together yet. We know, and we'll keep working on it.
>
> Spotted something that looks off or out of place?
> [Open an issue](https://github.com/syntherat/tiny-foremen/issues/new/choose) to tell us, or fix it
> with a [pull request](CONTRIBUTING.md). Both are very welcome.

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer. In your project's folder, run:

```bash
npx tiny-foremen
```

1. It opens http://127.0.0.1:4000. The first plan of a city takes a few seconds; its railway follows within a minute or so.
2. If Claude Code's hooks are missing from `~/.claude/settings.json`, it lists them and asks before adding them (a backup is kept).
3. Start a new Claude Code session in that project and give it something to do: the lead walks in.

To have the `tiny-foremen` command in any project, install it once:

```bash
npm install -g tiny-foremen
```

No Claude Code at hand? [Run it from the source](CONTRIBUTING.md#setting-up) and send in a pretend
team with `npm run demo`. Every command, settings, updating, uninstalling and troubleshooting:
[docs/installation.md](docs/installation.md).

## What the crew does

Every move Claude makes, somebody walks over and does it. There are twelve of them, each with a name and
their own way of doing everything.

<table>
<tr>
<td width="33%" align="center" valign="top"><img src="docs/images/readme/read.webp" alt="Moss reads a file at a building's door"><br><b>Reads a file</b> 📖</td>
<td width="33%" align="center" valign="top"><img src="docs/images/readme/edit.webp" alt="Moss builds at the door"><br><b>Edits a file</b> 🔨</td>
<td width="33%" align="center" valign="top"><img src="docs/images/readme/helper.webp" alt="Juno joins Moss"><br><b>Calls a subagent</b>: a helper comes</td>
</tr>
<tr>
<td width="33%" align="center" valign="top"><img src="docs/images/readme/test.webp" alt="Moss at the sports pitch, running npm test"><br><b>Runs tests</b> on the testing ground 🧪</td>
<td width="33%" align="center" valign="top"><img src="docs/images/readme/ask.webp" alt="Moss holds up a hand: needs your OK"><br><b>Needs your permission</b>: a hand goes up, a bell chimes ✋</td>
<td width="33%" align="center" valign="top"><img src="docs/images/readme/rest.webp" alt="Moss asleep: your turn"><br><b>Finishes its turn</b> and naps 💤</td>
</tr>
</table>

| And when Claude Code | In the city |
|---|---|
| runs a build | the pasture, tending the animals 🐑 |
| searches the web or installs packages | a ship leaves the harbour and comes back, or a truck drives out and back until there is one ⚓ |
| calls a connected service (an MCP tool) | a plane leaves with the question and comes back with the answer ✈️ |
| writes a to-do list | crops on the farmland, ripe when done 🌱 |
| runs any other command | typed where the worker stands ⌨️ |
| makes new files and folders | new buildings go up, stage by stage |
| edits a folder a lot | its building goes up a level ★ |

## The city

It starts as a village with gravel roads and grows with the work done in it. What is built stays, also after a restart.
A project you have worked on for long opens as a grown city.

<table>
<tr>
<td width="50%" align="center" valign="top"><img src="docs/images/readme/airport.webp" alt="An airport with a wave-shaped terminal, jets at the gates and two runways"><br><b><a href="docs/airport.md">An airport</a></b>, from a village airstrip to a great hub</td>
<td width="50%" align="center" valign="top"><img src="docs/images/readme/match.webp" alt="A full stadium and its car park beside the railway"><br><b><a href="docs/events.md#match-day">Match day</a></b>, with a real score and full streets</td>
</tr>
<tr>
<td width="50%" align="center" valign="top"><img src="docs/images/readme/night.webp" alt="The same city at night, its windows lit"><br><b>Day and night</b> by your own clock</td>
<td width="50%" align="center" valign="top"><img src="docs/images/readme/storm.webp" alt="Offices in the rain with their lights on"><br><b><a href="docs/weather.md">Weather</a></b> by climate and season. Failing tests bring rain</td>
</tr>
<tr>
<td width="50%" align="center" valign="top"><img src="docs/images/readme/crossing.webp" alt="A modern train passes a level crossing with its barriers down"><br><b><a href="docs/trains.md">Trains</a></b> to a timetable, and everybody waits at the barriers</td>
<td width="50%" align="center" valign="top"><img src="docs/images/readme/map.webp" alt="The city as a blueprint with its railway lines"><br><b><a href="docs/interface.md#the-map">A map</a></b> to find any folder, station or agent</td>
</tr>
</table>

Look closer and there is more: [buses](docs/buses.md) and [their riders](docs/riders.md), [trucks with goods](docs/goods.md),
[building sites and road works](docs/building-works.md), [small emergencies](docs/emergency.md#small-emergencies),
[townspeople](docs/townspeople.md) and [the city's own money](docs/money.md).

## More than a view

| Also here | What you get |
|---|---|
| **[Claude Code beside the city](docs/terminal.md)** | press `A` for a real terminal, start agents and type to them while they work. Needs the `claude` command |
| **[Your chats](docs/chats.md)** | press `H` to search everything said to Claude Code in this project, and carry on where you stopped |
| **[Your plan's limits](docs/terminal.md#the-plans-limits)** | a water tower and a storage tank show what is left for 5 hours and for the week |
| **[In VS Code](docs/editor.md)** | the city in a tab beside your code, with agents in the editor's own terminals. Get it from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=syntherat.tiny-foremen) or [Open VSX](https://open-vsx.org/extension/syntherat/tiny-foremen) (Cursor, VSCodium) |
| **[On your phone](docs/phone.md)** | let your own phone in over Tailscale, and answer your agents from anywhere |
| **[Teammates build too](docs/pulled-work.md)** | commits you pull raise buildings, with a crew in red helmets and a board with their name |
| **[All your projects](docs/map.md)** | each a city of its own: press `C` and travel there |

## Controls

Drag to move, scroll to zoom, click a building, a worker or a truck to see more.

| Key | Does | Key | Does |
|---|---|---|---|
| `Q`, `E` | turn the city | `M`, `/` | the map, find a folder |
| `F`, `V` | whole city, see the streets | `C` | all your cities |
| `N` | real time, day or night | `G` | go to who needs you |
| `W` | follow the next agent | `T` | go to what is on today |
| `A`, `H` | the terminal, the chats | `B`, `L` | the city's savings, your plan's limits |
| `+`, `-` | zoom | `Esc` | close |

## Privacy

The server listens on `127.0.0.1` only and sends nothing about your code to another machine,
except to your own phone if you let it in ([how that is kept safe](docs/phone.md#safety)). Installed from npm, it asks npm at the start
whether there is a newer version ([more](docs/releasing.md)). It
reads hook events, your projects' file names, and Claude Code's saved sessions (to find your projects,
the work done before and your chats). More in [SECURITY.md](SECURITY.md).

## How it works

Claude Code's hooks post each event to a small local Node server. The server works out which city
it belongs to and pushes it to the page, which draws it in 3D with [three.js](https://threejs.org). Working on
the code needs no build step: Node runs the TypeScript directly.

| Read | For |
|---|---|
| [Architecture](docs/architecture.md) | the data flow and every file's job |
| [How a city grows up](docs/growing-up.md) | from village to modern city |
| [Building catalogue](docs/buildings.md) | 138 designs across 40 kinds |
| [All the docs](docs/README.md) | the city, the land, the agents, the art |

## Contributing

Ideas, bug reports and pull requests are welcome. Fork the repository, make a branch, and open a
pull request; [CONTRIBUTING.md](CONTRIBUTING.md) has the steps. Please also read the
[code of conduct](CODE_OF_CONDUCT.md).

## Licence and credits

Tiny Foremen is designed and made by [syntherat](https://github.com/syntherat), its characters and the letters
of its name too. The code is [MIT](LICENSE). This art is by others and keeps its own licence:

| Art | By | Licence |
|---|---|---|
| [Nature Kit](https://kenney.nl/assets/nature-kit) | [Kenney](https://kenney.nl) | CC0 |
| [Car Kit](https://kenney.nl/assets/car-kit) | [Kenney](https://kenney.nl) | CC0 |
| [City Kit](https://kenney.nl/assets/city-kit-roads) (Roads, Suburban, Commercial, Industrial) | [Kenney](https://kenney.nl) | CC0 |

Inspired by [pixel-agents](https://github.com/pablodelucca/pixel-agents).

A personal project, not made or endorsed by Anthropic. Claude is a trademark of Anthropic.
