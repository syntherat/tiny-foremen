// What lies flat on a new city's ground: fields, paving, footpaths to the ferries and the railway.
// Drawn on a plain canvas whose transform turns tiles (as the plan has them) into pixels, so the
// same code serves every side, every zoom, and the 3D quarter turn.
import type { Biome, Terrain } from '../../shared/terrain.ts';
import type { Rect } from '../../shared/town.ts';
import { placedAt } from '../../shared/city/airportSite.ts';
import { clearAirfield, paintAirfield } from './airfield.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { LevelCell } from '../../shared/city/levelCrossings.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { APART } from '../../shared/city/rails.ts';
import { sideways } from '../../shared/city/seaBridges.ts';
import { GAUGE, gravel, SHINE, Sleepers, STEEL, STONE as STONES, WOOD } from './sleepers.ts';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Box = { x0: number; y0: number; x1: number; y1: number };
type Run = { points: { x: number; y: number }[]; lines: Map<number, Path2D>; box: Box; wet: boolean; double: boolean; line: number };

const STONE: Record<Biome, string> = { meadow: '#b9b2a2', autumn: '#b8a890', boreal: '#a9b0b8', desert: '#d0ad78', tropics: '#c2bba4', blossom: '#c3bcba' };
const MOWN: Record<Biome, string> = { meadow: '#92ad5e', autumn: '#b3a35e', boreal: '#88a27f', desert: '#c9b67c', tropics: '#86b75c', blossom: '#9dba74' }; // the airport's grass
const CROPS = [['#8a6a45', '#7a5b3a'], ['#9fb552', '#86a043'], ['#d8b95a', '#c5a448'], ['#7fa65a', '#6b9349']] as const; // soil, young, ripe, green
// The railway's widths, in tiles (a cell is three).
// (A street is three wide: two tracks together stay well inside that, or the railway looks like a road.)
const BED = 1, BED_DOUBLE = 2.06, RAIL = 0.07;
const SHARP = 64; // pixels a tile is wide, up close
// What a street crosses the rails on. verge: tiles of the cell beside a straight street that aren't street.
const DECKS = {
  paved: { verge: 0.12, rim: '#8d9096', deck: '#bdc0c0', slot: '#4a4d55', boards: [] as string[] },
  dirt: { verge: 0.42, rim: '#5a4330', deck: '#5f4630', slot: '#3d2e22', boards: ['#a27a50', '#91693f', '#b08a5e'] },
};
const FAR_BED = 0.62; // from far away, a line this share as wide
const PIECE = 60; // points of a tenth of a cell in one run, so a square draws only what crosses it

const key = (p: { x: number; y: number }) => Math.round(p.x * 2) + ',' + Math.round(p.y * 2);

export class Flats {
  private readonly scenery: Scenery;
  private readonly biome: Biome;
  private readonly runs: Run[] = [];
  private readonly sleepers = new Sleepers(this.runs);
  private readonly carried = new Set<string>(); // places a sea bridge carries its track over (seaBridge.ts)

  constructor(scenery: Scenery, terrain: Terrain) {
    this.scenery = scenery; this.biome = terrain.biome;
    // Not its first tile or so: the flat track runs on under its ends, and no gap shows.
    for (const b of scenery.seaBridges) for (const t of b.tracks) b.line.forEach((p, i) => { if ((i < 3 && !b.open?.[0]) || (i > b.line.length - 4 && !b.open?.[1])) return; const s = sideways(b.line, i); this.carried.add(key({ x: p.x + s.x * t.off, y: p.y + s.y * t.off })); });
    for (const { points, double, line } of scenery.rails) {
      for (let i = 0; i < points.length - 1; i += PIECE) this.add(points.slice(i, i + PIECE + 1), double, line, terrain);
    }
  }

  private add(points: { x: number; y: number }[], double: boolean, line: number, terrain: Terrain) {
    // Cut where the track leaves the land, so only what's over water is a bridge.
    let from = 0;
    const isWet = (p: { x: number; y: number }) => { const wet = terrain.isWater(Math.floor(p.x), Math.floor(p.y)); return wet && this.onBridge(p) ? 'carried' : wet; };
    for (let i = 1; i <= points.length; i++) {
      if (i < points.length && isWet(points[i]!) === isWet(points[from]!)) continue;
      const part = points.slice(from, Math.min(points.length, i + 1)), box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (const p of part) {
        box.x0 = Math.min(box.x0, p.x - 3); box.x1 = Math.max(box.x1, p.x + 3); box.y0 = Math.min(box.y0, p.y - 3); box.y1 = Math.max(box.y1, p.y + 3);
      }
      const wet = isWet(points[from]!);
      if (part.length > 1 && wet !== 'carried') this.runs.push({ points: part, lines: new Map(), box, wet, double, line });
      from = i;
    }
  }

