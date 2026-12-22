// Draws a road over the railway (shared/city/flyover.ts) from one side of the city: its shadow on the
// ground, then the road in pieces a cell long, each at the depth of the ground under it, so buildings
// behind stay behind and those in front stay in front. Between paved streets it's a concrete flyover;
// where a dirt road leads onto it, a country bridge: earth banks, stone where they end, a timber deck.
import * as Phaser from 'phaser';
import { CELL } from '../../shared/city/planGrid.ts';
import { banks, country, sideways, SOLID, spread, STONE, wideOf, type Flyover } from '../../shared/city/flyover.ts';
import type { Turn } from '../../shared/city/turned.ts';
import type { Point } from '../../shared/town.ts';
import { iso } from '../iso.ts';

const SHARP = 2, KERB = 0.36; // tiles
const THICK = 7, WALL = 5; // pixels: the deck's edge, and the low wall along it
const ROAD = '#6a6c7b', EDGE = '#c2c6e4', INNER = '#8f93b4', LINE = '#d5d8ea', PIER = ['#8a8ea6', '#6f7389', '#a3a7c0'];
// The country bridge. Its lane is the dirt road's (scripts/render/made.ts), in the same colours.
const LANE = 0.9, SOFT = 1.05, RUT = 0.39, RAIL = 1.08; // tiles from its middle
const BEAM = 5, POST = 7; // pixels: the deck's edge, and the railing's height
const DIRT = '#bcae92', RUTS = '#a69779', SOIL = '#9a8566', BANK = ['#75633f', '#8f7b52'], ROCK = ['#7d776c', '#a09a8c'];
const BOARDS = ['#a27a50', '#91693f', '#b08a5e', '#997148'], SEAM = '#6f4e2f', BEAMS = ['#5a4330', '#74563a'], RAILS = ['#6b4c30', '#b08a5e'];
type Dot = { x: number; y: number };

