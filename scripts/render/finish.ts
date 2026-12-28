// The last hand on every building of ours: what its flat roofs carry, its name over the door, lamps at the entrance, and which of its
// walls are brick. It looks at the finished model, so a building's own code (districts.ts and the others) only makes its shape.
import * as THREE from 'three';
import { catalogue } from '../../shared/city/catalogue.ts';
import { STARTERS } from '../../shared/city/starters.ts';
import { TOWERS } from '../../shared/city/towers.ts';
import { noise } from '../../shared/noise.ts';
import { box } from './made.ts';
import { cooler, duct, hut, LIGHT, pipes, roofGarden, sign, skylight, solar } from './details.ts';
import { BOARDS, BRICK, FELT, SHEET, of } from './surfaces.ts';

type G = THREE.Group;
type Block = { mesh: THREE.Mesh; box: THREE.Box3; colour: number; flat: boolean }; // flat: a box that stands straight
const SLATE = 0x364657, CHALK = 0xf3eedf, BRICKS = new Set([0xa45642, 0x9f4c3d, 0xc98a5e, 0x9c5442]);
// Not these: cars stand on their roofs, or they have no roof at all.
const BARE = new Set(['Parking garage', 'Surface parking', 'Stadium', 'Stadium parking', 'Arena', 'Architectural landmark', 'House', 'Villa', 'Greenhouse', 'Substation', 'Power station', 'Water works', 'Shopping mall lot']);

// Sheds of folded metal, in these colours; and low roofs that are painted.
const METAL = new Set(['Factory', 'Warehouse', 'Industrial campus', 'Data centre', 'Workshop or garage', 'Food plant', 'Recycling centre', 'Power station', 'Water works', 'Studio', 'Silo']), METALS = new Set([SLATE, 0x99adba, 0x5e7585, 0x95a2a9, 0x23364b]);
const PAINTED = new Map([['Motel', [0xc74337, 0x3985bc, 0x267879]], ['Shop', [0xd94331]], ['Warehouse', [CHALK]], ['Museum', [CHALK]]]);

const BUILDINGS = new Map<string, string>([...catalogue.map(d => [d.id, d.kind] as const), ...STARTERS.map(s => [s.id, 'Starter'] as const), ...TOWERS.map(t => [t.id, 'Tower'] as const)]);

export function finished(model: string, g: G): G {
  const kind = BUILDINGS.get(model); if (kind === undefined) return g;
  g.updateMatrixWorld(true);
  const blocks = blocksOf(g);
  for (const b of blocks) if (BRICKS.has(b.colour) && !(b.mesh.material as THREE.MeshStandardMaterial).metalness && b.box.max.y - b.box.min.y > 0.2) of(BRICK, b.mesh);
  if (METAL.has(kind)) for (const b of blocks) if (METALS.has(b.colour) && b.box.max.y - b.box.min.y > 0.45 && b.box.max.x - b.box.min.x > 0.3) of(b.flat ? SHEET : BOARDS, b.mesh); // round ones have rings
  if (kind === 'Parking garage') front(g, blocks, model);
  if (BARE.has(kind)) return g;
  const seed = [...model].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
  roofs(g, blocks, seed, kind);
  front(g, blocks, model);
  return g;
}

function blocksOf(g: G): Block[] {
  const out: Block[] = [], up = new THREE.Vector3(), side = new THREE.Vector3();
  g.traverse(o => {
    const mesh = o as unknown as THREE.Mesh; if (!mesh.isMesh) return;
    mesh.geometry.computeBoundingBox();
    const e = mesh.matrixWorld; up.setFromMatrixColumn(e, 1); side.setFromMatrixColumn(e, 0);
    out.push({ mesh, box: mesh.geometry.boundingBox!.clone().applyMatrix4(e), colour: (mesh.material as THREE.MeshStandardMaterial).color?.getHex() ?? 0, flat: mesh.geometry.type === 'ExtrudeGeometry' && Math.abs(up.y) > 0.9999 && Math.max(Math.abs(side.x), Math.abs(side.z)) > 0.9999 });
  });
  return out;
}

// ---------- flat roofs ----------

const STEP = 0.08; // the squares a roof is looked at in
type Fits = { w: number; d: number; put: (x: number, z: number) => void };

