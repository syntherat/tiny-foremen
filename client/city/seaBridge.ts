// Draws the railway's bridges over the sea (shared/city/seaBridges.ts). Each is built once as bars
// and faces in space: a side draws them on small pictures, a length of bridge at a time, and the
// quarter turn (turn.ts) shows the very same ones in 3D. The track stays level with the land, so the
// bridge reaches down from it to the water. Lengths are in tiles, heights too.
import * as Phaser from 'phaser';
import { BODY, sideways, STEP, type SeaBridge } from '../../shared/city/seaBridges.ts';
import type { Turn } from '../../shared/city/turned.ts';
import type { Point } from '../../shared/town.ts';
import { iso } from '../iso.ts';

export type Spot = [number, number, number]; // x, y, up
// layer: under the deck, the deck in order, above it. side: which side of the track, 0 for both.
type Common = { colour: number; layer: 0 | 1 | 2; side: number; at: number; track?: true }; // at: its point along the line. track: rails and sleepers, over every deck that is one with this one
export type Bar = Common & { a: Spot; b: Spot; wide: number };
export type Face = Common & { dots: Spot[] };
export type Built = { bars: Bar[]; faces: Face[] };

const STEEL = [0x9c4a3c, 0x4f7f6b, 0x5f7f9c, 0xd9d3c2], RUST = [0x7c4636, 0x43584f, 0x4a5560, 0x6b4a3a]; // the city's paint; and its older ironwork
const WOOD = 0x8a6440, WOOD_DARK = 0x684930, ROCK = 0xa39c8d, CONCRETE = 0xcfccc3, PALE = 0xe6e3da, GRAVEL = 0xa39a8a, SLEEPER = 0x6f5b48, RAIL = 0xc9ced4, RAIL_DARK = 0x4c4f55;
export const END = 1.3; // tiles at each end that lie on the land
const PART = 0.25; // tiles: a railing beside another deck goes up in lengths this short
const GORE = 1.1; // tiles between two decks that part, as far as one deck still fills it
const APART = 0.56, GAUGE = 0.23, LONGEST = 3; // LONGEST: tiles of one bar, so each length of bridge holds its own part
export const DEEP = { timber: 1.35, truss: 1.5, arch: 1.7, viaduct: 1.9, cables: 2 }; // from the track down to the water

