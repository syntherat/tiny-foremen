# City details, as approved

[City plan](city-plan.md) · [Architecture](city-architecture.md) · [138 designs](buildings.md) · [Demonstration](showcase.md)

Approved 2026-12-20. This is the full detail of the design discussion behind the city plan: every table and list the user approved, in the order it was discussed. The [city plan](city-plan.md) is the short version and the [architecture](city-architecture.md) covers storage, layers, history and rendering.

**Which wins.** Where two documents disagree, the later decision wins: architecture over city plan, city plan over this file. Footprints and heights in the [catalogue](buildings.md) replace the early size tables below. The roadmap in the [city plan](city-plan.md#roadmap-and-simulation) replaces the early orders of work. Numbers marked as starting values are for balancing later, not fixed.

## 1. Traffic (step 9)

### Vehicles by district

| District | Vehicles |
|---|---|
| Farmland | Tractors, pickups, harvesters |
| Village | Small cars, vans, occasional buses |
| Suburb, residential | Family cars, SUVs, school buses |
| City, downtown, commercial | Sedans, taxis, buses, delivery vans |
| Industrial | Lorries, tankers, container trucks |

### Driving

- **Right-hand traffic, as in the USA** (the user's choice; the left-hand suggestion was declined).
- Follow lanes and turn smoothly through bends.
- Stop at red lights and queue behind other vehicles.
- Give way at roundabouts.
- Use flyovers, bridges and connecting roads correctly. Never turn directly between the upper and lower road of a flyover.
- Change lanes and overtake on four-lane roads. Use turning lanes.
- Indicators, headlights, tail lights and brake lights.
- Yield to emergency vehicles. Stop for pedestrians at crossings.
- Search for parking. Take alternative routes around congestion.
- Temporary road closures and diversions during construction.

### Traffic by level

| Level | Traffic |
|---|---|
| 0 | Almost empty |
| 1 | Occasional vehicles |
| 2 | Regular local traffic |
| 3 | Busy streets |
| 4 | Heavy traffic with occasional congestion |

### Decisions

| Question | Decision |
|---|---|
| Driving side | Right-hand, like the USA |
| Real destinations | Yes: between buildings, districts and facilities |
| Traffic while agents are idle | Yes, at reduced density |
| Follow real time | Yes: morning and evening rush hours, quieter nights, different weekdays and weekends |
| Traffic jams | Yes, naturally, with safeguards against permanent gridlock |
| Agents travel by car or bus | Yes, for longer journeys |
| Parking outside buildings | Yes, wherever space permits |
| Parking lots | Yes, functional, with a limited number of spaces |

Emergency vehicles, public transport, traffic signals, parking lots and how traffic meets construction crews are all in scope.

### Order inside step 9

| Part | Work |
|---|---|
| 9.1 | Vehicle collection and driving animations |
| 9.2 | Lane following and navigation |
| 9.3 | Traffic signals and junction behaviour |
| 9.4 | Destination traffic and parking |
| 9.5 | Rush hours, congestion and night traffic |
| 9.6 | Agents travelling in vehicles (public transport itself is step 11) |

## 2. Building scale and variety (step 8.5)

Plots were mostly 2 × 2 road cells with buildings shrunk to fit, which capped the skyline. Scale and footprints come before traffic, because parking, entrances and destinations depend on them. Footprints are in road cells (one road cell is 3 × 3 town tiles).

### Early size targets (now replaced by the catalogue footprints)

| Building | Footprint | Height |
|---|---|---|
| Small house | 1 × 1 | 1 to 2 floors |
| Villa | 2 × 2 | 2 to 3 floors |
| Shops | 1 × 2 | 1 to 3 floors |
| Apartments | 2 × 3 | 4 to 10 floors |
| Office complex | 3 × 3 | 6 to 15 floors |
| Skyscraper | 3 × 3 | 20 to 50 floors |
| Landmark skyscraper | 4 × 4 | 50 to 80 floors |
| Studio complex | 4 × 5 | 2 to 5 floors |
| Arena | 5 × 5 | Large |
| Stadium | 6 × 8 | Massive |
| Industrial campus | 5 × 6 | Mixed |

### Building types by district

| District | Buildings |
|---|---|
| Rural | Cottages, ranches, barns, grain silos, farm estates |
| Village | Bakeries, diners, churches, motels, small shops |
| Suburb | Villas, townhouses, apartments, schools, supermarkets |
| Downtown | Office towers, skyscrapers, hotels, banks, shopping malls |
| Entertainment | Cinemas, recording studios, film studios, theatres, arenas |
| Industrial | Factories, warehouses, assembly plants, power stations |
| Civic | Hospitals, universities, libraries, fire stations, police stations |
| Landmarks | Stadiums, observation towers, convention centres, museums |

Architectural styles: glass towers, brick buildings, concrete offices, rooftop gardens, stepped skyscrapers and twin towers.

### Parking

- Residential driveways and garages.
- Parallel parking along the street.
- Surface lots with marked spaces.
- Multistorey garages downtown.
- Large parking areas around stadiums and malls.
- Loading bays for warehouses and factories.
- Vehicles that actually enter, park and leave. Spaces are limited.

### Decisions (all yes)

| Question | Decision |
|---|---|
| Rebuild existing worlds once for larger plots | Yes, with the user's approval of the result first |
| Grow vertically and horizontally | Both, with expansion space reserved from the start |
| Smaller characters | Yes, about 20% smaller, still readable |
| Skyscrapers only in developed downtowns | Yes |
| Large buildings occupying whole blocks | Yes, occasionally |
| A large or busy folder becoming a complex of buildings | Yes |
| A unique skyline per world | Yes |
| Functional parking with limited spaces | Yes |
| Dedicated entertainment and commercial districts | Yes |
| Animated details: revolving signs, rooftop equipment, lit facades | Yes |

## 3. Tall buildings and visibility

Keep the dramatic skyline and keep street level easy to read. Today a building fades to 40% opacity when it hides a worker, which is not enough for a cluster of towers.

### Smart transparency

| Situation | Behaviour |
|---|---|
| Normal viewing | Buildings fully visible |
| Agent walks behind a tower | The tower fades smoothly |
| Agent works inside a tower | Highlight its entrance and the active floor |
| Several towers hide an agent | All of them fade |
| Pointer over a hidden street | Reveal the street for a moment |
| Following an agent | Keep the view clear automatically |
| Ordinary traffic behind buildings | Buildings stay solid (cars never cause fading, so downtown does not flicker) |

### View modes and rotation

| Mode (V cycles) | Appearance |
|---|---|
| City view (default) | Full buildings, detailed skyline, automatic transparency |
| Street view | Tall buildings cut down to their first few floors |
| Planning view | Footprints, roads, parking, districts and infrastructure |

Q and E rotate the whole world in quarter turns, so a blocking tower can be seen past from another side. Requested 2026-12-21: the turn should play as a short transition, not a snap. With four pre-rendered views this means blending between views (for example a crossfade, or a brief turn of the old view while the new one fades in). The user chose a quick turn plus crossfade (2026-12-21) to try in Harbour City: the old view swings about 18 degrees on the ground plane in the turn's direction and fades out over 0.38 s while the new view turns in from the other side. Reduced motion gives a plain crossfade. `rotate()` and `blend()` in `scripts/showcase/viewer.ts`. Rejected by the user the same day: the fade does not look right, the city must visibly turn. Options under discussion: pre-render in-between angles, render the city live in 3D, or switch to live 3D only during the turn (the pictures already come from three.js models, so the same models and lights can be drawn live). The user chose live 3D during the turn. Prototype built in Harbour City the same day (crossfade removed): on Q or E the part of the city in view is drawn live from the same models, camera angle and lights as the pictures, turns 90 degrees in 0.2 s (0.65 s at first, then 0.4 s and 0.25 s, shortened three times at the user's request, with quicker starts and ends: 40% steady speed blended with a sine ease instead of a cubic ease) around the centre of the screen, then the pictures for the new direction take over. The first and last live frames line up with the pictures; the live frames are a little sharper and have no drop shadows. A press during a turn runs after it. Plan mode, the cutaway and the worker walk still switch at once. `scripts/showcase/turn.ts`; `?slow=10` slows it for review. Approved by the user 2026-12-21 at 0.2 s with this curve. Buildings, roads, bridges, terrain, vehicles and animations all have to respect the direction (four pre-rendered views, see [architecture](city-architecture.md#13-quarter-turn-rotation)).

### Layout that avoids blocked views

- Skyscraper clusters ringed by progressively shorter buildings.
- Wider avenues through downtown.
- Plazas and pedestrian spaces between major towers.
- Setbacks around tall buildings.
- Parks and open spaces that keep sightlines.
- Occasional standalone landmark towers.
- Varied heights even within one block.
- A downtown that reads as a recognisable skyline from a distance.

### Larger worlds

| Property | Change |
|---|---|
| World width and height | 1.5 to 2 times today |
| Total area | 2.25 to 4 times today |
| Building footprints | Vary considerably by purpose |
| Characters | About 20% smaller |
| Road width | Unchanged at first |
| Downtown blocks | Larger, with varied dimensions |
| Districts | More varied sizes and densities |

The ground is painted today into one picture capped at 4096 pixels. It moves to sections that load and draw as needed, so large worlds stay sharp.

### Skyscraper heights

Option B, compressed proportions, was chosen: the drawn height of the tallest towers stands for roughly 25 to 35 floors (the scale study fixes 18 drawn storeys for 40 floors and 30 for 80). Option A (true proportions, a tower filling the screen) and option C (everything under about 15 floors) were declined.

### Decisions (all yes)

1. Smart transparency.
2. Three view modes on V.
3. Quarter-turn rotation on Q and E.
4. Compressed heights, option B.
5. Larger worlds drawn in sections.
6. Lit floors, rooftop helipads, aviation warning lights, antennas and lifts visible through glass.
7. Several downtown clusters in large enough worlds, each with its own skyline and character.

A scale comparison sheet (character, car, road, house, apartments, skyscraper, arena and stadium side by side) came before any change in real worlds. It is the first picture in the [catalogue](buildings.md).

## 4. Urban planning (step 8.6)

### What decides a building

| Factor | Decides |
|---|---|
| Folder contents | Purpose |
| Number of files | Starting size and room to expand |
| District character | Architecture and which types are allowed |
| Agent work | Development level and upgrades |
| World seed | Variation and placement |

The same `src` folder could be a factory in an industrial district and a corporate tower downtown.

### Eleven district characters

| District | Buildings | Density |
|---|---|---|
| Farmland | Barns, silos, farmhouses, greenhouses | Very low |
| Village | Cottages, small shops, local restaurants | Low |
| Residential | Houses, villas, neighbourhood parks | Low |
| Urban residential | Apartments, residential towers, schools | Medium to high |
| Commercial | Shops, malls, hotels, restaurants | High |
| Downtown | Corporate offices, skyscrapers, headquarters | Very high |
| Industrial | Factories, warehouses, processing plants | Medium |
| Entertainment | Studios, cinemas, theatres, arenas, stadiums | Medium |
| Education | Schools, universities, research campuses | Medium |
| Civic | Hospitals, police and fire stations, museums | Medium |
| Waterfront | Harbour facilities, hotels, restaurants, warehouses | Varies |

Boundaries are soft (a residential street can have a bakery, a restaurant or a school). A district's character is permanent: a rich farming district becomes a modern agricultural region, never a downtown.

### Folder buildings (preferences, not rules)

| Folder or content | Possible buildings |
|---|---|
| Project root | Town hall, city hall, headquarters |
| `src`, `app` | Offices, workshops, corporate towers |
| `server`, `backend`, `api` | Offices, data centres, industrial facilities |
| `client`, `frontend`, `ui` | Design studios, commercial buildings, offices |
| `components` | Workshops, shops, small offices |
| `shared`, `lib`, `core` | Research centres, office complexes |
| `docs`, `wiki` | Libraries, archives, educational buildings |
| `assets`, `images`, `media` | Studios, galleries, production facilities |
| `tests`, `spec`, `e2e` | Laboratories, testing facilities |
| `scripts`, `tools` | Garages, engineering workshops |
| `data`, `database` | Warehouses, data centres |
| `config`, `settings` | Administrative buildings |
| `packages`, modules | Commercial or industrial complexes |

District fit and free space still apply.

### Supporting buildings

Independent of folders, built as the city needs them: houses and apartments, restaurants, hotels, malls, hospitals, police and fire stations, schools, universities, arenas, stadiums, museums, landmarks, parking, parks and squares. In a developed city they outnumber folder buildings, so 100 code folders never look like 100 offices.

### Demand from development

| Development | Creates demand for |
|---|---|
| New offices | Housing, restaurants, parking |
| New factories | Worker housing, warehouses, freight |
| More houses | Schools, shops, healthcare |
| Larger population | Hospitals, police, fire stations |
| Prosperous downtown | Hotels, entertainment, landmarks |
| Large industrial district | Logistics, truck parking |
| Stadium | Large parking areas, public transport |

Residents travel from home to work in the morning, visit shops in the day and go home in the evening. Population is simulated in aggregate (groups), not one person at a time.

### Plot classes

| Class | Sizes | Suits |
|---|---|---|
| Tiny | 1 × 1, 1 × 2 | Cottages, kiosks, small shops |
| Small | 2 × 2, 2 × 3 | Houses, restaurants, workshops |
| Medium | 3 × 3, 3 × 4 | Apartments, offices, clinics |
| Large | 4 × 4, 4 × 5 | Hotels, towers, schools |
| Extra large | 5 × 5, 5 × 7 | Hospitals, malls, factories |
| Campus | 6 × 8, 8 × 9 | Universities, stadiums, industrial complexes |
| Special | Planned one by one | Airports, ports, major landmarks |

### Growing on a plot (example: a 4 × 4 plot)

| Level | Building | Rest of the plot |
|---|---|---|
| 0 | 1 × 2 | Grass, trees |
| 1 | 2 × 2 | Garden, driveway |
| 2 | 2 × 3 | Parking, landscaping |
| 3 | 3 × 3 | Parking, extensions |
| 4 | 4 × 4 or taller | Integrated facilities |

Reserved land looks like usable property from the start. When the plot is full a building can, in order: grow taller, take an adjoining reserved plot, build an annex nearby, or open a second campus elsewhere. Existing buildings and roads stay where they were built.

### Upgrade paths (five levels, 0 to 4)

| Family | 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| Residential | Cottage | House | Detached house | Villa | Luxury estate |
| Urban housing | Small flats | Apartments | Mid-rise | High-rise | Residential towers |
| Office | Small office | Office block | Corporate building | Tower | Skyscraper complex |
| Commercial | Shop | Retail store | Shopping plaza | Mall | Commercial centre |
| Industrial | Shed | Workshop | Factory | Large plant | Industrial campus |
| Education | Classroom | School | Academy | College | University campus |
| Healthcare | Clinic | Medical centre | Hospital | Large hospital | Medical campus |
| Entertainment | Small venue | Theatre | Cinema complex | Arena | Stadium complex |
| Agriculture | Small barn | Farmhouse | Farm complex | Mechanised farm | Agricultural estate |
| Hospitality | Guesthouse | Motel | Hotel | Luxury hotel | Grand resort |

These are possible paths, not a forced ladder: a small shop can stay a small shop and become a very well developed one. A building keeps its architectural identity as it grows (keep the facade, add floors, add wings or a modern extension). Upgrades never feel like swapping one building for a random other.

### What drives growth

Today work is counted in edits (`shared/work.ts`):

| Level | Folder edits | District edits |
|---|---:|---:|
| 0 | 0 | 0 |
| 1 | 10 | 40 |
| 2 | 40 | 150 |
| 3 | 120 | 500 |
| 4 | 300 | 1,200 |

These become four separate measures:

| Measure | Based on | Affects |
|---|---|---|
| Size | Files and folder complexity | Building capacity |
| Development | Agent work done | Upgrades |
| Prosperity | District activity and occupancy | Supporting buildings and amenities |
| Population | Housing and job capacity | Services and traffic |

A huge imported repository can start with large but modest buildings. A small, heavily worked project can grow beautiful, highly upgraded neighbourhoods.

### Planning principles

- Downtown grows around major junctions and transport links.
- Skyscrapers come in clusters, stepping down in height around them.
- Industry favours flatter outskirts, highways and harbours.
- Homes favour quiet roads, parks and waterfronts.
- Stadiums and convention centres need space and good road access.
- Universities get campus grounds.
- Hospitals get accessible entrances and ambulance bays.
- Large developments reserve parking and loading.
- Landmarks get breathing room and clear sightlines.

Some worlds grow one dominant downtown, others several smaller centres on different islands.

### Architectural personality per world

| Personality | Look |
|---|---|
| Traditional | Brick, stone, pitched roofs |
| Contemporary | Glass, concrete, clean geometry |
| Coastal | Bright colours, terraces, waterfront architecture |
| Industrial | Steel, exposed structure, warehouses |
| Green | Rooftop gardens, solar panels, planted terraces |
| Metropolitan | Dense towers, skybridges, mixed use |
| Experimental | Curved and twisting towers, unusual landmarks |

Mix: 60% dominant style, 30% complementary styles, 10% unusual or experimental.

### Decisions (all yes except 14)

| # | Question | Decision |
|---|---|---|
| 1 | All eleven district characters | Yes |
| 2 | Supporting buildings independent of folders | Yes |
| 3 | Simulated population and employment | Yes |
| 4 | Population and demand choose supporting buildings | Yes |
| 5 | Supporting buildings can outnumber folder buildings | Yes |
| 6 | Houses and apartments hold simulated residents | Yes |
| 7 | Reserve expansion space at first construction | Yes |
| 8 | Annexes and second campuses | Yes |
| 9 | Keep architectural identity through upgrades | Yes |
| 10 | A personality per world | Yes |
| 11 | Several downtowns in large worlds | Yes |
| 12 | Visible ageing and renovation | Yes, subtly |
| 13 | Visible crews build supporting buildings too | Yes |
| 14 | Inactive districts decline or lose levels | **No**: earned development is permanent |
| 15 | Dashboard of population, jobs and development | Yes |

**Direction: B, a living city, with selected features from C.** Agent work is why the city grows; residents, businesses, services and traffic give it a life of its own. (A, a plain codebase visualiser, and C, a full city simulation, were declined.)

## 5. Simulation features brought in from C

Starting values below are for balancing later.

### Residents and jobs

| Building | Residents | Jobs |
|---|---:|---:|
| Small house | 2 to 5 | 0 |
| Villa | 3 to 8 | 0 |
| Apartment building | 30 to 150 | 2 to 10 |
| Residential tower | 150 to 500 | 5 to 20 |
| Office | 0 | 20 to 100 |
| Skyscraper | 0 | 200 to 800 |
| Factory | 0 | 50 to 300 |
| Hospital | 0 | 100 to 500 |
| University | Students and staff housing | 100 to 400 |

Thousands of residents are simulated statistically; a representative number appear as people and vehicles.

### Demand

| Demand | Rises when |
|---|---|
| Residential | Jobs outnumber workers |
| Commercial | Residents lack nearby shops and services |
| Industrial | Businesses need goods and supplies |
| Education | Population and skilled jobs grow |
| Healthcare | Medical facilities reach capacity |
| Entertainment | Population and prosperity grow |
| Transport | Commutes lengthen and congestion grows |

The city answers demand when agent work has earned development. Example: a new office tower with 400 jobs leads over time to two apartment buildings, restaurants, a parking garage and a bus route.

### Economy

Commercial revenue, industrial production, residential spending, imports and exports, infrastructure spending, district prosperity and city wealth. Prosperous areas get better landscaping, premium businesses, renovations and public works. Fully automatic: no taxes, budgets or loans to manage, no bankruptcy. A weak economy can never stop an agent working or a real folder getting its building. The user approved a real in-world currency (see the ledger in [architecture](city-architecture.md#10-idle-behaviour-and-ledger)).

### Supply chains

```text
Farms ----------+
                +-- Factories -- Warehouses -- Shops
Harbour --------+       |                        |
                        |                        v
                        +-- Exports          Residents
```

| From | To | Vehicle |
|---|---|---|
| Farm | Food processing plant | Agricultural truck |
| Harbour | Warehouse | Container truck |
| Factory | Warehouse | Freight truck |
| Warehouse | Shopping mall | Delivery van |
| Bakery | Restaurant | Small delivery van |
| Construction depot | Building site | Construction truck |
| Factory | Harbour | Export truck |
| Outside world | City | Freight and delivery vehicles |

### Public transport, by size of place

| Development | Transport |
|---|---|
| Small settlement | Walking, bicycles, occasional cars |
| Village | Local buses |
| Town | Regular bus routes, taxis, school buses |
| City | Several bus lines, intercity buses |
| Large city | Trams, commuter trains |
| Metropolis | Metro, elevated rail, express trains |
| Island regions | Passenger ferries |
| International city | Airport connections |

Routes have real stops, terminals, timetables and passenger demand. Agents can choose to walk, drive, take a bus or a train by destination. Railway corridors and station sites are reserved when a world is planned, even though trains come much later.

### A typical day

| Time | Activity |
|---|---|
| 5 to 7 AM | Deliveries, rubbish collection, early commuters |
| 7 to 10 AM | Morning rush, school buses |
| 10 AM to 12 PM | Commercial traffic, freight |
| 12 to 2 PM | Lunch traffic, busy restaurants |
| 2 to 5 PM | School pickups, deliveries |
| 5 to 8 PM | Evening rush |
| 8 to 11 PM | Restaurants, entertainment, taxis |
| 11 PM to 5 AM | Light traffic, night shifts, freight |

Local clock by default, with an optional faster city clock to watch a whole day.

### Public services and emergencies

| Facility | Role |
|---|---|
| Hospital | Ambulances, healthcare coverage |
| Police station | Patrol cars, incident response |
| Fire station | Fire engines, rescue vehicles |
| School | School buses, education coverage |
| University | Skilled workforce, research |
| Sanitation depot | Rubbish collection |
| Maintenance depot | Road repairs, municipal vehicles |

Rare, small, non-destructive incidents (a breakdown, a minor fire, a medical call): vehicles leave the station, drive through traffic, respond and return. They never damage codebase buildings. Approved by the user.

### Utilities

| Utility | Infrastructure |
|---|---|
| Electricity | Power plants, substations, transmission lines and pylons |
| Renewable energy | Wind farms, solar farms, hydroelectric dams |
| Water | Water towers, reservoirs, pumping stations |
| Waste | Recycling centres, sanitation depots |
| Communications | Radio towers, telecom masts, data centres |
| Fuel | Petrol stations, charging stations |
| Drainage | Canals, retention ponds, treatment plants |

Capacity and demand per district. Detailed pipe networks can wait.

### Pedestrian life

Residents walk between buildings, wait at bus stops, use zebra crossings, visit parks and squares, enter restaurants and malls, attend schools and universities, gather outside stadiums, walk waterfront promenades and cycle through residential streets. They stay clearly secondary to agents, who keep crowns, indicators, names and expressions, so agents are always easy to find.

### Land value

Depends on waterfront access, parks, transit access, nearby jobs, schools and healthcare, congestion, noise and industry, and nearby landmarks. It shapes future development and cosmetic renovation (luxury villas, rooftop gardens, pools and landscaped streets in high-value areas; bigger warehouses and logistics in industrial ones). Earned levels are never lost.

### Environment and weather

Industrial smoke, air pollution, traffic noise, green space, tree planting, renewable energy, water quality and cleanliness. An industrial world looks and feels different from a green coastal one.

| Weather | Effect |
|---|---|
| Rain | Wet roads, reflections, umbrellas |
| Fog | Shorter visibility |
| Snow | White roofs, snowploughs |
| Wind | Moving trees, flags and turbines |
| Heat | Busy parks, air-conditioning units |
| Storms | Lightning, slower traffic |

Added gradually. **Still to discuss with the user:** how natural weather coexists with the existing agent-driven weather effects.

### Events

| Place | Event |
|---|---|
| Stadium | Football match |
| Arena | Concert |
| Convention centre | Exhibition |
| University | Graduation |
| Theatre | Evening performance |
| Park | Festival |
| Harbour | Major cargo arrival |
| Downtown | Parade or celebration |
| Airport | Busy holiday period |

Events bring temporary traffic, crowds, parking demand and lighting (a stadium lights up at night, buses arrive, spectators stream in). Approved by the user.

### Construction and municipal work (high priority)

Construction companies with depots, concrete mixers, excavators, tower cranes, material deliveries, scaffolding and fencing, road crews, diversions, demolition crews clearing rubble, renovation of older buildings, and towers rising floor by floor. Large buildings take visibly longer than houses. Agent work counts at once even while the visible build catches up.

### Dashboard and overlays

A collapsible dashboard: population, employment, businesses, buildings, districts, active vehicles, public transport, traffic flow, electricity and water capacity, prosperity. Optional overlays: population density, congestion, district boundaries, land value, public transport, electricity and water coverage, pollution, agent activity and development levels. The default view stays clean.

### Regional connections (much later)

Cargo ships between project islands, passenger ferries, flights between airports, trade in simulated goods, regional specialisations and tourism. Simulated only: no project file or code ever moves between projects. Approved by the user.

### Left out on purpose

| Feature | Why |
|---|---|
| Manual taxation | Management work |
| Bankruptcy | Could undo earned development |
| Individual citizen finances | Too much simulation |
| Politics | Unrelated to agent work |
| Destructive natural disasters | Conflicts with permanent worlds |
| Mandatory city management | The city runs itself |
| Simulating every citizen | Too slow in large cities |
| Permanent economic decline | Conflicts with the progression rules |

### Three permanent principles

1. Real coding work drives permanent development.
2. The city manages itself with no input from the user.
3. Simulation never blocks real agent work or destroys earned progress.

### The user's answers

| Question | Answer |
|---|---|
| Keep developing while agents are idle? | No. Only daily activity continues; permanent growth waits for agent work |
| A real in-world currency with revenue and spending? | Yes |
| Occasional emergencies and special events? | Yes |
| Worlds trading and communicating? | Yes, simulated only, much later |

## 6. City structure and spacing (approved 2026-12-20)

Raised by the user after approving the demo: in Harbour City, industry and suburbs sit directly against downtown, and every block is filled. Real cities have structure: zones in sensible places, distance and buffers between incompatible uses, and plenty of land left open. Today `shared/masterPlan.ts` ranks districts by distance from the start, picks industrial estates from any non-city district with no spacing rule, and lays streets and plots across every district. This applies from step 8.6B (geography and permanent plots) onwards. The demo stays as approved; it is an exhibition of designs, not a city plan.

### Rings and corridors

Each centre is planned from the inside out, then bent by the coast, hills and main roads (real cities mix rings with sectors along transport routes).

| Ring | What goes there |
|---|---|
| Core | Downtown towers around the main junction, central station, civic buildings |
| Inner ring | Commercial streets, urban residential, hospital, hotels, entertainment |
| Middle ring | Residential neighbourhoods, schools, parks, the university campus |
| Outer ring | Suburbs, larger lots, supermarkets, low density |
| Outskirts | Industry, logistics, utilities, harbour, airport, rail yards |
| Countryside | Farmland, villages, forest, open land between settlements |

### Minimum distances (road cells; one cell is 3 tiles; to tune on a plan sheet)

| Use | Rule |
|---|---|
| Industrial district | At least 6 cells from the downtown edge and 3 from any home, with a buffer between |
| Heavy industry, power plant, recycling, water treatment | Outskirts only, at least 8 cells from homes, downwind side where the world has a prevailing wind |
| Harbour (cargo) | On the coast, at least 6 cells from the downtown edge, with its own freight road that avoids residential streets; a waterfront promenade or hotels can sit between it and the city |
| Airport | Far outskirts or its own island, at least 15 cells from downtown, no homes within 6 cells of the runway ends, runway pointing away from the towers; linked by highway and later rail |
| Central rail station | Edge of downtown; tracks run in corridors along district edges, never cutting through blocks |
| Freight rail yard | In the industrial district, next to the harbour or highway |
| Stadium, arena | Edge of downtown or the entertainment district, on a main road, with parking and transit |
| Hospital | Central and reachable from main roads, away from industry |
| University | Its own campus near residential, away from industry |
| Village | Separated from the city by at least 8 cells of farmland or forest |

### Buffers

Between incompatible zones: a green belt, park, tree line, sports fields, warehouses stepping down to workshops, or a main road with planting. Never a factory facing a house across one street.

### Land left open

Not every cell is built. Each world keeps permanent open land that no development may take:

| Area | Built share of its land (to tune) |
|---|---|
| Downtown | 75 to 85% |
| Commercial, urban residential | 60 to 70% |
| Residential, suburbs | 45 to 55% (gardens, parks) |
| Industrial | 50 to 60% (yards, lorries) |
| Villages | 25 to 35% |
| Farmland | 5 to 10% (fields) |
| Whole world | 25 to 35% stays natural: forest, hills, coast, wetlands, green belts |

Plus parks and squares inside every centre, and open countryside between settlements.

### How it is checked

A plan sheet first: one generated world drawn as zones with distances and buffers marked, for the user's review, before any town uses it. Tests then enforce every minimum distance and open-land share on many seeds.

## Still open

| Question | Where |
|---|---|
| Natural weather next to agent-driven weather | Section 5, before step 14 |
| Which agent work travels by air | Step 17 |
| Balancing every number marked as a starting value | With each system |
