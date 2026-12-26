// What stands in a city, and where: its buildings, stations and streets, for the 3D city to take its models by.
import { CELL } from '../../shared/city/planGrid.ts';
import { GARDEN, type Scenery } from '../../shared/city/scenery.ts';
import { TURN_OF } from '../../shared/city/turned.ts';
import { signalPiece } from '../../shared/city/signals.ts';
import { airportLook, plantedOf, putOf } from '../../shared/city/airportWorks.ts';
import { pieceKey } from '../../shared/city/stations.ts';
import type { CityView, ViewSite } from '../../shared/city/view.ts';
import type { Terrain } from '../../shared/terrain.ts';
import type { Rect } from '../../shared/town.ts';
import { TILE_W } from '../iso.ts';
import { surfaceOf } from '../../shared/city/parking.ts';
import { partsOf, PARTS } from '../../shared/city/parkingParts.ts';
import { type Standing } from './structures.ts';
import type { Work } from './growth.ts';

export const UP = CELL * TILE_W * Math.sqrt(3 / 8); // pixels a road cell's height comes to

export type Dig = { cells: number[]; old: Scenery }; // a stretch of street with road works, and the streets as they were
export type Plants = { small: Uint8Array; wilds: Float32Array; frames: Float32Array }; // six numbers a plant: x, y, up, frame, scale x, scale y; a frame: x, y, w, h, base x, y
export type World = { view: CityView; terrain: Terrain; scenery: Scenery; plants: Plants; names: string[] };

const LIGHTS = ['red', 'green'] as const;
export const tilesOf = (r: Rect): Rect => ({ x: r.x * CELL, y: r.y * CELL, w: r.w * CELL, h: r.h * CELL });
export const isCarried = (s: ViewSite) => s.use === 'yard' || s.use === 'structure' || s.use === 'depot' || s.kind === GARDEN;
// A car park is dirt or paved like the road in front. Its ground lies flat, and what stands on it comes with it.
const asRoad = (s: Standing, look: ReturnType<typeof surfaceOf>): Standing => ({ ...s, design: look(s.design, s.rect, s.turn) });
const withParts = (s: Standing): Standing[] => s.design in PARTS ? [{ ...s, flat: true }, ...partsOf(s.design, s.rect, s.turn).map((p, n) => ({ id: `${s.id}#${n}`, turn: s.turn, ...p }))] : [s];
const standing = (s: ViewSite): Standing => ({ id: s.id, design: s.design, turn: TURN_OF[s.front], rect: tilesOf(s.rect) });
// Of its airport: what stands, goes up and is taken down now, its trees and its floodlights.
const airportOf = ({ airport: a, world }: CityView): Standing[] => a?.now ? [...[...a.now.standing, ...a.now.jobs.map(j => j.piece)].map(p => putOf(a, p, airportLook(world.seed).id)), ...plantedOf(a)] : [];
export const standingOf = ({ view, scenery }: Pick<World, 'view' | 'scenery'>, look = surfaceOf(scenery.streets, view.cols)): Standing[] => [
  ...view.sites.filter(s => !isCarried(s)).flatMap(s => withParts(asRoad(standing(s), look))),
  ...airportOf(view),
  ...scenery.stations.flatMap(s => withParts(asRoad({ id: pieceKey(s), design: s.id, turn: s.turn, rect: s.rect, over: !!s.over }, look))),
  // Each signal stands there in both its lights, one of them showing (signal()).
  ...scenery.signals.flatMap((s, i) => LIGHTS.map(light => { const { id, turn } = signalPiece({ facing: s.facing, light }); return { id: `signal-${i}-${light}`, design: id, turn, rect: { x: s.x - 0.25, y: s.y - 0.25, w: 0.5, h: 0.5 } }; })),
];

// What stood where a crew works now, and its parts; a car park as the road in front was then.
export function stood(w: Work, cols: number): Standing[] {
  const was: Standing | undefined = w.station?.was ? { ...w.station.was, id: w.id, design: w.station.was.id } : w.was && standing(w.was);
  return was ? withParts(w.old ? asRoad(was, surfaceOf(w.old.streets, cols)) : was) : [];
}

