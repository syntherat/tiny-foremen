// The ground of the 3D city, painted from straight above, a square at a time: as sharp from every side, so nothing is painted
// again after a turn. The same land, fields, tracks and snow.
import { cuttings } from '../../shared/city/cuttings.ts';
import { Lanes } from '../../shared/city/lanes.ts';
import { levelCrossings } from '../../shared/city/levelCrossings.ts';
import { placesOf, type Place } from '../../shared/city/parking.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { plantsOf, type Wild } from '../../shared/city/plants.ts';
import { sceneryOf, type Scenery } from '../../shared/city/scenery.ts';
import type { CityView } from '../../shared/city/view.ts';
import { Terrain } from '../../shared/terrain.ts';
import { fleetOf, type Fleet } from '../../shared/city/shipping.ts';
import { Flats, type Box } from '../city/flats.ts';
import { deepAt, paintSnow } from '../city/snowPainter.ts';
import { gridOf, paintLand, shoreAt } from '../groundPainter.ts';
import { hillShade, shapeHills } from '../hills.ts';
import { PALETTES } from '../palette.ts';

export const SIZE = 512, FINE = 2, DEEP = 48; // DEEP: pixels a tile of the level crossings
const SHADED = 4; // the hills' shade: points a tile
// Each painter does one part of what all of them need to know: the city's plan, or the colours of the land. mates: the ways to the others, the first time.
export type Part = { plan: boolean; grid: boolean; land: boolean }; // land: the hills, and what changed
export type Ask = { kind: 'start'; view: CityView; city: number; part: Part; mates: MessagePort[] } | { kind: 'snow' } // city: which one it is, as it grows
  | { kind: 'square'; key: string; x: number; y: number; sharp: number; city: number } | { kind: 'fleet' }; // x, y: its corner, in tiles; sharp: pixels a tile; city: it shows this one or a later one
type Known = { city: number; scenery?: Scenery; grid?: Float32Array };
export type Hills = { at: Float32Array; colours: Uint8Array; order: Uint32Array; snow: Uint8Array };
export type Crossings = { picture: ImageBitmap; cells: { x: number; y: number }[]; across: number };
export type Plan = { scenery: Scenery; plants: Wild[]; lanes: Lanes; points: Float64Array; places: Place[] }; // what the page needs to know of a city that grew
export type Answer = { kind: 'square'; key: string; picture: ImageBitmap; snow?: Uint8Array | undefined } | { kind: 'land'; city: number; hills?: Hills | undefined; crossings?: Crossings | undefined; changed: Box[] } | { kind: 'scenery'; scenery: Scenery } | { kind: 'plan'; plan: Partial<Plan> } // the scenery first, by itself: then what stands there can be made already // hills: only the first time; changed: what lies there is another now; plan: only once it grew
  | { kind: 'fleet'; fleet: Fleet };

let raw: Terrain, before: Map<string, Box> | undefined, hills: Hills | undefined;
let terrain: Terrain, grid: Float32Array | undefined, flats: Flats, view: CityView, snow = false, scenery: Scenery, shade: (x: number, y: number) => number;
let part: Part, mates: MessagePort[] = [], city = 0; // the one it paints
let coming: { city: number; terrain: Terrain; grid?: Float32Array | undefined; scenery?: Scenery } | undefined; // other land, as when a new city's railway is ready: shown once all of it is known
const later: (Ask & { kind: 'square' })[] = []; // squares of a city it doesn't know yet
const post = (answer: Answer, move: Transferable[]) => (self as unknown as Worker).postMessage(answer, move);
const canvas = new OffscreenCanvas(SIZE, SIZE), pen = canvas.getContext('2d', { willReadFrequently: true })!;
const layer = new OffscreenCanvas(SIZE / 2, SIZE / 2), brush = layer.getContext('2d', { willReadFrequently: true })!;

self.onmessage = ({ data: ask }: MessageEvent<Ask>) => {
  if (ask.kind === 'start') { start(ask); return; }
  if (ask.kind === 'snow') { snow = true; return; }
  if (ask.kind === 'fleet') { post({ kind: 'fleet', fleet: fleetOf(view, raw, scenery) }, []); return; }
  if (!grid || ask.city > city) later.push(ask); else paint(ask);
};

