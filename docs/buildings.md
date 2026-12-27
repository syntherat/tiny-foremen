# Approved building catalogue

[City plan and implementation status](city-plan.md) · [Rendering instructions](art.md#building-scale-study)

There are 138 approved designs across 40 kinds. Three food plants (step 12, [goods.md](goods.md)) follow them in the catalogue: flour mill (2 × 2), creamery (3 × 2) and cannery (3 × 3), in the cities since 2026-12-23. After those come twelve utility buildings (step 13, [utilities.md](utilities.md)): three power stations (6 × 6), water works (5 × 5), recycling centres (4 × 4) and substations (2 × 2). On 2026-12-23 the Textile works and the Mill yard got a proper sawtooth roof with the chimneys clear of it. The first 117 were approved on 2026-12-20 and the nine compact and twelve parking additions on 2026-12-21. Sheets 01 to 10 preserve the original 81. Sheets 11 to 14 include the 36 additions with their approved footprints and updated gallery headers. Names and footprints below follow the pictures from left to right. The three columns are alternatives, not upgrade stages. Parked vehicles illustrate scale.

The catalogue uses the existing model IDs. Each district variant carries its own recipe number, so moving it between columns preserves its identity and artwork. Gallery tests check unique names and IDs, three variants per row, model references and matching dimensions. The [catalogue properties](catalogue-review.md) are approved for the test city.

Since 2026-12-27 the houses are our own models in many looks (`shared/city/houseLooks.ts`, `scripts/render/houseModels.ts`), and all others have finished roofs, signs, entrances and walls (`scripts/render/{finish,details,surfaces}.ts`). The sheets show them as they were approved, before that.

One road cell covers 3 × 3 town tiles. Use the scale study for comparisons between rows. Each style row has its own zoom. Open any picture at full size by selecting its title.

## [From house to skyline](images/buildings/scale.png)

![Common scale for street, people, homes, towers, studio, arena and stadium](images/buildings/scale.png)

## [01  Homes and shops](images/buildings/styles-neighbourhood.png)

![Homes and shops](images/buildings/styles-neighbourhood.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| House | Cottage (1 × 1) | Narrow townhouse (1 × 1) | Solar cottage (2 × 1) |
| Villa | Dormer villa (2 × 2) | Split-level villa (3 × 2) | Hipped roof villa (2 × 2) |
| Shop | Brick bakery (2 × 1) | Solar market (2 × 2) | Roadside diner (2 × 2) |

## [02  Apartments and offices](images/buildings/styles-downtown.png)

![Apartments and offices](images/buildings/styles-downtown.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Apartments | Brick balconies (2 × 3) | Sandstone walk-up (3 × 2) | Garden terraces (2 × 3) |
| Office | Glass block (3 × 3) | Brick courtyard (4 × 3) | Crescent offices (4 × 3) |

## [03  Downtown skylines](images/buildings/styles-skyline.png)

![Downtown skylines](images/buildings/styles-skyline.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Skyscraper | Stepped crown (3 × 3) | Harbour rotunda (3 × 3) | Vertical gardens (3 × 3) |
| Landmark tower | Helipad tower (4 × 4) | Skybridge twins (5 × 3) | Twisting tower (4 × 4) |

## [04  Studios and sports venues](images/buildings/styles-venues.png)

![Studios and sports venues](images/buildings/styles-venues.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Studio | Film lot (5 × 4) | Converted mill (4 × 3) | Broadcast centre (5 × 3) |
| Arena | Domed arena (5 × 5) | Brick fieldhouse (6 × 4) | Wave roof (6 × 4) |
| Stadium | Gridiron (8 × 6) | Local grandstands (7 × 5) | Oval bowl (9 × 7) |

The car parks of a stadium are designs too (`wing…`, `side…`, `front…`, fifteen of them): the pieces of its ground, only ever built with it ([events.md](events.md)). A fourth stadium came with step 15: the Grand bowl (10 × 9), a bigger oval with a full-size pitch ([events.md](events.md#the-stadiums)). The fifth is
the Ballpark (10 × 9), for baseball, the sixth the Football ground (10 × 9). They are at the end of the catalogue, so the others keep their numbers.

## [05  Hotels, shopping and dining](images/buildings/styles-commerce.png)

![Hotels, shopping and dining](images/buildings/styles-commerce.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Hotel | Old town inn (3 × 2) | Poolside resort (5 × 4) | Lantern hotel (4 × 3) |
| Shopping mall | Covered arcade (4 × 3) | Skylight mall (6 × 4) | Garden promenade (7 × 5) |
| Restaurant | Corner trattoria (2 × 2) | Courtyard café (3 × 2) | Floating canopy (4 × 3) |

## [06  Health and education](images/buildings/styles-civic.png)

![Health and education](images/buildings/styles-civic.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Hospital | Neighbourhood hospital (3 × 3) | Emergency centre (5 × 4) | Medical campus (7 × 5) |
| School | Bell tower school (3 × 2) | Primary school (4 × 3) | Sports academy (6 × 5) |
| University | Classical college (5 × 3) | Science faculty (6 × 5) | University quad (8 × 6) |

## [07  Emergency services](images/buildings/styles-services.png)

![Emergency services](images/buildings/styles-services.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Police station | Town precinct (2 × 2) | District station (4 × 3) | Central headquarters (5 × 4) |
| Fire station | Brick engine house (3 × 2) | Rescue station (4 × 3) | Regional fire hall (5 × 4) |

## [08  Industrial districts](images/buildings/styles-industry.png)

![Industrial districts](images/buildings/styles-industry.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Factory | Textile works (4 × 3) | Assembly plant (5 × 4) | Process plant (6 × 5) |
| Warehouse | Freight shed (3 × 2) | Cold storage (5 × 3) | Distribution hub (7 × 5) |
| Industrial campus | Mill yard (6 × 4) | Solar works (8 × 5) | Tank terminal (9 × 7) |

## [09  Arts and exhibitions](images/buildings/styles-culture.png)

![Arts and exhibitions](images/buildings/styles-culture.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Museum | Antiquities hall (4 × 3) | Spiral gallery (5 × 4) | Sculpture pavilion (6 × 5) |
| Theatre | Marquee cinema (3 × 2) | Grand theatre (4 × 3) | Shell opera house (6 × 4) |
| Convention centre | Market hall (5 × 3) | Exhibition halls (7 × 5) | Glass concourse (8 × 6) |

## [10  Parking and landmarks](images/buildings/styles-parking.png)

![Parking and landmarks](images/buildings/styles-parking.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Parking garage | Open decks (3 × 2) | Planted garage (4 × 3) | Spiral ramp (6 × 4) |
| Surface parking | Street lot (3 × 2) | Tree-lined lot (5 × 3) | Solar car park (7 × 4) |
| Architectural landmark | Clock tower (2 × 2) | Harbour arch (5 × 3) | Sky garden (4 × 4) |

## [11  Research and records](images/buildings/styles-research.png)

![Research and records](images/buildings/styles-research.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Laboratory | Brick test house (3 × 3) | Skybridge labs (4 × 3) | Observatory (4 × 4) |
| Library or archive | Portico library (3 × 3) | Lantern reading room (3 × 3) | Garden archive (4 × 4) |
| Data centre | Fibre exchange (3 × 3) | Cooling court (4 × 4) | Solar server halls (5 × 4) |

## [12  Workshops and civic buildings](images/buildings/styles-works.png)

![Workshops and civic buildings](images/buildings/styles-works.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Workshop or garage | Coach house (2 × 2) | Service garage (3 × 2) | Northlight works (3 × 3) |
| Administrative building | Borough office (2 × 2) | Records bureau (3 × 3) | Terrace offices (4 × 3) |
| Town hall or headquarters | Clock hall (3 × 3) | Capitol square (4 × 4) | Beacon headquarters (5 × 4) |

## [13  Farmsteads](images/buildings/styles-farm.png)

![Farmsteads](images/buildings/styles-farm.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Barn | Red hayloft (2 × 2) | Long timber barn (3 × 3) | Solar dairy (3 × 3) |
| Silo | Grain bin (2 × 2) | Twin silos (2 × 2) | Grain elevator (3 × 3) |
| Farmhouse | Porch cottage (2 × 2) | Orchard house (3 × 3) | Courtyard ranch (3 × 3) |

## [14  Market gardens and village streets](images/buildings/styles-village.png)

![Market gardens and village streets](images/buildings/styles-village.png)

| Kind | Left | Middle | Right |
|---|---|---|---|
| Greenhouse | Cold frames (2 × 2) | Hoop houses (3 × 3) | Palm house (3 × 3) |
| Church | White chapel (1 × 2) | Stone bell tower (2 × 2) | Folded roof (2 × 2) |
| Motel | Sunset lodge (2 × 2) | Blue balcony (2 × 2) | Palm court (2 × 2) |

## [15  Compact workplaces and mixed use](images/buildings/styles-compact.png)

![Compact workplaces](images/buildings/styles-compact.png)

[Street and rear comparisons](capacity.md#compact-buildings). The compact offices and workshops extend their existing kinds to six designs each. Mixed use adds one kind. The three columns are 1 × 1, 1 × 2 and 2 × 2 road cells. The minimum levels are 0, 0 and 1 in each row.

## [16  Parking and retail sites](images/buildings/styles-parking-sites.png)

![Parking and retail designs](images/buildings/styles-parking-sites.png)

[Street and rear views](art.md#parking-comparison-sheets) show the twelve designs approved on 2026-12-21. The retail captions give both lot dimensions and the entire plot including the store.