  private onBridge({ x, y }: { x: number; y: number }): boolean {
    for (const dx of [-0.5, 0, 0.5]) for (const dy of [-0.5, 0, 0.5]) if (this.carried.has(key({ x: x + dx, y: y + dy }))) return true;
    return false;
  }

  // Each thing on the ground, as text, and the land it lies on: what differs from an earlier city has to be painted again.
  parts(): Map<string, Box> {
    const { fields, stone, landings, ends, airport } = this.scenery, all = new Map<string, Box>(), box = (r: Rect): Box => ({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h });
    for (const f of fields) all.set('field' + JSON.stringify(f), box(f.rect));
    for (const p of stone) all.set(`stone${p.x},${p.y}`, box({ x: p.x, y: p.y, w: 1, h: 1 }));
    for (const { path: p } of landings) { const xs = p.map(q => q.x), ys = p.map(q => q.y); all.set('path' + JSON.stringify(p), { x0: Math.min(...xs) - 1, y0: Math.min(...ys) - 1, x1: Math.max(...xs) + 1, y1: Math.max(...ys) + 1 }); }
    for (const e of ends) all.set('end' + JSON.stringify(e), box({ x: e.at.x - 2, y: e.at.y - 2, w: 4, h: 4 }));
    for (const r of this.runs) all.set('track' + JSON.stringify([r.points, r.double, r.line, r.wet]), r.box);
    if (airport?.now?.ground) all.set('airport' + JSON.stringify([airport.rect, airport.now.ground, airport.now.raw]), box({ x: (airport.rect.x - 1) * CELL, y: (airport.rect.y - 1) * CELL, w: (airport.rect.w + 2) * CELL, h: (airport.rect.h + 2) * CELL }));
    return all;
  }

  // Everything that crosses this part of the land. `sharp`: pixels a tile is wide, to leave out what can't be seen.
  draw(c: Pen, seen: Box, sharp: number) {
    const hit = (r: Rect) => r.x < seen.x1 && r.x + r.w > seen.x0 && r.y < seen.y1 && r.y + r.h > seen.y0;
    const { fields, stone, landings } = this.scenery;
    for (const f of fields) if (hit(f.rect)) this.field(c, f.rect, CROPS[f.crop]!, f.alongX, sharp);
    this.airfield(c, seen, sharp);
    c.fillStyle = STONE[this.biome];
    for (const p of stone) c.fillRect(p.x, p.y, 1, 1);
    // Footpaths from the street down to each ferry.
    if (sharp > 5) for (const { path: way } of landings) {
      const path = new Path2D();
      for (const { x, y } of way) path.lineTo(x, y);
      c.lineCap = c.lineJoin = 'round';
      c.lineWidth = 0.72; c.strokeStyle = '#9d9a92'; c.stroke(path);
      c.lineWidth = 0.6; c.strokeStyle = '#c8c5bc'; c.stroke(path);
    }
    this.track(c, seen, sharp);
    if (sharp > 5) for (const { at, to } of this.scenery.ends) if (hit({ x: at.x - 2, y: at.y - 2, w: 4, h: 4 })) this.buffer(c, at, to);
  }