export function drawFlyover(scene: Phaser.Scene, f: Flyover, by: Turn, up: number, flat: number, textures: string[]): Phaser.GameObjects.Image[] {
  const middle = f.line.map(p => ({ ...by.point(p), z: p.z * up })), n = middle.length, side = middle.map((_, i) => sideways(middle, i)), out: Phaser.GameObjects.Image[] = [], HALF = wideOf(f) / 2, rural = country(f);
  const put = (p: Point, z: number): Dot => { const q = iso(p.x, p.y); return { x: q.x, y: q.y - z }; };
  const spot = (i: number, off: number, z = 0, ground = false): Dot => { const p = middle[i]!, s = side[i]!; return put({ x: p.x + s.x * off, y: p.y + s.y * off }, ground ? 0 : p.z + z); };
  const image = (dots: Dot[], sharp: number, depth: number, draw: (c: CanvasRenderingContext2D) => void) => {
    const left = Math.floor(Math.min(...dots.map(d => d.x))) - 3, top = Math.floor(Math.min(...dots.map(d => d.y))) - 3, w = Math.ceil(Math.max(...dots.map(d => d.x))) + 3 - left, h = Math.ceil(Math.max(...dots.map(d => d.y))) + 3 - top;
    const key = 'flyover-' + Phaser.Utils.String.UUID(), texture = scene.textures.createCanvas(key, w * sharp, h * sharp)!, c = texture.context;
    textures.push(key);
    c.scale(sharp, sharp); c.translate(-left, -top); c.lineJoin = 'round';
    draw(c); texture.refresh();
    out.push(scene.add.image(left, top, key).setOrigin(0).setScale(1 / sharp).setDepth(depth));
  };
  const fill = (c: CanvasRenderingContext2D, dots: Dot[], colour: string) => { c.fillStyle = colour; c.beginPath(); dots.forEach((d, i) => i ? c.lineTo(d.x, d.y) : c.moveTo(d.x, d.y)); c.closePath(); c.fill(); };
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const band = (a: number, b: number, from: number, to: number, z = 0, ground = false) => [...range(a, b).map(i => spot(i, from, z, ground)), ...range(a, b).reverse().map(i => spot(i, to, z, ground))];

  const all = range(0, n - 1).filter(i => middle[i]!.z > 1), low = all[0] ?? 0, high = all.at(-1) ?? n - 1, shadow = band(low, high, -HALF, HALF, 0, true).map(d => ({ x: d.x + 5, y: d.y + 3 }));
  image(shadow, 1, flat + 0.5, c => fill(c, shadow, 'rgba(30,38,50,0.28)'));

  // One piece of a country bridge, from the ground up.
  const [up1, down1] = rural ? banks(f) : [0, 0];
  const bridge = (c: CanvasRenderingContext2D, a: number, b: number, piers: number[]) => {
    const sunny = (i: number) => Math.abs(side[i]!.x) > Math.abs(side[i]!.y) ? 0 : 1, near = (i: number) => side[i]!.x + side[i]!.y > 0 ? 1 : -1;
    // Half a pixel into the next, or the ground shows through.
    const quad = (p: Dot, q: Dot, r: Dot, s: Dot, colour: string) => { const m = Math.sign(q.x - p.x) * 0.5; fill(c, [p, { x: q.x + m, y: q.y }, { x: r.x + m, y: r.y }, s], colour); };
    for (const i of piers) post(c, middle[i]!, side[i]!, put);
    // The end of each bank, where it looks this way.
    for (const [i, on] of [[up1, 1], [down1, -1]] as const) if (i >= a && i <= b && i > 0 && i < n) {
      const p = middle[i - 1]!, q = middle[i]!;
      if (((q.x - p.x) + (q.y - p.y)) * on > 0.02) fill(c, [spot(i, -HALF), spot(i, HALF), spot(i, HALF, 0, true), spot(i, -HALF, 0, true)], ROCK[1 - sunny(i)]!);
    }
    for (let i = a; i < b; i++) {
      const solid = i < up1 || i >= down1, stone = solid && (i >= up1 - STONE && i < up1 || i >= down1 && i < down1 + STONE);
      for (const way of [-near(i), near(i)]) {
        if (solid) quad(spot(i, way * HALF), spot(i + 1, way * HALF), spot(i + 1, way * (HALF + spread(f, i + 1)), 0, true), spot(i, way * (HALF + spread(f, i)), 0, true), (stone ? ROCK : BANK)[sunny(i)]!);
        else if (way === near(i)) quad(spot(i, way * HALF), spot(i + 1, way * HALF), spot(i + 1, way * HALF, -BEAM), spot(i, way * HALF, -BEAM), BEAMS[sunny(i)]!);
      }
    }
    for (let i = a; i < b; i++) {
      const across = (from: number, to: number, colour: string) => quad(spot(i, from), spot(i + 1, from), spot(i + 1, to), spot(i, to), colour);
      if (i >= up1 && i < down1) {
        across(-HALF, HALF, BOARDS[(i * 7 + (i >> 2)) % BOARDS.length]!);
        c.strokeStyle = SEAM; c.lineWidth = 0.6; c.beginPath(); const p = spot(i, -HALF), q = spot(i, HALF); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
        continue;
      }
      // The dirt road goes on up the bank.
      across(-HALF, HALF, BANK[1]!); across(-SOFT, SOFT, SOIL); across(-LANE, LANE, DIRT);
      for (const r of [-RUT, RUT]) across(r - 0.075, r + 0.075, RUTS);
    }
    // At a paved street its asphalt runs on a little way, with a worn edge, and its pavements end.
    for (const [end, on] of [[0, 1], [n - 1, -1]] as const) if (f.paved[end ? 1 : 0] && end >= a && end <= b) {
      const i = (k: number) => end + k * on;
      fill(c, [spot(i(0), -LANE), spot(i(3), -LANE), spot(i(5), -0.55), spot(i(4), -0.2), spot(i(6), 0.15), spot(i(4), 0.5), spot(i(5), LANE), spot(i(0), LANE)], ROAD);
      for (const way of [-1, 1]) fill(c, [spot(i(0), way * LANE), spot(i(0), way * CELL / 2), spot(i(4), way * SOFT), spot(i(4), way * LANE)], EDGE);
    }
    // Railings where there's a drop: the far one first.
    const high = (i: number) => middle[i]!.z > up * 0.14;
    for (const way of [-near(a), near(a)]) {
      c.lineCap = 'butt';
      for (let i = a; i <= b; i++) if (i % 4 === 0 && high(i)) { const p = spot(i, way * RAIL); c.strokeStyle = RAILS[0]!; c.lineWidth = 1.8; c.beginPath(); c.moveTo(p.x, p.y + 1); c.lineTo(p.x, p.y - POST - 0.8); c.stroke(); }
      for (const [z, wide] of [[POST * 0.5, 1.1], [POST, 1.7]] as const) for (let i = a; i < b; i++) if (high(i) && high(i + 1)) { const p = spot(i, way * RAIL, z), q = spot(i + 1, way * RAIL, z); c.strokeStyle = RAILS[1]!; c.lineWidth = wide; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x + Math.sign(q.x - p.x) * 0.3, q.y); c.stroke(); }
    }
  };

  const each = Math.round(CELL / Math.hypot(f.line[1]!.x - f.line[0]!.x, f.line[1]!.y - f.line[0]!.y)), pieces = Math.max(1, Math.round((n - 1) / each));
  for (let k = 0; k < pieces; k++) {
    // A hair of overlap, so no seam shows between pieces.
    const a = Math.round((n - 1) * k / pieces), b = Math.min(n - 1, Math.round((n - 1) * (k + 1) / pieces) + (k < pieces - 1 ? 1 : 0)), at = middle[(a + b) >> 1]!;
    const piers = f.piers.filter(i => i >= a && (i < b || k === pieces - 1));
    // Which way each edge faces: the near one shows its face.
    const faces = (i: number, way: number) => (side[i]!.x + side[i]!.y) * way > 0.02;
    const dots = [...band(a, b, -HALF, HALF, WALL), ...band(a, b, -HALF, HALF, 0, true), ...band(a, b, -HALF, HALF, -THICK), ...piers.flatMap(i => [put({ x: middle[i]!.x + 1, y: middle[i]!.y + 1 }, 0)])];
    if (rural) for (const i of range(a, b)) for (const way of [-1, 1]) dots.push(spot(i, way * (HALF + spread(f, i)), 0, true), spot(i, way * RAIL, POST + 2));
    image(dots, SHARP, at.x + at.y - 2, c => {
      if (rural) return bridge(c, a, b, piers);
      for (const i of piers) pier(c, middle[i]!, side[i]!, put);
      for (const way of [-1, 1]) for (let i = a; i < b; i++) if (faces(i, way)) {
        const p = f.line[i]!, solid = p.z < SOLID, deep = (j: number) => solid ? spot(j, way * HALF, 0, true) : spot(j, way * HALF, -THICK), light = Math.abs(side[i]!.x) > Math.abs(side[i]!.y);
        // Half a pixel into the next, or the ground shows through.
        const step = spot(i + 1, way * HALF), under = deep(i + 1), more = Math.sign(step.x - spot(i, way * HALF).x) * 0.5;
        fill(c, [spot(i, way * HALF), { x: step.x + more, y: step.y }, { x: under.x + more, y: under.y }, deep(i)], light ? '#575a6b' : '#7b7f97');
      }
      fill(c, band(a, b, -HALF, HALF), EDGE);
      fill(c, band(a, b, -HALF + KERB, HALF - KERB), ROAD);
      c.strokeStyle = LINE; c.lineWidth = 1.1;
      for (let i = a; i < b; i++) if (i % 8 < 4) { c.beginPath(); const p = spot(i, 0), q = spot(i + 1, 0); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke(); }
      // The low walls, growing out of the kerb as the road rises. The far one shows its inside.
      const tall = (i: number) => WALL * Math.min(1, middle[i]!.z / (up * 0.2)), wall = (off: number, colour: string, i: number) => { const p = spot(i, off), q = spot(i + 1, off), more = Math.sign(q.x - p.x) * 0.5; fill(c, [{ x: p.x, y: p.y - tall(i) }, { x: q.x + more, y: q.y - tall(i + 1) }, { x: q.x + more, y: q.y }, p], colour); };
      for (const way of [-1, 1]) for (let i = a; i < b; i++) {
        if (faces(i, way)) wall(way * HALF, Math.abs(side[i]!.x) > Math.abs(side[i]!.y) ? '#a4a8c6' : '#b6bada', i); else wall(way * (HALF - KERB / 2), INNER, i);
        const top = (off: number, j: number) => { const d = spot(j, off); return { x: d.x, y: d.y - tall(j) }; };
        fill(c, [top(way * HALF, i), top(way * HALF, i + 1), top(way * (HALF - KERB / 2), i + 1), top(way * (HALF - KERB / 2), i)], '#d9dcf2');
      }
    });
  }
  return out;
}

