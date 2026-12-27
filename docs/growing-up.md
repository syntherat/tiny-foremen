# How a city grows up

A new city starts as a village and becomes a modern city through real work on the project. Time does
nothing: an idle project never changes. A project that is already big opens as a grown city, from its git
history or its size (docs/town.md, "Work done before"). This page covers homes, streets, stations,
tracks and the railway's sea bridges.

## Old and modern buildings

Every building that would be modern has an old look first (`shared/city/starters.ts`):

| Old look | For | Drawn as |
|---|---|---|
| Home | houses, villas, apartments, hotels | board cottages with porches, vegetable beds, a well |
| Shop | shops, offices, restaurants, mixed use, malls | a tall flat front, a sign, an awning |
| Workshop | factories, warehouses, garages, data centres, studios, laboratories | timber sheds with tin roofs, logs and crates |
| Country house | schools, hospitals, town halls, libraries, police and fire stations, theatres | a gabled house with a bell tower |

Barns, silos, farmhouses, greenhouses and churches already belong in a village, so they keep their look.

A building turns modern when the first of these happens:

- **Its own folder is worked on** enough for its first level (10 edits).
- **The whole city is worked on**: the other buildings follow one by one between the 50th and the 500th
  edit, those nearest the town hall first.
- In a village or on farmland the second rule doesn't count: there its district has to rise.

It never goes back. Only the look differs. The saved design, plot, door and address stay the same, and
so does how many people it holds. Agents' crews put the modern building up like any other upgrade.

## Towers

The look also follows age at the other end (`shared/city/towers.ts`, models in `scripts/render/towerModels.ts`).
In a city that has come far, small buildings near a centre are drawn as towers and blocks: offices and flats,
two heights, two designs each. As with the old looks, nothing saved changes.

## Streets

- Streets start as dirt.
- No modern building stands on dirt. Its street is paved from corner to corner, and on to the nearest
  paved street or the road out of town.
- A district's streets are still paved, lit and planted as its level rises (docs/town.md).
- Central's streets are as good as the city's own level: dirt at first, paved from 50 edits, with a
  planted avenue from 200.
- Farms and villages keep dirt streets, unless their district rises or a modern building opens onto one.

## The railway

The plan holds the finished railway from the start (docs/railway-layout.md). How much of it there is
depends on the city's edits (`shared/city/railAge.ts`), and it only ever adds up:

| Edits | Central | Lines | Track |
|---|---|---|---|
| 0 | a wooden halt: one short platform | the first, to a third of its stops | single |
| 50 | a brick station with a clock tower, up to two longer platforms | two: the first to two thirds, the new one to a third | single |
| 200 | iron canopies on every platform, a square, taxis, a bus and a car park where there's room | three fifths of them, new ones to a third | half of the open ones double, those closed into their whole loop |
| 600 | the modern station, its great roof half as wide | all, freight too, each its whole loop | double, as planned |
| 1500 | all of it | all | as planned |

- **Lines get longer** (`server/city/railway/reach.ts`). A new line runs from Central past a third of its
  stops, whichever way round gets to its first stop sooner, and ends at a buffer stop just past the last
  one, never out on a street. At the next step it reaches two thirds, then closes its loop. The route and
  the land kept for it never change, and track that is there stays.
- The other stations open when their line reaches them: wood at first, brick while their line is single, modern once
  it is double. A stop whose own bit of track belongs to a later line opens with that one.
- **Nothing moves.** The land of what's to come is kept free, hills are cut back for all of it from the
  start, and each station's house has its place saved with the plan. The street in front may change its
  shape when the streets round it do. Only the first wooden house differs: it stands right behind its
  platform, and Central's brick station then goes up on the final spot.
- Central's building stands in the middle of its platforms, and the street comes to its doors. Only where
  no street can reach the middle does it stand further along. A small pond right in front is filled in
  (`shared/city/pond.ts`); a lake, or a pond with a bridge, stays.
- From brick on, the building runs the whole length of its platform, so the platform on its row starts
  inside it, open to the trains behind. A platform further off is reached by a covered way.
- Where tracks fill the station's own middle, the building stands right beside it instead, if that land is
  free. That strip is kept free on both sides, so nothing is ever built there. Where something already
  stood there, the building keeps its old spot.
- Two lines side by side have a slim platform between them, with stairs down to a passage, under the
  great roof too. A small station with a line on each side gets a platform for the second one where the
  strip beside it is free.
- A station gets its name when its line first reaches it, and keeps it (`server/city/stationNames.ts`):
  a landmark built within six cells, else the nearest folder's building within four ("Docs Cross"), else a
  place name that suits its district ("Foundry Lane", "Barley End"). No two are alike.
- Before a line opens there is no track, level crossing, flyover or station of it.
- Signals come with the second train, at 50 edits.
- Crews build each new station house and great roof, twenty at a time. Track and platforms simply appear.

## The railway's sea bridges

Every crossing starts as a timber trestle and is rebuilt as the city grows (`shared/city/seaBridges.ts`):

| Edits | Kind | Its two designs |
|---|---|---|
| 0 | timber trestle | braced one way, or both ways |
| 50 | iron cage, the trains run through it | flat top, or curved top |
| 200 | steel arches; still a cage under 35 tiles | a row of equal arches, or one great arch |
| 600 | concrete; every third long one stays a steel arch | round arches, or slim columns |
| 1500 | cables on the two longest, if 40 tiles or more | towers that meet at the top, or upright ones (always upright over two lines, clear of the outer trains) |

![One crossing at each age, and a great steel arch](images/growing/sea-bridges.jpg)

- Neighbours alternate between the two designs, and each city has its own colour of steel.
- The track never moves, and no land is taken. Under 8 tiles of sea, and over ponds, there is a plain stone bank.
- Two lines side by side share one bridge. Where a line joins just off the shore, the bridge starts after the junction.
- Lines that meet or cross over the sea share one wide bridge, their tracks side by side, in one look and colour. A line that
  leaves it goes on over its own arm. Towers and arches stand only where the deck is straight and all its tracks are together.
- Crews rebuild a bridge from one shore to the other; the old one stands where they haven't been yet.
  A line's first bridge appears with its track.
- An end never stands out over the land. For its first tiles the bridge is the track's own bed (`GRAVEL`, rails and
  sleepers as `client/city/flats.ts` paints them, with sizes and colours from `client/city/sleepers.ts`), its rims and side walls grow from nothing, and
  its colour turns slowly into the deck's. The shadow begins a little way out, so none lies across the track.
- The track on a bridge is the land's, as shapes, with a pair of guard rails inside. Trains sweep it, so no snow lies on it
  (`GRAVEL` and `BARE` in `scripts/render/surfaces.ts`). Where tracks part or cross, only one of them has sleepers.
- A pier stands only where the water is deep enough for it, or it would come up through the track.
- Lamps stand along both edges, and towers have a red light on top. They are lit at night.
- Cables hang straight between their ends, also where the bridge bends (`taut`).
- They are worked out when drawn, not saved. `client/city/seaBridge.ts` makes each one as bars and
  faces, and `client/three/raised.ts` makes shapes of them. Tests: `shared/city/seaBridges.test.ts` (where and which kind),
  `client/city/seaBridge.test.ts` (nothing in a train's way).

The old stations' models are in `scripts/render/oldStationModels.ts`, in each city's own colours. The
tests are `shared/city/railAge.test.ts` and `server/city/railway/relay.test.ts`.

## Its models

The buildings' models are in `scripts/render/starterModels.ts`, their tests in `shared/city/starters.test.ts`.
