// The models of everything that stands in the cities, by name: for the page (client/city/merged.ts) and the scripts
// that draw them.
import { catalogue } from '../../shared/city/catalogue.ts';
import { HOUSE_LOOKS } from '../../shared/city/houseLooks.ts';
import { SIGNALS } from '../../shared/city/signals.ts';
import { STARTERS } from '../../shared/city/starters.ts';
import { LOOKS, stationPieces } from '../../shared/city/stations.ts';
import { TOWERS } from '../../shared/city/towers.ts';
import { gallery } from './gallery.ts';
import { ourCars } from './carModels.ts';
import { PART_DESIGNS, PARTS } from '../../shared/city/parkingParts.ts';
import { FAIR } from '../../shared/city/stands.ts';
import type { Piece } from './scene.ts';

export const STATION_PIECES = [...LOOKS.flatMap(l => stationPieces(l.id)), 'ferry-landing'];

// What waits in the bays of a station's square.
function waiting(id: string): Piece[] {
  if (id.endsWith('-taxis')) return [-0.24, 0.24].map(x => ({ kit: 'cars', model: 'taxi', x, z: 0.3, turn: 1, y: 0.03 }));
  return id.endsWith('-bus') ? [{ kit: 'made', model: 'bus-blue', x: 0, z: 0.31, turn: 1, y: 0.02 }] : [];
}

const entries = gallery.flatMap(([, , rows]) => rows.flatMap(row => row.options));
export const cityModels: Record<string, Piece[]> = Object.fromEntries([
  ...catalogue.map((d, i) => [d.id, entries[i]!.pieces]),
  ...STARTERS.map(({ id }) => [id, [{ kit: 'made', model: id }]]),
  ...TOWERS.map(({ id }) => [id, [{ kit: 'made', model: id }]]),
  ...SIGNALS.map(id => [id, [{ kit: 'made', model: id }]]),
  ...STATION_PIECES.map(id => [id, [{ kit: 'made', model: id }, ...waiting(id)]]),
  [FAIR, [{ kit: 'made', model: 'fair-ground' }]], // the festival ground
  // Car parks that cars drive into: the empty ground, and what stands on it.
  ...Object.keys(PARTS).map(id => [id, [{ kit: 'made', model: 'ground-' + id }]]),
  ...PART_DESIGNS.map(id => [id, [{ kit: 'made', model: id }]]),
  ...Object.entries(HOUSE_LOOKS).flatMap(([id, n]) => Array.from({ length: n - 1 }, (_, i) => [`${id}.${i + 1}`, [{ kit: 'made', model: `${id}.${i + 1}` }]])),
].map(([id, pieces]) => [id, ourCars(pieces as Piece[])]));
