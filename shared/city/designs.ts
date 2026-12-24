type Option = [name: string, plot: string, model: string, house?: [string, number, string?]];
type Row = [kind: string, zoom: number, ...options: Option[]];
export const sheets: [string, string, Row[]][] = [
  ['neighbourhood', 'Homes and shops', [
    ['House', 2, ['Cottage', '1 × 1', 'cottagePlot', ['a', 0.72]], ['Narrow townhouse', '1 × 1', 'cottagePlot', ['k', 0.87, 'variation-b']], ['Solar cottage', '2 × 1', 'longPlot', ['b', 0.82, 'variation-a']]],
    ['Villa', 1.8, ['Dormer villa', '2 × 2', 'villaPlot', ['t', 1.19]], ['Split-level villa', '3 × 2', 'broadPlot', ['n', 1.44, 'variation-c']], ['Hipped roof villa', '2 × 2', 'villaPlot', ['f', 1.28, 'variation-a']]],
    ['Shop', 2, ['Brick bakery', '2 × 1', 'bakery'], ['Solar market', '2 × 2', 'market'], ['Roadside diner', '2 × 2', 'diner']],
  ]],
  ['downtown', 'Apartments and offices', [
    ['Apartments', 1.65, ['Brick balconies', '2 × 3', 'flats'], ['Sandstone walk-up', '3 × 2', 'tenement'], ['Garden terraces', '2 × 3', 'gardenFlats']],
    ['Office', 1.33, ['Glass block', '3 × 3', 'office'], ['Brick courtyard', '4 × 3', 'courtOffice'], ['Crescent offices', '4 × 3', 'crescent']],
  ]],
  ['skyline', 'Downtown skylines', [
    ['Skyscraper', 1.05, ['Stepped crown', '3 × 3', 'tower'], ['Harbour rotunda', '3 × 3', 'roundTower'], ['Vertical gardens', '3 × 3', 'gardenTower']],
    ['Landmark tower', 1, ['Helipad tower', '4 × 4', 'landmark'], ['Skybridge twins', '5 × 3', 'twins'], ['Twisting tower', '4 × 4', 'twist']],
  ]],
  ['venues', 'Studios and sports venues', [
    ['Studio', 1, ['Film lot', '5 × 4', 'studio'], ['Converted mill', '4 × 3', 'mill'], ['Broadcast centre', '5 × 3', 'broadcast']],
    ['Arena', 0.93, ['Domed arena', '5 × 5', 'arena'], ['Brick fieldhouse', '6 × 4', 'fieldHouse'], ['Wave roof', '6 × 4', 'wave']],
    ['Stadium', 0.64, ['Gridiron', '8 × 6', 'scaleStadium'], ['Local grandstands', '7 × 5', 'stands'], ['Oval bowl', '9 × 7', 'oval']],
  ]],
];

