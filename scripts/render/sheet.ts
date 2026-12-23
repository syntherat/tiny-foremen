// The parts sheet: every piece of the modern world, by section, for the user to approve
// before any layout work (see docs/art.md, "The modern kits"). Single pieces first, then a few
// small scenes that show how they fit together.

import { EXPRESSIONS, MOVES as NEW_MOVES } from './people.ts';
import type { Job, Kit, Piece } from './scene.ts';
import { BAY_PICTURES } from '../../shared/city/bays.ts';
import { CROSSING_POSTS } from '../../shared/city/barriers.ts';
import { BUS_PICTURES } from '../../shared/city/buses.ts';
import { HYDRANT_PICTURES } from '../../shared/city/hydrants.ts';
import { RULE_PICTURES } from '../../shared/city/junctions.ts';
import { AVENUE_PICTURES } from '../../shared/modernRoads.ts';
import { allModernPictures, CITY_TRACTOR } from '../../shared/modernLooks.ts';

export type Item = { job: Job; label: string; big?: boolean };
export type Section = { key: string; title: string; note: string; items: Item[] };

const one = (kit: Kit, model: string, label = model, more: Partial<Piece> = {}, turn = 0): Item => ({
  job: { id: idOf(kit, model, more, turn), pieces: [{ kit, model, ...more }], turn },
  label,
});
function idOf(kit: Kit, model: string, more: Partial<Piece>, turn: number): string {
  const parts = [kit, model, more.skin, more.anim ?? more.move, more.anim || more.move ? Math.round((more.t ?? 0) * 100) : undefined, more.face, turn ? `t${turn}` : undefined];
  return parts.filter((p) => p !== undefined && p !== '').join('-');
}
const many = (kit: Kit, models: string[]) => models.map((m) => one(kit, m));
const letters = (from: string, to: string) =>
  Array.from({ length: to.charCodeAt(0) - from.charCodeAt(0) + 1 }, (_, i) => String.fromCharCode(from.charCodeAt(0) + i));

// Small scenes. Road tiles are 1 by 1 road units, centred on whole numbers.
const scene = (id: string, label: string, pieces: Piece[]): Item => ({ job: { id: `scene-${id}`, pieces }, label, big: true });
const road = (model: string, x: number, z: number, turn = 0): Piece => ({ kit: 'roads', model, x, z, turn });
const car = (model: string, x: number, z: number, turn = 0): Piece => ({ kit: 'cars', model, x, z, turn, y: 0.05 });
const gravelAt = (model: string, x: number, z: number, turn = 0): Piece => ({ kit: 'made', model, x, z, turn });
const at = (kit: Kit, model: string, x: number, z: number, turn = 0, more: Partial<Piece> = {}): Piece => ({ kit, model, x, z, turn, ...more });

