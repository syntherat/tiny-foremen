// The roads over the railway and the railway's bridges over the sea, in 3D, as the city draws them by hand
// (client/city/flyover.ts, client/city/seaBridge.ts): the same sizes and colours, with their shadows.
import { banks, country, HIGH, sideways, SOLID, spread, STONE, wideOf, type Flyover } from '../../shared/city/flyover.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { STEP, type SeaBridge } from '../../shared/city/seaBridges.ts';
import { built, DEEP, END, type Spot } from '../city/seaBridge.ts';
import { UP_PX } from '../city/turn.ts';
import { BARE } from '../../scripts/render/surfaces.ts';
import { at, wide, type Drawn } from './drawn.ts';

const KERB = 0.36, THICK = 7, WALL = 5; // tiles; pixels: the deck's edge, and the low wall along it
const ROAD = 0x6a6c7b, EDGE = 0xc2c6e4, INNER = 0xa9add0, LINE = 0xd5d8ea, SIDE = 0x9195ae, WALLS = 0xd2d6f2, TOP = 0xdfe2f7, PIER = 0x9b9fb8, UNDER = 0x5a5d6e;
const LANE = 0.9, SOFT = 1.05, RUT = 0.39, RAIL = 1.08; // of a country bridge, in tiles from its middle
const BEAM = 5, POST = 7; // pixels
const DIRT = 0xbcae92, RUTS = 0xa69779, SOIL = 0x9a8566, BANK = 0x9d8860, ROCK = 0xb0aa9b, BOARDS = [0xa27a50, 0x91693f, 0xb08a5e, 0x997148], SEAM = 0x6f4e2f, BEAMS = 0x86664a, RAILS = 0xbd9669, POSTS = 0x80603f;
const SHADE = 0x1e2632, DARK = 0.28 * 255; // what it lies in the shadow of