// One round column in the middle with a beam across under the road.
function pier(c: CanvasRenderingContext2D, p: Point & { z: number }, side: Point, put: (p: Point, z: number) => Dot): void {
  const foot = put(p, 0), wide = 5.5, top = p.z - THICK - 1, a = put({ x: p.x - side.x, y: p.y - side.y }, top), b = put({ x: p.x + side.x, y: p.y + side.y }, top), head = put(p, top - 4);
  c.fillStyle = 'rgba(30,38,50,0.3)'; c.beginPath(); c.ellipse(foot.x + 3, foot.y + 1, wide * 1.4, wide * 0.7, 0, 0, Math.PI * 2); c.fill();
  const shade = c.createLinearGradient(foot.x - wide, 0, foot.x + wide, 0);
  shade.addColorStop(0, PIER[2]!); shade.addColorStop(0.45, PIER[0]!); shade.addColorStop(1, PIER[1]!);
  c.fillStyle = shade; c.beginPath(); c.moveTo(foot.x - wide, head.y); c.lineTo(foot.x - wide, foot.y); c.ellipse(foot.x, foot.y, wide, wide / 2, 0, Math.PI, 0, true); c.lineTo(foot.x + wide, head.y); c.closePath(); c.fill();
  c.strokeStyle = PIER[1]!; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(a.x, a.y + 1); c.lineTo(b.x, b.y + 1); c.stroke();
}

