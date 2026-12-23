// The slow painting, off the page's own thread so the city never stutters: the land a square at a
// time, the hills, and from far away the trees and hills too. Answers one message at a time.
import { wildsOf, type WildKind } from '../../shared/wilds.ts';
import { cuttings } from '../../shared/city/cuttings.ts';
import { sceneryOf, type Scenery } from '../../shared/city/scenery.ts';
import { Terrain } from '../../shared/terrain.ts';
import { Turn, TurnedTerrain } from '../../shared/city/turned.ts';
import type { CityView } from '../../shared/city/view.ts';
import { gridOf, paintLand, shoreAt } from '../groundPainter.ts';
import { paintHills, type HillPictures } from '../hills.ts';
import { iso, tileAt, TILE_W } from '../iso.ts';
import { PALETTES } from '../palette.ts';
import { Flats } from './flats.ts';
import { snowOfPlants } from './treeSnow.ts';
import { LESS, paintHillSnow, paintSnow } from './snowPainter.ts';

export const SQUARE = 512; // pixels a side
export const STEP = 510; //   from one square to the next: they overlap a little, so no seam shows
const FINE = 2; // points of the land's colours per tile, each way

export type Wild = { x: number; y: number; kind: WildKind; variant: number; up: number };
export type Plants = { image: ImageBitmap; small: Uint8Array; wilds: Float32Array; frames: Float32Array }; // six numbers a plant: x, y, up, frame, scale x, scale y; a frame: x, y, w, h, base x, y
export type Ask = { kind: 'start'; view: CityView; epoch: number } | { kind: 'plants'; plants: Plants } | { kind: 'hills'; turn: number }
  | { kind: 'square'; key: string; turn: number; scale: number; cx: number; cy: number; far: boolean; snow?: 'too' | 'only' }
  | { kind: 'hillsnow'; turn: number };
export type Answer = { kind: 'ready'; wilds: Wild[]; scenery: Scenery; epoch: number } | { kind: 'hills'; turn: number; hills: HillPictures | undefined }
  | { kind: 'square'; key: string; pixels?: ImageData | undefined; snow?: ImageData[] | undefined; ms: number } | { kind: 'hillsnow'; turn: number; sheets: ImageData[] };

type Side = { by: Turn; order?: { depth: number; plant?: number; strip?: number }[]; hills?: HillPictures | undefined; sheets?: OffscreenCanvas[]; white?: { sheets: ImageData[]; canvases: OffscreenCanvas[] } | undefined; shadow?: OffscreenCanvas };
let terrain: Terrain, view: CityView, grid: Float32Array, flats: Flats, plants: Plants | undefined;
let raw: Terrain; // before the cuttings: the city is planned on it
const sides = new Map<number, Side>();
const canvas = new OffscreenCanvas(SQUARE, SQUARE), ground = canvas.getContext('2d', { willReadFrequently: true })!;
const answer = (a: Answer, move: Transferable[] = []) => (self as unknown as Worker).postMessage(a, move);

const sideOf = (turn: number): Side => {
  let side = sides.get(turn);
  if (!side) sides.set(turn, side = { by: new Turn(turn, view.width, view.height) });
  return side;
};
// In memory, like the canvas they are drawn on.
const onCanvas = (pixels: ImageData) => { const c = new OffscreenCanvas(pixels.width, pixels.height); c.getContext('2d', { willReadFrequently: true })!.putImageData(pixels, 0, 0); return c; };
function whiteOf(side: Side) {
  const hills = hillsOf(side);
  if (!side.white && hills) { const sheets = paintHillSnow(hills, view.world.seed); side.white = { sheets, canvases: sheets.map(onCanvas) }; }
  return side.white;
}
function hillsOf(side: Side): HillPictures | undefined {
  if (!side.sheets) {
    side.hills = paintHills(new TurnedTerrain(terrain, side.by));
    side.sheets = side.hills?.sheets.map(onCanvas) ?? [];
    if (side.hills) side.shadow = onCanvas(side.hills.shadow.pixels);
  }
  return side.hills;
}