export function flyover(f: Flyover, { solid, clear }: Drawn): void {
  const { line } = f, n = line.length, up = 0.5 * HIGH * UP_PX, half = wideOf(f) / 2, side = line.map((_, i) => sideways(line, i)), high = (i: number) => line[i]!.z * up;
  // off: tiles to its right; z: pixels over the road, or over the ground.
  const spot = (i: number, off: number, z = 0) => at(line[i]!.x + side[i]!.x * off, line[i]!.y + side[i]!.y * off, high(i) + z), foot = (i: number, off: number, z = 0) => at(line[i]!.x + side[i]!.x * off, line[i]!.y + side[i]!.y * off, z);
  const across = (i: number, from: number, to: number, z: number, colour: number) => solid.quad(spot(i, from, z), spot(i, to, z), spot(i + 1, to, z), spot(i + 1, from, z), colour, true);
  const upright = (i: number, off: number, z0: (i: number) => number, z1: (i: number) => number, colour: number) => solid.quad(foot(i, off, z0(i)), foot(i + 1, off, z0(i + 1)), foot(i + 1, off, z1(i + 1)), foot(i, off, z1(i)), colour, true);
  for (let i = 0; i + 1 < n; i++) if (high(i) > 1 && high(i + 1) > 1) clear.quad(...([[i, -half], [i, half], [i + 1, half], [i + 1, -half]] as const).map(([k, off]) => at(line[k]!.x + side[k]!.x * off + 0.17, line[k]!.y + side[k]!.y * off + 0.02, 1.8)) as [Dot, Dot, Dot, Dot], SHADE, true, 1, DARK);
  if (country(f)) { timber(); return; }

  const tall = (i: number) => WALL * Math.min(1, line[i]!.z / 0.2), low = (i: number) => line[i]!.z < SOLID ? 0 : high(i) - THICK;
  for (let i = 0; i + 1 < n; i++) {
    solid.street = true; across(i, -half + KERB, half - KERB, 0, ROAD);
    if (i % 8 < 4) across(i, -0.045, 0.045, 0.4, LINE);
    solid.street = false;
    if (line[i]!.z >= SOLID || line[i + 1]!.z >= SOLID) across(i, -half, half, -THICK, UNDER);
    for (const way of [-1, 1]) {
      const out = way * half, inner = way * (half - KERB / 2);
      across(i, way * (half - KERB), inner, 0, EDGE);
      upright(i, out, low, high, SIDE); upright(i, out, high, k => high(k) + tall(k), WALLS); upright(i, inner, high, k => high(k) + tall(k), INNER);
      solid.quad(spot(i, inner, tall(i)), spot(i, out, tall(i)), spot(i + 1, out, tall(i + 1)), spot(i + 1, inner, tall(i + 1)), TOP, true);
    }
    // Where the ramp ends and the deck begins.
    if ((line[i]!.z < SOLID) !== (line[i + 1]!.z < SOLID)) { const k = line[i]!.z < SOLID ? i + 1 : i; solid.quad(foot(k, -half), foot(k, half), spot(k, half, -1), spot(k, -half, -1), SIDE, true); }
  }
  // Round columns in the middle, with a beam across under the road.
  for (const i of f.piers) {
    const p = line[i]!, top = high(i) - THICK;
    solid.post(p.x / CELL, p.y / CELL, 0, (top - 3) / UP_PX, wide(5.5), wide(5.5), PIER, 12); solid.bar(spot(i, -1, -THICK - 3.5), spot(i, 1, -THICK - 3.5), wide(7), PIER);
    disc(p.x + 0.12, p.y + 0.05, 8);
  }

  function disc(x: number, y: number, r: number): void { const ring = (k: number) => at(x + Math.cos(k * Math.PI / 5) * wide(r) * CELL, y - Math.sin(k * Math.PI / 5) * wide(r) * CELL, 1.6); for (let k = 0; k < 10; k++) clear.tri(at(x, y, 1.6), ring(k), ring(k + 1), SHADE, 1, DARK); }

  // Earth banks, stone where they end, and a timber deck on posts.
  function timber(): void {
    const [from, to] = banks(f), drop = (i: number) => high(i) > up * 0.14;
    for (let i = 0; i + 1 < n; i++) {
      const bank = i < from || i >= to, stone = bank && i >= from - STONE && i < to + STONE;
      if (bank) { across(i, -half, half, 0, BANK); across(i, -SOFT, SOFT, 0.3, SOIL); across(i, -LANE, LANE, 0.6, DIRT); for (const r of [-RUT, RUT]) across(i, r - 0.075, r + 0.075, 0.9, RUTS); }
      else { across(i, -half, half, 0, BOARDS[(i * 7 + (i >> 2)) % 4]!); across(i, -half, half, -BEAM, SEAM); solid.bar(spot(i, -half, 0.1), spot(i, half, 0.1), wide(0.7), SEAM); }
      for (const way of [-1, 1]) {
        if (bank) solid.quad(foot(i, way * (half + spread(f, i))), foot(i + 1, way * (half + spread(f, i + 1))), spot(i + 1, way * half), spot(i, way * half), stone ? ROCK : BANK, true);
        else upright(i, way * half, k => high(k) - BEAM, high, BEAMS);
        if (drop(i) && drop(i + 1)) for (const [z, thick] of [[POST * 0.5, 1.1], [POST, 1.7]] as const) solid.bar(spot(i, way * RAIL, z), spot(i + 1, way * RAIL, z), wide(thick), RAILS);
      }
    }
    for (let i = 0; i < n; i += 4) if (drop(i)) for (const way of [-1, 1]) solid.bar(spot(i, way * RAIL, -1), spot(i, way * RAIL, POST + 0.8), wide(1.9), POSTS);
    for (const i of [from, to - 1]) if (i > 0 && i < n) solid.quad(foot(i, -half), foot(i, half), spot(i, half), spot(i, -half), ROCK, true);
    // At a paved street its asphalt runs on a little way, with a worn edge, and its pavements end.
    for (const [end, on] of [[0, 1], [n - 1, -1]] as const) if (f.paved[end ? 1 : 0]) {
      const p = (k: number, off: number) => spot(end + k * on, off, 1.3), edge = [p(3, -LANE), p(5, -0.55), p(4, -0.2), p(6, 0.15), p(4, 0.5), p(5, LANE)];
      for (const [k, colour] of [p(0, -LANE), ...edge].entries()) if (edge[k]) solid.tri(p(0, 0), colour, edge[k]!, ROAD).tri(p(0, 0), edge[k]!, colour, ROAD);
      solid.tri(p(0, 0), edge.at(-1)!, p(0, LANE), ROAD).tri(p(0, 0), p(0, LANE), edge.at(-1)!, ROAD);
      for (const way of [-1, 1]) solid.quad(p(0, way * LANE), p(0, way * half), p(4, way * SOFT), p(4, way * LANE), EDGE, true);
    }
    // One post on a stone foot, with two struts up to a beam: only one, so it never stands on a track that crosses at an angle.
    for (const i of f.piers) {
      const p = line[i]!, top = high(i) - BEAM;
      solid.post(p.x / CELL, p.y / CELL, 0, 5 / UP_PX, wide(6), wide(6), ROCK, 10); solid.bar(foot(i, 0, 5), foot(i, 0, top), wide(5), BEAMS); solid.bar(foot(i, -1.05, top - 1), foot(i, 1.05, top - 1), wide(4), POSTS);
      for (const way of [-1, 1]) solid.bar(foot(i, 0, top * 0.5), foot(i, way * 0.85, top), wide(2.6), BEAMS);
      disc(p.x + 0.12, p.y + 0.05, 9);
    }
  }
}
type Dot = ReturnType<typeof at>;