  // The airport's ground, drawn in its own cells and turned into its place. cleared: only where the snow is taken off it.
  airfield(c: Pen, seen: Box, sharp: number, cleared = false) {
    const { airport: site } = this.scenery, r = site?.rect;
    if (!site?.now?.ground || (r!.x - 1) * CELL > seen.x1 || (r!.x + r!.w + 1) * CELL < seen.x0 || (r!.y - 1) * CELL > seen.y1 || (r!.y + r!.h + 1) * CELL < seen.y0) return;
    const at = placedAt(site), o = at.tile({ x: 0, y: 0 }), x = at.tile({ x: 1, y: 0 }), y = at.tile({ x: 0, y: 1 }), a = at.back({ x: seen.x0 / CELL, y: seen.y0 / CELL }), b = at.back({ x: seen.x1 / CELL, y: seen.y1 / CELL });
    c.save();
    c.transform(x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y);
    c.beginPath(); c.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y)); c.clip();
    if (cleared) clearAirfield(c, at.airport, site.now.ground, site.now.raw); else paintAirfield(c, at.airport, site.now.ground, MOWN[this.biome], sharp > 5, site.now.raw);
    c.restore();
  }

  // Where a line ends for now: a heap of gravel, and a red and white beam on two posts across the rails.
  private buffer(c: Pen, at: { x: number; y: number }, to: { x: number; y: number }) {
    const up = (by: number) => this.down(-by), side = { x: -to.y, y: to.x }, spot = (off: number, on: number, by: number): [number, number] => { const [x, y] = up(by); return [at.x + side.x * off + to.x * on + x, at.y + side.y * off + to.y * on + y]; };
    const bar = (a: [number, number], b: [number, number], width: number, colour: string) => { c.lineWidth = width; c.strokeStyle = colour; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); };
    c.save();
    c.lineCap = 'round';
    bar(spot(-0.3, 0.1, 0), spot(0.3, 0.1, 0), 0.7, '#8f8676');
    bar(spot(-0.3, 0.1, 0.08), spot(0.3, 0.1, 0.08), 0.5, '#a89f8e');
    c.lineCap = 'butt';
    for (const s of [-0.28, 0.28]) { bar(spot(s, 0.25, 0.05), spot(s, -0.08, 0.5), 0.09, '#3f434a'); bar(spot(s, -0.08, 0), spot(s, -0.08, 0.5), 0.12, '#565b63'); }
    bar(spot(-0.5, -0.1, 0.5), spot(0.5, -0.1, 0.5), 0.26, '#c8372d');
    for (const s of [-0.3, 0.1]) bar(spot(s, -0.1, 0.5), spot(s + 0.2, -0.1, 0.5), 0.26, '#f3efe6');
    c.restore();
  }

  private field(c: Pen, r: Rect, [base, line]: readonly [string, string], alongX: boolean, sharp: number) {
    const x = r.x + 0.25, y = r.y + 0.25, w = r.w - 0.5, h = r.h - 0.5;
    c.fillStyle = base; c.fillRect(x, y, w, h);
    if (sharp <= 5) return;
    c.fillStyle = line;
    if (alongX) for (let k = 0.15; k < h; k += 0.5) c.fillRect(x, y + k, w, 0.2);
    else for (let k = 0.15; k < w; k += 0.5) c.fillRect(x + k, y, 0.2, h);
  }

  private track(c: Pen, seen: Box, sharp: number) {
    const runs = this.runs.filter(({ box: b }) => b.x0 < seen.x1 && b.x1 > seen.x0 && b.y0 < seen.y1 && b.y1 > seen.y0);
    const all = (list: Run[], width: (r: Run) => number, colour: string) => { c.strokeStyle = colour; for (const r of list) this.beside(c, r, 0, width(r)); };
    const far = sharp <= 5, wide = (more: number) => (r: Run) => (r.double ? BED_DOUBLE : BED) * (far ? FAR_BED : 1) + more;
    c.lineCap = 'butt'; c.lineJoin = 'round';
    const wet = runs.filter(r => r.wet);
    if (wet.length) {
      // A bridge: its shadow on the water, its side, its deck. Up the screen is towards -x and -y.
      for (const [drop, colour, more] of [[1.5, 'rgba(20,50,70,0.3)', 0.2], [0.7, '#8d897e', 0.35], [0.45, '#a6a296', 0.35], [0.2, '#8d897e', 0.35]] as const) {
        c.save(); c.translate(...this.down(drop)); all(wet, wide(more), colour); c.restore();
      }
      all(wet, wide(0.4), '#d0ccc0'); all(wet, wide(0.05), '#a39a8a');
    }
    const dry = runs.filter(r => !r.wet);
    if (far) { all(dry, wide(0), '#8f8676'); return; }
    // One bed of gravel under all of them, higher in the middle; then every sleeper, and every rail on top.
    c.lineCap = 'round';
    all(dry, wide(0.42), 'rgba(84,92,52,0.28)'); all(dry, wide(0.24), '#92887a'); all(dry, wide(0.1), '#9c9283');
    c.lineCap = 'butt';
    all(runs, wide(-0.04), STONES);
    c.strokeStyle = gravel(c);
    for (const r of runs) this.beside(c, r, 0, wide(0.2)(r));
    const parts = runs.map(r => this.sleepers.of(r));
    c.fillStyle = 'rgba(58,48,38,0.42)';
    for (const p of parts) c.fill(p.shade);
    WOOD.forEach((colour, i) => { c.fillStyle = colour; for (const p of parts) c.fill(p.wood[i]!); });
    c.fillStyle = 'rgba(255,236,205,0.2)';
    for (const p of parts) c.fill(p.edge);
    c.fillStyle = '#35322f';
    for (const p of parts) c.fill(p.bolts);
    this.rails(c, runs);
  }

  // Only the beds of the tracks on land: snow is wiped off them (snowPainter.ts).
  beds(c: Pen, seen: Box) {
    c.lineCap = 'square'; c.lineJoin = 'round';
    for (const r of this.runs) if (r.box.x0 < seen.x1 && r.box.x1 > seen.x0 && r.box.y0 < seen.y1 && r.box.y1 > seen.y0) this.beside(c, r, 0, (r.double ? BED_DOUBLE : BED) * 0.92);
  }

  // One cell of a street with the railway on it: the track runs through on its gravel, on top of the
  // street, and where people cross there's a deck level with the rails (levelCrossings.ts).
  crossing(c: Pen, { x, y, w, h }: Rect, { kind, alongX }: LevelCell) {
    const seen = { x0: x, y0: y, x1: x + w, y1: y + h }, runs = this.runs.filter(({ box: b }) => b.x0 < seen.x1 && b.x1 > seen.x0 && b.y0 < seen.y1 && b.y1 > seen.y0);
    this.track(c, seen, SHARP);
    if (kind === 'beside') return;
    const look = DECKS[kind], edge = alongX === undefined ? 0 : look.verge, half = (r: Run) => (r.double ? BED_DOUBLE : BED) / 2;
    c.save();
    c.beginPath();
    c.rect(x + (alongX === false ? edge : 0), y + (alongX ? edge : 0), w - (alongX === false ? edge * 2 : 0), h - (alongX ? edge * 2 : 0));
    c.clip();
    c.lineCap = 'butt'; c.lineJoin = 'round';
    c.strokeStyle = look.rim;
    for (const r of runs) this.beside(c, r, 0, half(r) * 2 + 0.24);
    c.strokeStyle = look.deck;
    for (const r of runs) this.beside(c, r, 0, half(r) * 2 + 0.08);
    // Boards run along the rails; panels have joints across them.
    if (kind === 'dirt') for (const r of runs) {
      const n = Math.round(half(r) * 2 / 0.2), wide = half(r) * 2 / n;
      for (let k = 0; k < n; k++) { c.strokeStyle = look.boards[k * 7 % 3]!; this.beside(c, r, -half(r) + (k + 0.5) * wide, wide * 0.8); }
    } else {
      c.setLineDash([0.05, 0.7]); c.strokeStyle = look.rim;
      for (const r of runs) this.beside(c, r, 0, half(r) * 2);
      c.setLineDash([]);
    }
    // A dark slot beside each rail, for the wheels.
    c.strokeStyle = look.slot;
    for (const r of runs) for (const side of r.double ? [-1, 1] : [0]) for (const s of [-1, 1]) this.beside(c, r, side * APART + s * GAUGE, RAIL * 2.6);
    this.rails(c, runs);
    c.restore();
  }

  // Which way is down the screen, in the plan's tiles: the page sets it for the side it's seen from.
  down: (by: number) => [number, number] = by => [by / 2, by / 2];

  // Every rail in layers, each layer of all of them at once, so tracks that meet are one piece of steel.
  private rails(c: Pen, runs: Run[]) {
    const all = (gap: number, wide: number, colour: string) => {
      c.strokeStyle = colour;
      for (const r of runs) for (const side of r.double ? [-1, 1] : [0]) for (const s of [-1, 1]) this.beside(c, r, side * APART + s * gap, wide);
    };
    c.save(); c.translate(0.05, 0.05); all(GAUGE, 0.1, 'rgba(40,32,26,0.35)'); c.restore();
    for (const [wide, colour] of STEEL) all(GAUGE, wide, colour);
    c.strokeStyle = 'rgba(66,58,50,0.75)'; c.lineWidth = 0.035;
    for (const r of runs) c.stroke(this.sleepers.of(r).gaps);
    all(GAUGE - 0.008, SHINE, 'rgba(255,255,255,0.85)');
  }

  // A line running beside the track's middle, `off` tiles from it.
  private beside(c: Pen, { points, lines }: Run, off: number, width: number) {
    let line = lines.get(off);
    if (!line) {
      line = new Path2D();
      points.forEach((p, i) => {
        const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!, n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const x = p.x - (b.y - a.y) / n * off, y = p.y + (b.x - a.x) / n * off;
        if (i) line!.lineTo(x, y); else line!.moveTo(x, y);
      });
      lines.set(off, line);
    }
    c.lineWidth = width;
    c.stroke(line);
  }
}
