# Catalogue properties

The [138 designs and dimensions](buildings.md) are approved. The user also approved a primary style preserved through upgrades, secondary styles for compatibility, preferred and neighbouring zones subject to all separation rules, and individual minimum levels. Modest designs stay eligible through level 4. Only downtown can have skyscrapers at levels 3 and 4 and landmark towers at 4.

`shared/city/designRules.ts` checks style compatibility, level eligibility, preferred or neighbouring zones, and plot fit with the correct street frontage in all four directions. The zone check takes the surrounding zones as input. Callers still need to check access, clearance and spacing.

Approved for the generated test city on 2026-12-21. `shared/city/assignments.ts` links these rules to stable design IDs in `catalogue.ts`. Live towns and saves remain unchanged.

Each row follows the left, middle and right designs on its sheet. A number gives the earliest development level for that design. All remain eligible through level 4. A second style in parentheses counts towards the world's visual mix. The first style stays fixed for upgrades. Family groups related uses. A larger sibling still needs the same kind and style.

Preferred zones are the first choice. The edge column lists other districts where the kind could appear along a compatible border. Fit, access, reservations and separation still apply. Urban housing means the urban residential zone. A dash means no extra zones.

| Kind | Family | Preferred zones | Edge zones | Left | Middle | Right |
|---|---|---|---|---|---|---|
| Compact offices | Office | Commercial, downtown | Civic, industrial, education | Traditional 0 | Contemporary 0 | Green 1 |
| Compact workshops | Industrial | Industrial | Commercial, village | Industrial 0 | Traditional 0 | Industrial 1 |
| Mixed use | Commercial | Commercial, village | Residential, urban housing, downtown, waterfront | Traditional 0 | Coastal 0 | Contemporary 1 |
| House | Residential | Residential, village | Farmland | Traditional 0 | Traditional (metropolitan) 0 | Green (contemporary) 0 |
| Villa | Residential | Residential | Village | Traditional 1 | Contemporary 2 | Traditional (coastal) 2 |
| Shop | Commercial | Commercial, village | Residential, urban housing, downtown, waterfront | Traditional 0 | Green 0 | Coastal 0 |
| Apartments | Urban housing | Urban housing | Residential, commercial, downtown | Traditional 0 | Traditional 0 | Green (contemporary) 1 |
| Office | Office | Commercial, downtown | Civic, industrial, education | Contemporary (metropolitan) 0 | Traditional 1 | Experimental 2 |
| Skyscraper | Office | Downtown | - | Metropolitan 3 | Metropolitan (coastal) 3 | Green (metropolitan) 3 |
| Landmark tower | Office | Downtown | - | Metropolitan 4 | Metropolitan 4 | Experimental 4 |
| Studio | Entertainment | Entertainment | Commercial, industrial | Contemporary 1 | Industrial (traditional) 0 | Metropolitan 2 |
| Arena | Entertainment | Entertainment | Downtown | Contemporary 2 | Traditional 2 | Experimental 3 |
| Stadium | Entertainment | Entertainment | Downtown | Contemporary 3 | Traditional 2 | Metropolitan 4 |
| Hotel | Hospitality | Commercial, waterfront, downtown | Entertainment | Traditional 1 | Coastal 2 | Metropolitan 2 |
| Shopping mall | Commercial | Commercial | Downtown, entertainment | Traditional 1 | Contemporary 2 | Green 3 |
| Restaurant | Commercial | Commercial, waterfront, village | Residential, urban housing, entertainment, downtown | Traditional 0 | Coastal 0 | Contemporary (experimental) 1 |
| Hospital | Healthcare | Civic | Urban housing | Traditional 0 | Contemporary 1 | Metropolitan 3 |
| School | Education | Education, residential, urban housing | Village, civic | Traditional 0 | Contemporary 0 | Green 2 |
| University | Education | Education | - | Traditional 1 | Contemporary 2 | Traditional 3 |
| Police station | Public service | Civic | Commercial, village, downtown | Traditional 0 | Contemporary 1 | Metropolitan 3 |
| Fire station | Public service | Civic | Industrial, commercial | Traditional 0 | Contemporary 1 | Industrial 2 |
| Factory | Industrial | Industrial | - | Industrial (traditional) 0 | Industrial 1 | Industrial 2 |
| Warehouse | Industrial | Industrial, waterfront | - | Industrial 0 | Contemporary (industrial) 1 | Industrial 2 |
| Industrial campus | Industrial | Industrial | - | Industrial (traditional) 2 | Green (industrial) 3 | Industrial 4 |
| Museum | Civic | Civic | Education, entertainment, downtown | Traditional 1 | Experimental 2 | Contemporary 3 |
| Theatre | Entertainment | Entertainment | Commercial, downtown | Contemporary 0 | Traditional 1 | Experimental (coastal) 3 |
| Convention centre | Entertainment | Entertainment, commercial | Downtown, waterfront | Traditional 1 | Industrial 2 | Metropolitan 3 |
| Parking garage | Parking | Downtown, commercial | Urban housing, entertainment, civic | Contemporary 1 | Green 2 | Experimental 3 |
| Surface parking | Parking | Commercial, industrial, entertainment | Civic, education, waterfront | Contemporary 0 | Green 0 | Green 1 |
| Architectural landmark | Civic | Civic, downtown | Entertainment, waterfront | Traditional 1 | Experimental (coastal) 2 | Green 3 |
| Laboratory | Education | Education | Industrial, civic | Traditional (industrial) 0 | Contemporary 1 | Experimental 2 |
| Library or archive | Education | Civic, education | Urban housing, downtown | Traditional 0 | Contemporary 0 | Green 1 |
| Data centre | Industrial | Industrial | Education | Industrial 0 | Industrial 1 | Green (industrial) 2 |
| Workshop or garage | Industrial | Industrial | Commercial, village | Traditional 0 | Contemporary 0 | Industrial 1 |
| Administrative building | Civic | Civic | Downtown, commercial, village | Traditional 0 | Contemporary 0 | Green 1 |
| Town hall or headquarters | Civic | Civic, downtown | - | Traditional 0 | Traditional 2 | Metropolitan 3 |
| Barn | Agriculture | Farmland | - | Traditional 0 | Traditional 0 | Green 1 |
| Silo | Agriculture | Farmland | - | Industrial 0 | Traditional 0 | Industrial 2 |
| Farmhouse | Agriculture | Farmland | Village | Traditional 0 | Traditional 1 | Coastal 1 |
| Greenhouse | Agriculture | Farmland | - | Green 0 | Industrial 0 | Green (traditional) 2 |
| Church | Civic | Village | Residential, civic | Traditional 0 | Traditional 0 | Contemporary 1 |
| Motel | Hospitality | Village, commercial | Waterfront | Coastal 0 | Contemporary 0 | Coastal 1 |