self.onmessage = ({ data: ask }: MessageEvent<Ask>) => {
  if (ask.kind === 'start') {
    const grown = !!terrain; // the same land, with more built on it
    view = ask.view;
    plants = undefined;
    if (!grown) { raw = new Terrain(view.world, view.width, view.height); terrain = cuttings(raw, view); grid = gridOf(terrain, FINE); }
    for (const side of sides.values()) delete side.order;
    const scenery = sceneryOf(view, raw);
    flats = new Flats(scenery, terrain);
    const wilds = wildsOf(terrain).filter(w => !scenery.bare[w.y * view.width + w.x]).map(w => ({ ...w, up: terrain.heightAt(w.x + 0.5, w.y + 0.5) }));
    answer({ kind: 'ready', wilds, scenery, epoch: ask.epoch });
  } else if (ask.kind === 'plants') plants = ask.plants;
  else if (ask.kind === 'hills') answer({ kind: 'hills', turn: ask.turn, hills: hillsOf(sideOf(ask.turn)) });
  else if (ask.kind === 'hillsnow') answer({ kind: 'hillsnow', turn: ask.turn, sheets: whiteOf(sideOf(ask.turn))?.sheets ?? [] });
  else {
    const t = performance.now(), pixels = ask.snow === 'only' ? undefined : square(ask), snow = ask.snow && whiten(ask);
    answer({ kind: 'square', key: ask.key, pixels, snow, ms: performance.now() - t }, [pixels, ...snow ?? []].flatMap(p => p ? [p.data.buffer] : []));
  }
};

function square({ turn, scale, cx, cy, far }: Ask & { kind: 'square' }): ImageData {
  const pen = ground;
  const side = sideOf(turn), { by } = side, left = cx * STEP * scale, top = cy * STEP * scale;
  // Pixels to tiles as the plan has them, and back: both are straight sums, whatever the side.
  const land = (px: number, py: number) => by.back(tileAt(left + px * scale, top + py * scale));
  const a = land(0.5, 0.5), b = land(1.5, 0.5), c = land(0.5, 1.5);
  const image = new ImageData(SQUARE, SQUARE);
  paintLand(new Uint32Array(image.data.buffer), SQUARE, SQUARE, { ...a, right: [b.x - a.x, b.y - a.y], down: [c.x - a.x, c.y - a.y] }, terrain, grid, FINE);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0, 0, SQUARE, SQUARE);
  pen.putImageData(image, 0, 0);

  // The open sea is solid too, so squares can overlap.
  pen.globalCompositeOperation = 'destination-over';
  pen.fillStyle = '#' + PALETTES[terrain.biome].sea.toString(16).padStart(6, '0');
  pen.fillRect(0, 0, SQUARE, SQUARE);
  pen.globalCompositeOperation = 'source-over';

  const put = (x: number, y: number) => { const p = by.point({ x, y }), q = iso(p.x, p.y); return { x: (q.x - left) / scale, y: (q.y - top) / scale }; };
  const o = put(0, 0), x = put(1, 0), y = put(0, 1);
  pen.setTransform(x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y);
  const corners = [land(0, 0), land(SQUARE, 0), land(0, SQUARE), land(SQUARE, SQUARE)], xs = corners.map(p => p.x), ys = corners.map(p => p.y);
  const zero = by.back({ x: 0, y: 0 });
  flats.down = n => { const p = by.back({ x: n / 2, y: n / 2 }); return [p.x - zero.x, p.y - zero.y]; };
  flats.draw(pen, { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }, TILE_W / scale);

  if (far) standing(side, left, top, scale);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  return pen.getImageData(0, 0, SQUARE, SQUARE);
}

