# Winter, Christmas and New Year

Every year, in every city and climate, by the clock of whoever looks. Nothing of it is saved, no street is closed and no agent is held up.

| When | What |
|---|---|
| 1 December to 10 January | the snow season: it snows all the time, and everything is white |
| 19 to 26 December | Christmas decorations all over the city, and Santa crosses the sky every 10 to 15 minutes |
| 25 December | fireworks and "Merry Christmas" in the sky, once for each city |
| 31 December, 23:30, to 10 January | New Year decorations in gold, silver and midnight blue |
| 31 December, the last ten seconds | a countdown, then golden fireworks and "Happy New Year" with the year |
| 1 to 10 January | the same show, without the countdown, the first time a city is opened |

The dates and Santa's times are in `shared/city/season.ts`.

## The snow season (`shared/city/sky.ts`)

- It snows lightly without a break. There is no rain: failing tests bring a snowstorm.
- Snow, ploughs and melting are those of any other snow ([weather.md](weather.md)): ploughs clear the streets while more falls, and after 10 January it all melts.
- A page just opened has its snow at once: as much as lies without a storm, so some green and the roofs' colours still show. Light snow does not call off a market.

## Coming and going

Nothing is switched on. Christmas comes in the half hour after midnight on 19 December, New Year in the half hour before its own midnight, so it is
complete as the year begins. It starts in the heart of the city with the city's tree, or the year on its square, and spreads outwards. Each thing has its own turn, and fades in
and grows within 5 seconds (`decorOf()`, `turnOf()` and `shownAt()` in `shared/city/season.ts`). They go in the same slow way after 26 December and 10 January.

The big things on the squares, the trees, the year in golden numbers and the balls of light, are real building sites instead (`shared/city/festiveWorks.ts`):

| | Takes | What you see |
|---|---|---|
| Going up | 24 minutes for the city's tree and the year, 12 for the others | a hoarding, digging, the footing, then part by part from the foot with a crane and scaffolding; the lights go on when it stands |
| Coming down | 12 and 7 minutes | the same backwards, the gifts first, then the pit is filled and the square is back |

- They are the sites of [building works](building-works.md) with their machines, builders and lorries (`client/three/{sites,festive}.ts`). They go by the clock, so a reload carries on. The square is closed meanwhile, the streets are not.
- What stands round such a thing comes once it is up and goes before it is taken down. The scaffolding of the year stands behind the numbers.

## Decorations

| What | Where | Code |
|---|---|---|
| Strings of coloured lights | along the edges of the roofs: about nine in ten tall buildings, three in four low ones, every stadium. Never on works, stations, car parks or solar fields | `client/three/fairy.ts`, colours in `client/city/fairyLights.ts` |
| Hanging lights | curtains or strings of all lengths down the walls of over half of the tall buildings, short icicles on some low ones, always at stadiums; warm white, icy white or coloured | the same |
| The city's tree | on the square nearest to the middle; smaller ones on the other squares. A city without a square has it on free land beside a street | `shared/city/ornaments.ts` |
| Arches of light | over straight streets, high enough for every vehicle, their posts at the kerb | the same |
| Lamp posts | a garland, a bow and a star on each | the same |
| Little firs, candy canes, gifts, snowmen | at doors, in gardens, on squares, and on free land along the streets | the same |

- Where a string can hang is found on the building's own model (`client/three/fairy.ts`): the outside edge of a roof, and the wall under it.
  On the football, baseball and gridiron grounds and the one with two grandstands the strings follow the outer edge of the roof (`edgesOf()` in `shared/city/stands.ts`). No lights hang inside, over the seats or the pitch.
- Each string is a thin wire that sags a little from hook to hook, with small clear bulbs on it; their glow is only seen in the dark. The wire shows from near.
- Coolers, huts and other small things on a roof have no lights.
- The bulbs of all buildings of a kind are drawn in one go. From further away there are fewer and bigger ones, still in all colours.
- The other things are 3D models (`scripts/render/christmasModels.ts`), fetched only at Christmas and New Year (`client/three/festive.ts`).
- The trees have a golden garland, balls, lights and snow on the tips of their boughs; round the big ones runs a rope on low posts. The closer the lights of a thing stand, the fainter each one's glow, so nothing burns out white.
- What a building has is its own.
- All of it turns with the city and is worked out again when the city grows.

## New Year's decorations

They stand in the same places (`client/three/festive.ts` with the models of `scripts/render/newYearModels.ts`).

| At Christmas | At New Year |
|---|---|
| the city's tree | the year in big golden numbers with lights, and starbursts over it, HAPPY NEW YEAR on its foot. The numbers shine at night. It always looks at you |
| trees on other squares | a ball of small mirrors and lights on a column |
| coloured lights on roofs and walls | gold, champagne and silver ones |
| firs with lights | balloons |
| arches, lamp posts | the same in gold and midnight blue, with starbursts and hanging stars |
| snowmen, gifts, canes, little firs | snowmen with party hats, party hats, stars on sticks, frosted little trees |

## Santa (`client/three/festive.ts`)

A sleigh with gifts and nine reindeer, the first with a red nose. He has a way of his own over the land, from one end of the city to the other and another one each time, so he stays where he is when you move, zoom or turn the city. It takes him 20 to 60 seconds, by the size of the city. He waves now and then and leaves gold dust. His shadow is on the ground far below him; from far away he is drawn bigger, or nobody would see him.
Everybody sees him at the same moment. Names step back while he passes.

## The two shows (`client/city/fireworks.ts`)

At midnight, or the first time a city is opened that day, there are 30 seconds of fireworks, and sparks of gold fly together into "Merry Christmas".

The rockets go up from the city's own ground: squares, parks, gardens and stadiums in view, or from other plots where there are none. They light the ground under them and move and zoom with the city
(`pads()` in `client/three/scene.ts`). Only a small one now and then starts at the edge of the screen itself.

The last ten seconds of the year are counted down in small numbers of sparks in the middle, with a ring that runs out. At midnight the whole sky lights up, fountains rise from the city's ground,
and "HAPPY NEW YEAR" in silver and the year in gold come down as a rain of sparks. The lettering is our own, drawn as fine lines in the manner of the 1920s (`shared/city/deco.ts`), and the numbers on the square have the same shapes. The fireworks are wide golden willows, palms and crowns. Who opens a city later, up to 10 January, sees it then.

The browser remembers each show for each city and year, so it comes once. The city goes on underneath, and buttons still work.

Who asks the computer for less motion gets the words without flying sparks, and no gold dust.

## Trying it

| Address | What it does |
|---|---|
| `?date=2026-12-24T23:59:50` | the page starts at that moment, by its own clock; nothing is remembered |
| `?date=2026-12-31T23:59:30` | the countdown and the New Year show |
| `?date=2026-12-31T23:35` | New Year's decorations on their way, the year being built |
| `?date=2026-12-27T00:08` | Christmas being taken down |
| `?santa` | he comes 20 seconds from now (from 19 to 26 December, or with `?date=`) |