export function built(b: SeaBridge): Built {
  const out: Built = { bars: [], faces: [] }, { line, kind, form } = b, n = line.length - 1, long = n * STEP, edge = b.half + 0.12;
  const across = line.map((_, i) => sideways(line, i));
  // A place `s` tiles along, `off` beside the middle.
  const at = (s: number, off: number, z: number): Spot => {
    const f = Math.min(n, Math.max(0, s / STEP)), i = Math.min(n - 1, Math.floor(f)), t = f - i, p = line[i]!, q = line[i + 1]!, d = across[i]!, e = across[i + 1]!;
    return [p.x + (q.x - p.x) * t + (d.x + (e.x - d.x) * t) * off, p.y + (q.y - p.y) * t + (d.y + (e.y - d.y) * t) * off, z];
  };
  // Its ends on the land; one on another bridge is no end at all.
  const ends = b.open ?? [false, false], inland = (s: number) => Math.min(ends[0] ? Infinity : s, ends[1] ? Infinity : long - s);
  // Over another's deck that this one is one with: no edge, wall or railing there. Where they lie exactly on each other the arm gives way.
  const arm = b.tracks.length < 2 && ends.some(Boolean), give = arm ? 0.16 : 0.02;
  const past = (p: Spot, a: Point, z: Point) => (p[0] - z.x) * (z.x - a.x) + (p[1] - z.y) * (z.y - a.y) > 0.01 && Math.hypot(p[0] - z.x, p[1] - z.y) < 5; // just beyond z, coming from a
  const within = (p: Spot, by = give) => !!b.mates?.some(({ line: l, half, arm: other }) => !past(p, l[1]!, l[0]!) && !past(p, l.at(-2)!, l.at(-1)!) && l.some((q, i) => {
    const o = l[i + 1]; if (!o) return false;
    const u = { x: o.x - q.x, y: o.y - q.y }, t = Math.min(1, Math.max(0, ((p[0] - q.x) * u.x + (p[1] - q.y) * u.y) / (u.x ** 2 + u.y ** 2 || 1)));
    return Math.hypot(q.x + u.x * t - p[0], q.y + u.y * t - p[1]) < half + (arm && other && by === give ? GORE : by);
  }));
  // How much of it shows under the track: nothing where it lies on the land, all of it from END on.
  const shore = (s: number) => Math.min(1, Math.max(0, inland(s) / END));
  // The sea bed rises to the shore at both ends.
  const water = (s: number) => -DEEP[kind] * Math.min(1, Math.max(0.12, inland(s) / 5));
  type Place = [number, number, number]; // along, beside, up
  const bar = (a: Place, z: Place, wide: number, colour: number, layer: 0 | 1 | 2 = 2, side = Math.sign(a[1] + z[1]), taut = false) => {
    const parts = Math.max(1, Math.ceil(Math.abs(z[0] - a[0]) / LONGEST)), on = (t: number): Place => [a[0] + (z[0] - a[0]) * t, a[1] + (z[1] - a[1]) * t, a[2] + (z[2] - a[2]) * t];
    // A taut one is straight from end to end; the others bend with the bridge.
    const u = at(...a), v = at(...z), spot = (t: number): Spot => taut ? [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t] : at(...on(t));
    for (let k = 0; k < parts; k++) { const p = on(k / parts), q = on((k + 1) / parts); out.bars.push({ a: spot(k / parts), b: spot((k + 1) / parts), wide, colour, layer, side, at: (p[0] + q[0]) / 2 }); }
  };
  const face = (dots: Place[], colour: number, layer: 0 | 1 | 2, side = 0, track = false) => out.faces.push({ dots: dots.map(d => at(...d)), colour, layer, side, at: dots.reduce((n, d) => n + d[0], 0) / dots.length, ...(track ? { track } : {}) });
  // A block: along from..to, beside from..to, up from..to, narrower at the top by `lean`.
  const block = ([s, t]: [number, number], [l, r]: [number, number], [low, high]: [number, number], colour: number, layer: 0 | 1 | 2, lean = 0, side = 0) => {
    const c = (a: number, o: number, up: boolean): Place => [a + (up ? (a === s ? lean : -lean) : 0), o + (up ? (o === l ? lean : -lean) : 0), up ? high : low];
    for (const [p, q] of [[[s, l], [t, l]], [[t, l], [t, r]], [[t, r], [s, r]], [[s, r], [s, l]]] as [[number, number], [number, number]][]) face([c(...p, false), c(...q, false), c(...q, true), c(...p, true)], colour, layer, side);
    face([c(s, l, true), c(t, l, true), c(t, r, true), c(s, r, true)], colour, layer, side);
  };
  const even = (length: number, each: number) => Math.max(1, Math.round(length / each));

  // ---------- the deck and its track ----------
  const open = kind === 'timber' || kind === 'truss' || kind === 'arch', thick = kind === 'timber' ? 0.2 : kind === 'viaduct' ? 0.34 : 0.26;
  const skin = kind === 'timber' ? WOOD : kind === 'truss' ? RUST[b.paint]! : kind === 'arch' ? STEEL[b.paint]! : CONCRETE, floor = kind === 'timber' ? WOOD_DARK : open ? 0x77797a : GRAVEL;
  // On the land it is the track's own bed, as flats.ts paints it: same width, same colour, no edge across it. Its
  // rims widen and its colour turns into the deck's on the way out, so there's no line where one meets the other.
  const rim = (s: number) => b.half + (edge - b.half) * shore(s), turned = (s: number) => Math.min(1, Math.max(0, (inland(s) - END) / 8)), strips: (() => void)[] = [];
  for (let i = 0, by = b.mates ? 1 : 2; i < n; i += by) {
    const s = i * STEP, t = Math.min(long, s + STEP * by);
    for (const o of [-1, 1]) {
      if (within(at((s + t) / 2, o * rim(s), 0))) continue;
      face([[s, o * rim(s), 0], [t, o * rim(t), 0], [t, o * rim(t), -thick * shore(t)], [s, o * rim(s), -thick * shore(s)]], skin, 1, o);
      face([[s, o * (b.half - 0.04), 0], [t, o * (b.half - 0.04), 0], [t, o * rim(t), 0], [s, o * rim(s), 0]], kind === 'timber' ? WOOD : open ? 0x8f8f8c : PALE, 1);
    }
    // Each reaches a little under the one before it, or a hairline shows between them.
    for (let q = s; q < t; q += STEP) { const a = Math.max(0, q - 0.06), z = Math.min(t, q + STEP), colour = mix(GRAVEL, floor, turned((q + z) / 2)); strips.push(() => face([[a, -b.half, 0.005], [z, -b.half, 0.005], [z, b.half, 0.005], [a, b.half, 0.005]], colour, 1)); }
  }
  for (const lay of strips) lay();
  const beds = b.tracks.flatMap(({ off, double }) => (double ? [-APART, APART] : [0]).map(o => off + o));
  for (const o of beds) {
    for (let s = 0.2; s < long; s += 0.44) face([[s - 0.085, o - 0.36, 0.01], [s + 0.085, o - 0.36, 0.01], [s + 0.085, o + 0.36, 0.01], [s - 0.085, o + 0.36, 0.01]], kind === 'timber' ? mix(SLEEPER, 0xa98459, turned(s)) : SLEEPER, 1, 0, true);
    for (const g of [-GAUGE, GAUGE]) for (const [w, z, colour] of [[0.06, 0.015, RAIL_DARK], [0.028, 0.02, RAIL]] as const) for (let s = 0; s < long; s += 1) {
      const t = Math.min(long, s + 1); face([[s, o + g - w, z], [t, o + g - w, z], [t, o + g + w, z], [s, o + g + w, z]], colour, 1, 0, true);
    }
  }
  // Where its tracks part, the deck runs on in a wedge between the two, until they are well apart.
  for (const end of [0, 1] as const) if (ends[end] && b.tracks.length > 1) {
    const here = line[end ? n : 0]!, away = b.mates!.filter(m => m.arm).map(m => ({ half: m.half - 0.08, line: Math.hypot(m.line[0]!.x - here.x, m.line[0]!.y - here.y) < Math.hypot(m.line.at(-1)!.x - here.x, m.line.at(-1)!.y - here.y) ? m.line : [...m.line].reverse() }))
      .filter(m => Math.hypot(m.line[0]!.x - here.x, m.line[0]!.y - here.y) < b.half + 3);
    if (away.length !== 2) continue;
    const [p, q] = away as [typeof away[0], typeof away[0]], d = sideways(p.line, 0), side = Math.sign((q.line[0]!.x - p.line[0]!.x) * d.x + (q.line[0]!.y - p.line[0]!.y) * d.y);
    const inner = (m: typeof p, i: number, side: number, z: number): Spot => { const d = sideways(m.line, i), c = m.line[i]!; return [c.x + d.x * side * m.half, c.y + d.y * side * m.half, z]; };
    const most = Math.min(p.line.length, q.line.length) - 1, wide = (i: number) => { const a = inner(p, i, side, 0), z = inner(q, i, -side, 0); return Math.hypot(a[0] - z[0], a[1] - z[1]); };
    let to = 0;
    while (to < most && wide(to + 1) < GORE + 0.2) to++;
    const push = (dots: Spot[], colour: number) => out.faces.push({ dots, colour, layer: 1, side: 0, at: end ? long : 0 });
    for (let i = 0; i < to; i++) push([inner(p, i, side, 0), inner(p, i + 1, side, 0), inner(q, i + 1, -side, 0), inner(q, i, -side, 0)], floor);
    push([inner(p, to, side, 0), inner(q, to, -side, 0), inner(q, to, -side, -thick), inner(p, to, side, -thick)], skin);
  }
  // Where it leaves the land: stone, or concrete. Walls that sink into the ground, so the track runs on level from
  // one to the other: no end of the bridge stands out over the land.
  const stone = open ? ROCK : CONCRETE, wing = edge + 0.12;
  for (const [land, sea] of [[0, END], [long, long - END]] as const) {
    if (ends[land ? 1 : 0]) continue;
    for (const o of [-1, 1]) face([[land, o * b.half, -0.02], [sea, o * wing, -0.02], [sea, o * wing, -0.5]], stone, 0, o);
    face([[sea, -wing, -0.02], [sea, wing, -0.02], [sea, wing, -0.5], [sea, -wing, -0.5]], stone, 0);
    // Its top ends short of the track on the land, or a hair of it shows across the bed.
    const top = land + (sea - land) * 0.4, wide = b.half + (wing - b.half) * 0.4;
    face([[top, -wide, -0.02], [sea, -wing, -0.02], [sea, wing, -0.02], [top, wide, -0.02]], stone, 0);
  }
  // An arm stands on piers of its own from where it is clear of the bridge it leaves.
  const clearOf = (s: number, by: number) => { if (arm) while (s > 0 && s < long && within(at(s, 0, 0), b.half + 0.25)) s += by; return Math.min(long, Math.max(0, s)); };
  const first = ends[0] ? clearOf(0.01, STEP) : END, last = ends[1] ? clearOf(long - 0.01, -STEP) : long - END;
  // Up to where its arches or towers begin, and on from there: plain spans on piers.
  const tall = kind === 'truss' || kind === 'arch' || kind === 'cables', bare = tall && !!b.body && b.body[1] - b.body[0] < BODY;
  const from = bare ? last : tall && b.body ? Math.max(first, b.body[0]) : first, to = bare ? last : tall && b.body ? Math.min(last, b.body[1]) : last, over = to - from;
  const pier = (s: number, colour: number, wide = 0.45, top = -thick) => { block([s - wide - 0.18, s + wide + 0.18], [-edge - 0.2, edge + 0.2], [water(s) - 0.08, water(s) + 0.14], colour, 0); block([s - wide, s + wide], [-edge - 0.02, edge + 0.02], [water(s) + 0.14, top], colour, 0, 0.1); };

  for (const [a, z] of [[first, from], [to, last]] as const) if (z - a > 0.5) {
    const m = even(z - a, 6);
    for (let k = 0; k <= m; k++) { const s = a + (z - a) * k / m; if (s > first + 1 && s < last - 1) pier(s, kind === 'truss' ? ROCK : CONCRETE, 0.35); }
    railing(a, z, kind === 'cables');
  }

  if (arm && kind !== 'timber') for (const [end, s] of [[0, first], [1, last]] as const) if (ends[end]) pier(s, kind === 'truss' ? ROCK : CONCRETE, 0.34);

  if (kind === 'timber') {
    // Trestles: raked posts under a beam, crossed braces, and rails along between them.
    const m = even(over, 2), each = over / m, sides = b.half > 1.6 ? [-1, -0.5, 0, 0.5, 1] : [-1, -0.35, 0.35, 1];
    for (let k = 0; k <= m; k++) {
      const s = from + each * k, low = water(s), foot = edge + 0.28;
      for (const o of sides) bar([s, o * foot, low], [s, o * edge * 0.82, -thick], 0.13, k % 2 ? WOOD : 0x7d5a39, 0, o);
      bar([s, -edge, -thick], [s, edge, -thick], 0.15, WOOD_DARK, 0, 1);
      bar([s, -foot, low + 0.12], [s, edge * 0.85, -thick - 0.1], 0.07, WOOD_DARK, 0, 1);
      bar([s, foot, low + 0.12], [s, -edge * 0.85, -thick - 0.1], 0.07, WOOD_DARK, 0, 1);
      if (k < m) for (const o of [-1, 1]) {
        const next = water(s + each), mid = (z: number) => (z - thick) / 2;
        bar([s, o * (edge + 0.1), mid(low)], [s + each, o * (edge + 0.1), mid(next)], 0.08, WOOD, 0, o);
        if (form || k % 2) bar([s, o * (edge + 0.16), low + 0.15], [s + each, o * edge, -thick - 0.05], 0.06, WOOD_DARK, 0, o);
        if (form || !(k % 2)) bar([s, o * edge, -thick - 0.05], [s + each, o * (edge + 0.16), next + 0.15], 0.06, WOOD_DARK, 0, o);
      }
    }
    // A plain handrail.
    const posts = even(over, 1.5);
    for (const o of [-edge, edge]) {
      for (let k = 0; k <= posts; k++) if (!within(at(from + over * k / posts, o, 0))) bar([from + over * k / posts, o, 0], [from + over * k / posts, o, 0.42], 0.06, WOOD_DARK);
      rail(from, to, o, 0.42, 0.07, 0xa98459); rail(from, to, o, 0.22, 0.045, 0xa98459);
    }
  }

  if (kind === 'truss' && !bare) {
    // Cages of riveted iron from pier to pier: flat-topped ones, or ones with a curved top.
    const m = even(over, form ? 12 : 9.5), each = over / m, colour = RUST[b.paint]!, dark = shade(colour, 0.78);
    for (let k = 0; k <= m; k++) if (k && k < m) pier(from + each * k, ROCK);
    for (let k = 0; k < m; k++) {
      const a = from + each * k + 0.12, z = a + each - 0.24, p = Math.max(4, 2 * Math.round(each / 3.2)), step = (z - a) / p;
      const high = (i: number) => i <= 0 || i >= p ? 0 : form ? 1.25 + 0.75 * Math.sin(Math.PI * i / p) : 1.7;
      for (const o of [-edge, edge]) {
        bar([a, o, 0.02], [z, o, 0.02], 0.15, colour);
        for (let i = 0; i < p; i++) bar([a + step * i, o, high(i)], [a + step * (i + 1), o, high(i + 1)], 0.14, colour);
        for (let i = 1; i < p; i++) bar([a + step * i, o, 0], [a + step * i, o, high(i)], 0.09, colour);
        for (let i = 1; i < p - 1; i++) { const up = i < p / 2; bar([a + step * i, o, up ? high(i) : 0], [a + step * (i + 1), o, up ? 0 : high(i + 1)], 0.07, dark); if (!form) bar([a + step * i, o, up ? 0 : high(i)], [a + step * (i + 1), o, up ? high(i + 1) : 0], 0.05, dark); }
      }
      // The roof of the cage.
      for (let i = 1; i < p; i++) bar([a + step * i, -edge, high(i)], [a + step * i, edge, high(i)], i === 1 || i === p - 1 ? 0.13 : 0.08, colour, 2, 0);
      for (let i = 1; i < p - 1; i++) { bar([a + step * i, -edge, high(i)], [a + step * (i + 1), edge, high(i + 1)], 0.045, dark, 2, 0); bar([a + step * i, edge, high(i)], [a + step * (i + 1), -edge, high(i + 1)], 0.045, dark, 2, 0); }
    }
  }

  if (kind === 'arch' && !bare) {
    // Steel arches the track runs through, hung from them by rods: a row of equal ones, or one great
    // arch in the middle with plain spans leading up to it.
    const colour = STEEL[b.paint]!, light = shade(colour, 1.12), spans: [number, number][] = [];
    if (form && over > 34) {
      const big = Math.min(36, over * 0.5), side = (over - big) / 2, m = even(side, 6);
      for (let k = 0; k < m; k++) for (const s of [from + side * k / m, to - side * k / m]) if (k) pier(s, CONCRETE, 0.35);
      spans.push([from + side, to - side]);
      pier(from + side, CONCRETE, 0.7); pier(to - side, CONCRETE, 0.7);
      for (const [a, z] of [[from, from + side], [to - side, to]] as const) railing(a, z);
    } else { const m = even(over, 17), each = over / m; for (let k = 0; k < m; k++) { spans.push([from + each * k, from + each * (k + 1)]); if (k) pier(from + each * k, CONCRETE, 0.55); } }
    for (const [a, z] of spans) {
      const w = z - a, top = Math.min(5.4, w * 0.21), p = Math.max(8, Math.round(w / 1.3)), high = (i: number) => top * (1 - (2 * i / p - 1) ** 2), s = (i: number) => a + w * i / p, lean = (h: number) => edge + 0.06 - h * 0.05;
      for (const o of [-1, 1]) {
        bar([a, o * edge, 0], [z, o * edge, 0], 0.13, colour);
        for (let i = 0; i < p; i++) bar([s(i), o * lean(high(i)), high(i)], [s(i + 1), o * lean(high(i + 1)), high(i + 1)], 0.24, i % 2 ? colour : light);
        for (let i = 1; i < p; i++) bar([s(i), o * edge, 0], [s(i), o * lean(high(i)), high(i)], 0.045, 0xdfe2e4);
      }
      for (let i = 1; i < p; i++) if (high(i) > 1.35) bar([s(i), -lean(high(i)), high(i)], [s(i), lean(high(i)), high(i)], 0.09, colour, 2, 0);
      for (let i = 1; i < p - 1; i++) if (high(i) > 1.35 && high(i + 1) > 1.35) { bar([s(i), -lean(high(i)), high(i)], [s(i + 1), lean(high(i + 1)), high(i + 1)], 0.05, colour, 2, 0); bar([s(i), lean(high(i)), high(i)], [s(i + 1), -lean(high(i + 1)), high(i + 1)], 0.05, colour, 2, 0); }
    }
  }

  if (kind === 'viaduct') {
    // Concrete: round arches from pier to pier, or a slim beam on forked columns.
    const m = even(over, form ? 5 : 6.5), each = over / m;
    for (let k = 1; k < m; k++) {
      const s = from + each * k;
      if (form) { pier(s, CONCRETE, 0.34, -thick); continue; }
      block([s - 0.55, s + 0.55], [-edge * 0.7, edge * 0.7], [water(s) - 0.08, water(s) + 0.16], CONCRETE, 0);
      block([s - 0.26, s + 0.26], [-edge * 0.42, edge * 0.42], [water(s) + 0.16, -0.95], CONCRETE, 0);
      for (const o of [-1, 1]) bar([s, o * edge * 0.3, -1], [s, o * edge * 0.86, -thick], 0.36, CONCRETE, 0, o);
    }
    if (form) for (let k = 0; k < m; k++) {
      const a = from + each * k, r = 10;
      for (const o of [-edge, edge]) for (let i = 0; i < r; i++) {
        const s = a + each * i / r, t = a + each * (i + 1) / r, drop = (q: number) => { const u = Math.min(1, Math.abs((q - a) / each * 2 - 1) / 0.86); return Math.max(water(q), -thick - 0.1 - 1.15 * (1 - Math.sqrt(1 - u * u))); };
        if (within(at((s + t) / 2, o, 0))) continue;
        face([[s, o, -thick], [t, o, -thick], [t, o, drop(t)], [s, o, drop(s)]], shade(CONCRETE, 0.97), 0, Math.sign(o));
      }
    }
    railing(from, to, true);
  }

  if (kind === 'cables' && !bare) {
    // Two towers, one on a shorter bridge, and a fan of cables from each down to both edges.
    const towers = over < 50 ? [0.5] : [0.24, 0.76], half = over / towers.length / 2, tall = Math.min(9, Math.max(5.5, half * 0.42)), m = even(half - 1, 2);
    for (const t of towers) {
      const s = from + over * t, reach = Math.min(half * 1.04, (Math.min(t, 1 - t) * over)), foot = edge + 0.45, low = water(s);
      block([s - 1.1, s + 1.1], [-foot - 0.35, foot + 0.35], [low - 0.1, low + 0.3], CONCRETE, 0);
      // Legs leaning in to one point, or two upright ones with beams across.
      const head = (h: number) => form ? foot - 0.12 * h / tall : foot + (0.14 - foot) * Math.min(1, h / (tall * 0.8));
      for (const o of [-1, 1]) {
        bar([s, o * foot, low + 0.3], [s, o * head(0), 0], 0.5, PALE, 0, o);
        for (const [a, z] of [[0, tall * 0.8], [tall * 0.8, tall]] as const) bar([s, o * head(a), a], [s, o * head(z), z], 0.42, PALE, 2, o);
      }
      bar([s, -foot, -0.35], [s, foot, -0.35], 0.34, PALE, 0, 1);
      for (const h of form ? [0.45, 0.98] : [0.62]) bar([s, -head(tall * h), tall * h], [s, head(tall * h), tall * h], 0.3, PALE, 2, 0);
      if (!form) bar([s, 0, tall * 0.8], [s, 0, tall * 1.06], 0.34, STEEL[b.paint]!, 2, 0);
      for (const way of [-1, 1]) for (let k = 1; k <= m; k++) for (const o of [-1, 1]) {
        const h = tall * (form ? 0.5 + 0.46 * k / m : 0.72 + 0.26 * k / m);
        bar([s + way * 0.1, o * Math.max(0.1, head(h)), h], [s + way * (1 + (reach - 1) * k / m), o * edge, 0.02], 0.045, 0xf4f4ee, 2, o, true);
      }
    }
    // Piers by the shore, clear of the towers' cables.
    if (towers.length > 1) for (const s of [from + over * 0.08, to - over * 0.08]) pier(s, CONCRETE, 0.35);
    railing(from, to, true);
  }

  // A rail along one edge, left out where another deck joins.
  function rail(a: number, z: number, o: number, up: number, wide: number, colour: number) {
    if (!b.mates) { bar([a, o, up], [z, o, up], wide, colour); return; }
    for (let s = a; s < z - 0.01; s += PART) { const t = Math.min(z, s + PART); if (!within(at((s + t) / 2, o, 0))) bar([s, o, up], [t, o, up], wide, colour); }
  }
  function railing(a: number, z: number, wall = false) {
    if (arm && ends[0] && a === first) a = 0;
    if (arm && ends[1] && z === last) z = long;
    const each = b.mates ? PART : 1;
    for (const o of [-edge, edge]) {
      if (wall) { for (let s = a; s < z; s += each) if (!within(at(s + each / 2, o, 0))) face([[s, o, 0], [Math.min(z, s + each), o, 0], [Math.min(z, s + each), o, 0.22], [s, o, 0.22]], PALE, 2, Math.sign(o)); rail(a, z, o, 0.23, 0.06, 0xf2f0e8); continue; }
      const k = even(z - a, 1.5); rail(a, z, o, 0.36, 0.05, STEEL[b.paint]!);
      for (let i = 0; i <= k; i++) if (!within(at(a + (z - a) * i / k, o, 0))) bar([a + (z - a) * i / k, o, 0], [a + (z - a) * i / k, o, 0.36], 0.045, STEEL[b.paint]!);
    }
  }
  return out;
}