function roofs(g: G, blocks: Block[], seed: number, kind: string): void {
  for (const plate of blocks) {
    const { min, max } = plate.box, w = max.x - min.x, d = max.z - min.z, y = max.y;
    if (!plate.flat || plate.colour !== SLATE && !PAINTED.get(kind)?.includes(plate.colour) || y < 0.4 || y - min.y > 0.1 || w < 0.36 || d < 0.3) continue;
    const nx = Math.floor(w / STEP), nz = Math.floor(d / STEP), sx = w / nx, sz = d / nz, taken = new Uint8Array(nx * nz);
    const over = blocks.filter(b => b !== plate && b.box.max.y > y + 0.02 && b.box.min.y < y + 0.6 && b.box.max.x > min.x && b.box.min.x < max.x && b.box.max.z > min.z && b.box.min.z < max.z);
    for (const { box: b } of over) for (let i = Math.max(0, Math.floor((b.min.x - min.x) / sx)); i < nx && min.x + i * sx < b.max.x; i++) for (let k = Math.max(0, Math.floor((b.min.z - min.z) / sz)); k < nz && min.z + k * sz < b.max.z; k++) taken[k * nx + i] = 1;
    let free = 0; for (const t of taken) if (!t) free++;
    if (free < taken.length * 0.3) continue; // something bigger stands on it
    of(FELT, plate.mesh);

    // A low wall round it, wherever nothing stands on its edge.
    const rim = blocks.find(b => b.flat && b !== plate && b.colour !== SLATE && b.box.min.x < min.x && b.box.max.x > max.x && b.box.min.z < min.z && b.box.max.z > max.z && b.box.max.y > y - 0.12 && b.box.max.y < y + 0.02);
    if (rim) {
      const { min: a, max: b } = rim.box, high = w * d > 1.2 ? 0.1 : 0.07, base = rim.box.max.y - 0.01, thick = 0.05, cap = rim.colour === CHALK ? 0xfaf6ea : CHALK;
      const wall = (x0: number, z0: number, x1: number, z1: number) => g.add(box(x1 - x0, high, z1 - z0, rim.colour, (x0 + x1) / 2, base, (z0 + z1) / 2, 0), box(x1 - x0 + 0.016, 0.018, z1 - z0 + 0.016, cap, (x0 + x1) / 2, base + high, (z0 + z1) / 2, 0));
      for (const far of [false, true]) {
        const row = far ? nz - 1 : 0, col = far ? nx - 1 : 0;
        for (const [from, to] of runs(nx, i => !taken[row * nx + i])) wall(from ? min.x + from * sx : a.x, far ? b.z - thick : a.z, to < nx ? min.x + to * sx : b.x, far ? b.z : a.z + thick);
        for (const [from, to] of runs(nz, k => !taken[k * nx + col])) wall(far ? b.x - thick : a.x, from ? min.z + from * sz : a.z + thick, far ? b.x : a.x + thick, to < nz ? min.z + to * sz : b.z - thick);
      }
    }
    furnish(g, { x: min.x, z: min.z, y, nx, nz, sx, sz, taken }, noise(seed, Math.round(w * 100) + Math.round(y * 100), 77), kind, w * d * free / taken.length);
  }
}
// Where it is free, from one square to the one after the last; bits shorter than three don't count.
function* runs(n: number, free: (i: number) => boolean): Generator<[number, number]> {
  for (let i = 0; i < n;) { if (!free(i)) { i++; continue; } let to = i; while (to < n && free(to)) to++; if (to - i >= 3) yield [i, to]; i = to; }
}