// The recipe number belongs to the model. Reordering a row must never change its ID or art.
type Variant = [name: string, width: number, depth: number, recipe: 0 | 1 | 2];
type DistrictRow = [key: string, kind: string, zoom: number, a: Variant, b: Variant, c: Variant];
export const districts: [string, string, DistrictRow[]][] = [
  ['commerce', 'Hotels, shopping and dining', [
    ['hotel', 'Hotel', 1.08, ['Old town inn', 3, 2, 0], ['Poolside resort', 5, 4, 1], ['Lantern hotel', 4, 3, 2]],
    ['mall', 'Shopping mall', 0.81, ['Covered arcade', 4, 3, 0], ['Skylight mall', 6, 4, 1], ['Garden promenade', 7, 5, 2]],
    ['food', 'Restaurant', 1.46, ['Corner trattoria', 2, 2, 0], ['Courtyard café', 3, 2, 1], ['Floating canopy', 4, 3, 2]],
  ]],
  ['civic', 'Health and education', [
    ['hospital', 'Hospital', 0.89, ['Neighbourhood hospital', 3, 3, 0], ['Emergency centre', 5, 4, 1], ['Medical campus', 7, 5, 2]],
    ['school', 'School', 0.94, ['Bell tower school', 3, 2, 0], ['Primary school', 4, 3, 1], ['Sports academy', 6, 5, 2]],
    ['university', 'University', 0.7, ['Classical college', 5, 3, 0], ['Science faculty', 6, 5, 1], ['University quad', 8, 6, 2]],
  ]],
  ['services', 'Emergency services', [
    ['police', 'Police station', 1.18, ['Town precinct', 2, 2, 0], ['District station', 4, 3, 1], ['Central headquarters', 5, 4, 2]],
    ['fire', 'Fire station', 1.14, ['Brick engine house', 3, 2, 0], ['Rescue station', 4, 3, 1], ['Regional fire hall', 5, 4, 2]],
  ]],
  ['industry', 'Industrial districts', [
    ['factory', 'Factory', 0.9, ['Textile works', 4, 3, 0], ['Assembly plant', 5, 4, 1], ['Process plant', 6, 5, 2]],
    ['warehouse', 'Warehouse', 0.87, ['Freight shed', 3, 2, 0], ['Cold storage', 5, 3, 1], ['Distribution hub', 7, 5, 2]],
    ['campus', 'Industrial campus', 0.62, ['Mill yard', 6, 4, 0], ['Solar works', 8, 5, 1], ['Tank terminal', 9, 7, 2]],
  ]],
  ['culture', 'Arts and exhibitions', [
    ['museum', 'Museum', 0.95, ['Antiquities hall', 4, 3, 0], ['Spiral gallery', 5, 4, 1], ['Sculpture pavilion', 6, 5, 2]],
    ['theatre', 'Theatre', 1.01, ['Marquee cinema', 3, 2, 0], ['Grand theatre', 4, 3, 1], ['Shell opera house', 6, 4, 2]],
    ['expo', 'Convention centre', 0.69, ['Market hall', 5, 3, 0], ['Exhibition halls', 7, 5, 1], ['Glass concourse', 8, 6, 2]],
  ]],
  ['parking', 'Parking and landmarks', [
    ['garage', 'Parking garage', 0.99, ['Open decks', 3, 2, 0], ['Planted garage', 4, 3, 1], ['Spiral ramp', 6, 4, 2]],
    ['lot', 'Surface parking', 0.9, ['Street lot', 3, 2, 0], ['Tree-lined lot', 5, 3, 1], ['Solar car park', 7, 4, 2]],
    ['icon', 'Architectural landmark', 1.04, ['Clock tower', 2, 2, 0], ['Harbour arch', 5, 3, 1], ['Sky garden', 4, 4, 2]],
  ]],
];

// Approved in 8.6C after the original Harbour City exhibition.
export const additions = [
  ['research', 'Research and records', [
    ['lab', 'Laboratory', 1.35, ['Brick test house', 3, 3, 0], ['Skybridge labs', 4, 3, 1], ['Observatory', 4, 4, 2]],
    ['library', 'Library or archive', 1.35, ['Portico library', 3, 3, 0], ['Lantern reading room', 3, 3, 1], ['Garden archive', 4, 4, 2]],
    ['data', 'Data centre', 1.2, ['Fibre exchange', 3, 3, 0], ['Cooling court', 4, 4, 1], ['Solar server halls', 5, 4, 2]],
  ]],
  ['works', 'Workshops and civic buildings', [
    ['workshop', 'Workshop or garage', 1.75, ['Coach house', 2, 2, 0], ['Service garage', 3, 2, 1], ['Northlight works', 3, 3, 2]],
    ['admin', 'Administrative building', 1.5, ['Borough office', 2, 2, 0], ['Records bureau', 3, 3, 1], ['Terrace offices', 4, 3, 2]],
    ['hall', 'Town hall or headquarters', 1.1, ['Clock hall', 3, 3, 0], ['Capitol square', 4, 4, 1], ['Beacon headquarters', 5, 4, 2]],
  ]],
  ['farm', 'Farmsteads', [
    ['barn', 'Barn', 1.8, ['Red hayloft', 2, 2, 0], ['Long timber barn', 3, 3, 1], ['Solar dairy', 3, 3, 2]],
    ['silo', 'Silo', 1.8, ['Grain bin', 2, 2, 0], ['Twin silos', 2, 2, 1], ['Grain elevator', 3, 3, 2]],
    ['farmhouse', 'Farmhouse', 1.8, ['Porch cottage', 2, 2, 0], ['Orchard house', 3, 3, 1], ['Courtyard ranch', 3, 3, 2]],
  ]],
  ['village', 'Market gardens and village streets', [
    ['greenhouse', 'Greenhouse', 1.8, ['Cold frames', 2, 2, 0], ['Hoop houses', 3, 3, 1], ['Palm house', 3, 3, 2]],
    ['church', 'Church', 2, ['White chapel', 1, 2, 0], ['Stone bell tower', 2, 2, 1], ['Folded roof', 2, 2, 2]],
    ['motel', 'Motel', 2, ['Sunset lodge', 2, 2, 0], ['Blue balcony', 2, 2, 1], ['Palm court', 2, 2, 2]],
  ]],
] as const satisfies typeof districts;

