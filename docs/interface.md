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
| Plan drawer | every city as its own sheet; below them the projects not started yet, to start one | `ui/drawer.ts` |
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

An open sheet keeps Tab inside it and the city deaf to keys. Closing it gives the focus back.

## Alerts

![Alerts](images/interface/alerts.jpg)

| Alert | Comes when | Goes when |
|---|---|---|
| Needs your OK | an agent asks for permission | it goes on, or leaves |
| Tests or build failed | such a command fails | the next one passes, the agent leaves, or it's put away |
| Done, your turn | the lead agent finishes its turn | 40 seconds pass, work goes on, or it's put away |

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

## Smaller windows

| Width | Change |
|---|---|
| under 1500 | key hints in the tools go |
| under 1380 | the job sheet moves below the tools |
| under 1000 | tools are icons only |
| under 720 | the job sheet lies at the bottom, the small map becomes its buttons |

The font is Avenir Next Condensed, which only Macs have; elsewhere another narrow font takes its place.

Tests: `client/city/ui/ui.test.ts` (alerts, search), `client/city/card.test.ts`.
