# Events

What is on in a city, and when: `shared/city/events.ts`. On the page: **matches and concerts at a stadium**, see
[Match day](#match-day) and [Concerts](#concerts), **concerts, festivals and markets on the [festival ground](#the-festival-ground)**, and
**[films](#films) at a cinema**.

Like the weather, events are worked out from the city's seed, the date and the hour, and from what the city has built. They are the
same for everybody who looks. Nothing is saved, no city changes, nothing closes and no agent is held up.

## What there is

| Event | Where | When | How many come, at most |
|---|---|---|---|
| Match | stadium, else arena | August to May, every other weekend: Saturday or Sunday at 15:00 or 19:30 | 30% of the residents, or its seats |
| Evening match | the same | some Wednesdays between, 19:45 | the same |
| Baseball game | a ballpark, in place of football | April to October, every other weekend and some Wednesdays, at the same hours; not on the day of a concert | the same |
| American football game | the Gridiron, in place of football | September to February, the same days and hours | the same |
| Open-air concert | the same | two Saturdays in June and in July, 20:00; never at the Football ground | 25%, or its seats |
| Concert on the green | the festival ground | the first, third and fifth Saturday from May to September, 19:30 to 23:00, not on a festival | 25%, 30,000 |
| Film | cinema or theatre | every evening at 20:00, at weekends at 14:30 too | 3%, or its seats |
| Saturday market | the festival ground, else a fountain or monument | Saturday 9:00 to 14:00, not on the day of a concert there | 6%, 900 |
| Street food evening | the same, or another fountain | some Fridays, most of them from April to September, none in December, 18:00 to 22:30 | 5%, 700 |
| Festivals | the festival ground, else the town hall, a monument or fountain | a Saturday from 11:00 to 22:00 and its Sunday to 18:00: flowers in April (at the botanic garden), midsummer in June, harvest in October, and the city's own in July or August | 15%, 4,000 |
| Winter market | as festivals | December, Friday to Sunday 15:00 to 22:00; every day from the 17th to the 23rd | 6%, 1,200 |
| New Year's Eve | as festivals | 22:00 to 0:45 | 25%, 6,000 |

- A city without a place for an event doesn't have it. A small one has fewer people at it.
- It is always the first of its kind (the oldest stadium, the oldest fountain), so building another doesn't move an event.
  A stadium without seats for a crowd (its design is not in `stands.ts`, such as one that stands for a file) has no matches or concerts.
- No match on a festival weekend, and no match, market or street food on 24 and 25 December.
- Markets, street food, festivals and concerts on the green are called off in steady rain or hard frost (below -8 degrees; -15 in a northern forest, where people are
  used to it). It goes by the city's own weather, never by failed tests. Matches and concerts in a stadium go on.

## Who is there (`crowdAt()`)

| Kind | How people come and go |
|---|---|
| match, concert, film, New Year's Eve | all come before it starts, and leave together after |
| markets, street food, festivals | they come and go all the time, and stay 45 minutes to 2 hours |

`eventsOn(view, biome, day)` gives a day's events, called off ones too; `eventsNow()` those with people on their way, there or going home.
Tests: `shared/city/events.test.ts`.

## On the name plate and the map

`todayIn()` in `shared/city/today.ts` lists what is on now and what still comes today: what is on first, films last. Called off events are not in it.

| Where | What it shows |
|---|---|
| The ticket under the name plate | the first of them: pink with "until 23:00" while it is on, white with "at 19:30" or "in 40 min" before. A click, or T, goes there; hover for the rest of the day |
| The small map | a pink flag where something is on, a smaller one where it comes later today. No films |
| The map | a pin for each, with its name and time; a click goes there. The Events button hides them |

On a day with nothing there is no ticket. Tests: `shared/city/today.test.ts`.

## Match day

From 90 minutes before a match (120 before a concert) until the last have left:

| What | How | Where |
|---|---|---|
| **The streets** | fans walk from their homes to the gates, round the forecourt and in at the doors; some wait and talk. Cars look for a space near it, more of them drive, stops fill up after. At most 160 on foot at once: a sample | `shared/city/crowds.ts`, `strollers.ts`, `traffic.ts`, `parkers.ts` |
| **Its car park** | with nothing on only about 7 in 100 spaces are taken (the staff); it fills as people come, to about 92 in 100, and empties as they go. Cars drive in and out where you look; where nobody looks up to 5 a second just come or go | `venueFull` in `crowds.ts`, `settle` in `parkers.ts` |
| **The stands** | every seat that can be seen has somebody in it or not, by how many are there. Most sit; some clap, sing and dance, the visitors most of all. They stand up when it is close, jump at a goal of their side (the others stay sitting), and now and then a wave goes round. At a concert nearly all dance | `shared/city/audience.ts` |
| **The match** | two teams of eleven, a referee and a ball, two halves with a break. A chance every 75 seconds, about four goals a match | the same |
| **The baseball game** (Ballpark) | nine innings by the rules, see [Baseball](#baseball) | `shared/city/baseball.ts` |
| **The American football game** (Gridiron) | two halves, play by play, see [American football](#american-football) | `shared/city/gridiron.ts` |
| **The big screen** (Local grandstands, Ballpark, Football ground) | teams, score and minute; for baseball the inning, the bases and balls, strikes and outs; `GOAL!` when there is one; at a concert who plays, with bars that move | `client/city/screen.ts` |
| **The lights** | after dark every lamp points at the pitch: bright from the front, from behind only its glow over the grass. The whole pitch is lit, the seats have some of it, and the audience is seen well (`FLOOD`, `HAZE`, `SEEN`; the Gridiron's field a bit brighter, `flood` in `LAMPS`) | `LAMPS` in `crowds.ts`, `client/three/shows.ts` |

### Films

While a film is on at the city's cinema, theatre or opera house, it is easy to tell from outside, by day too:

| What | When |
|---|---|
| A gold board that says NOW SHOWING, with lamps that run round it, and a red carpet between ropes | from half an hour before the film till its end |
| Two searchlights that sweep over the roof, and warm light on the pavement | the same, after dark |

Where they stand before each of the three designs, and which lamps are on: `FRONTS`, `BULBS` and `bulbOn` in `shared/city/films.ts` (test beside it). The model:
`filmFront` in `scripts/render/eventModels.ts`. What draws it: `client/three/films.ts`. The name over the door shines every night.
To see it: `?event=film&after=-60`, or `?date=2027-06-12T15:00` for an afternoon film.

### Baseball

`gameOf(seed)` plays the whole game once and keeps it: every pitch of nine innings, with balls, strikes, fouls, hits, runners and outs. Everything else reads from
that: where the players and the ball are (`ballplayersAt`, `baseballAt`), the board (`countAt`), and when the crowd jumps up (`momentAt`).

- About 250 pitches and 7 runs a game, never a draw; the home team leaves out its last turn when it is ahead. The pitches are spread so that it is over after 115 minutes.
- Nine in the field, a batter, runners and two umpires. Between turns one team walks off to its dugout and the other comes on.
- The visitors bat first. An out is a joy for the side in the field, runs for the side that bats.
- The players have their own sheet, `ballplayers` (caps, gloves, bats; `BALLPLAYERS` and `BALL_MOVES` in `scripts/render/townsfolk.ts`).
- Tests: `shared/city/baseball.test.ts`.

### American football

`gridironOf(seed)` plays the whole game once and keeps it: kickoffs, runs, passes, punts, field goals and touchdowns, with downs, yards and points by the rules.
Where the players and the ball are (`griddersAt`, `gridBallAt`) and when the crowd jumps up (`thrillAt`) are read from that.

- About 88 plays in each half and 44 points a game, never a draw. A play has 35 seconds: they get up, huddle, line up, and play.
- Eleven a side, eight more on each bench, three judges. The home team always plays to the same side.
- The players have their own sheet, `gridders` (`GRIDDERS` and `GRID_MOVES` in `scripts/render/townsfolk.ts`): helmets, pads, the blockers' stance, a throw, a tackle.
- What is played where: `SPORTS` in `shared/city/stands.ts`. Tests: `shared/city/gridiron.test.ts`.

### The stadiums

`shared/city/stands.ts` is the plan of each: pitch, rows, seats, stairs. The models (`scripts/render/stadiumModels.ts`) are built from it and
the audience sits by it, so they always fit. A full football pitch is the same size in all of them.

| Design | Cells | Seats drawn |
|---|---|---|
| Grand bowl (`grounds0`) | 10 × 9 | 5,192 |
| Football ground (`football0`), for football only | 10 × 9 | 5,220 |
| Ballpark (`ballpark0`), for baseball | 10 × 9 | 4,818 |
| Gridiron (`scaleStadium`, Open pitch before), for American football | 8 × 6 | 3,048 |
| Oval bowl (`oval`), where the big one does not fit | 9 × 7 | 2,360 |
| Local grandstands (`stands`) | 7 × 5 | 1,440 |

All have gates (`gate()` in `stadiumModels.ts`): a porch that says STADIUM (its letters, the lamps under its roof and the hall behind its doors shine every night, also with nothing on), open doors and ticket gates. The round ones have them at the four corners of
the plot, where there is land; The Gridiron and the Football ground have one in the middle of each side; the Ballpark behind home plate, in both long walls and in the outfield; Local grandstands one in each stand and one at an open end, with ticket
gates under the screen at the other. After a change to a stadium's model run `render-doorways.ts`.

A new city with room for a 10 × 9 stadium gets the Grand bowl, the Ballpark or the Football ground, by its seed. The Ballpark is never built where its open side would look away from the first view
(`placement.ts`). Cities that are there keep what they have.

`tiny-foremen city stadium` makes the oval bowls of the cities that are there into grand bowls (`server/city/stadiums.ts`): the same door, only over
empty land, and nothing else moves. `undo` puts them back as they were. Stop the server first; it asks, and copies the database.

### The ground: the stadium inside its own car park

One piece of land (`shared/city/stadiumGround.ts`): the stadium stands in it, car parks on three sides, a street all round and none through it.
The bigger the stadium, the bigger the ground, and a small island gets a smaller one:

| Stadium | Ground, in road cells | Spaces |
|---|---|---|
| 10 x 9 | 20 x 12 | 260 |
| 9 x 7 | 19 x 10 | 214 |
| 8 x 6 | 16 x 9 | 156 |
| 7 x 5 | 13 x 8 | 104 |

- The city plan keeps this land from the start (`cityPlan.ts`): within 70 cells of downtown and never nearer than 8 cells to the sea. Streets, sites and
  the railway go round it, so no new city gets one with a corner cut off (`stadiumGround.test.ts`, ten worlds).
- The city builds it when enough people go out (`server/city/support.ts`), with its car parks and the street round it in one go.
- It is on the main island, with Central: there in a smaller size rather than on another island in the biggest. No track runs on the street round it or over its
  corners (`ring` in `planGrid.ts`, `round` in `server/city/railway/land.ts`), and no station stands on it, so it stays whole and every car park has its way in (`railway/ring.test.ts`).
- Trees stand opposite every way in, so no street ends there: a crossing at a drive would shut the car park to cars.
- A city from before keeps its stadium as it is. `tiny-foremen city rebuild <folder>` plans it again from the start, with the ground (see [installation.md](installation.md)).

### How it is drawn, and what it costs

- Everybody in the audience is a small picture that faces you; each sheet of pictures is one order to the graphics card (`client/three/{shows,cards}.ts`). They move 14 times a second near, twice from afar, a part of them at a time.
- Off the screen nothing is worked out. The big screen changes 12 times a second (`client/city/screen.ts`).

To look: `?event=match` or `?event=concert`, with `&after=-100` (minutes from its end) and `&hour=19`. `?slow=20` slows a turn down.
Tests: `shared/city/{crowds,audience}.test.ts`, and the command in `server/city/switch.test.ts`.

## Concerts

A stage with a band, a wall of screens and moving lights, and a crowd standing before it (`shared/city/concert.ts`). In a stadium:

- The stage stands at the end that faces you, where the stadium is the same from both ends.
- The seats behind it are closed, under dark covers (`seesStage()`): the audience is an arc from its sides round to the front, wider than half a circle.
- On the grass 400 people and more, the most excited at the front, with stalls at the back and people who stroll there.
- The five in the band walk on, play songs of about three minutes with verses and choruses, and walk off. The crowd jumps with the beat in a chorus, sways in a slow song and roars after each.

## The festival ground

The same outside, in the open air: 8 x 6 cells of free land beside a street, the nearest to the middle of the city (`shared/city/fair.ts`). It is put up three hours before
its event and gone an hour and a half after it. **Nothing is built or saved**: the page adds it to its own view of the city (`viewAt()`), so the land stays free for buildings, and if
one is built there the ground moves. As long as nothing round it changes, it stays where it is until the page is loaded again. A city without such land has its markets and festivals on a square, by the rules only, as nothing of them is drawn there.

| Event | How it is laid out |
|---|---|
| Concert on the green, New Year's Eve | a big stage, a crowd of some hundred before it, food stalls and open land behind |
| Festivals | stalls round an open lawn, tables, and a smaller stage |
| Saturday market | four rows of stalls along two lanes |
| Street food evening | food stalls on both sides, tables under umbrellas |
| Winter market | a great tree with lights, stalls round it |

- Up to 130 people stroll from stall to stall, others sell. Strings of lights hang round it, and after dark the ground is lit.
- Only one thing at a time is held there.
- Who comes walks there from home, as to a match. Its people wear everyday clothes (sheet `crowd`), a size nearer to the townspeople's than in a stadium.
- The stage, stalls and tables are cut out once for every side by `node scripts/render-stages.ts` (`client/public/art/stages`), with what the near stand of each stadium hides. Their models: `scripts/render/eventModels.ts`.
- Drawn as the audience in a stadium is (`client/three/shows.ts`), 14 times a second near and twice from afar.

To look: `?event=concert&after=-60&hour=19`, `?event=festival&after=-200`, `?event=market&after=-120`, `?event=food&after=-60`, `?event=winter&after=-60`.
Tests: `shared/city/{concert,fair}.test.ts`.
