# Power, water and recycling

Step 13.1, built 2026-12-23. What each district of a new city uses, and what it gets from the works that are there. [People and needs](population.md) · [Goods](goods.md) · [Approved details](city-details.md)

**Status: a new project's city has them from the start, unless none of the other cities has ([rebuild.md](rebuild.md#the-running-server)). A city from before gets them with `tiny-foremen city services` (see "Turning it on").**

| Part | File |
|---|---|
| What a district uses and gets, what the city could build against a shortage, which look it has | `shared/city/utilities.ts` |
| Where the works and substations go | `server/city/utilities.ts` |
| The street to a plot no street comes near | `wayTo()` in `server/city/spread.ts` |
| Building them, with everything else a city needs | `server/city/support.ts` |
| What the map shows of it, and how long help takes | `shared/city/services.ts` |
| The services view of the map | `client/city/ui/services.ts`, opened from `mapSheet.ts` |
| The rubbish trucks' rounds | `shared/city/freight.ts` |
| The twelve models | `scripts/render/utilityModels.ts`, listed in `works` in `shared/city/designs.ts` |

## The buildings

| Building | Plot | Looks |
|---|---|---|
| Power station | 6 x 6 | Brick turbine hall, Sun and wind park, Cooling towers |
| Water works | 5 x 5 | Pump house, Round basins, Green reservoir |
| Recycling centre | 4 x 4 | Sorting yard, Sorting hall, Garden hall |
| Substation | 2 x 2 | Open yard, Switch house, Planted wall |

A city has one power station, one water works and one recycling centre. Its main style picks the look (`utilityDesign()`), the same for all its substations.

## What a district uses and gets

Worked out from the buildings, never saved. One unit is what one resident uses. Starting values, to tune.

| | Power | Water | Recycling |
|---|---|---|---|
| A resident | 1 | 1 | 1 |
| A job | 1, in industry 3 | 0.4 | 0.5 |
| Each level of the district | 10% more | 10% more | 10% more |
| Without any works (a cable from out of town, wells, a cart) | 500 | 500 | 500 |
| The works give, at the city's level 0 to 4 | 3,000, 7,000, 15,000, 30,000, 70,000 | 2,500, 6,000, 12,000, 25,000, 55,000 | as water |

- The power station and each substation pass on 1,000, 1,500, 2,000, 3,000 or 4,000, by the city's level. So a bigger city needs more substations.
- The nearest districts are served first, so the outer ones run short.
- Big sites with land of their own (a hospital, a stadium) count with the district nearest to them.
- **Too little never switches anything off, closes a building or slows an agent.** The next building the city earns answers it.

## Where they go

- **The works** stand on the plot every city plan keeps for them, more than 8 cells from homes.
- Where the railway or water cuts that plot off, or the gravel touches a corner of it: on free land as near to it as can be, just as far from homes. In a full city, more than 3 cells from homes; then the plot itself, if only the edge of the gravel touches it (the picture keeps clear of the track). Water works may also stand near homes.
- Always where a road leads from the town hall, if there is land: no truck gets on a ferry.
- **The street:** at least 3 cells of street run along the front, so trucks can stop at the door. Otherwise a new one is laid along the whole front to the nearest street in reach, with few bends, round plots, and over a track only where a level crossing may be. It never takes land its zone can't spare.
- **Substations** go where the most power is missing round them, at least 5 cells apart.
- Nothing that stands moves, and no kerb bay loses its place (`withServices()` in `server/city/industry.ts`).

## Turning it on

`city.utilities` is saved with the city. Without it nothing here happens. `withServices()` gives a city its first ones at once. Buildings its work has earned and not used pay for them; the rest is given and written down (`utilities.given`), so the next edits earn as before.

| Command (stop the server first; it asks, and backs up the city database) | What it does |
|---|---|
| `tiny-foremen city services` | gives every city that builds for its people its first works, substations, police and fire stations ([emergency.md](emergency.md)) and hydrants; a city that has them already is left alone |
| `tiny-foremen city services undo` | takes them away. Nothing built since: the city is exactly as it was. Otherwise the buildings put up for people since go too and are earned again by the next work, and the new streets stay |

`setServices()` in `server/city/industry.ts` does both, as `setGoods()` does for [goods](goods.md). The services came after the goods and stand on their land, so `city goods undo` asks for `city services undo` first.

## On the map

The map (M) has a **Services** button. It colours the ground round the buildings, one service at a time, and hides the railway, folders and agents meanwhile. Pressing another layer, or Services again, goes back to the site plan.

| Colour | Power, water, recycling | Fire, police, health |
|---|---|---|
| Green | enough (over 95% of what is used) | help drives there within 1 minute |
| Yellow | some | within 2 minutes |
| Red | none yet (under 5%) | longer, or no street leads there |
| Blue | | the city has no such station yet |

- Yellow pins mark the works, substations, stations or hospital.
- The power tab also tells what the wind and the sun give just now, next to all they can, and how much of the city's power that is (`shared/city/renewables.ts`).
  Wind: the turbines and a power station that is a sun and wind park; they give all they can in a strong wind. Sun: such a park and car parks under solar roofs; by the
  hour, less through clouds, fog or snow. The station makes up the rest, so weather never changes what a district gets.
- A click on a district opens its card: all six services, and what would end a shortage. Another click closes it.
- The drive is counted along the streets, 75 cells a minute (a cell is some 10 m, 45 km/h). Ferries don't count.
- Everything is worked out in the page from the view; each building says which district it counts with (`district` in `shared/city/view.ts`).
- Where stations go: [emergency.md](emergency.md).

## Rubbish trucks

A rubbish truck calls at four homes, shops or restaurants near each other, then drives to the recycling centre on the same island and unloads. A worker carries the crates, as for every truck ([goods.md](goods.md#goods-on-the-road)). A click on the truck shows where it comes from and goes to. Trucks are out on weekday mornings, 5 to 11. Without a recycling centre they drive about as before.