// Under a country bridge: one timber post on a stone foot, with two struts up to a beam. Only one, in
// the middle, so it never stands on a track that crosses at an angle.
function post(c: CanvasRenderingContext2D, p: Point & { z: number }, side: Point, put: (p: Point, z: number) => Dot): void {
  const at = (off: number, z: number) => put({ x: p.x + side.x * off, y: p.y + side.y * off }, z), foot = at(0, 0), top = p.z - BEAM;
  const line = (a: Dot, b: Dot, wide: number, colour: string) => { c.strokeStyle = colour; c.lineWidth = wide; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); };
  c.fillStyle = 'rgba(30,38,50,0.3)'; c.beginPath(); c.ellipse(foot.x + 3, foot.y + 1, 9, 4.5, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = ROCK[0]!; c.beginPath(); c.moveTo(foot.x - 6, foot.y - 5); c.lineTo(foot.x - 6, foot.y); c.ellipse(foot.x, foot.y, 6, 3, 0, Math.PI, 0, true); c.lineTo(foot.x + 6, foot.y - 5); c.closePath(); c.fill();
  c.fillStyle = ROCK[1]!; c.beginPath(); c.ellipse(foot.x, foot.y - 5, 6, 3, 0, 0, Math.PI * 2); c.fill();
  c.lineCap = 'butt';
  line(at(0, 5), at(0, top), 5, BEAMS[1]!); line({ x: foot.x + 1.6, y: foot.y - 5 }, { x: foot.x + 1.6, y: at(0, top).y }, 1.8, BEAMS[0]!);
  for (const way of [-1, 1]) line(at(0, top * 0.5), at(way * 0.85, top), 2.6, BEAMS[1]!);
  line(at(-1.05, top - 1), at(1.05, top - 1), 4, BEAMS[0]!);
}
