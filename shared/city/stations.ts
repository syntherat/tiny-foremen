// The stations' looks, and how the pieces of one stand on its reserved land. Each world has its
// own look, from its seed, so it never changes; how many tracks and platforms there are comes
// from the world's railway plan. The pieces are made in scripts/render/stationModels.ts.
import { noise } from '../noise.ts';
import type { Rect } from '../town.ts';
import type { Forecourt } from './forecourt.ts';
import { CELL } from './planGrid.ts';
import type { Stage } from './railAge.ts';

export type StationShape = 'vault' | 'wave' | 'fold' | 'wing';
export type StationLook = { id: string; shape: StationShape; frame: number; accent: number; wall: number; soffit: number; tint: number };
const look = (id: string, shape: StationShape, frame: number, accent: number, wall: number, soffit: number, tint: number): StationLook => ({ id, shape, frame, accent, wall, soffit, tint });

export const LOOKS: StationLook[] = [
  look('vault-a', 'vault', 0xf4f2ea, 0x1f9a94, 0xd9d2c1, 0xe8e2d2, 0x8cc7dc), //  white steel, sea green
  look('vault-b', 'vault', 0x3f4d5c, 0xe0763f, 0xb86f4e, 0x8b9aa6, 0x9ccfd6), //  dark steel and brick, orange
  look('wave-a', 'wave', 0xf6f3ea, 0x2f78c4, 0xe3dccb, 0xb98452, 0x93cbe2), //    white over timber, blue
  look('wave-b', 'wave', 0xe9e4d6, 0xc94b40, 0x6d7a86, 0x9a6a48, 0xa3d3d3), //    cream over dark timber, red
  look('fold-a', 'fold', 0x4a5968, 0xf0b13c, 0xe4ddcc, 0x9aa6b0, 0x86c3dd), //    graphite, gold
  look('fold-b', 'fold', 0xf5f3ec, 0xc9463d, 0xcfd6da, 0xe5e0d3, 0x9bd0dc), //    white, red
  look('wing-a', 'wing', 0xf5f3ec, 0x5b6fd0, 0xd6d9dc, 0xe5e0d3, 0x8fc6e4), //    white, violet blue
  look('wing-b', 'wing', 0xdfe5e8, 0x2ea36a, 0xcdbf9f, 0xb98452, 0x9fd6cd), //    silver, green
];
export const SHEDS = [2, 3, 4, 5, 6, 7, 8]; // cells across: Central's tracks, and any platform between them
export const BRIDGES = [3, 4, 5, 6]; // cells long, from the house's side to another platform
export const OLD = ['wood-hall', 'wood-open', 'wood-roofed', 'brick-hall', 'brick-central', 'brick-wing', 'brick-way', 'brick-island', 'brick-island-roofed', 'brick-island-stairs', 'brick-open', 'brick-roofed']; // before the city is modern
export const GROUND = ['station-old-yard', 'station-old-cart', 'station-old-path'];
export const stationPieces = (id: string) => ['open', 'roofed', 'hall', 'central', 'square', 'steps', 'taxis', 'bus', ...BRIDGES.map(n => `bridge${n}`), 'wing', 'island', 'island-stairs', ...OLD, ...SHEDS.flatMap(w => [`shed${w}`, `shed${w}end`])].map(p => `station-${id}-${p}`).concat(GROUND);

export const lookOf = (seed: number): StationLook => LOOKS[Math.floor(noise(seed % 9973, Math.floor(seed / 9973), 430) * LOOKS.length)]!;

// A piece's own name, the same however many others there are.
export const pieceKey = (p: Pick<StationPiece, 'x' | 'y' | 'over'>) => `station-${p.x}-${p.y}${p.over ? '-over' : ''}`;
export const isHouse = (id: string) => /-(hall|central)$/.test(id);
export type StationPiece = { id: string; turn: number; x: number; y: number; rect: Rect; over?: boolean }; // its middle and its ground in tiles; over: above the tracks