const ROADS = [
  'road-straight', 'road-straight-half', 'road-bend', 'road-bend-sidewalk', 'road-bend-square', 'road-curve', 'road-curve-pavement',
  'road-crossing', 'road-crossroad', 'road-crossroad-line', 'road-crossroad-path', 'road-intersection', 'road-intersection-line',
  'road-intersection-path', 'road-curve-intersection', 'road-roundabout', 'road-split', 'road-side', 'road-side-entry', 'road-side-exit',
  'road-end', 'road-end-round', 'road-driveway-single', 'road-driveway-double', 'road-square', 'road-slant', 'road-slant-high',
  'road-slant-curve', 'road-slant-flat', 'road-slant-flat-curve', 'road-slant-flat-high', 'road-bridge',
];
const ROAD_BARRIERS = ['road-straight-barrier', 'road-bend-barrier', 'road-crossroad-barrier', 'road-intersection-barrier', 'road-roundabout-barrier', 'road-slant-barrier', 'road-end-barrier'];
const STREET = [
  'light-square', 'light-square-double', 'light-square-cross', 'light-curved', 'light-curved-double', 'light-curved-cross',
  'traffic-light', 'traffic-light-hanging', 'road-sign-stop', 'road-sign-street', 'road-sign-warning', 'road-sign-empty-hanging',
  'sign-highway', 'sign-highway-wide', 'sign-highway-detailed', 'electricity-pole', 'electricity-pole-wide', 'electricity-wires',
  'bridge-pillar', 'bridge-pillar-wide', 'construction-barrier', 'construction-cone', 'construction-fence', 'construction-light', 'dumpster',
  'tile-low', 'tile-high', 'tile-slant',
];
const VEHICLES = [
  'sedan', 'hatchback-sports', 'sedan-sports', 'suv', 'suv-luxury', 'van', 'delivery', 'delivery-flat', 'truck', 'truck-flat',
  'taxi', 'police', 'ambulance', 'firetruck', 'garbage-truck', 'tractor', 'tractor-shovel', 'tractor-police',
];
const SHIPS = [
  'ship-cargo-a', 'ship-cargo-b', 'ship-cargo-c', // (left out: ship-large and ship-small are old sailing ships, the liners are steamers)
  'boat-tug-a', 'boat-tug-b', 'boat-tug-c', 'boat-tow-a', 'boat-tow-b', 'boat-fishing-small', 'boat-speed-a', 'boat-speed-e',
  'boat-speed-j', 'boat-sail-a', 'boat-sail-b', 'boat-house-a', 'boat-house-c', 'boat-row-small', 'buoy', 'buoy-flag',
  'cargo-container-a', 'cargo-pile-a', 'cargo-pile-b', 'ramp-wide',
];
const PEOPLE = [
  ...letters('a', 'g').map((l) => `character-male-${l}`), ...letters('a', 'f').map((l) => `character-female-${l}`),
  'character-worker', 'character-soldier', 'character-knight', 'character-raider', 'character-robot', 'character-alien', 'character-zombie',
];
// Animations the town would use, from the pack's 32.
const CLOSE = 4; // characters are shown this much bigger too, as they're small at true size
const MOVES = ['idle', 'walk', 'sprint', 'holding-both', 'interact-right', 'pick-up', 'crouch', 'sit', 'drive', 'emote-yes', 'emote-no'];

// A picture id as copy-rendered and the town use it (<kit>-<model>[-<skin>]) back as a piece.
function pieceOf(id: string): { kit: Kit; model: string; skin?: string } {
  const [kit, ...rest] = id.split('-');
  const name = rest.join('-');
  const skin = /-(variation-[a-z])$/.exec(name)?.[1];
  return { kit: kit as Kit, model: skin ? name.slice(0, -skin.length - 1) : name, ...(skin ? { skin } : {}) };
}

