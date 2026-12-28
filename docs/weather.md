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
| Clouds, mist, rain, snowflakes, lightning | over the city; one weather passes into the next in 5 seconds. Fewer of them, and no lightning flashes, if the computer asks for less motion. Cloud shadows and mist are one picture that repeats, so from further away one four times as big takes over (`ACROSS`), and the sea never shows a pattern | `client/three/weather.ts` |
| Dimmer light, lamps on in a storm | as at night | `client/city/overhead.ts`, `night.ts` |
| Wet streets, puddles, brighter pools under lamps | soak in 15 seconds, dry in 90 | `client/three/puddles.ts`, `lights.ts` |
| Snow on roofs, streets, the ground, hills, trees, gardens and bridges | below | `client/three/{solids,grain,woods}.ts`, `client/city/snowPainter.ts` |
| Umbrellas, busy parks, careful drivers, wind and sun | "What it does", below | `shared/city/{day,strollers,renewables}.ts` |
| Snowploughs | below | `shared/city/ploughs.ts` |

## Snow that lies

It gathers in patches while it snows: a few first, then they grow and more come. Without a storm it
stops at 60 % (`USUAL` in `shared/city/sky.ts`), after 5 minutes or more: some grass, shores and roofs still show. Only a snowstorm makes all of it
white, after some 3 minutes; what is over 60 % goes slowly after it. Then it melts in about 7 minutes, or half an hour where it still freezes. A page just opened
starts with what the city's own weather of the last 3 hours has left.

| Where | How it is found |
|---|---|
| Roofs, gardens, yards, bridges, vehicles | the material lays patches on whatever faces up, by the shape itself (`snowy` in `client/three/solids.ts`). It is lit like the roof, so it has a sunny and a shady side, and the roof is wet at its edge |
| Streets and car parks | a thin white cover, once a sixth of the snow lies; on the streets the ploughs take it off |
| Playing fields | swept for the game: a thin cover in patches, the lines in sight, more on the grass round it (`PITCH` in `scripts/render/surfaces.ts`). A storm covers them as all else |
| The ground | the workers paint how deep snow gets at each point (`client/city/snowPainter.ts`), only when some lies; the land's material covers the deepest places first (`snowed` in `client/three/grain.ts`). Water, shores and railway tracks stay clear, fields nearly |
| Hills | the same; steep places keep some bare rock, and slopes away from the sun are blue |
| Wild trees | a second picture of every plant says where a little and where a lot of snow holds (`client/three/plantSheet.ts`). One tree after the other changes; flowers and grass disappear |
| Planted trees | as roofs |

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
- Each heads for a street with much snow that isn't far, slowly, with its amber lights on. A street it drives through counts as clear in about a second;
  while it goes on snowing, it whitens again.
- What you see is finer (`client/three/swept.ts`): behind the blade a strip as wide as it is clear, with a low bank of snow by the kerb, and the salt melts the rest of
  that street in the next 20 seconds or so. It is a picture of the plan, up to 12 points a cell, of which only the pieces that change are sent to the graphics card.
- With hardly any snow left, they go. They go down dead ends too, and turn there. In the four cities tried, a full cover was gone after 14 to 32 minutes, by size; in the most spread out one 6 % was left by then.
- They are traffic like any other: they wait, give way and pull over for the emergency services. They never park, and they don't count as
  everyday cars. Nothing is saved.

## Trying it

Add `?weather=` to the address: `clear`, `hot`, `cloudy`, `overcast`, `drizzle`, `rain`, `fog`, `storm`, `snow`, `snowstorm`.
