// What stands at a city's airport now (docs/airport.md). When it grows a level the work goes by the clock, like the
// large projects (bigWorks.ts): first what has no place any more is taken down, then the ground is laid, then the
// buildings go up, the middle one first, then one side, then the other. The page draws one stage at a time.
import type { Point, Rect } from '../town.ts';
import { now as there, treesOf, type AirportLevel, type Piece } from './airport.ts';
import { lightsOf } from './airportLights.ts';
import { placedAt, type Placed, type ViewAirport } from './airportSite.ts';
import { CELL } from './planGrid.ts';
import type { CityView } from './view.ts';
import { lookOf, type StationLook } from './stations.ts';

export const AWAY = 75, GROUND = 100; // seconds: taking down, and laying the ground
const SOON = 0.8; //          of a side's time before the next one begins
const BIG = 8 * 60, MIDDLE = 4 * 60, SMALL = 90; // seconds a building takes, by its size
export const REST = 99; //            nothing is being built

// stage 0: the old goes; 1: the ground is laid; from 2 on, one more part of the buildings each time; REST: all of it stands.
export type Stage = number;
export type Job = { id: string; piece: Piece; kind: 'new' | 'gone'; since: number; seconds: number };
export type AirportNow = { stage: Stage; ground: AirportLevel | 0; raw?: AirportLevel | 0; standing: Piece[]; jobs: Job[]; open: AirportLevel | 0; next?: number }; // raw: the ground is being laid, and was as at this level; open: how far it can be flown from; next: when the next stage begins, in ms

const size = (p: Piece) => p.w * p.d;
const isPart = (p: Piece) => /-(bridge|skywalk|link3)|^apron-/.test(p.design); // hung on to a building once that stands
export const isMain = (p: Piece) => /-(house|terminal|great|garden|bird|sails|crystal|bloom|ribbon|star-hall|curve-mid|horseshoe-mid|canopy-hall|canopy-mid|shelter)$/.test(p.design); // the middle, which comes first
const secondsOf = (p: Piece) => size(p) > 12 ? BIG : size(p) > 4 ? MIDDLE : SMALL;

export function airportNow(site: ViewAirport, time: number): AirportNow {
  const { airport } = placedAt(site), level = site.level, was = site.was ?? 0;
  const at = (l: number) => l ? airport.pieces.filter(p => there(p, l)) : [], now = at(level), done = (standing = now): AirportNow => ({ stage: REST, ground: level, standing, jobs: [], open: level });
  if (!level || !site.since || was >= level) return done();
  const before = at(was), gone = before.filter(p => !now.includes(p)), fresh = now.filter(p => !before.includes(p)), stay = before.filter(p => now.includes(p)), t = (time - site.since) / 1000;
  const away = gone.length ? AWAY : 0, laid = away + GROUND, turnOf = (p: Piece) => isMain(p) ? 0 : p.from, orders = [...new Set(fresh.filter(p => !isPart(p)).map(turnOf))].sort((a, b) => a - b), ms = (s: number) => site.since! + s * 1000;
  if (t < away) return { stage: 0, ground: was as AirportLevel | 0, standing: stay, jobs: gone.map(p => ({ id: p.id, piece: p, kind: 'gone', since: site.since!, seconds: AWAY })), open: 0, next: ms(away) };
  if (t < laid) return { stage: 1, ground: level, raw: was as AirportLevel | 0, standing: stay, jobs: [], open: 0, next: ms(laid) };
  let start = laid, stage = 2, last = laid;
  const jobs: Job[] = [], standing = [...stay];
  for (const [n, from] of orders.entries()) {
    const part = fresh.filter(p => !isPart(p) && turnOf(p) === from), long = Math.max(...part.map(secondsOf));
    if (t < start) return { stage, ground: level, standing, jobs, open: was as AirportLevel | 0, next: ms(start) };
    stage = 2 + n; last = Math.max(last, start + long);
    for (const p of part) if (t < start + secondsOf(p)) jobs.push({ id: p.id, piece: p, kind: 'new', since: ms(start), seconds: secondsOf(p) }); else standing.push(p);
    start += long * SOON;
  }
  if (t < last) return { stage: 2 + orders.length, ground: level, standing, jobs, open: was as AirportLevel | 0, next: ms(last) };
  return done();
}

// The view with what stands at its airport at this time (ms), and when that changes.
export const airportStaged = (view: CityView, time: number): CityView => view.airport ? { ...view, airport: { ...view.airport, now: airportNow(view.airport, time) } } : view;
export const airportNext = (view: CityView): number => view.airport?.now?.next ?? Infinity;

// The look its buildings share with the city's stations.
export const airportLook = (seed: number): StationLook => lookOf(seed);
// Its picture's name, and how it stands in the plan, in tiles. A covered way that goes off at an angle carries it in its name.
export type Put = { id: string; design: string; turn: number; rect: Rect; over?: number };
export function putOf(site: Placed['site'], p: Piece, look: string): Put {
  const at = placedAt(site), a = at.tile({ x: p.x - p.w / 2, y: p.y - p.d / 2 }), b = at.tile({ x: p.x + p.w / 2, y: p.y + p.d / 2 }), rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  return { id: 'air:' + p.id, design: p.design.replace(/^airport-/, `airport-${look}-`) + (p.tilt ? '~' + Math.round(p.tilt * 180 / Math.PI) : ''), turn: ((4 - p.turn) % 4 + site.turn) % 4, rect, ...(/skywalk/.test(p.design) ? { over: CELL * 1.2 } : {}) };
}
export const isAirPicture = (id: string): boolean => /^(airport|apron)-/.test(id);
export const LARGE = MIDDLE; // seconds: what takes this long is a building site with machines and a crane
// Its trees, in the plan's tiles: they grow as the city's own do (client/three/ground.ts).
export function treesAt(site: ViewAirport): (Point & { large: boolean })[] {
  const { ground, raw } = site.now ?? {}, at = placedAt(site);
  return !ground || raw !== undefined ? [] : treesOf(at.airport, ground).map(t => ({ ...at.tile(t), large: t.large }));
}
// Its floodlights, which are just there.
export function plantedOf(site: ViewAirport): Put[] {
  const { ground, raw } = site.now ?? {}, at = placedAt(site);
  if (!ground || raw !== undefined) return [];
  const one = (id: string, design: string, x: number, y: number, r: number, turn: number): Put => { const p = at.tile({ x, y }); return { id, design, turn, rect: { x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r } }; };
  return lightsOf(at.airport, ground).masts.map((m, i) => one('air:mast' + i, 'apron-mast', m.x, m.y, 0.3, i % 4));
}
