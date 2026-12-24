// The vehicles of the new cities (step 9): where each kind drives, the colours it comes in, and how
// their one sheet of pictures is laid out. scripts/render/carModels.ts makes them,
// scripts/render-vehicles.ts draws the sheet, client/city/vehicle.ts shows it.
//
//   a heading   1 of 16, 22.5 degrees apart: 0 drives towards +y, 4 towards +x (tiles)
//   a row       one vehicle in one colour: a frame for each heading, all of one size

export type Area = 'farm' | 'village' | 'homes' | 'city' | 'industry' | 'services';
export type Paint = 'white' | 'silver' | 'graphite' | 'black' | 'blue' | 'red' | 'green' | 'sand' | 'yellow' | 'orange';
export type VehicleKind = {
  id: string; name: string; areas: Area[];
  paints: Paint[];
  later?: number; // not among the everyday cars: buses (step 11) have their lines, the rest come in this step of the plan
};

export const HEADINGS = 16;
// Drawn this much bigger than on the sheet, to look right beside the people, but no wider than its half of the street.
// Where it drives and parks goes by the sheet's own size.
const BIGGER = 1.15, WIDEST = 0.8; // WIDEST: tiles
export const drawnAt = (wide: number): number => Math.max(1, Math.min(BIGGER, WIDEST / wide));
export const SHARP = 4; // the sheet's pixels for each of the town's: twice as sharp as the buildings
const v = (id: string, name: string, areas: Area[], paints: Paint[], later?: number): VehicleKind => ({ id, name, areas, paints, ...(later ? { later } : {}) });

export const VEHICLES: VehicleKind[] = [
  v('sedan', 'Sedan', ['village', 'homes', 'city'], ['white', 'silver', 'black', 'blue', 'red']),
  v('hatchback', 'Hatchback', ['village', 'homes', 'city'], ['white', 'red', 'graphite', 'orange']),
  v('sports', 'Sports car', ['homes', 'city'], ['red', 'black', 'yellow']),
  v('suv', 'SUV', ['homes', 'city'], ['white', 'graphite', 'blue', 'sand']),
  v('suv-large', 'Large SUV', ['homes', 'city'], ['black', 'silver', 'green']),
  v('van', 'Van', ['village', 'homes', 'city', 'industry'], ['white', 'graphite', 'blue']),
  v('pickup', 'Pickup', ['farm', 'village', 'homes'], ['red', 'silver', 'green', 'black']),
  v('pickup-work', 'Work pickup', ['farm', 'village', 'industry'], ['white']),
  v('taxi', 'Taxi', ['city'], ['yellow']),
  v('delivery', 'Delivery truck', ['village', 'city', 'industry'], ['blue', 'red', 'green']),
  v('flatbed', 'Flatbed truck', ['farm', 'industry'], ['red', 'graphite']),
  v('rubbish', 'Rubbish truck', ['homes', 'city'], ['green']),
  v('tanker', 'Tanker', ['industry'], ['blue', 'red']),
  v('container', 'Container truck', ['industry'], ['blue', 'red', 'white']),
  v('tractor', 'Tractor', ['farm'], ['green', 'blue']),
  v('tractor-shovel', 'Tractor with a shovel', ['farm'], ['green']),
  v('harvester', 'Harvester', ['farm'], ['green', 'red']),
  v('bus', 'City bus', ['village', 'city'], ['blue', 'red'], 11),
  v('bus-school', 'School bus', ['homes'], ['yellow'], 11),
  v('police', 'Police car', ['services'], ['black'], 13),
  v('ambulance', 'Ambulance', ['services'], ['white'], 13),
  v('fire-engine', 'Fire engine', ['services'], ['red'], 13),
  v('snowplough', 'Snowplough', ['services'], ['orange'], 14),
  // Only for building sites (shared/city/siteTrucks.ts), and how two of them look with a load or without.
  v('tipper', 'Tipper truck', ['services'], ['yellow'], 16),
  v('tipper-full', 'Tipper truck, loaded', ['services'], ['yellow'], 16),
  v('mixer', 'Concrete mixer', ['services'], ['blue'], 16),
  v('flatbed-empty', 'Flatbed truck, empty', ['services'], ['red', 'graphite'], 16),
];

export const rowId = (id: string, paint: Paint) => `${id}/${paint}`;
export const vehicleModel = (id: string, paint: Paint) => `car-${id}-${paint}`; // its name among the made models

// Where a row's frames are on the sheet, in its pixels, where the vehicle's middle is in each frame, and in tiles:
// its size and its lamps (how far to the side, up, and ahead of the middle).
export type Lamp = [side: number, up: number, ahead: number];
export type VehicleRow = { at: [x: number, y: number][]; width: number; height: number; midX: number; midY: number; long: number; wide: number; head: Lamp; tail: Lamp };
export type VehicleSheet = Record<string, VehicleRow>;
