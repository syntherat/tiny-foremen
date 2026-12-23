// What stands on the car parks (docs/traffic.md): each a picture of its own, on a ground that lies flat so that cars
// drive over it, and in front of or behind the rest. Paved, and as they are on a dirt road ('dirt-' before the name).
import type { Rect } from '../town.ts';
import { FANS, LOTS, planted, rowsOf, spin, type Fans } from './parking.ts';
import { CELL } from './planGrid.ts';

// Street cells from a car park's middle, the street at +z, only where no car ever goes.
export type Part = { design: string; x: number; z: number; w: number; d: number };

// ---------- paved ----------

const SIZE: Record<string, [w: number, d: number]> = { sign: [0.14, 0.03], lamp: [0.06, 0.06], payer: [0.06, 0.05], charger: [0.07, 0.05], bench: [0.19, 0.06], canopy: [1.34, 0.72], 'canopy-row': [1.34, 0.72], tree: [0.24, 0.2], slim: [0.15, 0.15], hedge: [0.46, 0.08], bed: [0.26, 0.13], row: [0.08, 0.46] };
const put = (name: keyof typeof SIZE & string, x: number, z: number): Part => ({ design: 'parking-' + name, x, z, w: SIZE[name]![0], d: SIZE[name]![1] });
function lotParts(w: number, d: number): Part[] {
  const x = w / 2, e = d / 2, { back, front, middle } = rowsOf(w, d, true), end = Math.max(...back) / 3 + 0.1667, last = Math.max(...front) / 3 + 0.1667, first = Math.min(...front.filter(v => v > 0)) / 3 - 0.1667, out: Part[] = [];
  for (let k = 0; k < w * 2 - 1; k++) out.push(put('hedge', (k - (w * 2 - 2) / 2) * 0.49, -e + 0.052));
  for (const s of [-1, 1]) {
    out.push(put('tree', s * (end + x) / 2, -e + 0.3), put('bed', s * (end + x) / 2, -e + 0.48));
    out.push(put('tree', s * (last + x) / 2, e - 0.17), put('bed', s * (last + x) / 2, e - 0.37));
    out.push(put('lamp', s * (first + 0.18) / 2, e - 0.36));
  }
  for (const s of [-1, 1]) if (middle.length) {
    out.push(put('tree', s * (last + 0.145), d === 4 ? 0.2 : 0), put(d === 4 ? 'lamp' : 'slim', s * (first - 0.145), 0));
    if (d === 4) { out.push(put('bed', s * (last + 0.145), -0.22)); for (let k = 0; k * 4 + 4 <= middle.length / 4; k++) out.push(put('canopy-row', s * (first + 0.6667 + k * 1.3334), 0)); }
  }
  out.push(put('sign', -(first + 0.2) / 2, e - 0.08), put('payer', (first + 0.2) / 2, e - 0.12));
  return out;
}
// A stadium's: trees and lamps in its beds, a hedge along the street, and benches under trees on the walks. In front of the
// piece beside it (`join`) nothing stands.
function fanParts(f: Fans): Part[] {
  const [w, d] = f.lot, { front } = rowsOf(w, d, true), last = Math.max(...front) / 3 + 0.1667, out: Part[] = [], at = (name: keyof typeof SIZE & string, x: number, z: number) => out.push(put(name, x + f.at.x, z + f.at.y)), e = d / 2;
  planted(f).forEach(x => { at('slim', x / 3, d === 4 ? -0.12 : 0); if (d === 4) at('slim', x / 3, 0.25); });
  for (const s of [-1, 1]) { if (d > 2) at('lamp', s * (last + 0.13), 0); at('lamp', s * 0.27, e - 0.3); }
  at('sign', -0.3, e - 0.08); at('payer', 0.3, e - 0.14);
  if (f.wing) for (let k = 0; k < f.w - 3; k++) { const x = f.join * (f.w / 2 - 3.5 - k); out.push(put(k % 2 ? 'bench' : 'tree', x, -f.d / 2 + (k % 2 ? 0.75 : 0.7))); if (k % 4 === 1) out.push(put('lamp', x + 0.4, -f.d / 2 + 0.75)); }
  else if (f.w > w) for (const z of [-0.95, -0.1, 0.75]) out.push(put('tree', -f.join * (f.w / 2 - 0.82), z));
  return out;
}
const PAVED_PARTS: Record<string, Part[]> = {
  'parking-pocket': [put('hedge', -0.24, -0.41), put('hedge', 0.24, -0.41), put('sign', -0.443, 0.14)].map(p => p.design === 'parking-sign' ? { ...p, w: 0.07 } : p),
  'parking-lane': [put('tree', -0.33, -0.83), put('tree', 0.02, -0.86), put('bed', -0.32, -0.6), put('bed', 0.0, -0.61), put('sign', -0.36, 0.93), put('bed', -0.1, 0.905)],
  'parking-solar': [put('canopy', 0.21, -0.53), put('charger', 0.0, -0.815), put('charger', 0.42, -0.815), put('hedge', 0.22, -0.93), put('tree', -0.75, -0.8), put('tree', -0.68, -0.38), put('bed', -0.8, -0.56),
    put('tree', -0.8, 0.51), put('hedge', -0.42, 0.51), put('hedge', 0.1, 0.51), put('bench', -0.62, 0.72), put('bench', -0.3, 0.72), put('lamp', -0.03, 0.72), put('sign', 0.27, 0.9), put('bed', 0.27, 0.75), put('row', 0.92, 0.1), put('row', 0.92, 0.65)],
  'parking-side': [{ design: 'parking-side-house', x: -0.34, z: -0.09, w: 1.12, d: 0.64 }, put('hedge', -0.705, 0.36), put('bed', 0.01, 0.36), put('row', 0.918, 0.06), put('slim', 0.918, -0.38), put('sign', 0.918, 0.4), put('bed', 0.63, -0.4)],
  'parking-rear': [{ design: 'parking-rear-house', x: -0.31, z: 0.58, w: 1.22, d: 0.51 }, put('tree', -0.76, -0.78), put('tree', -0.68, -0.4), put('bed', -0.62, -0.6), put('tree', 0.72, -0.8), put('bed', 0.72, -0.6), put('lamp', 0.72, -0.42), put('hedge', 0.0, -0.9), put('row', 0.93, 0.35), put('sign', 0.36, 0.9)],
  ...Object.fromEntries(Object.entries(LOTS).map(([id, [w, d]]) => [id, lotParts(w, d)])),
  ...Object.fromEntries(Object.entries(FANS).map(([id, f]) => [id, fanParts(f)])),
};