// Platforms along the rows beside a track, roofed in the middle; at Central a great shed over all
// the tracks; and the house where its forecourt is (shared/city/forecourt.ts), or no house yet.
// rect: in cells. stage: how far it has grown (railAge.ts); running: the track there is by now.
// free: nothing on this cell. rails: does any track, now or later, run over this ground (in tiles)?
export function stationOf(rect: Rect, track: (cell: number) => boolean, cols: number, look: StationLook, court?: Pick<Forecourt, 'row' | 'at' | 'long' | 'side'>, stage: Stage = 4, running = track, free: (cell: number) => boolean = () => false, rails: (ground: Rect) => boolean = () => false): StationPiece[] {
  const alongX = rect.w >= rect.h, long = alongX ? rect.w : rect.h, deep = alongX ? rect.h : rect.w;
  const at = (a: number, b: number) => alongX ? { x: rect.x + a, y: rect.y + b } : { x: rect.x + b, y: rect.y + a };
  const isTrack = (a: number, b: number) => { const p = at(a, b); return track(p.y * cols + p.x); };
  const share = (b: number) => { let n = 0; for (let a = 0; a < long; a++) if (isTrack(a, b)) n++; return n / long; };
  const all = Array.from({ length: deep }, (_, b) => b), rows = all.filter(b => share(b) < 0.5), out: StationPiece[] = [];
  const near = (b: number) => { for (let d = 1; d <= 4; d++) if (share(b - d) >= 0.5 || share(b + d) >= 0.5) return d; return 9; };
  const central = rows.length < deep, side = court?.side ?? 1;
  const block = (piece: string, turn: number, a: number, b: number, w: number, d = 1, over = false) => {
    const p = at(a, b), r = { x: p.x * CELL, y: p.y * CELL, w: (alongX ? w : d) * CELL, h: (alongX ? d : w) * CELL };
    if (!over) for (let k = 0; k < w; k++) if (isTrack(a + k, b)) return;
    out.push({ id: `station-${look.id}-${piece}`, turn, x: r.x + r.w / 2, y: r.y + r.h / 2, rect: r, ...(over ? { over } : {}) });
  };
  // Between two lines side by side: a slim platform just as wide as the gap, reached by stairs from a
  // passage below. Tracks are where they were: lines run a cell apart, which leaves room for it.
  const islands = (style: string, from: number, to: number, roofed: (a: number) => boolean) => {
    const on = (a: number, b: number) => { const p = at(a, b); return p.x >= 0 && p.x < cols && isTrack(a, b) && running(p.y * cols + p.x); }, stairs = Math.floor((from + to) / 2);
    for (let b = -2; b <= deep; b++) {
      const cells = Array.from({ length: to - from }, (_, k) => from + k);
      if (!cells.every(a => on(a, b) && on(a, b + 1))) continue; // not where one only passes or bends away
      const own: StationPiece[] = [];
      for (const a of cells) {
        const p = at(a, b), x = p.x * CELL, y = p.y * CELL, rect = alongX ? { x, y: y + CELL - 0.5, w: CELL, h: 1 } : { x: x + CELL - 0.5, y, w: 1, h: CELL };
        own.push({ id: `station-${look.id}-${style}${a === stairs ? '-stairs' : roofed(a) ? '-roofed' : ''}`, turn: facing, x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, rect });
      }
      if (!own.some(p => rails(p.rect))) out.push(...own); // a track joining there leaves no room
    }
  };
  // A small station with a line along each side has a platform for the second one too, on the strip
  // between that line and its own land, if nothing else is there.
  const second = (piece: string) => {
    if (central) return;
    const runs = (b: number) => Array.from({ length: long }, (_, a) => at(a, b)).every(p => p.x >= 0 && p.y >= 0 && p.x < cols && track(p.y * cols + p.x) && running(p.y * cols + p.x));
    for (const [b, line, others] of [[-1, -2, [deep, deep + 1]], [deep, deep + 1, [-1, -2]]] as const) {
      if (!runs(line) || !others.some(runs)) continue;
      const strip = Array.from({ length: long }, (_, a) => at(a, b));
      if (strip.every(p => p.x >= 0 && p.y >= 0 && p.x < cols && free(p.y * cols + p.x))) strip.forEach((_, a) => block((piece && piece + '-') + (Math.abs(a - (long - 1) / 2) <= long / 4 ? 'roofed' : 'open'), alongX ? 0 : 1, a, b, 1));
    }
  };
  const facing = alongX ? (side > 0 ? 0 : 2) : side > 0 ? 1 : 3;
  if (stage < 3) return old();
  if (court) block(court.long === 4 ? 'central' : 'hall', facing, court.at, court.row, court.long);
  // Which rows are platforms: every one by a track. A small station with none that close has the nearest.
  const closest = Math.min(...rows.map(near)), platforms = rows.filter(b => near(b) === 1 || (!central && near(b) === closest && (closest < 9 ? true : b !== court?.row && b === rows.find(r => r !== court?.row))));
  for (const b of platforms) for (let a = 0; a < long; a++) {
    if (court && b === court.row && a >= court.at && a < court.at + court.long) continue;
    // Central's house runs the whole length: the platform on its own row is inside it.
    if (central && court && b === court.row) { block('wing', facing, a, b, 1); continue; }
    // Under the great shed a platform needs no roof of its own.
    block(Math.abs(a - (long - 1) / 2) <= long / 4 && !(central && b !== court?.row) ? 'roofed' : 'open', alongX ? 0 : 1, a, b, 1);
  }
  islands('island', 0, long, () => false);
  second('');
  if (!central) return out;

  // The shed: over every row but the house's, a cell short of both ends.
  // Half of it first, on the house's side.
  const wide = all.filter(b => b !== court?.row || (b !== 0 && b !== deep - 1)), half = Math.max(SHEDS[0]!, Math.ceil(wide.length / 2));
  const covered = stage > 3 ? wide : side > 0 ? wide.slice(-half) : wide.slice(0, half), across = covered.length;
  if (SHEDS.includes(across) && long >= 5) for (let a = 1; a < long - 1; a++) {
    const end = a === 1 || a === long - 2, first = a === 1;
    block(`shed${across}${end ? 'end' : ''}`, alongX ? (first ? 2 : 0) : first ? 1 : 3, a, covered[0]!, 1, across, true);
  }
  // A footbridge at the end away from the house, from its side to the furthest platform it can reach.
  if (court) {
    const reach = rows.filter(b => b !== court.row && BRIDGES.includes(Math.abs(b - court.row) + 1)).sort((a, b) => Math.abs(b - court.row) - Math.abs(a - court.row))[0];
    const a = court.at + court.long / 2 > long / 2 ? 0 : long - 1;
    if (reach !== undefined && court.row >= 0 && court.row < deep) block(`bridge${Math.abs(reach - court.row) + 1}`, facing, a, Math.min(reach, court.row), 1, Math.abs(reach - court.row) + 1, true);
  }
  return out;

  // Before the great shed: a halt or a brick station on the same land. Until a track that is still to
  // come is laid, its row is free, so the platforms are always right beside the ones there are.
  function old(): StationPiece[] {
    const style = stage ? 'brick' : 'wood', home = court?.row ?? (side > 0 ? deep - 1 : 0), from = (b: number) => Math.abs(b - home);
    const railed = (a: number, b: number) => { const p = at(a, b); return running(p.y * cols + p.x); };
    const runs = (b: number) => { let n = 0; for (let a = 0; a < long; a++) if (railed(a, b)) n++; return n / long >= 0.5; };
    const put = (piece: string, turn: number, a: number, b: number, w = 1) => {
      for (let k = 0; k < w; k++) if (railed(a + k, b)) return;
      const p = at(a, b), r = { x: p.x * CELL, y: p.y * CELL, w: (alongX ? w : 1) * CELL, h: (alongX ? 1 : w) * CELL };
      out.push({ id: piece.startsWith('old') ? 'station-' + piece : `station-${look.id}-${piece}`, turn, x: r.x + r.w / 2, y: r.y + r.h / 2, rect: r });
    };
    // A small station has a platform only where a track runs by now.
    const by = (b: number) => runs(b - closest) || runs(b + closest);
    const closest = Math.min(...rows.map(near)), some = rows.some(b => near(b) === closest && by(b)), served = central ? all.filter(b => !runs(b) && (runs(b - 1) || runs(b + 1))) : rows.filter(b => near(b) === closest && (by(b) || !some));
    const used = served.sort((a, b) => from(a) - from(b)).slice(0, central && stage === 2 ? undefined : stage + 1);
    const middle = court ? court.at + court.long / 2 : long / 2, size = Math.min(long, central ? [4, 7, long][stage]! : long);
    const first = Math.max(0, Math.min(long - size, Math.round(middle - size / 2)));
    // A halt's house is right behind its platform; a brick station's stands where the great one will.
    const w = court && court.long === 4 && stage ? 4 : 2, back = court && used.length ? Math.sign(court.row - used[0]!) : 0;
    const row = !court ? home : !stage && central && back ? used[0]! + back : court.row, start = court ? court.at + (court.long - w) / 2 : 0;
    if (court) put(w === 4 ? 'brick-central' : style + '-hall', facing, start, row, w);
    // A brick station runs along its platform, on its own row or the one behind: that begins inside it.
    const winged = !!court && central && stage > 0 && used.some(b => Math.abs(b - row) <= 1);
    if (winged) for (let a = first; a < first + size; a++) if (a < start || a >= start + w) put('brick-wing', facing, a, row);
    for (const b of used) for (let a = first; a < first + size; a++) {
      if (winged && b === row) continue;
      if (court && b === row && a >= start && a < start + w) continue;
      const roof = Math.abs(a + 0.5 - (first + size / 2)) < (stage === 2 ? size / 3 : 1);
      put(`${style}-${roof ? 'roofed' : 'open'}`, alongX ? 0 : 1, a, b);
    }
    if (stage) second('brick');
    if (stage) islands('brick-island', first, first + size, a => Math.abs(a + 0.5 - (first + size / 2)) < size / 3);
    // The way in from the street, and on to each platform over whatever track there is.
    if (court && used.length) {
      const a = Math.floor(middle), rowsOf = [court.row, row, ...used], low = Math.min(...rowsOf), high = Math.max(...rowsOf);
      for (let b = low; b <= high; b++) if (b !== row && !used.includes(b)) put(stage ? 'brick-way' : 'old-path', alongX ? 0 : 1, a, b);
    }
    return out;
  }
}