type Roof = { x: number; z: number; y: number; nx: number; nz: number; sx: number; sz: number; taken: Uint8Array };
const SUNNY = new Set(['School', 'University', 'Library or archive', 'Data centre', 'Laboratory', 'Shopping mall', 'Warehouse', 'Fire station', 'Starter', 'Hospital']), GREEN = new Set(['Apartments', 'Hotel', 'Tower', 'Hospital', 'Mixed use', 'Office']);
function furnish(g: G, r: Roof, luck: number, kind: string, area: number): void {
  const { y } = r, wall = CHALK;
  // From the biggest to the smallest, each once; then coolers, as many as suit the roof.
  const list: Fits[] = [], big = area > 1.6, huge = area > 4;
  if (big && y > 1) list.push({ w: 0.56, d: 0.5, put: (x, z) => hut(g, x, z, y, wall) });
  if (big && (SUNNY.has(kind) || luck > 0.55)) { const cols = huge ? 5 : 4, rows = huge ? 3 : 2; list.push({ w: cols * 0.23 + 0.12, d: rows * 0.33 + 0.1, put: (x, z) => solar(g, x, z, y, cols, rows) }); }
  if (big && GREEN.has(kind) && luck < 0.6) list.push({ w: huge ? 1.3 : 0.9, d: 0.56, put: (x, z) => roofGarden(g, x, z, y, huge ? 1.2 : 0.8, 0.46) });
  for (let i = 0; i < (huge ? 3 : area > 2.4 ? 2 : big ? 1 : 0); i++) list.push({ w: 0.92, d: 0.48, put: (x, z) => skylight(g, x, z, y, 0.8, 0.36) });
  if (big) list.push({ w: 0.8, d: 0.22, put: (x, z) => duct(g, x, z, y, 0.7) });
  const s = area > 0.7 ? 1 : 0.8; for (let i = 0, n = Math.min(4, Math.max(1, Math.round(area * 0.6))); i < n; i++) list.push({ w: 0.36 * s, d: 0.32 * s, put: (x, z) => cooler(g, x, z, y, s) });
  if (area > 0.45) list.push({ w: 0.26, d: 0.18, put: (x, z) => pipes(g, x, z, y) });
  list.forEach((f, i) => place(r, f, i, luck));
}
// In the free place that is nearest to a corner or a side of its own, so things stand in order and the middle stays open.
function place(r: Roof, f: Fits, i: number, luck: number): void {
  const a = Math.ceil(f.w / r.sx), b = Math.ceil(f.d / r.sz), edge = 1; let best: [number, number] | undefined, least = Infinity;
  const turn = (i + Math.floor(luck * 4)) % 4, tx = turn === 0 || turn === 3 ? 0.16 : 0.84, tz = turn < 2 ? 0.2 : 0.8;
  for (let k = edge; k + b <= r.nz - edge; k++) for (let c = edge; c + a <= r.nx - edge; c++) {
    let ok = true; for (let q = k; ok && q < k + b; q++) for (let p = c; p < c + a; p++) if (r.taken[q * r.nx + p]) { ok = false; break; }
    if (!ok) continue;
    const far = Math.hypot((c + a / 2) / r.nx - tx, (k + b / 2) / r.nz - tz); if (far < least - 1e-6) { least = far; best = [c, k]; }
  }
  if (!best) return;
  const [c, k] = best; for (let q = k; q < k + b; q++) for (let p = c; p < c + a; p++) r.taken[q * r.nx + p] = 1;
  f.put(r.x + (c + a / 2) * r.sx, r.z + (k + b / 2) * r.sz);
}

// ---------- the way in ----------

