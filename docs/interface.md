# The cities' interface

A site office with a bit of toy town: names on stakes, job sheets, hazard stripes and blueprints, with
round corners, buttons that press down and coloured storeys. The app shows it over every project that has
a new city; so do the review pages of [city-view.md](city-view.md).

![A building's job sheet](images/interface/city.jpg)

| Part | What it does | Where |
|---|---|---|
| Name plate | the city, its size, level and weather (with the reason when tests or builds bring it, `docs/weather.md`); opens the plan drawer | `client/city/ui/desk.ts` |
| Ticket | what is on today, or comes next; click to go there ([events.md](events.md#on-the-name-plate-and-the-map)) | `client/city/ui/today.ts` |
| Tools | turn, whole city, streets, light, follow; words go on narrow windows, icons stay | `desk.ts` |
| Names | yellow for folders (`+2`: more share it), black for the town hall, blue for stations with their lines' colours, striped while being built | `client/city/labels.ts` |
| Agents | a round counter with their letter and colour, name, what they do; yellow: needs your OK, red: failed | `client/city/agents.ts` |
| Job sheet | a picked building: a storey for each level, edits to the next one, who is there now | `client/city/card.ts` |
| Alerts | see below | `ui/alertBook.ts` (what), `desk.ts` (how) |
| Small map | what's on screen, everybody, flags for today's events, click or drag to go there | `desk.ts` |
| Map | the whole city as a blueprint, search, line key, layers, services | `ui/mapSheet.ts`, `ui/map.ts`, `ui/search.ts`, `ui/services.ts` |
| Pencil beside the name | gives the city a name of its own (40 letters at most), or its project's again ([below](#a-citys-own-name)) | `ui/naming.ts` |
| Plan drawer | every city as its own sheet; below them the projects not started yet, to start one | `ui/drawer.ts` |
| Chats | what was said to Claude Code in this project, left of the city ([chats.md](chats.md)) | `client/city/ui/chats.ts` |
| Water tower, storage tank | what is left of the Claude plan ([terminal.md](terminal.md)) | `client/city/ui/tanks.ts` |
| Terminal, New agent, cards | the real Claude Code beside the city ([terminal.md](terminal.md)) | `client/city/ui/work.ts` |
| Bell | off, chime, or chime and a notification when somebody needs your OK | `client/bell.ts` |

`Desk` sits on top of `CityScene` and only asks it to do things, so the app can use the same parts later.
Styles are all in `client/city/city.css`. Names and commands go in as text, never as HTML.

## Keys

| Key | Does | Key | Does |
|---|---|---|---|
| Q, E | turn | M | map |
| F | whole city | / | find |
| V | see streets | C | cities |
| N | real time, day, night | G | go to who needs you |
| Click a truck | follow it, with its card (Esc lets go) | B | the city's savings ([money](money.md)) |
| W | follow the next agent | + and - | zoom |
| Esc | close | T | go to what is on today |
| A | the terminal | H | the chats |
| L | what is left of the Claude plan | F6 | next part: chats, city, terminal |

An open sheet keeps Tab inside it and the city deaf to keys. Closing it gives the focus back.

## Alerts

![Alerts](images/interface/alerts.jpg)

| Alert | Comes when | Goes when |
|---|---|---|
| Needs your OK | an agent asks for permission | it goes on, or leaves |
| Tests or build failed | such a command fails | the next one passes, the agent leaves, or it's put away |
| Done, your turn | the lead agent finishes its turn | 40 seconds pass, work goes on, or it's put away |
| "12 commits by Alex" (red) | a teammate's work was pulled ([pulled-work.md](pulled-work.md)) | you put it away, or after a day |
| "Is ... you?" (red) | pulled commits come from an address that may be yours | you answer |

The most pressing is on top, three at most (one on a phone), then "2 more".

## The map

![The map](images/interface/map.jpg)

It lies the way the city is turned, so left on the map is left on screen. It shows what is built, and
only lines that are open. Hover for a name, click to go there. Railway, Folders, Agents and Events can be
switched off; Districts colours the land by its use. Names never overlap each other; the ones that find
no room are left out.

**Services** (its power tab also says what wind and sun give just now) shows power, water, recycling, fire, police and health by district instead
([utilities.md](utilities.md#on-the-map)). **Air** and **Land value** colour the ground by how clean the air is and what a spot is worth; a click says why
([land.md](land.md)).

Lines have their name, colour and number of stops from the saved plan (`routes` in `shared/city/view.ts`).

![The plan drawer](images/interface/drawer.jpg)

## A city's own name

A city is called like its project until you name it with the pencil. Enter or Save keeps the name, Esc leaves it as it was.

- The project's name stays under it with a folder in front: on a strip along the bottom of the name plate, in the plan drawer and on
  the site plan (`ofProject()` in `ui/parts.ts`). The strip never makes the plate wider: a long name ends in "...", hover over it for
  all of it. The pencil shows it whole too.
- The airport, the city's festival and its team on the scoreboard go by the city's name. The building of the top folder keeps the
  project's, as every building has its folder's.
- Nothing changes in the project itself: not its folder, not its files.
- It is saved in `projects.json` (`names`, `server/registry.ts`), so it is there after a restart, and also when a project was put away
  and started again. `POST /api/projects/name` with `{folder, name}` sets it, an empty name takes it back; every open page shows it at once.

## Smaller windows

Counted is the width the city has: less while the terminal or the chats are open beside it. Where there is no room
for both, an open card takes the place of the alerts until it is shut.

The panels never move the city: its picture is always as wide as the window and goes on under them. A panel slides in from its side, and
the buttons and cards glide to where there is room (`client/city/ui/sides.ts`, a quarter of a second; at once if the system asks for less
motion). Only what is looked for (a building, an agent, the whole city) is put in the middle of the part still open, and the city turns
round that point (`covered` and `aim()` in `client/city/scene.ts`).
Cards hang under the bar at the top, however many lines it takes (`--bar`, measured in `ui/desk.ts`). The savings card hangs where its
button is, and under the bar where it would lie over the tools.

| Width | Change |
|---|---|
| under 1500 | key hints in the tools go |
| under 1380 | the job sheet moves below the tools |
| under 1000 | tools are icons only |
| under 720, or under 480 high | the phone's layout: buttons along the bottom, one thing at a time ([phone.md](phone.md)) |

The font is Avenir Next Condensed, which only Macs have; elsewhere another narrow font takes its place.

Tests: `client/city/ui/ui.test.ts` (alerts, search), `client/city/card.test.ts`.