// The city may grow: the land stays as it was, with more on it, but for the hills where new track passes. Until it knows the new one's plan, it paints the old one.
function start(ask: Ask & { kind: 'start' }): void {
  const first = !terrain;
  ({ view, part } = ask);
  if (first) {
    raw = new Terrain(view.world, view.width, view.height); terrain = cuttings(raw, view); shade = hillShade(terrain);
    mates = ask.mates; for (const m of mates) m.onmessage = ({ data }: MessageEvent<Known>) => learn(data);
  }
  else {
    const land = cuttings(raw, view);
    if (!land.sameHills(coming?.terrain ?? terrain)) {
      coming = { city: ask.city, terrain: land };
      if (part.grid) { const now = gridOf(land, FINE); for (const m of mates) m.postMessage({ city: ask.city, grid: now } satisfies Known); learn({ city: ask.city, grid: now }); }
    }
  }
  if (part.plan) {
    const now = sceneryOf(view, raw);
    for (const m of mates) m.postMessage({ city: ask.city, scenery: now } satisfies Known);
    post({ kind: 'scenery', scenery: now }, []);
    const lanes = new Lanes(view, now), places = placesOf(view, now, lanes);
    lanes.sent(points => post({ kind: 'plan', plan: { scenery: now, lanes, points, places } }, [points.buffer]));
    learn({ city: ask.city, scenery: now });
  }
  if (part.grid && first) { const now = gridOf(terrain, FINE); for (const m of mates) m.postMessage({ city: 0, grid: now } satisfies Known); learn({ city: 0, grid: now }); }
  if (part.land && first) hills = hillsOf();
}
function learn(what: Known): void {
  let moved = false;
  if (coming && what.city >= coming.city) {
    if (what.grid) coming.grid = what.grid;
    if (what.scenery) { coming.scenery = what.scenery; coming.city = what.city; }
    if (!coming.grid || !coming.scenery) return;
    ({ terrain, grid } = coming as Required<typeof coming>); shade = hillShade(terrain); what = { city: coming.city, scenery: coming.scenery };
    coming = undefined; moved = true;
    if (part.land) hills = hillsOf();
  }
  if (what.scenery && what.city > city) {
    ({ scenery, city } = what); flats = new Flats(scenery, terrain); flats.down = () => [0, 0];
    if (part.grid) post({ kind: 'plan', plan: { plants: plantsOf(terrain, scenery) } }, []);
    if (part.land) {
      const now = flats.parts(), was = before, crossings = crossingsOf(), high = hills; before = now; hills = undefined;
      const changed = was ? [...[...now].filter(([k]) => !was.has(k)), ...[...was].filter(([k]) => !now.has(k))].map(([, box]) => box) : [];
      if (moved) changed.push({ x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity });
      post({ kind: 'land', city, hills: high, crossings, changed }, [...high ? [high.at.buffer, high.colours.buffer, high.order.buffer, high.snow.buffer] : [], ...crossings ? [crossings.picture] : []]);
    }
  }
  grid ??= what.grid;
  if (grid && city) for (const ask of later.splice(0)) if (ask.city > city) later.push(ask); else paint(ask);
}

function paint(ask: Ask & { kind: 'square' }): void {
  const { x, y, sharp } = ask, by = 1 / sharp, image = new ImageData(SIZE, SIZE), seen = { x0: x, y0: y, x1: x + SIZE * by, y1: y + SIZE * by };
  paintLand(new Uint32Array(image.data.buffer), SIZE, SIZE, { x: x + by / 2, y: y + by / 2, right: [by, 1e-12], down: [1e-12, by] }, terrain, grid!, FINE);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0, 0, SIZE, SIZE);
  pen.putImageData(image, 0, 0);
  pen.globalCompositeOperation = 'destination-over'; // the open sea
  pen.fillStyle = '#' + PALETTES[terrain.biome].sea.toString(16).padStart(6, '0');
  pen.fillRect(0, 0, SIZE, SIZE);
  pen.globalCompositeOperation = 'source-over';
  pen.setTransform(sharp, 0, 0, sharp, -x * sharp, -y * sharp);
  flats.draw(pen, seen, sharp * Math.SQRT2);
  shadeOf(x, y, SIZE * by);
  const white = snow ? snowOn(x, y, by) : undefined;
  const picture = canvas.transferToImageBitmap();
  post({ kind: 'square', key: ask.key, picture, snow: white }, [picture, ...white ? [white.buffer] : []]);
}