// Its name: where along the front, how high up its board starts, how high the letters are, the board's colour and theirs.
// stands: it stands on what is below it (a canopy, the edge of a roof).
type Name = [text: string, x: number, y: number, high: number, board: number, colour: number, stands?: true];
const TEAL = 0x267879, RED = 0xc74337, BLUE = 0x345587, GOLD = 0xf2ac3e, NAVY = 0x23364b, BROWN = 0x7e3d33;
const NAMES: Record<string, Name> = {
  bakery: ['BAKERY', 0, 0.45, 0.09, BROWN, CHALK], market: ['MARKET', 0, 0.62, 0.12, TEAL, CHALK, true], diner: ['DINER', 0, 0.62, 0.13, RED, CHALK, true],
  hotel0: ['HOTEL', 0, 0.75, 0.1, BROWN, GOLD], hotel1: ['HOTEL', 0.6, 2.0, 0.2, TEAL, CHALK, true], hotel2: ['HOTEL', 0, 0.52, 0.15, NAVY, GOLD, true],
  mall0: ['ARCADE', -1.23, 0.52, 0.11, NAVY, GOLD, true], mall1: ['MALL', 0, 0.84, 0.2, RED, CHALK], mall2: ['MALL', 0, 0.77, 0.16, BROWN, CHALK, true],
  food0: ['TRATTORIA', 0, 0.45, 0.075, BROWN, GOLD], food1: ['CAFE', 0, 0.42, 0.1, BROWN, CHALK, true],
  hospital0: ['HOSPITAL', -0.8, 1.0, 0.095, CHALK, RED], hospital1: ['HOSPITAL', -1.32, 1.62, 0.19, CHALK, RED], hospital2: ['HOSPITAL', -1.8, 2.36, 0.28, CHALK, RED],
  school0: ['SCHOOL', 0, 0.66, 0.095, NAVY, GOLD], school1: ['SCHOOL', 0, 0.86, 0.12, NAVY, CHALK], school2: ['SCHOOL', 0, 0.86, 0.16, NAVY, CHALK],
  university0: ['UNIVERSITY', 0, 1.555, 0.1, CHALK, NAVY], university2: ['UNIVERSITY', 0, 1.555, 0.1, CHALK, NAVY],
  police0: ['POLICE', 0, 0.82, 0.1, BLUE, CHALK, true], police1: ['POLICE', -0.45, 0.92, 0.16, BLUE, CHALK], police2: ['POLICE', -0.7, 1.62, 0.24, BLUE, CHALK],
  fire0: ['FIRE', -0.36, 0.76, 0.13, RED, CHALK], fire1: ['FIRE STATION', 0, 0.8, 0.13, RED, CHALK], fire2: ['FIRE STATION', -0.35, 0.8, 0.17, RED, CHALK],
  museum0: ['MUSEUM', 0, 1.255, 0.1, CHALK, BROWN], library0: ['LIBRARY', 0, 1.025, 0.1, CHALK, BROWN], library1: ['LIBRARY', 0, 0.52, 0.08, BROWN, GOLD, true],
  theatre0: ['CINEMA', 0.1, 0.585, 0.083, RED, LIGHT], theatre1: ['THEATRE', 0, 1.445, 0.1, BROWN, LIGHT], theatre2: ['OPERA', 0, 0.52, 0.2, NAVY, LIGHT, true],
  expo0: ['MARKET HALL', 0, 0.52, 0.12, TEAL, CHALK, true], expo1: ['EXPO', 0, 0.52, 0.22, BLUE, CHALK, true], expo2: ['EXPO', 0, 0.52, 0.24, BLUE, CHALK, true],
  lab0: ['LAB', 0, 0.52, 0.12, TEAL, CHALK, true], lab1: ['LAB', 0.95, 0.84, 0.13, TEAL, CHALK],
  hall0: ['TOWN HALL', 0, 0.68, 0.066, BROWN, GOLD], hall1: ['CITY HALL', 0, 1.325, 0.1, CHALK, BROWN], hall2: ['CITY HALL', 0, 0.52, 0.12, NAVY, GOLD, true],
  garage0: ['PARK', 0.95, 0.965, 0.18, 0x345587, CHALK, true], garage1: ['PARK', 1.1, 0.965, 0.18, 0x345587, CHALK, true], garage2: ['PARK', 0.4, 0.965, 0.18, 0x345587, CHALK, true],
  motel0: ['MOTEL', 0.15, 0.47, 0.1, NAVY, GOLD, true], motel1: ['MOTEL', 0.15, 0.9, 0.1, NAVY, GOLD, true], motel2: ['MOTEL', 0.35, 0.47, 0.1, NAVY, GOLD, true],
};
function front(g: G, blocks: Block[], model: string): void {
  const name = NAMES[model]; if (!name) return;
  const [text, x, y, high, board, colour, stands] = name, z = wallAt(blocks, x, y + (stands ? -0.02 : high * 0.8)) ?? wallAt(blocks, x, y - 0.14);
  if (z === undefined) throw new Error('no wall for the name of ' + model);
  sign(g, text, x, y, z - (stands ? 0.1 : 0), high, board, colour);
}
// The front of whatever stands foremost at this place, that isn't a post.
function wallAt(blocks: Block[], x: number, y: number): number | undefined {
  let z: number | undefined;
  for (const { box: b } of blocks) if (b.min.x < x - 0.12 && b.max.x > x + 0.12 && b.min.y < y && b.max.y > y) z = Math.max(z ?? -Infinity, b.max.z);
  return z;
}