export const SECTIONS: Section[] = [
  {
    key: 'roads',
    title: 'Roads',
    note: 'City Kit (Roads). Every road piece, seen from the south. Each one can turn to all four sides.',
    items: [...many('roads', ROADS), ...many('roads', ROAD_BARRIERS)],
  },
  {
    key: 'junctions',
    title: 'Junctions, avenues and flyovers',
    note: 'Road pieces put together, as the town would. Flyovers are made from the slope pieces, the bridge deck and pillars.',
    items: [
      scene('crossroads', 'crossroads with lights', [
        road('road-crossroad-line', 0, 0), road('road-straight', 1, 0), road('road-straight', -1, 0), road('road-straight', 0, 1, 1), road('road-straight', 0, -1, 1),
        at('roads', 'traffic-light', 0.45, 0.45), at('roads', 'traffic-light', -0.45, -0.45, 2),
        car('sedan', 1.1, 0.15, 1), car('taxi', 0.15, -1.1, 0),
      ]),
      scene('roundabout', 'roundabout', [
        road('road-roundabout', 0, 0), road('road-straight', 2, 0), road('road-straight', -2, 0), road('road-straight', 0, 2, 1), road('road-straight', 0, -2, 1),
        car('suv', 1.0, -0.6, 2), car('van', -2, 0.15, 1),
      ]),
      scene('avenue', 'avenue with offices', [
        road('road-straight', 0, -1, 1), road('road-straight', 0, 0, 1), road('road-straight', 0, 1, 1), road('road-straight', 1, -1, 1), road('road-straight', 1, 0, 1), road('road-straight', 1, 1, 1),
        at('commercial', 'building-skyscraper-a', 2.4, -0.8, 3), at('commercial', 'building-c', 2.4, 0.6, 3),
        at('commercial', 'building-skyscraper-c', -1.4, 0.2, 1),
        at('roads', 'light-square-double', 0.5, -0.5), car('delivery', 0.2, 0.2), car('sedan', 0.8, -0.4, 2),
      ]),
      scene('flyover', 'flyover over a road', [
        // the road below, along x
        road('road-straight', -2, 0), road('road-straight', -1, 0), road('road-straight', 0, 0), road('road-straight', 1, 0), road('road-straight', 2, 0),
        // the flyover along z: down on the ground, a ramp up, the deck on pillars, a ramp down
        road('road-straight', 0, -2, 1), at('roads', 'road-slant-high', 0, -1, 3),
        at('roads', 'road-straight', 0, 0, 1, { y: 0.5 }),
        at('roads', 'road-slant-high', 0, 1, 1), road('road-straight', 0, 2, 1),
        at('roads', 'bridge-pillar-wide', -0.42, -0.42), at('roads', 'bridge-pillar-wide', 0.42, -0.42),
        at('roads', 'bridge-pillar-wide', -0.42, 0.42), at('roads', 'bridge-pillar-wide', 0.42, 0.42),
        at('cars', 'truck', 0.15, 0, 0, { y: 0.55 }), car('sedan', -1.2, -0.15, 1), car('taxi', 1.3, 0.15, 3),
      ]),
      scene('suburb-street', 'suburb street', [
        road('road-straight', 0, -1, 1), road('road-straight', 0, 0, 1), road('road-straight', 0, 1, 1),
        at('suburban', 'building-type-a', -1.1, -1, 1), at('suburban', 'building-type-f', -1.1, 0.2, 1), at('suburban', 'building-type-k', 1.1, -0.6, 3),
        at('suburban', 'driveway-short', -0.6, -1, 1), at('suburban', 'tree-large', 1.2, 0.8),
        car('hatchback-sports', 0.15, 0.3, 0),
      ]),
    ],
  },
  {
    key: 'avenues',
    title: 'Level 4 main roads and junctions',
    note: 'Four lanes between existing plots, opening into two carriageways on clear ground. The compact roundabout fits a single crossroads.',
    items: [
      ...AVENUE_PICTURES.flatMap((id) => {
        const { kit, model } = pieceOf(id);
        return [0, 1, 2, 3].map(turn => one(kit, model, turn ? '' : model, {}, turn));
      }),
      scene('avenue-joins', 'two lanes to four, then a divided avenue', [
        road('road-straight', -2, 0), at('made', 'avenue-merge', -1, 0), at('made', 'avenue', 0, 0),
        at('made', 'avenue-split', 1, 0), road('road-straight', 2, -0.5), road('road-straight', 2, 0.5),
        car('sedan', 0, -0.3, 1), car('taxi', 0.2, 0.1, 3),
      ]),
      scene('mini-roundabout', 'compact roundabout and approaches', [
        at('made', 'mini-roundabout', 0, 0), road('road-straight', 0, 1, 1), road('road-straight', 0, -1, 1),
        at('made', 'avenue-merge', 1, 0), at('made', 'avenue-merge', -1, 0, 2),
        at('made', 'avenue', 2, 0), at('made', 'avenue', -2, 0),
      ]),
    ],
  },
  {
    key: 'bays',
    title: 'Kerb parking and loading bays (step 8.8)',
    note: 'Made for us (scripts/render/bayModels.ts): a bay cut into the pavement at three street levels, the cells beside a row of them, and what stands there, with the vehicles (carModels.ts).',
    items: [...BAY_PICTURES, CITY_TRACTOR].flatMap(id => [0, 1, 2, 3].map(t => one('made', id.slice(5), t ? '' : id.slice(5), {}, t))),
  },
  {
    key: 'rules',
    title: 'Stop signs, stop lines and traffic lights (step 9.3)',
    note: 'Made for us (scripts/render/ruleModels.ts). At turn 0 they face south. The page lights the lamps.',
    items: RULE_PICTURES.flatMap(id => [0, 1, 2, 3].map(t => one('made', id.slice(5), t ? '' : id.slice(5), {}, t))),
  },
  {
    key: 'bus-stops',
    title: 'The bus stops: signs, and roofs to wait under (step 11.4)',
    note: 'Made for us (scripts/render/busStopModels.ts). At turn 0 they face south: a sign to those who drive up, a roof to the road.',
    items: BUS_PICTURES.flatMap(id => [0, 1, 2, 3].map(t => one('made', id.slice(5), t ? '' : id.slice(5), {}, t))),
  },
  {
    key: 'hydrant',
    title: 'The fire hydrant (step 13.3)',
    note: 'Made for us (scripts/render/hydrantModels.ts). At turn 0 its big cap faces south, to the road.',
    items: HYDRANT_PICTURES.flatMap(id => [0, 1, 2, 3].map(t => one('made', id.slice(5), t ? '' : id.slice(5), {}, t))),
  },
  {
    key: 'barriers',
    title: 'The posts of a level crossing, on a street and on a dirt road (step 11.3)',
    note: 'Made for us (scripts/render/crossingModels.ts). At turn 0 they face south. The page lights the lamps and draws the arm.',
    items: CROSSING_POSTS.flatMap(id => [0, 1, 2, 3].map(t => one('made', id.slice(5), t ? '' : id.slice(5), {}, t))),
  },
  {
    key: 'gravel',
    title: 'Gravel streets and where they meet asphalt (step 8)',
    note: 'Made for us in the kit\'s shapes (scripts/render/made.ts): a level 0 street is gravel, paved later. The join piece (gravel one side, the kit\'s asphalt the other, a worn edge and ramped pavements) turns round to go either way.',
    items: [
      ...['gravel-straight', 'gravel-bend', 'gravel-intersection', 'gravel-crossroad', 'gravel-end-round', 'gravel-join'].map((m) => one('made', m)),
      one('made', 'gravel-join', 'gravel-join, turned round', {}, 2),
      scene('gravel-cross', 'gravel crossroads', [
        gravelAt('gravel-crossroad', 0, 0), gravelAt('gravel-straight', 1, 0), gravelAt('gravel-straight', -1, 0), gravelAt('gravel-straight', 0, 1, 1), gravelAt('gravel-straight', 0, -1, 1),
      ]),
      scene('gravel-to-asphalt', 'gravel into asphalt', [
        gravelAt('gravel-straight', -2, 0), gravelAt('gravel-straight', -1, 0), gravelAt('gravel-join', 0, 0), road('road-straight', 1, 0), road('road-straight', 2, 0),
        car('sedan', 1.6, 0.15, 1),
      ]),
      scene('asphalt-to-gravel', 'asphalt into gravel, the other way', [
        road('road-straight', 0, -2, 1), road('road-straight', 0, -1, 1), gravelAt('gravel-join', 0, 0, 1), gravelAt('gravel-straight', 0, 1, 1), gravelAt('gravel-end-round', 0, 2, 1),
      ]),
      scene('gravel-lane', 'a country lane: bend, T and a dead end', [
        gravelAt('gravel-end-round', -2, 0), gravelAt('gravel-straight', -1, 0), gravelAt('gravel-intersection', 0, 0), gravelAt('gravel-straight', 1, 0),
        gravelAt('gravel-bend', 2, 0), gravelAt('gravel-straight', 2, 1, 1), gravelAt('gravel-straight', 0, 1, 1),
        at('made', 'barn', 1, -1.2), at('cars', 'tractor', 0.2, 1.2, 0, { y: 0.05 }),
      ]),
      scene('gravel-village', 'a new village street (level 0)', [
        gravelAt('gravel-straight', 0, -1, 1), gravelAt('gravel-straight', 0, 0, 1), gravelAt('gravel-join', 0, 1, 3), road('road-straight', 0, 2, 1),
        at('suburban', 'building-type-a', -1.1, -0.8, 1), at('suburban', 'building-type-c', 1.1, -0.2, 3), at('suburban', 'tree-large', -1.2, 0.6),
      ]),
    ],
  },
  {
    key: 'houses',
    title: 'Houses (suburbs and villages)',
    note: 'City Kit (Suburban): 21 houses, then garden pieces. The second row shows the kit\'s other colour schemes.',
    items: [
      ...many('suburban', letters('a', 'u').map((l) => `building-type-${l}`)),
      ...['variation-a', 'variation-b', 'variation-c'].flatMap((skin) => ['a', 'h', 'p'].map((l) => one('suburban', `building-type-${l}`, `${l}, ${skin}`, { skin }))),
      ...many('suburban', ['driveway-long', 'driveway-short', 'fence', 'fence-low', 'fence-2x3', 'path-long', 'path-stones-long', 'planter', 'tree-large', 'tree-small']),
    ],
  },
  {
    key: 'city',
    title: 'Shops, offices and towers (villages and city)',
    note: 'City Kit (Commercial): 14 buildings and 5 towers, other colour schemes, awnings and parasols, and the low-detail versions for zoomed out.',
    items: [
      ...many('commercial', letters('a', 'n').map((l) => `building-${l}`)),
      ...many('commercial', letters('a', 'e').map((l) => `building-skyscraper-${l}`)),
      ...['variation-a', 'variation-b'].flatMap((skin) => ['building-b', 'building-skyscraper-b'].map((m) => one('commercial', m, `${m}, ${skin}`, { skin }))),
      ...many('commercial', ['detail-awning', 'detail-awning-wide', 'detail-overhang', 'detail-parasol-a', 'detail-parasol-b', 'low-detail-building-a', 'low-detail-building-wide-a']),
    ],
  },
  {
    key: 'industry',
    title: 'Industry',
    note: 'City Kit (Industrial): 20 factories and warehouses, then chimneys, tanks, containers, solar panels, the water tower and wind turbines.',
    items: [
      ...many('industrial', letters('a', 't').map((l) => `building-${l}`)),
      ...['variation-a', 'variation-b', 'variation-c'].map((skin) => one('industrial', 'building-c', `building-c, ${skin}`, { skin })),
      ...many('industrial', ['chimney-small', 'chimney-medium', 'chimney-large', 'chimney-basic', 'detail-tank', 'detail-tank-large', 'shipping-container-a', 'shipping-container-b', 'shipping-container-c', 'solar-panel-flat', 'solar-panel-landscape-group', 'water-tower', 'windmill', 'windmill-low']),
    ],
  },
  {
    key: 'farms',
    title: 'Farms',
    note: 'No kit has farm buildings, so these are made in the kits\' style: barns, silos, a greenhouse, a livestock shed, hay, and fields at four stages (bare, young, grown, ripe). With the kits\' tractors, turbines, tanks and fences.',
    items: [
      ...many('made', ['barn', 'barn-long', 'silo', 'grain-silos', 'greenhouse', 'greenhouse-long', 'livestock-shed', 'hay-bales', 'field-bare', 'field-young', 'field-grown', 'field-ripe']),
      one('cars', 'tractor'), one('industrial', 'windmill', 'wind turbine'), one('industrial', 'water-tower'), one('industrial', 'detail-tank-large', 'feed tank'),
      scene('farmyard', 'a farm', [
        at('made', 'field-ripe', -1.1, 0.4), at('made', 'field-young', -1.1, -0.65),
        at('made', 'barn', 0.35, -0.55), at('made', 'grain-silos', 0.4, 0.35, 1), at('suburban', 'building-type-h', 1.4, -0.4, 3),
        at('made', 'hay-bales', 1.1, 0.5), at('industrial', 'windmill', -0.2, -1.4), at('suburban', 'fence-3x3', 1.4, 0.9),
        at('cars', 'tractor', -0.4, 0.2, 1, { y: 0.02 }), at('suburban', 'tree-large', 1.8, 0.4),
      ]),
      scene('greenhouses', 'a market garden', [
        at('made', 'greenhouse-long', 0, -0.3), at('made', 'greenhouse-long', 0, 0.3), at('made', 'livestock-shed', 1.25, 0, 1),
        at('cars', 'delivery', -1, 0.2, 1, { y: 0.02 }), at('made', 'silo', -0.95, -0.5),
      ]),
    ],
  },
  {
    key: 'buildings',
    title: 'Modern town buildings, from 4 sides',
    note: 'Every building and extra a modern town draws (shared/modernLooks.ts), turned to face each side of its plot.',
    items: allModernPictures().flatMap((id) => {
      const { kit, model, skin } = pieceOf(id);
      const turns = [0, 1, 2, 3].map((turn) => one(kit, model, turn ? '' : id, skin ? { skin } : {}, turn));
      // Ships sail any way at sea: half turns too (`-h<turn>`: an eighth past that turn).
      const halves = kit === 'ships' ? [0, 1, 2, 3].map((turn): Item => ({ job: { id: `${id}-h${turn}`, pieces: [{ kit, model }], turn, eighth: 1 }, label: '' })) : [];
      return [...turns, ...halves];
    }),
  },
  {
    key: 'cars',
    title: 'Vehicles',
    note: 'Car Kit: cars, vans, trucks, services and tractors, each from 4 sides. The kit has no bus, so the two buses at the end are made in its style.',
    items: [
      ...VEHICLES.flatMap((m) => [0, 1, 2, 3].map((t) => one('cars', m, t ? '' : m, {}, t))),
      ...['bus', 'bus-blue'].flatMap((m) => [0, 1, 2, 3].map((t) => one('made', m, t ? '' : m, {}, t))),
    ],
  },
  {
    key: 'ships',
    title: 'Ships and the harbour',
    note: 'Watercraft Kit: cargo ships, tugs, workboats, fishing boats, yachts, houseboats, buoys and cargo. Its old sailing ships and steam liners are left out.',
    items: many('ships', SHIPS),
  },
  {
    key: 'people',
    title: 'Characters',
    note: 'Mini Characters: first at true size, then 21 characters close up (4 times bigger), standing. All share one skeleton, so any of them can do every move and wear every face below.',
    items: [
      scene('people-scale', 'true size, beside a house and a car', [
        at('suburban', 'building-type-h', 0, 0), at('cars', 'sedan', 0.9, 0.5, 1, { y: 0.05 }),
        at('people', 'character-male-a', 0.6, 0.9, 0, { anim: 'idle' }), at('people', 'character-female-c', 0.4, 1, 0, { anim: 'walk', t: 0.3 }),
      ]),
      ...PEOPLE.map((m) => one('people', m, m.replace('character-', ''), { anim: 'idle', t: 0, size: CLOSE })),
    ],
  },
  {
    key: 'moves',
    title: 'Moves (for tasks)',
    note: 'The kit\'s animations the town would use, close up, each at three moments: walk, run, carry, build, pick up, crouch (harvest), sit (rest), drive, yes (tests pass), no (tests fail).',
    items: MOVES.flatMap((anim) => [0, 0.33, 0.66].map((t) => one('people', 'character-female-b', t === 0 ? anim : '', { anim, t, size: CLOSE }))),
  },
  {
    key: 'faces',
    title: 'Faces',
    note: 'The kit has one face per character; these are made, and swap in for any character: neutral (the kit\'s own), focused (reading, thinking), determined (editing, building), happy (tests pass), frustrated (a failure), worried (stuck), expectant (hand up, asking), sleepy (resting). Shown 6 times bigger. The robot, alien and knight keep their own faces.',
    items: ['character-female-b', 'character-male-a', 'character-male-f', 'character-worker'].flatMap((m) =>
      EXPRESSIONS.map((face) => one('people', m, `${m.replace('character-', '')}: ${face}`, { anim: 'idle', t: 0, face, size: 6 }))),
  },
  {
    key: 'new-moves',
    title: 'Moves made for us',
    note: 'Moves the kit lacks, made on the same skeleton, close up, each at three moments: reading, typing, hand up (asking), cheering, sleeping. With faces to match.',
    items: NEW_MOVES.flatMap((move) => [0, 0.33, 0.66].map((t) => one('people', 'character-male-e', t === 0 ? move : '', {
      move, t, size: CLOSE, face: ({ read: 'focused', type: 'determined', 'hand-up': 'expectant', cheer: 'happy', sleep: 'sleepy', carry: 'neutral', hammer: 'determined' } as const)[move],
    }))),
  },
  {
    key: 'directions',
    title: 'Walking in 8 directions',
    note: 'Close up: one character walking, turned to each of the 8 directions the town uses.',
    items: [0, 1, 2, 3, 4, 5, 6, 7].map((e) => ({
      job: { id: `people-walk-dir${e}`, pieces: [{ kit: 'people', model: 'character-male-c', anim: 'walk', t: 0.25, size: CLOSE }], eighth: e },
      label: ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'][e]!,
    })),
  },
];