// Step 12: what farms grow is made into food here (docs/goods.md). Listed by themselves, last in the
// catalogue, so everything that was approved before keeps its number.
export const works = [
  ['goods', 'Food plants', [
    ['foodPlant', 'Food plant', 1.6, ['Flour mill', 2, 2, 0], ['Creamery', 3, 2, 1], ['Cannery', 3, 3, 2]],
  ]],
  // Step 13 (docs/utilities.md). The first three have a plot of their own in every plan.
  ['utilities', 'Power, water and recycling', [
    ['power', 'Power station', 0.86, ['Brick turbine hall', 6, 6, 0], ['Sun and wind park', 6, 6, 1], ['Cooling towers', 6, 6, 2]],
    ['waterworks', 'Water works', 1.04, ['Pump house', 5, 5, 0], ['Round basins', 5, 5, 1], ['Green reservoir', 5, 5, 2]],
    ['recycling', 'Recycling centre', 1.3, ['Sorting yard', 4, 4, 0], ['Sorting hall', 4, 4, 1], ['Garden hall', 4, 4, 2]],
    ['substation', 'Substation', 1.9, ['Open yard', 2, 2, 0], ['Switch house', 2, 2, 1], ['Planted wall', 2, 2, 2]],
  ]],
  // Step 15 (docs/events.md): the stadiums that hold the most.
  ['grounds', 'Big stadiums', [
    ['grounds', 'Stadium', 0.6, ['Grand bowl', 10, 9, 0]],
    ['wingl', 'Stadium parking', 0.7, ['Left wing, long', 12, 5, 0], ['Left wing', 11, 5, 1], ['Left wing, short', 7, 5, 2]],
    ['wingr', 'Stadium parking', 0.7, ['Right wing, long', 12, 5, 0], ['Right wing', 11, 5, 1], ['Right wing, short', 7, 5, 2]],
    ['sidel', 'Stadium parking', 0.8, ['Left side', 9, 4, 0], ['Left side, small', 8, 3, 1]],
    ['sider', 'Stadium parking', 0.8, ['Right side', 9, 4, 0], ['Right side, small', 8, 3, 1]],
    ['frontl', 'Stadium parking', 0.9, ['Left of the main walk', 5, 3, 0], ['Left of the main walk, small', 4, 3, 1]],
    ['frontr', 'Stadium parking', 0.9, ['Right of the main walk', 5, 3, 0], ['Right of the main walk, small', 4, 3, 1], ['Right of a narrow walk', 3, 3, 2]],
    ['midl', 'Stadium parking', 0.75, ['Left wing, middling', 10, 5, 0]],
    ['midr', 'Stadium parking', 0.75, ['Right wing, middling', 10, 5, 0]],
    ['ballpark', 'Stadium', 0.6, ['Ballpark', 10, 9, 0]],
    ['football', 'Stadium', 0.6, ['Football ground', 10, 9, 0]],
  ]],
] as const satisfies [string, string, [key: string, kind: string, zoom: number, ...Variant[]][]][];

export const allDistricts = [...districts, ...additions];