// The snow on that square, both layers, half as sharp. From far away the trees stand on it, and the hills are white too.
const small = new OffscreenCanvas(SQUARE / LESS, SQUARE / LESS), brush = small.getContext('2d', { willReadFrequently: true })!;
function whiten({ turn, scale: whole, cx, cy, far }: Ask & { kind: 'square' }): ImageData[] {
  const side = sideOf(turn), { by } = side, left = cx * STEP * whole, top = cy * STEP * whole, scale = whole * LESS, size = SQUARE / LESS;
  const land = (px: number, py: number) => by.back(tileAt(left + px * scale, top + py * scale)), o = land(0, 0), a = land(1, 0), b = land(0, 1);
  const layers = paintSnow(size, view.world.seed, (x, y) => ({ x: o.x + (a.x - o.x) * x + (b.x - o.x) * y, y: o.y + (a.y - o.y) * x + (b.y - o.y) * y }), (x, y) => x < 0 || y < 0 || x > terrain.width || y > terrain.height ? 9 : shoreAt(terrain, grid, FINE, x, y));
  const spot = (x: number, y: number) => { const p = by.point({ x, y }), q = iso(p.x, p.y); return { x: (q.x - left) / scale, y: (q.y - top) / scale }; }, z = spot(0, 0), i = spot(1, 0), j = spot(0, 1);
  const corners = [land(0, 0), land(size, 0), land(0, size), land(size, size)], xs = corners.map(p => p.x), ys = corners.map(p => p.y);
  return layers.map((layer, n) => {
    brush.setTransform(1, 0, 0, 1, 0, 0);
    brush.globalCompositeOperation = 'source-over';
    brush.putImageData(layer, 0, 0);
    brush.globalCompositeOperation = 'destination-out';
    brush.setTransform(i.x - z.x, i.y - z.y, j.x - z.x, j.y - z.y, z.x, z.y);
    brush.strokeStyle = 'rgba(0,0,0,0.85)';
    flats.beds(brush, { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
    if (far) standing(side, left, top, scale, n ? 'cut' : 'white', treesWhite()?.[n]);
    brush.setTransform(1, 0, 0, 1, 0, 0);
    return brush.getImageData(0, 0, size, size);
  });
}

// Only the snow on the trees, a little and a lot.
let onTrees: OffscreenCanvas[] | undefined;
function treesWhite(): OffscreenCanvas[] | undefined {
  if (!onTrees && plants) { const c = new OffscreenCanvas(plants.image.width, plants.image.height), p = c.getContext('2d')!; p.drawImage(plants.image, 0, 0); onTrees = snowOfPlants(p.getImageData(0, 0, c.width, c.height), plants).map(onCanvas); }
  return onTrees;
}

// From far away: the hills and every tree, back to front. how: as they are; or cut out of the snow, the hills with their own on them or bare.
function standing(side: Side, left: number, top: number, scale: number, how: 'plain' | 'white' | 'cut' = 'plain', onTrees?: OffscreenCanvas) {
  const plain = how === 'plain', pen = plain ? ground : brush, hills = hillsOf(side), size = (plain ? SQUARE : SQUARE / LESS) * scale, white = how === 'white' ? whiteOf(side)?.canvases : undefined;
  pen.setTransform(1 / scale, 0, 0, 1 / scale, -left / scale, -top / scale);
  if (plain && hills && side.shadow) pen.drawImage(side.shadow, hills.shadow.left, hills.shadow.top, side.shadow.width * 4, side.shadow.height * 4);
  side.order ??= [
    ...(hills?.strips.map((s, i) => ({ depth: s.depth, strip: i })) ?? []),
    // No grass or flowers: from here they're smaller than a pixel.
    ...Array.from({ length: (plants?.wilds.length ?? 0) / 6 }, (_, i) => i).filter(i => !plants!.small[plants!.wilds[i * 6 + 3]!])
      .map(i => { const p = side.by.tile({ x: plants!.wilds[i * 6]!, y: plants!.wilds[i * 6 + 1]! }); return { depth: p.x + p.y + 0.1, plant: i }; }),
  ].sort((a, b) => a.depth - b.depth);
  for (const { plant, strip } of side.order) {
    if (strip !== undefined) {
      const s = hills!.strips[strip]!, x = s.left / 2, y = s.top / 2, w = s.w / 2, h = s.h / 2;
      if (x < left + size && x + w > left && y < top + size && y + h > top) {
        pen.drawImage(side.sheets![s.sheet]!, s.sheetX, s.sheetY, s.w, s.h, x, y, w, h);
        if (white) { pen.globalCompositeOperation = 'source-over'; pen.drawImage(white[s.sheet]!, s.sheetX, s.sheetY, s.w, s.h, x, y, w, h); pen.globalCompositeOperation = 'destination-out'; }
      }
      continue;
    }
    if (!plants) continue;
    const { wilds, frames, image } = plants, k = plant! * 6, p = side.by.point({ x: wilds[k]! + 0.5, y: wilds[k + 1]! + 0.5 }), at = iso(p.x, p.y);
    if (at.x < left - 40 || at.x > left + size + 40 || at.y < top - 20 || at.y > top + size + 140) continue;
    const f = wilds[k + 3]! * 6, sx = Math.abs(wilds[k + 4]!), sy = wilds[k + 5]!;
    const to = [frames[f]!, frames[f + 1]!, frames[f + 2]!, frames[f + 3]!, at.x - frames[f + 4]! * sx, at.y - wilds[k + 2]! - frames[f + 5]! * sy, frames[f + 2]! * sx, frames[f + 3]! * sy] as const;
    if (onTrees) { pen.drawImage(image, ...to); pen.globalCompositeOperation = 'source-over'; pen.drawImage(onTrees, ...to); pen.globalCompositeOperation = 'destination-out'; continue; }
    pen.drawImage(image, frames[f]!, frames[f + 1]!, frames[f + 2]!, frames[f + 3]!, at.x - frames[f + 4]! * sx, at.y - wilds[k + 2]! - frames[f + 5]! * sy, frames[f + 2]! * sx, frames[f + 3]! * sy);
  }
}
