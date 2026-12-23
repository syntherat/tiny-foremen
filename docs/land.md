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