export function railBridge(b: SeaBridge, { solid, clear, bulbs }: Drawn): void {
  const { bars, faces, lamps } = built(b), dot = ([x, y, z]: Spot): Dot => [x / CELL, z / CELL, y / CELL], n = b.line.length;
  // Its shadow on the water grows out from the shore. Where two bridges begin as one, it lies there only once.
  const lap = b.tracks.length > 1 ? 0 : 3, from = b.open?.[0] ? lap : 2, to = n - (b.open?.[1] ? lap : 2);
  const cast = (i: number, off: number) => { const p = b.line[i]!, d = sideways(b.line, i), far = Math.min(b.open?.[0] ? 99 : i, b.open?.[1] ? 99 : n - 1 - i) * STEP, s = Math.min(1, Math.max(0, far - END) / 4); return dot([p.x + d.x * off + 0.25 * s, p.y + d.y * off + 0.06 * s, -DEEP[b.kind] * Math.min(1, far / 5)]); };
  clear.made = BARE;
  for (let i = from; i + 1 < to; i++) clear.quad(cast(i, -b.half), cast(i, b.half), cast(i + 1, b.half), cast(i + 1, -b.half), 0x0f2d41, true, 1, 0.26 * 255);
  for (const { dots, colour, track, made } of faces) {
    const [p, q, r, s] = dots.map(dot) as [Dot, Dot, Dot, Dot?];
    solid.made = made ?? (track ? BARE : 0);
    // What lies flat is only seen from above.
    if (track && s) { if ((q[2] - p[2]) * (r[0] - p[0]) > (q[0] - p[0]) * (r[2] - p[2])) solid.quad(p, q, r, s, colour); else solid.quad(s, r, q, p, colour); }
    else if (s) solid.quad(p, q, r, s, colour, true); else solid.tri(p, q, r, colour).tri(r, q, p, colour);
  }
  solid.made = clear.made = 0;
  // Cables are thin lines, as bright from every side.
  for (const { a, b: z, wide: thick, colour } of bars) { solid.shine = thick < 0.06 ? 0.45 : 0; solid.bar(dot(a), dot(z), thick / CELL, colour); }
  solid.shine = 0;
  for (const { spot: [x, y, z], red } of lamps) bulbs.push({ x, y, z: z / CELL * UP_PX, size: red ? 34 : 40, colour: red ? 0xff5a4a : 0xffd27a, bright: red ? 0.9 : 0.75 });
}