## Sheet 16

Approved 2026-12-21 in [sheet order](art.md#parking-comparison-sheets). Each entry uses its existing kind's zones and has no secondary style. Numbers are minimum levels. Exception approved 2026-12-21: when the building asking for parking is at level 0, the two small lots (Pocket pair, Garden lane) may also use downtown plots (`SMALL_LOTS` in `shared/city/placement.ts`).

| Kind | Left | Middle | Right |
|---|---|---|---|
| Surface parking | Contemporary 0 | Green 0 | Green 1 |
| Integrated | Office, traditional 0 | Workshop or garage, traditional 0 | Mixed use, contemporary 0 |
| Parking garage | Traditional 1 | Green 2 | Green 3 |
| Shopping mall with attached lot | Contemporary 1 | Contemporary 2 | Green 3 |

## Coverage check

The catalogue unlocks 53 designs at level 0, another 35 at 1, 27 at 2, 18 at 3 and 5 at 4. Only 27 designs have a larger sibling of the same kind and primary style with no loss of frontage or depth. This counts possible pairs before checking actual land availability. Vertical additions and wings matter for the other 111.

## Local expansion and upgrades

Approved 2026-12-21. Increase the zone locally by the extra cells a specific design requires. A 7 × 5 medical campus at a 5 × 5 hospital needs two additional columns, ten cells in total. Other hospital reservations keep their original size. Protected land, roads, tracks, neighbouring buildings, separation and access rules still apply.

When a matching larger sibling cannot fit, grow in place where possible, then use annexes or another campus. A lack of space never takes away an earned level. Only real agent work earns permanent growth.

## Selection in the fictional test city

See [Cedar Bay](test-city.md) for the full rules, size thresholds, address fallback and growth history.

The root gets first choice of a central location. Other folders follow the approved purpose preferences, then zone fit, seeded architectural preference and street walking distance. The demonstration uses a fictional project, a fixed sample of supporting sites, traditional buildings as the main style and contemporary as the complement. The seeded 60/30/10 draw is a preference. Availability and district constraints affect the final mix.

- `shared/city/selection.ts` maps folder names and contents to building preferences and computes shortest walking distances along connected streets.
- `siteFit.ts` tries street-facing rectangles with only the missing strips added. `clearance.ts` rechecks the spacing rules at those cells.
- `placement.ts` tracks occupancy and local zone changes in memory. It preserves roads, rail, parks, natural land, buffers, reservations, built shares and occupied land. A blocked new building tries a different valid site. An existing one keeps its location and entrance. The 8.6B plan stays unchanged.