// The snow that can lie there, at half the size: how deep it gets.
function snowOn(x: number, y: number, by: number): Uint8Array {
  const half = SIZE / 2, step = by * 2, seen = { x0: x, y0: y, x1: x + SIZE * by, y1: y + SIZE * by }, off = (a: number, b: number) => a < 0 || b < 0 || a > terrain.width || b > terrain.height;
  brush.setTransform(1, 0, 0, 1, 0, 0); brush.globalCompositeOperation = 'source-over';
  brush.putImageData(paintSnow(half, view.world.seed, (px, py) => ({ x: x + px * step, y: y + py * step }), (a, b) => off(a, b) ? 9 : shoreAt(terrain, grid!, FINE, a, b)), 0, 0);
  brush.globalCompositeOperation = 'destination-out'; brush.strokeStyle = '#000';
  brush.setTransform(1 / step, 0, 0, 1 / step, -x / step, -y / step);
  flats.beds(brush, seen); flats.airfield(brush, seen, 0, true);
  const { data } = brush.getImageData(0, 0, half, half); return Uint8Array.from({ length: half * half }, (_, i) => data[i * 4 + 3]!);
}

// The shade beside the hills, coarse, which makes it soft.
function shadeOf(x: number, y: number, size: number) {
  const step = Math.max(1 / SHADED, size / 128), n = Math.ceil(size / step) + 2, dark = new ImageData(n, n);
  let some = false;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = x + (i - 0.5) * step, b = y + (j - 0.5) * step;
    if (a < 0 || b < 0 || a >= terrain.width || b >= terrain.height) continue;
    const d = shade(a, b);
    if (d > 0.004) { dark.data[(j * n + i) * 4 + 3] = 255 * d; some = true; }
  }
  if (!some) return;
  const small = new OffscreenCanvas(n, n), k = SIZE / size * step;
  small.getContext('2d')!.putImageData(dark, 0, 0);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.drawImage(small, -k, -k, n * k, n * k);
}

// The hills as a shape, with how deep the snow gets at each point.
function hillsOf(): Hills {
  const hills = shapeHills(terrain), n = hills.at.length / 3, white = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const c = i * 4, light = (hills.colours[c]! + hills.colours[c + 1]! + hills.colours[c + 2]!) / 765;
    white[i] = 255 * Math.min(1, Math.max(0, 0.12 + deepAt(hills.at[i * 3]!, hills.at[i * 3 + 2]!, view.world.seed) * 0.88 + (light - 0.4) * 0.35));
  }
  return { ...hills, snow: white };
}

// Where the railway runs over a street: one cell of the plan each, from straight above.
function crossingsOf(): Crossings | undefined {
  const { cells: level, stops } = levelCrossings(view, scenery), how = new Map(level.map(l => [l.cell, l])), all = [...new Set([...how.keys(), ...stops.map(s => s.cell)])];
  if (!all.length) return undefined;
  const size = CELL * DEEP, across = 8, sheet = new OffscreenCanvas(size * across, size * Math.ceil(all.length / across)), c = sheet.getContext('2d')!;
  const cells = all.map((cell, n) => {
    const at = { x: cell % view.cols * CELL, y: Math.floor(cell / view.cols) * CELL }, rect = { ...at, w: CELL, h: CELL };
    c.save();
    c.setTransform(DEEP, 0, 0, DEEP, n % across * size - at.x * DEEP, Math.floor(n / across) * size - at.y * DEEP);
    c.beginPath(); c.rect(rect.x, rect.y, rect.w, rect.h); c.clip();
    c.strokeStyle = '#f4f4f0'; c.lineWidth = 0.2; c.lineCap = 'butt';
    for (const s of stops) if (s.cell === cell) { c.beginPath(); c.moveTo(s.from.x, s.from.y); c.lineTo(s.to.x, s.to.y); c.stroke(); }
    const crossing = how.get(cell);
    if (crossing) flats.crossing(c, rect, crossing);
    c.restore();
    return at;
  });
  return { picture: sheet.transferToImageBitmap(), cells, across };
}
