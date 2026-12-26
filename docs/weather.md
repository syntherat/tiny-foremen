# Weather

The sky of the cities. `shared/weather.ts` turns the last test runs and builds into a weather.

## What makes the weather (`shared/city/sky.ts`)

| From | What it brings |
|---|---|
| the city itself | clear, cloudy, overcast, windy, hot, fog, light rain, light snow: worked out from its climate, its seed, the date and the hour |
| tests and builds | the last six results take over the **whole** sky: overcast, then rain, then a storm |

- By itself it never rains hard and never storms, so a full storm always means failing tests or builds.
- Where it freezes (under 1 degree) rain is snow and a storm a snowstorm.
- From 1 December to 10 January it snows all the time, in every climate, and failing tests bring a snowstorm, never rain ([christmas.md](christmas.md)).
- Results are forgotten an hour after the last one. When they pass again, the city's own weather comes back.
- The same for everybody who looks. Nothing is saved, no city is changed, no agent is slowed, nothing costs anything.
- The name plate says it: "City, 120 buildings, rain", or the reason: "Storm: tests keep failing".

## What you see

| Part | How | Where |
|---|---|---|
| Clouds, mist, rain, snowflakes, lightning | over the city; one weather passes into the next in 5 seconds. Fewer of them, and no lightning flashes, if the computer asks for less motion. Cloud shadows and mist are one picture that repeats, so from further away one four times as big takes over (`ACROSS`), and the sea never shows a pattern | `client/city/sky.ts` |
| Dimmer light, lamps on in a storm | every picture's own tint, as at night | `client/city/overhead.ts`, `night.ts` |
| Wet streets, puddles, brighter pools under lamps | soak in 15 seconds, dry in 90 | `client/city/side.ts`, `night.ts` |
| Snow on roofs, streets, the ground, hills, trees, gardens and bridges | below | `client/city/{snow,snowPainter,snowStrips,treeSnow,side}.ts` |
| Umbrellas, busy parks, careful drivers, wind and sun | "What it does", below | `shared/city/{day,strollers,renewables}.ts` |
| Snowploughs | below | `shared/city/ploughs.ts` |

The sky lies on the side of the city in view, and moves along when the view turns or the city grows (`onto()` in `client/city/sky.ts`).

## Snow that lies

It gathers in patches while it snows: a few first, then they grow and more come. In a snowstorm all of it lies after some
3 minutes, in light snow after 7 or more. Then it melts in about 7 minutes, or half an hour where it still freezes. A page just opened
starts with what the city's own weather of the last 3 hours has left.

| Where | How it is found |
|---|---|
| Roofs | `node scripts/render-roofs.ts [name ...]` draws the 3D models with everything that faces up in white, and keeps those shapes in `client/public/art/city/roofs.json` (2.5 MB, fetched only once it snows; `shared/city/roofs.ts`). The building pictures stay as they are |
| Street sides | the kerb and the strip beside it have colours of their own in every street picture, a gravel lane its rim (`shared/city/verges.ts`). There is less where wheels pass |
| Lanes | a thin white cover, once a quarter of the snow lies; the ploughs take it off |
| The ground | the workers paint it over each square of ground, in two layers, only when snow lies (`client/city/snowPainter.ts`). Water, shores and railway tracks stay clear. Grass and flowers disappear under it, fields nearly |
| Hills | the same on the hills' own pictures, less where a slope is dark. It reaches a pixel past the hard edges of each strip of hill, or the bare hill shows as thin lines where strips meet |
| Trees | their pictures again with snow on top of the crown and on the branches that stick out, a little and a lot (`client/city/treeSnow.ts`). One tree after the other changes. From far away the workers paint it |
| Gardens, playgrounds, fountains, planters, yards | shapes from `render-roofs.ts` too: everything flat, and the top of a tree's crown |
| Bridges and ramps | strips along both sides of the deck, and a thin cover on its lanes (`client/city/snowStrips.ts`). A street on a slope is like any other |

The snow for roofs and streets is painted once for each kind of picture, onto a few large sheets (`client/city/sheets.ts`). While it comes or goes it is two layers that appear one after the other; once all of it lies, both are drawn as one picture, which saves a third of them.

During a quarter turn the 3D models get it from the graphics card: patches on whatever faces up, a thin cover on streets (`white` in `client/city/turn.ts`).

The other three sides get theirs in the background, so the land is white right after a quarter turn, and during it.

Run `render-roofs.ts` after `render-city-art.ts` and `render-models.ts`, before `city-app-art.ts`. Not covered: buildings still going up, and vehicles.

## What it does (`Air` in `shared/city/day.ts`)

| Weather | Effect |
|---|---|
| Rain | about a third fewer people on foot; hardly any children, old people or runners. Most of the others have an umbrella, not under a shelter or on a platform. Cars drive a little slower |
| Storm | one in five still walks. A fifth of the cars stay at home, the others drive at about two thirds of their speed |
| Snow | fewer people; cars slow down on a white street, and drive on as soon as a plough has cleared it |
| Heat (from 22 degrees, most at 30) | up to three and a half times as many people in the parks |
| Cold | fewer in the parks |
| Wind and sun | how much the turbines and the solar panels give, on the map's power tab ([utilities.md](utilities.md)). Never a power cut |

It never holds up an agent: they walk as ever, and any car within 30 tiles of an agent's car drives as on a dry road. On copies of four cities their drives
took as long in a storm and in deep snow as on a clear day; a blocked one is given up after 2 to 3 seconds, and the agent runs, in any weather.

## Snowploughs (`shared/city/ploughs.ts`)

- They come out when a third of the snow lies on the lanes: one for every 110 street cells, 1 to 8. Out of a depot if there is one on that
  land, or else where nobody looks. They keep apart.
- Each heads for a street with much snow that isn't far, slowly, with its amber lights on. A street it drives through is clear in about a second;
  while it goes on snowing, it whitens again.
- With hardly any snow left, they go. They go down dead ends too, and turn there. In the four cities tried, a full cover was gone after 14 to 32 minutes, by size; in the most spread out one 6 % was left by then.
- They are traffic like any other: they wait, give way and pull over for the emergency services. They never park, and they don't count as
  everyday cars. Nothing is saved.

## Trying it

Add `?weather=` to the address: `clear`, `hot`, `cloudy`, `overcast`, `drizzle`, `rain`, `fog`, `storm`, `snow`, `snowstorm`.
