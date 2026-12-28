// What stands before a cinema while a film is on (docs/events.md): a red carpet and a board that says so, with lamps that run
// round it. Its model is in scripts/render/eventModels.ts, its lights in client/three/films.ts. In cells of the theatre's
// model: from the middle of its plot, across, up and to its front.
import type { CityEvent } from './events.ts';

// board: the middle of its lower edge. posts: it stands on the ground, over the carpet. carpet: from here to there, along z.
// steps: what it runs down, from the door: each to where, and how high.
export type Front = { board: [x: number, y: number, z: number]; posts?: true; carpet: [x: number, from: number, to: number]; steps?: [to: number, high: number][] };
export const FRONTS: Record<string, Front> = {
  theatre0: { board: [0.16, 0.8, 0.74], carpet: [0.1, 0.36, 0.99] },
  theatre1: { board: [0, 0.46, 1.34], posts: true, carpet: [0, 1.04, 1.49], steps: [[1.295, 0.203], [1.39, 0.136], [1.485, 0.069]] },
  theatre2: { board: [-1.2, 0.58, 1.84], posts: true, carpet: [-1.2, 1.5, 1.99] },
};
export const BOARD = { w: 1.2, h: 0.3, deep: 0.06 };

// The lamps round the board, one after the other: from its middle, across and up.
export const BULBS: readonly (readonly [number, number])[] = (() => {
  const { w, h } = BOARD, across = 15, up = 3, out: [number, number][] = [];
  for (let i = 0; i < across; i++) out.push([(i / across - 0.5) * w, h / 2]);
  for (let i = 0; i < up; i++) out.push([w / 2, (0.5 - i / up) * h]);
  for (let i = 0; i < across; i++) out.push([(0.5 - i / across) * w, -h / 2]);
  for (let i = 0; i < up; i++) out.push([-w / 2, (i / up - 0.5) * h]);
  return out;
})();
const RUN = 3, SPEED = 5; // every third is out, and that runs round so many lamps a second
export const bulbOn = (i: number, seconds: number): boolean => (i + Math.floor(seconds * SPEED)) % RUN !== 0;

// How far all this is lit, 0 to 1: from half an hour before the film till its end.
const EARLY = 30 * 60e3, SOON = 60e3;
export function showing(e: Pick<CityEvent, 'kind' | 'starts' | 'ends'>, now: number): number {
  if (e.kind !== 'film') return 0;
  return Math.max(0, Math.min(1, (now - e.starts + EARLY) / SOON, (e.ends - now) / SOON));
}
