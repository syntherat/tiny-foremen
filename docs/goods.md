# Farms, industry and goods

Steps 12.1 and 12.2, built 2026-12-23. Who makes, stores and sells what a city uses. [People and needs](population.md) · [Approved details](city-details.md#supply-chains)

**Status: a new project's city has its farms and industry from the start, unless none of the other cities has them ([rebuild.md](rebuild.md#the-running-server)); one from before gets them when they are turned on (12.1). Goods travel in every city that has traffic, between the buildings it has (12.2). What it all earns: [money](money.md) (12.3).**

| Part | File |
|---|---|
| What a city needs: farms, food plants, warehouses, factories | `shared/city/goods.ts` |
| What is built next, and which place is best | `server/city/supply.ts` |
| Building it, with everything else a city needs | `server/city/support.ts` |
| Who trades with whom, and each truck's errand | `shared/city/freight.ts` |
| Where the way into each building is, measured on its 3D model | `shared/city/doorways.ts`, made by `scripts/render-doorways.ts` |
| The worker who carries, and the crates by a boat | `client/city/porters.ts` |
| The truck's card | `client/city/traffic.ts`, `client/city/scene.ts` |
| The three food plants, drawn like the farm buildings | `scripts/render/cityBuildings.ts` |

## What a city needs

Worked out from its buildings, like its people. Starting values, to tune.

| Needs | One for each | Where |
|---|---|---|
| Farm: a farmhouse, barn, silo and greenhouse | 1,200 residents, the first from 100 | farmland along a lane, at least 11 cells from the next farmhouse, where there is most room for the whole farm; its buildings within 7 cells |
| Food plant: flour mill, creamery or cannery | 4,000 residents, the first with the first farm | farmland near a farm, more than 3 cells from homes; the kind there are fewest of first |
| Warehouse | 4,000 residents | industrial land; where that is full, farmland near the works, more than 3 cells from homes |
| Factory | 5,000 residents; 30 workshops do the work of one | industrial land |

- Free land beside the streets of industrial districts and along country lanes counts as plots, once this is on.
- Every placing rule holds (zones, spacing, open land, railway). Nothing that stands moves.
- Where something doesn't fit, it isn't built. Its goods come from out of town.

## Turning it on

`city.goods` is saved with the city. Without it, nothing here happens.

`withGoods()` gives a city its first farms and industry at once. Buildings its work has earned and not used pay for them. The rest is given and written down (`goods.given`), so the next 10 edits earn the next building as before.

`withIndustry()` (`server/city/industry.ts`) does the same with the kerb bays: a building whose street would take the place of a parking or loading bay goes elsewhere (8 tries). `keepingBays()` does it for everything a city builds for its people later, too. A new folder's own building may still take a bay.

| Command (stop the server first; it asks, and backs up the city database) | What it does |
|---|---|
| `tiny-foremen city goods` | gives every city that builds for its people the farms and industry they need by now; a city that has them already is left alone |
| `tiny-foremen city goods undo` | takes them away. Nothing built since: the city is exactly as it was. Otherwise the buildings put up for people since go too and are earned again by the next work, and the new streets stay. With the services on ([utilities.md](utilities.md)), take those away first |

A grown city whose earned buildings were waiting for land may build some on the new streets as soon as it is opened.

A project started later has them from the start, as above.

## Goods on the road

Every truck has a sender, a load and a receiver. It drives there empty, loads, drives on, unloads, and takes the next errand near by. Worked out in the page, never saved; it changes no building.

| From | What | To |
|---|---|---|
| Barn, silo, greenhouse, farmhouse | milk, grain, vegetables, fruit and eggs | creamery, flour mill, cannery; without the right one, a warehouse |
| Food plant | butter and cheese, flour, tinned food | warehouse |
| Factory, campus, workshop | cloth, machines, chemicals, fuel, tools and parts | warehouse, harbour |
| Harbour, the road out of town | goods, fuel, building materials | warehouse, workshops, the crew's depot |
| Warehouse | groceries, food and drink, medical supplies | shops, restaurants, hotels, hospitals |

- **Partners:** always the nearest that fits, on the same island. What a city hasn't got comes from out of town.
- **Islands without a road link:** goods change hands at the ferry landing. The boats are not drawn with goods.
- **Stopping:** at the building itself: in line with its door or at most 2 cells along, always on its own side of the street, or in a loading bay there. Where a street ends in front of the building, just before its end. Beside parked cars it stays in its lane.
- **Loading:** a worker comes out of the building's door, carries a crate to the back of the truck and goes in again; unloading, the other way round. Twice where the way is short. The truck stays until they are done, 6 to 17 seconds. Nobody carries anything across a street. For a tanker they stand by the hose.
- **By a boat** there is no door: the crates stand beside the way to it.
- **To see it:** click a truck: the view follows it, and its card says what it has, from whom, to whom and what it does now. A building's card says what it gets and sends.
- **Who drives:** delivery trucks, flatbeds, tankers, container trucks and every other van. The flatbed's picture has pipes on it, so it only works for makers and builders.
- **Large building sites** have trucks of their own ([building-works.md](building-works.md#lorries)).
- There are twice as many trucks by day as before (`outNow` in `day.ts`).

## Known

- Nothing is counted: a shop never runs out, and a truck may load at a mill that got no grain today.
- About one shop in five gets no truck: there is no proper place to stop at its door (a bend, a junction or a bus stop in front of it). On copies of four cities 169 of 211 get one.
- After changing a building's model, run `node scripts/render-doorways.ts`. 14 designs, mostly car parks, have no clear way in: there the worker goes in at the edge of the plot.
- A city with unused earned buildings may add homes at its next work, on the lanes' new plots or because farmhouses bring people.