// From one colour to another: by 0 is the first, 1 the second.
function mix(a: number, b: number, by: number): number {
  let out = 0;
  for (const s of [16, 8, 0]) out |= Math.round((a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * by) << s;
  return out;
}

export function shade(colour: number, by: number): number {
  let out = 0;
  for (const s of [16, 8, 0]) out |= Math.min(255, Math.round((colour >> s & 255) * by)) << s;
  return out;
}

const SHARP = 2, EACH = 8, MARGIN = 5; // EACH: tiles of bridge in one picture; MARGIN: pixels round it
const css = (n: number) => '#' + n.toString(16).padStart(6, '0');
type Dot = { x: number; y: number };

// up: pixels a tile's height comes to. A few pictures for each length of bridge: what's behind a
// train on it, and what's in front.
// Gives them back by length, from one shore to the other, so a crew can put it up piece by piece.
export function drawSeaBridge(scene: Phaser.Scene, b: SeaBridge, by: Turn, up: number, flat: number, textures: string[]): Phaser.GameObjects.Image[][] {
  const { bars, faces } = built(b), long = (b.line.length - 1) * STEP, pieces = Math.max(1, Math.round(long / EACH));
  const turned = ([x, y, z]: Spot): Spot => { const p = by.point({ x, y }); return [p.x, p.y, z]; }, put = ([x, y, z]: Spot): Dot => { const q = iso(x, y); return { x: q.x, y: q.y - z * up }; };
  const way = by.step(sideways(b.line, b.line.length >> 1)), near = way.x + way.y >= 0 ? 1 : -1; // which side of it faces us
  type Stroke = { key: number; dots: Dot[]; draw: (c: CanvasRenderingContext2D) => void };
  const groups = Array.from({ length: pieces }, () => ({ back: [[], [], []] as Stroke[][], front: [] as Stroke[], track: [] as Stroke[] }));
  const add = (part: Common, stroke: Stroke) => {
    const g = groups[Math.min(pieces - 1, Math.max(0, Math.floor(Math.floor(part.at + 1e-6) / long * pieces)))]!;
    (part.track && b.mates ? g.track : part.layer === 2 && part.side !== -near ? g.front : g.back[part.layer]!).push(stroke);
  };
  const path = (c: CanvasRenderingContext2D, dots: Dot[]) => { c.beginPath(); dots.forEach((d, i) => i ? c.lineTo(d.x, d.y) : c.moveTo(d.x, d.y)); };
  faces.forEach((f, order) => {
    const p = f.dots.map(turned), [a, q, r] = p as [Spot, Spot, Spot], u = q.map((v, i) => v - a[i]!) as Spot, w = r.map((v, i) => v - a[i]!) as Spot;
    let n: Spot = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const size = Math.hypot(...n) || 1; n = n.map(v => v / size) as Spot;
    // Lit from the left, as every building is; a face looking away shows its other side.
    if (n[0] + n[1] + n[2] < 0) n = n.map(v => -v) as Spot;
    const flatly = Math.abs(n[2]) > 0.7, light = flatly ? 1 : 0.68 + 0.18 * n[1] ** 2 / (n[0] ** 2 + n[1] ** 2 || 1), dots = p.map(put), colour = css(shade(f.colour, light));
    add(f, { key: f.layer === 1 ? (flatly ? 1e4 : 0) + order : p.reduce((s, d) => s + d[0] + d[1] + d[2] * 0.6, 0) / p.length, dots, draw: c => { path(c, dots); c.closePath(); c.fillStyle = colour; c.fill(); if (f.layer === 1 && f.dots.length === 4 || f.layer === 0) { c.strokeStyle = colour; c.lineWidth = 0.4; c.stroke(); } } });
  });
  for (const s of bars) {
    const a = turned(s.a), z = turned(s.b), dots = [put(a), put(z)], wide = Math.max(0.7, s.wide * 26), off = wide * 0.22;
    add(s, { key: (a[0] + z[0] + a[1] + z[1]) / 2 + (a[2] + z[2]) * 0.3, dots, draw: c => {
      c.lineCap = 'round'; c.lineWidth = wide; c.strokeStyle = css(shade(s.colour, wide > 1.4 ? 0.68 : 0.95)); path(c, dots); c.stroke();
      if (wide <= 1.4) return;
      c.lineWidth = wide * 0.55; c.strokeStyle = css(s.colour); path(c, dots.map(d => ({ x: d.x - off, y: d.y - off * 0.6 }))); c.stroke();
    } });
  }
  const out: Phaser.GameObjects.Image[][] = groups.map(() => []);
  const image = (k: number, strokes: Stroke[], depth: number, sharp = SHARP) => {
    if (!strokes.length) return;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const d of strokes.flatMap(s => s.dots)) { left = Math.min(left, d.x); right = Math.max(right, d.x); top = Math.min(top, d.y); bottom = Math.max(bottom, d.y); }
    left = Math.floor(left) - MARGIN; top = Math.floor(top) - MARGIN;
    const key = 'sea-bridge-' + Phaser.Utils.String.UUID(), texture = scene.textures.createCanvas(key, Math.ceil((Math.ceil(right) + MARGIN - left) * sharp), Math.ceil((Math.ceil(bottom) + MARGIN - top) * sharp))!, c = texture.context;
    textures.push(key);
    c.scale(sharp, sharp); c.translate(-left, -top); c.lineJoin = 'round';
    for (const s of strokes) s.draw(c);
    texture.refresh();
    out[k]!.push(scene.add.image(left, top, key).setOrigin(0).setScale(1 / sharp).setDepth(depth));
  };
  const sorted = (list: Stroke[]) => list.sort((a, b) => a.key - b.key);
  groups.forEach((g, k) => {
    const a = Math.round((b.line.length - 1) * k / pieces), z = Math.round((b.line.length - 1) * (k + 1) / pieces), mid = by.point(b.line[(a + z) >> 1]!);
    const low = -DEEP[b.kind], rim = (i: number, o: number): Dot => { const p = b.line[i]!, d = sideways(b.line, i), s = Math.min(b.open?.[0] ? 99 : i, b.open?.[1] ? 99 : b.line.length - 1 - i) * STEP; return put(turned([p.x + d.x * o, p.y + d.y * o, low * Math.min(1, s / 5)])); };
    // Its shadow grows out from the shore: none lies across the track where the bridge begins.
    const lap = b.tracks.length > 1 ? 0 : 3; // one shadow where it lies on another
    const run = Array.from({ length: z - a + 1 }, (_, i) => a + i).filter(i => i >= (b.open?.[0] ? lap : 2) && i < b.line.length - (b.open?.[1] ? lap : 2)), cast = (i: number, o: number): Dot => { const d = rim(i, o), s = Math.min(1, Math.max(0, Math.min(b.open?.[0] ? 99 : i, b.open?.[1] ? 99 : b.line.length - 1 - i) * STEP - END) / 4); return { x: d.x + 6 * s, y: d.y + 4 * s }; };
    const shadow = [...run.map(i => cast(i, -b.half)), ...run.reverse().map(i => cast(i, b.half))];
    // Every shadow, then all that's under any length's deck, then the decks: a pier never shows through the next length's.
    const over = (mid.x + mid.y) * 1e-5;
    image(k, [{ key: 0, dots: shadow, draw: c => { path(c, shadow); c.closePath(); c.fillStyle = 'rgba(15,45,65,0.26)'; c.fill(); } }], flat + 0.6, 1);
    g.back.forEach((list, layer) => image(k, sorted(list), flat + 0.62 + layer * 0.03 + over));
    image(k, sorted(g.track), flat + 0.67 + over);
    image(k, sorted(g.front), mid.x + mid.y + 1);
  });
  return out;
}
