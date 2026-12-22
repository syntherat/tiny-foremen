// How the middle of a grown city looks (docs/growing-up.md): small offices, shops with flats and
// homes round a centre are rebuilt taller, on the plot they have. Only the look: the design, the
// plot, the door and the address are saved as ever. The opposite of starters.ts.
import { noise } from '../noise.ts';

export const TOWER_FAMILIES = ['office', 'flats'] as const;
export type TowerFamily = typeof TOWER_FAMILIES[number];
export type Step = 'mid' | 'high';

const FAMILY: Record<string, TowerFamily> = { 'Office': 'office', 'Mixed use': 'office', 'House': 'flats', 'Villa': 'flats', 'Apartments': 'flats' };
const SIZES: Record<TowerFamily, [number, number][]> = { office: [[1, 1], [2, 1], [1, 2], [2, 2]], flats: [[1, 1], [2, 1], [2, 2], [3, 2], [2, 3]] };
const STEPS: Step[] = ['mid', 'high'];
export const TOWER_LOOKS = 2; // different ones of each
const NAMES: Record<TowerFamily, Record<Step, string>> = { office: { mid: 'Office block', high: 'Office tower' }, flats: { mid: 'Apartment block', high: 'Apartment tower' } };

const idOf = (family: TowerFamily, w: number, d: number, step: Step, n: number) => `tower-${family}-${w}x${d}-${step}-${n}`;
export type Tower = { id: string; family: TowerFamily; w: number; d: number; step: Step; n: number };
export const TOWERS: Tower[] = TOWER_FAMILIES.flatMap(family => SIZES[family].flatMap(([w, d]) => STEPS.flatMap(step =>
  Array.from({ length: TOWER_LOOKS }, (_, n) => ({ id: idOf(family, w, d, step, n), family, w, d, step, n })))));
const known = new Set(TOWERS.map(t => t.id));

type Centre = { cell: { x: number; y: number }; size: number };
type Building = { kind: string; w: number; d: number; level: number; zone: string; x: number; y: number; door: number };

// 0 at a centre, 1 where it ends. Bigger centres reach further.
export const outFrom = (x: number, y: number, centres: readonly Centre[]) =>
  Math.min(...centres.map(c => Math.hypot(c.cell.x - x, c.cell.y - y) / (9 + 11 * Math.min(1, c.size))));

// The work of the whole city that makes a building this far out taller. Its own level counts a little.
const HIGH_WITHIN = 0.6;
const midAt = (out: number) => 600 + 1400 * out, highAt = (out: number) => 1500 + 3500 * out / HIGH_WITHIN;

export function towerOf(b: Building, centres: readonly Centre[], edits: number, seed: number): { id: string; name: string } | undefined {
  const family = FAMILY[b.kind];
  if (!family || b.zone === 'village' || b.zone === 'farmland' || b.zone === 'industrial') return undefined;
  const out = outFrom(b.x, b.y, centres), done = edits * (1 + b.level * 0.25);
  if (out > 1 || done < midAt(out)) return undefined;
  // Not every one: a skyline has lower buildings between.
  const step = out <= HIGH_WITHIN && done >= highAt(out) && noise(b.door, 307, seed) < 0.75 - out * 0.5 ? 'high' : 'mid';
  const id = idOf(family, b.w, b.d, step, Math.min(TOWER_LOOKS - 1, Math.floor(noise(b.door, 311, seed) * TOWER_LOOKS)));
  return known.has(id) ? { id, name: NAMES[family][step] } : undefined;
}
