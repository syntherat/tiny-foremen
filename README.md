# Tiny Foremen

[![CI](https://github.com/syntherat/tiny-foremen/actions/workflows/ci.yml/badge.svg)](https://github.com/syntherat/tiny-foremen/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/tiny-foremen.svg)](https://www.npmjs.com/package/tiny-foremen)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

Watch Claude Code agents work, live, as little workers in a town built from your codebase.

![A town on an island: each folder is a building, with workers reading and editing files](docs/images/town.jpg)

Every project gets its own island. Folders are buildings, files are desks inside them, and
each agent is a worker who walks to the file it's reading or editing. It runs on your own
computer, in a browser tab.

> [!NOTE]
> **This is a very early version.** We're still exploring ideas and designs, so expect things to change.
> Some of it doesn't fit together yet: the towns are going modern step by step, so modern houses and
> streets stand next to older-looking yards and landmarks, for example. We know, and we'll keep working on it.
>
> Spotted something that looks off or out of place?
> [Open an issue](https://github.com/syntherat/tiny-foremen/issues/new/choose) to tell us, or fix it
> with a [pull request](CONTRIBUTING.md). Both are very welcome.

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer. In your project's folder, run:

```bash
npx tiny-foremen
```

Or install it once, and use the `tiny-foremen` command in any project:

```bash
npm install -g tiny-foremen
```

It opens http://127.0.0.1:4000. If Claude Code's hooks are missing from
`~/.claude/settings.json`, it lists them and asks before adding them (a backup is kept). Then start
a new Claude Code session in that project, and the lead walks in.

No Claude Code at hand? [Run it from the source](CONTRIBUTING.md#setting-up) and send in a pretend
team with `npm run demo`.

More in [docs/installation.md](docs/installation.md): every command, settings, updating,
uninstalling and troubleshooting.

## What you'll see

| In Claude Code | In the town |
|---|---|
| a session starts | the lead walks in: one of twelve characters, each with a name and their own way of doing everything |
| a subagent starts | a helper joins it, another of the twelve; the label says its type |
| read or edit a file | walk to its building's door, and read 📖 or build 🔨 |
| run tests | the testing ground, which flashes green or red 🧪 |
| run a build | the pasture, tending the animals 🐑 |
| search the web or install packages | a ship comes in to the harbour ⚓ (a new modern town has no harbour at first: a truck drives out over the bridge and back while the worker waits at the depot 🚚, until the agents have done enough work to build the harbour) |
| write a to-do list | crops on the farmland, ripe when done 🌱 |
| any other command | typed where the worker stands ⌨️ |
| ask for your permission | a hand goes up and a bell chimes ✋ |
| the turn ends | the lead rests 💤 |
| new files and folders | buildings that go up stage by stage, on plots along planned streets |
| a project you've worked on for long | opens as a grown town: its size, git history and the days you worked on it are measured by themselves |
| lots of edits in a folder | its building goes up a level ★, and the crew builds the upgrade: a house becomes a shop or an office block, a farm gets silos and solar panels |

![The lead in its crown by the server building, with lines to its two helpers](docs/images/workers.jpg)

There's more to find:

- **A map of all your projects**, each an island on one sea. Click one to travel there.
- **Replays**: play back a saved session, with pause, step, speed and a timeline.
- **Day, night and weather**: the light follows your clock, and failing tests bring rain. The new cities have weather of their own too, by climate and season: clouds, fog, showers, and snow that turns roofs, trees and land white while snowploughs clear the streets. Umbrellas go up in the rain, cars slow down in a storm, and parks fill in the heat.
- **Towns that last**: what's built never moves, also after a restart.
- **A modern world, coming in steps**: every town is laid out on a planned modern world, big from the start, with districts, streets and plots. Houses, shops, offices, towers, factories and farms suit each district (farmland, village, suburb, city, industry) and grow with the work done in them; streets start as gravel and are paved as their district grows, then get stop signs, zebra crossings, street lights that cast warm pools of light at night, and traffic lights. At level 4, main roads get two lanes each way where there is room to merge. Busy crossings can earn a roundabout or a flyover. These upgrades stay in place as the town grows. The workers are characters of their own, with faces and moves for each task; the yards are a sports pitch and modern farms, and towns earn water towers, playgrounds, wind turbines, stadiums and TV towers. Towns saved by an older version are laid out afresh once. The agents build the harbour once they've done enough work, and it grows from a jetty, with modern ships. When the home island runs short of land, the agents build a bridge to the next island, and it grows grander with the town's work: two lanes, then four, then a landmark span. Cars and trucks drive the streets by your clock, with rush hours, quiet nights and weekends: they stop at signs and lights, and park. Workers with a long way to go drive there, and everybody pulls over for them. `tiny-foremen backup` copies your saved towns somewhere safe at any time.

## Controls

| Key or mouse | Does |
|---|---|
| drag, scroll | move, zoom |
| `F` | fit the town on screen |
| `W` | follow the worker |
| `N` | light: auto, day, night |
| `M` | the map of all projects |
| `L` | the last town you were in |
| hover | file and folder names |

In a project with a new city (`tiny-foremen city`, see [installation](docs/installation.md)) townspeople walk the streets by
the time of day: busy mornings, quiet nights ([more](docs/townspeople.md)). Trains run round the railway and stop at every
station, from steam engines in a young city to modern ones. Where they cross a street the lights flash, the barriers
come down and everybody waits ([more](docs/trains.md)). Now and then a car breaks down, somebody
feels ill or a litter bin burns, and the police, an ambulance or a fire engine comes to help ([more](docs/emergency.md#small-emergencies)). Buses go from homes by Central to work and back, and yellow
ones take the children to school ([more](docs/buses.md)). Trucks bring goods from farms and
workshops to warehouses and on to the shops: click one to see what it carries ([more](docs/goods.md)). Townspeople wait at the stops and on the platforms, get on, and
get off somewhere else ([more](docs/riders.md)). At the top right are its savings, which grow with every edit: click them
for the day's income and costs ([more](docs/money.md)). The keys are:

| Key | Does | Key | Does |
|---|---|---|---|
| `Q`, `E` | turn the city | `M`, `/` | its map (with views of its services, air and land value), find a folder |
| `F`, `V` | whole city, see the streets | `C` | all your cities |
| `N`, `W` | light, follow an agent | `G` | go to who needs you |
| `T` | the old town, where replays play | `B` | the city's savings |
| `Esc` | close | | |

## Privacy

The server listens on `127.0.0.1` only and sends nothing about your code to another machine. It
reads hook events, your projects' file names, and Claude Code's saved sessions (for replays and
the map). More in [SECURITY.md](SECURITY.md).

## How it works

Claude Code's hooks post each event to a small local Node server. The server works out which town
it belongs to and pushes it to the page, which draws it with [Phaser](https://phaser.io). Working on
the code needs no build step: Node runs the TypeScript directly.

| Read | For |
|---|---|
| [Approved parking designs](docs/art.md#parking-comparison-sheets) | compare small lots, integrated bays, multi-storey garages and large retail sites |
| [Workplace access and parking](docs/access-review.md) | compare compact sites, suites, ferry routes and parking linked to destinations in generated worlds |
| [Compact buildings](docs/capacity.md#compact-buildings) | compare nine approved offices, workshops and mixed-use buildings from two angles |
| [Plot capacity study](docs/capacity.md) | compare road access, zoning and separate addresses on three generated worlds |
| [Migration comparison](docs/migration-review.md) | compare three synthetic towns with expanded plans, folder levels and outstanding differences |
| [Cedar Bay test city](docs/test-city.md) | inspect a fictional project, compare original and upgraded buildings and explore its generated map |
| [Harbour City preview](docs/showcase.md) | screenshots and controls for the separate demonstration city |
| [Building catalogue](docs/buildings.md) | preview 138 approved designs across 40 kinds and the [modern city plan](docs/city-plan.md) |
| [docs/architecture.md](docs/architecture.md) | the data flow and every file's job |
| [docs/README.md](docs/README.md) | all the docs: the town, the land, workers, the map, replays, art |

## Contributing

Ideas, bug reports and pull requests are welcome. Fork the repository, make a branch, and open a
pull request; [CONTRIBUTING.md](CONTRIBUTING.md) has the steps. Please also read the
[code of conduct](CODE_OF_CONDUCT.md).

## Licence and credits

The code is [MIT](LICENSE). The art keeps its own licences:

| Art | By | Licence |
|---|---|---|
| [Isometric Miniature Dungeon](https://kenney.nl/assets/isometric-miniature-dungeon), [Library](https://kenney.nl/assets/isometric-miniature-library), [Farm](https://kenney.nl/assets/isometric-miniature-farm) | [Kenney](https://kenney.nl) | CC0 |
| [Nature Kit](https://kenney.nl/assets/nature-kit) | [Kenney](https://kenney.nl) | CC0 |
| [Car Kit](https://kenney.nl/assets/car-kit) (rendered to isometric pictures) | [Kenney](https://kenney.nl) | CC0 |
| [City Kit](https://kenney.nl/assets/city-kit-roads) (Roads, Suburban, Commercial, Industrial; rendered to isometric pictures) | [Kenney](https://kenney.nl) | CC0 |
| [Watercraft Kit](https://kenney.nl/assets/watercraft-kit) (a modern harbour's ships; rendered to isometric pictures) | [Kenney](https://kenney.nl) | CC0 |
| [Mini Characters](https://kenney.nl/assets/mini-characters) (the workers and building crews of the old towns; rendered to sheets of frames) | [Kenney](https://kenney.nl) | CC0 |
| [Free isometric plants-pack](https://opengameart.org/content/free-isometric-plants-pack) | rubberduck | CC0 |
| [Isometric Trees](https://opengameart.org/content/isometric-trees) | Jaqueline Martin - www.jaqmarti.de (Chibizilla) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

Inspired by [pixel-agents](https://github.com/pablodelucca/pixel-agents).

A personal project, not made or endorsed by Anthropic. Claude is a trademark of Anthropic.
