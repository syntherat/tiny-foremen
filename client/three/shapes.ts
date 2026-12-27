// Shapes for the graphics card, made off the page's own thread by a few helpers (siteWorker.ts): what stands in the city,
// what moves in it, and large sites as far as they are. A helper with nothing to do for a while stops, and with it goes
// all it had loaded.
import * as THREE from 'three';
import type { Ask } from '../city/siteBuild.ts';
import { PHONE } from '../device.ts';
import type { Shine } from './shines.ts';
import type { Bare, Piece, Site } from './siteWorker.ts';
import type { Solid } from './solids.ts';

// Helpers (each has what it loaded in memory, so a phone gets the fewest); jobs one has, as most of it may be waiting for a file; ms
const MOST = PHONE ? 2 : Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1)), AT_ONCE = 3, IDLE = PHONE ? 3_000 : 20_000;
export type Job = Ask | { piece: string } | { stands: string; windows: boolean } | { moves: string; windows: boolean };
type Waits = { done: (got: never) => void; fail: (err: Error) => void };
type Helper = { worker: Worker; jobs: Map<number, Waits>; rest?: ReturnType<typeof setTimeout> | undefined };

const helpers: (Helper | undefined)[] = Array.from({ length: MOST }), line: { job: Job; waits: Waits }[] = [];
let count = 0;

function start(i: number): Helper {
  const worker = new Worker(new URL('./siteWorker.ts', import.meta.url), { type: 'module' }), helper: Helper = helpers[i] = { worker, jobs: new Map() };
  worker.onmessage = ({ data: { n, got, problem } }: MessageEvent<{ n: number; got?: Site | Piece; problem?: string }>) => {
    const w = helper.jobs.get(n); helper.jobs.delete(n); if (got) w?.done(got as never); else w?.fail(new Error(problem));
    hand();
    if (!helper.jobs.size) helper.rest = setTimeout(() => { worker.terminate(); helpers[i] = undefined; }, IDLE);
  };
  worker.onerror = e => { worker.terminate(); helpers[i] = undefined; for (const w of helper.jobs.values()) w.fail(new Error(e.message || 'the worker stopped')); hand(); };
  return helper;
}
function give(i: number, { job, waits }: { job: Job; waits: Waits }): void {
  const helper = helpers[i] ?? start(i); clearTimeout(helper.rest);
  helper.jobs.set(++count, waits); helper.worker.postMessage({ n: count, ask: job });
}
// To whoever has the least to do.
function hand(): void {
  while (line.length) {
    let to = 0; for (let i = 1; i < MOST; i++) if ((helpers[i]?.jobs.size ?? 0) < (helpers[to]?.jobs.size ?? 0)) to = i;
    if ((helpers[to]?.jobs.size ?? 0) >= AT_ONCE) return;
    give(to, line.shift()!);
  }
}
function send<T>(job: Job): Promise<T> {
  return new Promise((done, fail) => {
    const one = { job, waits: { done, fail } };
    if ('design' in job) give(0, one); else { line.push(one); hand(); } // the first has the buildings that go up, from one step to the next
  });
}

// There will be a lot to do soon: they load what they are made of meanwhile.
export function wake(): void { for (let i = 0; i < MOST; i++) helpers[i] ??= start(i); }

export const shapeOf = ({ attributes, index, seen }: Bare): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); g.userData.seen = seen; for (const [name, { array, size, normalized }] of Object.entries(attributes)) g.setAttribute(name, new THREE.BufferAttribute(array, size, normalized)); if (index) g.setIndex(new THREE.BufferAttribute(index, 1)); return g; };
const solid = ({ levels, clear, halo, reach }: Piece): Solid => ({ levels: levels.map(shapeOf), clear: clear && shapeOf(clear), halo: halo && shapeOf(halo), reach });

export const siteOf = (ask: Ask): Promise<Site> => send<Site>(ask);
// One thing as it stands, and what shines on it.
export const pieceOf = (piece: string): Promise<{ solid: Solid; shines: { each: Shine[]; all?: Shine | undefined } }> => send<Piece>({ piece }).then(p => ({ solid: solid(p), shines: p.shines }));
// What stands in the city, by the name of its picture. windows: does anybody turn the light on?
export const standsOf = (stands: string, windows: boolean): Promise<Solid> => send<Piece>({ stands, windows }).then(solid);
// What moves (models.ts). In some people sit with the light on.
const ABOARD = /^(ship|train|plane)\/|^made\/car-bus/;
export function movesOf(moves: string): Promise<Solid> { const got = early.get(moves); early.delete(moves); return got ?? send<Piece>({ moves, windows: ABOARD.test(moves) }).then(solid); }
const early = new Map<string, Promise<Solid>>(); // asked for before there is a city to have them
export function soon(all: string[]): void { for (const m of all) { const made = movesOf(m); made.catch(() => {}); early.set(m, made); } }
