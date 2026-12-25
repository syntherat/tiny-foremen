# Townspeople

The people on the pavements of the new cities. They have no names, only live in the page, and go by the clock whether
or not an agent works. Nothing is saved, and they never change the city. How they look: [characters.md](characters.md).

To try something else, add to the page's address: `?people=0` for nobody, `?people=2` for twice as many,
`?hour=8.5&weekend=0` for another time.

| File | Does |
|---|---|
| `shared/city/folk.ts` | who there is, what each does all day, and what is on the picture sheets |
| `shared/city/strollers.ts` | who walks where: out of a door, along the pavement, in at another |
| `shared/city/riders.ts` | those who go by bus or train: [riders.md](riders.md) |
| `shared/city/day.ts` | how many are out each hour (`afootAt`), who is about (`aboutNow`), where people want to be (`pull`) |
| `client/city/townspeople.ts` | shows those near the camera, and plays the building crew |
| `client/city/umbrellas.ts` | the umbrellas: drawn in code, seven colours |
| `shared/city/strollers.test.ts` | the rules below, on test cities |

## The day

| When | What you see (weekdays) |
|---|---|
| 7 to 10 | the most people, many office workers, children to school |
| 12 to 14 | busy again, to shops and cafes |
| 14:30 to 18 | children on their way home |
| 17 to 19 | the rush home |
| evening | strolling, fewer each hour |
| night | nearly nobody |

Weekends start late and are busiest in the afternoon.

## In the parks, and in bad weather

- People come to gardens, playgrounds, fountains and botanic gardens, stand about for 20 to 75 seconds, each in a place of their own along the edge, and walk on (`visit()`).
  About one party to a garden on a mild day, three or four in the heat, none at night or in the rain. They come on top of those on the pavements, at most 150 parties.
- When it starts to rain they leave within seconds, and umbrellas go up one after the other. How weather changes who is out: [weather.md](weather.md#what-it-does-air-in-sharedcitydayts).

## The rules

- People start where people were two hours ago and go where they want to be now, 5 to 26 street cells away, on the same
  island. Never by ferry. Up to five groups at a time stroll over each road bridge to the next island, and wait at the
  barriers while it is open for a ship ([sea.md](sea.md)). By bus or train they get further, to other islands too ([riders.md](riders.md)).
- How many: by the street's level, `PER` in `strollers.ts`, at most 600 in a city.
- One in five walks with somebody. A child always comes with a grown-up, but for those the school bus takes. Old people walk slower, runners faster.
- Some stop on the way for 4 to 13 seconds, to look around or to talk.
- They walk on the pavement. At a road they wait until no car is coming (`Traffic.comes()`), 9 seconds at most; then they
  go, and cars brake for them. They don't look at the traffic lights.
- Nobody goes into a building that is still being built.
- Zoomed out below 0.3 they are not drawn.

## Checked

In the page, on copies of real cities, 5 minutes of the morning rush at once: cars drive 2 to 6 percent slower than
without people, and none stands still for longer than before. In the biggest city, with 430 people, they take about
0.2 ms of each frame.

Known: somebody who has waited the full 9 seconds steps out, and now and then a car that can't stop in time drives
through them (under 2 seconds in all in those 5 minutes in the biggest city).
