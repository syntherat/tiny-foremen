# Air, land value and smoke

How clean the air of a new city is, what each spot is worth, and the smoke over its chimneys. All of it is worked out in
the page from what stands there. Nothing is saved, and neither bad air nor low value ever takes a building or a level away.

| File | Does |
|---|---|
| `shared/city/land.ts` | both scores for every cell, 0 to 100, with the reasons (`landOf`, about 15 ms for the biggest city) |
| `client/city/ui/land.ts` | the two views of the map |
| `shared/city/chimneys.ts` | which chimneys smoke, and when |
| `client/city/smoke.ts` | the puffs |
| `shared/city/land.test.ts` | the rules below, on test cities |
| `server/city/choices.ts` | where new homes, gardens and works go by it (`choices.test.ts`) |

## On the map

The map (M) has the buttons **Air** and **Land value**. Each colours the ground near buildings and streets in five steps and hides
the other layers; pressing it again goes back to the site plan. A click on a building or a spot opens its card: what helps there, and
what hurts. Yellow pins on the air view mark what smokes most.

| | Air | Land value |
|---|---|---|
| Starts at | 90 | 30 |
| Helps | gardens, playgrounds, fountains, pastures | water, parks, stations, schools and hospitals, shops and offices, sights |
| Hurts | smoke, traffic (most on main streets and avenues) | bad air, noise from works and tracks |
| Steps | Fresh, Good, Fair, Smoky, Bad | Highest, High, Middle, Low, Lowest |

- Each source is strongest beside it and fades to nothing some cells away (a cell is some 10 m): a power station after 15, a factory after 12, a garden after 5.
- A workshop counts for a usual day, whether it smokes just now or not, so the map does not flicker. Weather does not change it either.
- A power station that is a sun and wind park makes no smoke.

## Smoke

| Chimneys of | Smoke |
|---|---|
| Brick power station, textile works, mill yard, cannery | always |
| The power station with cooling towers | always, white steam |
| Workshops with a chimney (Kiln Works) | while an agent works there, and for 20 seconds after. Else now and then by itself, in about one of eight spells of 90 seconds, less than half as thick |

- It rises, widens and fades within 6 seconds, leans with the wind as rain does, and darkens with the night.
- Only what is in view is drawn, from zoom 0.28 on. It costs about 0.3 ms a frame beside a power station.
- It stays during a quarter turn (`smoke` in `client/city/turn.ts`). A building going up has none.
- The tops are measured in the models. A new design with a chimney needs a line in `STACKS`.

## Where new buildings go

`server/city/choices.ts`, asked by `support.ts`. **On from the start in a new project's city, unless it is off in all the others; a city from before has it once it is turned on** (`city.byLand`, see "Turning it on").
It says where the city's own new buildings go. What stands keeps its place, folders' buildings go where they always did, and levels are untouched.

| New | Goes |
|---|---|
| Villas, the best flats (Garden terraces) | where land is worth most: High and better, or the city's best fifth if it has little of that (never below Middle) |
| Houses, other flats | on other land. A house on a plot too small for a villa may stand on the best land |
| All homes | out of the smoke first: air that is Good or Fresh |
| Factories, food plants, warehouses | where their smoke reaches the fewest people |
| Gardens | where the most people have none within 6 cells (60 m), at least 40 people. A plot of 2 by 2 cells, or 1 by 1 |

- One garden for every 80 edits done since it was turned on (one in eight supporting buildings). It takes the place of another building, so work earns as much as before.
- A city with no room left for buildings still gets its gardens.
- The ground before a station (square, streets, car park) stays free of these buildings.
- The land is looked at again after every eight buildings.

### Turning it on

Stop the server first. Both ask first (`--yes` skips the question) and back up the city database (`server/city/byLand.ts`).

| Command | What it does |
|---|---|
| `tiny-foremen city land` | every city that builds for its people chooses by the land from then on. Nothing is built, moved or removed by it, and gardens come only from work done after it |
| `tiny-foremen city land undo` | places are chosen as before. What was built stays |

### What it changes

Tried on copies of four cities, with the old and the new choices:

| | Old | New |
|---|---:|---:|
| 1,000 edits more: people with a garden near | 2 to 22% | 15 to 78% |
| 1,000 edits more: new houses, mean land value | 34 to 38 | 39 to 43 |
| Every supporting building chosen anew: people with a garden near | 2 to 22% | 78 to 94% |
| The same: mean value under villas | 35 | 48 to 66 |
| The same: mean value under flats of all kinds | 36 to 45 | 50 to 59 |
| The same: residents | | 4 to 21% fewer, as gardens and villas take their place |

Known: too few works are built to show much for industry. A station's car park is worked out again when the streets round it change, so a lot
of new building can still shift one, with the old choices as with the new.
