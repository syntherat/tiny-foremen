# Population, demand and supporting buildings

Step 8.7, started 2026-12-22. [Approved details](city-details.md#residents-and-jobs) · [The rebuild](rebuild.md)

**Status: approved and connected (2026-12-22). A new project's city builds them from the start, unless none of the other cities does ([rebuild.md](rebuild.md#the-running-server)); one from before, once they are turned on for it.**

## How it works

| Part | File |
|---|---|
| People each kind of building holds, employs and serves | `shared/city/capacity.ts` |
| Residents, workers, pupils, commuters and the seven needs, per city and district | `shared/city/population.ts` |
| What gets built, and where | `server/city/support.ts` |
| Turning it on and off | `server/city/people.ts` |

- **Groups, not individuals.** Numbers come straight from the buildings. Nothing changes with time, so an idle city stays as it is.
- **A building's numbers** go from the smallest design at level 0 to the largest at level 4. Half of the way up is size, half is level.
- **Commuters** fill the jobs that have no worker living in the city.
- **One supporting building per 10 real edits.** No edits, none built. What isn't needed or doesn't fit yet stays earned for later.
- **The biggest need is met first.** A large building waits until at least half of the smallest one would be used.
- **Supporting buildings are at the city's level**, from the project's total edits.
- **Homes** are flats while more than 200 workers are missing, then a mix with houses and villas, near the centre.
- **Services** go where most people live within 12 cells and none of the same kind is near. Police and fire stations go by how long help takes, in cities with step 13 turned on ([emergency.md](emergency.md)).
- **By the land.** Once that is turned on for a city, homes, gardens and works go by the air and the land value ([land.md](land.md)).
- **Folders come first.** At least 5 workplace plots, or 15% of the number of folders, stay free for new ones. While any folder still shares a building, none is taken.
- **Farms and industry** have needs of their own once they are turned on ([goods.md](goods.md)).
- Every placing rule for folder buildings applies: zones, spacing, open land, the railway, crossings.
- Transport is only measured here. What there is of it: [buses](buses.md), [trains](trains.md), [parking](traffic.md).

Starting shares, to tune: 55% of residents work, 20% are pupils, 40% go out, 30% of commuters use the shops.

## A grown city fills up

The plan's own plots are not enough for a project with thousands of edits. From level 2 on a city uses more of
its land, step by step (`server/city/spread.ts`). It starts with what is nearest, and only goes on while
edits are left.

| From level | What |
|---|---|
| 2 | Free land along the streets becomes plots, up to three cells deep, in every zone that is built on. Each zone keeps its share of open land |
| 3 | Always wants more homes, so an unmet need elsewhere doesn't stop it. Small flats go near a centre |
| 4 | Short side streets, up to 24 cells, opening unused blocks. They cross a track only squarely, where it is straight and well clear of stations and junctions |
| 4 | Suburbs: farmland beside the city becomes streets of homes with some flats and shops, ring by ring, joined to the nearest district. The coast, forest, parks and the outermost farms stay |

- A small city keeps its farms.
- What stands stays. Folders keep room for up to 20 cells of new buildings.
- The saved plan is never changed. New streets and suburbs are saved with the city (`city.streets.added`, `.suburbs`) and laid over the plan by `withStreets`.
- The same work never builds twice, and a restart changes nothing.
- A ferry whose landing lost its street gets a new landing (`joinFerries`), so every building can be reached from the town hall.

## Turning it on

Run with the server stopped. Each asks first (`--yes` skips the question) and backs up the city database.

| Command | What it does |
|---|---|
| `tiny-foremen city people` | Every new city builds what its edits have earned already, then more as work is done. Projects started later join in |
| `tiny-foremen city people undo` | Takes the supporting buildings away. Everything else stays |

Each supporting building is a dated line in the world's history, with the need it answered. Turning it on is one too, so the database needed no new tables.

`node scripts/rehearse-people.ts <copy of the saves folder>` rehearses it: off, on, 300 edits through the real server, a restart and the undo. Its pages show real names, so they stay in the git-ignored `assets/rendered/rehearsal-people/`.

## People in each building

"Approved" ranges are from the design discussion. For the hospital and university only the jobs were.

| Building | Residents | Jobs | Looks after | |
|---|---:|---:|---:|---|
| House | 2 to 5 | 0 |  | Approved |
| Villa | 3 to 8 | 0 |  | Approved |
| Apartments | 30 to 150 | 2 to 10 |  | Approved |
| Farmhouse | 3 to 8 | 2 to 6 |  | Proposed |
| Mixed use | 4 to 30 | 4 to 20 | 50 to 250 (shops) | Proposed |
| Office | 0 | 20 to 100 |  | Approved |
| Skyscraper | 0 | 200 to 800 |  | Approved |
| Landmark tower | 0 | 300 to 1,000 |  | Proposed |
| Town hall or headquarters | 0 | 30 to 200 |  | Proposed |
| Administrative building | 0 | 15 to 80 |  | Proposed |
| Workshop or garage | 0 | 4 to 30 |  | Proposed |
| Factory | 0 | 50 to 300 |  | Approved |
| Warehouse | 0 | 15 to 100 |  | Proposed |
| Industrial campus | 0 | 150 to 600 |  | Proposed |
| Data centre | 0 | 10 to 60 |  | Proposed |
| Laboratory | 0 | 20 to 120 |  | Proposed |
| Shop | 0 | 3 to 15 | 150 to 600 (shops) | Proposed |
| Restaurant | 0 | 6 to 30 | 100 to 400 (shops) | Proposed |
| Shopping mall | 0 | 80 to 400 | 1,500 to 8,000 (shops) | Proposed |
| Hotel | 0 | 15 to 120 | 60 to 400 (entertainment) | Proposed |
| Motel | 0 | 4 to 15 | 20 to 60 (entertainment) | Proposed |
| School | 0 | 15 to 80 | 150 to 1,000 (schools) | Proposed |
| University | 100 to 600 | 100 to 400 | 800 to 5,000 (schools) | Approved |
| Library or archive | 0 | 6 to 40 | 100 to 500 (entertainment) | Proposed |
| Hospital | 0 | 100 to 500 | 2,500 to 15,000 (health) | Approved |
| Studio | 0 | 30 to 150 |  | Proposed |
| Theatre | 0 | 10 to 60 | 200 to 1,200 (entertainment) | Proposed |
| Museum | 0 | 10 to 80 | 200 to 1,000 (entertainment) | Proposed |
| Arena | 0 | 40 to 150 | 2,000 to 8,000 (entertainment) | Proposed |
| Stadium | 0 | 60 to 250 | 5,000 to 30,000 (entertainment) | Proposed |
| Convention centre | 0 | 30 to 200 | 800 to 5,000 (entertainment) | Proposed |
| Architectural landmark | 0 | 2 to 20 | 200 to 1,000 (entertainment) | Proposed |
| Church | 0 | 1 to 5 | 60 to 250 (entertainment) | Proposed |
| Police station | 0 | 15 to 120 |  | Proposed |
| Fire station | 0 | 12 to 80 |  | Proposed |
| Barn | 0 | 2 to 8 |  | Proposed |
| Silo | 0 | 1 to 3 |  | Proposed |
| Greenhouse | 0 | 2 to 12 |  | Proposed |
| Food plant | 0 | 15 to 120 |  | Proposed |
| Power station | 0 | 20 to 120 |  | Proposed |
| Water works, recycling centre | 0 | 10 to 60 |  | Proposed |
| Substation | 0 | 1 to 3 |  | Proposed |
| Parking garage | 0 | 1 to 6 |  | Proposed |
| Surface parking | 0 | 0 |  | Proposed |

## The test cities

`TINY_FOREMEN_DIR=<throwaway folder> node scripts/render-population.ts` writes the pages to `assets/rendered/population/` and the pictures here. Each city grows through the steps in order. Folder buildings are shown at their final level throughout.

| City | Edits | Earned | Built | Residents | Jobs | Commuters |
|---|---:|---:|---:|---:|---:|---:|
| Pine | 0 | 0 | 0 | 0 | 50 | 50 |
| Delta | 0 | 0 | 0 | 49 | 323 | 296 |
| Delta | 100 | 10 | 10 | 374 | 344 | 136 |
| Delta | 500 | 50 | 33 | 889 | 488 | 0 |
| Delta | 708 | 70 | 70 | 2,155 | 1,004 | 0 |
| Vale | 0 | 0 | 0 | 39 | 231 | 210 |
| Vale | 100 | 10 | 10 | 153 | 239 | 155 |
| Vale | 500 | 50 | 50 | 318 | 241 | 66 |
| Vale | 565 | 56 | 56 | 337 | 241 | 56 |
| Quarry | 0 | 0 | 0 | 68 | 2,560 | 2,523 |
| Quarry | 100 | 10 | 10 | 428 | 2,609 | 2,373 |
| Quarry | 500 | 50 | 50 | 1,968 | 3,037 | 1,955 |
| Quarry | 2,000 | 200 | 200 | 7,115 | 3,782 | 0 |
| Quarry | 2,105 | 210 | 210 | 7,172 | 3,794 | 0 |
| Heath | 0 | 0 | 0 | 201 | 1,145 | 1,034 |
| Heath | 100 | 10 | 10 | 606 | 1,195 | 859 |
| Heath | 500 | 50 | 50 | 1,315 | 1,485 | 761 |
| Heath | 2,000 | 200 | 200 | 5,193 | 2,399 | 0 |
| Heath | 9,000 | 900 | 739 | 12,560 | 4,005 | 0 |

![Quarry with 210 supporting buildings](images/population/quarry.png)

![Heath with 739 supporting buildings](images/population/heath.png)

## Known

- Even a city that spreads runs out of land in the end. Heath earned 900 and could build 739; the rest stays earned.
- The land kept for a stadium stays empty until about 2,500 people have nowhere to go out, so entertainment can stay short in a city with no other entertainment plots.
- Shops stay short where folders still need the commercial plots.
- Taking the supporting buildings away leaves the added streets. Turned on again, a big city builds a little differently, and up to 7% fewer.
- A small city needs about 1,250 residents before it gets a hospital.

No new street runs up against a flyover: only its two ends join the streets.

A supporting building's street comes with it: the shortest way along the plan's streets to the hall, or to the ferry on an island.