// ---------- on a dirt road ----------

const DIRT_SIZE: Record<string, [w: number, d: number]> = { sign: [0.12, 0.05], hut: [0.34, 0.3], sofa: [0.28, 0.13], tub: [0.22, 0.12], wreck: [0.19, 0.42], shed: [1.36, 0.76], tree: [0.24, 0.2], fence: [0.44, 0.05], 'fence-b': [0.44, 0.05], tyres: [0.22, 0.17], drums: [0.2, 0.17], hens: [0.15, 0.12] };
const drop = (name: string, x: number, z: number): Part => ({ design: 'dirt-' + name, x, z, w: DIRT_SIZE[name]![0], d: DIRT_SIZE[name]![1] });
function dirtLot(w: number, d: number): Part[] {
  const x = w / 2, e = d / 2, { back, front, middle } = rowsOf(w, d, true), end = Math.max(...back) / 3 + 0.1667, last = Math.max(...front) / 3 + 0.1667, first = Math.min(...front.filter(v => v > 0)) / 3 - 0.1667, out: Part[] = [];
  for (let k = 0; k < w * 2 - 1; k++) if (k * 5 % 7 !== 3) out.push(drop(k % 2 ? 'fence-b' : 'fence', (k - (w * 2 - 2) / 2) * 0.49, -e + 0.055)); // a gap where some fell over
  out.push(drop('hut', -(end + x) / 2, -e + 0.3), drop('wreck', (end + x) / 2, -e + 0.33));
  out.push(drop('tree', -(last + x) / 2, e - 0.24), drop('tyres', (last + x) / 2, e - 0.17), drop('sofa', (last + x) / 2, e - 0.38));
  out.push(drop('sign', -(first + 0.2) / 2, e - 0.13), drop('drums', (first + 0.2) / 2, e - 0.3));
  if (middle.length) out.push(drop('tub', last + 0.16, 0), drop('tree', -last - 0.16, 0.02), drop('hens', first - 0.13, 0), drop('tyres', -first + 0.13, 0));
  return out;
}
const DIRT_PARTS: Record<string, Part[]> = {
  'parking-pocket': [drop('fence', -0.24, -0.43), drop('fence-b', 0.24, -0.43), drop('sign', -0.42, 0.13)],
  'parking-lane': [drop('wreck', -0.31, -0.72), drop('hens', 0.0, -0.84), drop('tyres', 0.02, -0.62), drop('sign', -0.36, 0.9), drop('tub', -0.13, 0.9)],
  'parking-solar': [drop('shed', 0.21, -0.53), drop('hut', -0.74, -0.76), drop('drums', -0.72, -0.4), drop('tree', -0.8, 0.5), drop('sofa', -0.45, 0.62), drop('hens', -0.18, 0.72), drop('tyres', -0.75, 0.82), drop('sign', 0.3, 0.88), drop('fence', -0.4, 0.93)],
  ...Object.fromEntries(Object.entries(LOTS).map(([id, [w, d]]) => [id, dirtLot(w, d)])),
};

export const PARTS: Record<string, Part[]> = { ...PAVED_PARTS, ...Object.fromEntries(Object.entries(DIRT_PARTS).map(([id, list]) => ['dirt-' + id, list])) };
export const PART_DESIGNS = [...new Set(Object.values(PARTS).flat().map(p => p.design))];

// What stands on a car park, each on its own bit of ground, in tiles.
export function partsOf(design: string, rect: Rect, turn: number): { design: string; rect: Rect }[] {
  return (PARTS[design] ?? []).map(p => {
    const at = spin({ x: p.x * CELL, y: p.z * CELL }, turn), [w, h] = (turn % 2 ? [p.d, p.w] : [p.w, p.d]).map(n => n * CELL) as [number, number];
    return { design: p.design, rect: { x: rect.x + rect.w / 2 + at.x - w / 2, y: rect.y + rect.h / 2 + at.y - h / 2, w, h } };
  });
}
