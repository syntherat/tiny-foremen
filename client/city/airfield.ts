// An airport's ground (docs/airport.md): its mown field with the fence round it, runways, taxiways, aprons, roads and
// car parks, and all that is painted on them. Drawn flat with a pen that already counts in the airport's own cells
// (shared/city/airport.ts), for the city, its quarter turn and the drawings alike.
import { now, reachOf, type Airport, type AirportLevel, type Runway, type Slab, type Stand, type Way } from '../../shared/city/airport.ts';
import { BAY, bentBays } from '../../shared/city/dropOff.ts';
import { noise } from '../../shared/noise.ts';
import type { Point } from '../../shared/town.ts';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const TAR = '#595d65', SHOULDER = '#777b80', WAY = '#696d74', SLAB = '#bcbcb4', RIM = '#94958d', WHITE = '#f4f2ea', YELLOW = '#efbf3f', RED = '#c8372f', ROAD = '#646974', KERB = '#d8d3c6';

function line(pen: Pen, color: string, wide: number, points: Point[], dash: number[] = [], bend = 0): void {
  pen.strokeStyle = color; pen.lineWidth = wide; pen.setLineDash(dash); pen.beginPath(); pen.moveTo(points[0]!.x, points[0]!.y);
  points.slice(1).forEach((p, i) => { const next = points[i + 2]; if (bend && next) pen.arcTo(p.x, p.y, next.x, next.y, bend); else pen.lineTo(p.x, p.y); });
  pen.stroke(); pen.setLineDash([]);
}
const p = (x: number, y: number): Point => ({ x, y });
const slabs = (pen: Pen, list: Slab[], grow: number, round: number) => { pen.beginPath(); for (const s of list) pen.roundRect(s.x - grow, s.y - grow, s.w + 2 * grow, s.h + 2 * grow, s.dome ? [s.dome + grow, s.dome + grow, round + grow, round + grow] : (s.round ?? round) + grow); pen.fill(); };

// base: the colour of its grass, by the city's own land. raw: it is being laid, and was as at that level before.
export function paintAirfield(pen: Pen, a: Airport, level: AirportLevel, base = '#8fa968', close = true, raw?: AirportLevel | 0): void {
  if (raw !== undefined) { if (raw) paintAirfield(pen, a, raw, base, close); else { pen.fillStyle = base; slabs(pen, a.land.filter(s => now(s, level)), -0.1, 0.5); } return earth(pen, a, level, raw); }
  const on = <T extends { from: number; to?: number }>(list: T[]) => list.filter(s => now(s, level)), land = on(a.land), paved = level > 1, runways = on(a.runways), taxi = on(a.taxi), aprons = on(a.aprons);
  pen.save(); pen.lineJoin = 'round'; pen.lineCap = 'butt';
  // The field: a little lighter than the land round it, a track and a fence along its edge, grass mown in stripes.
  if (paved) { pen.fillStyle = 'rgba(120,105,70,0.28)'; slabs(pen, land, 0.02, 0.5); } pen.fillStyle = base; const mown = paved ? land : runways.map(r => { const e = reachOf(r, level); return { from: 1, x: e.a.x - 0.8, y: e.a.y - 1.3, w: e.b.x - e.a.x + 1.6, h: 2.6 }; }); slabs(pen, mown, -0.1, 0.5);
  pen.save(); pen.beginPath(); for (const s of mown) pen.roundRect(s.x + 0.14, s.y + 0.14, s.w - 0.28, s.h - 0.28, 0.2); pen.clip();
  for (let i = -a.deep; i < a.wide; i += 1) { pen.fillStyle = 'rgba(255,255,220,0.09)'; pen.beginPath(); pen.moveTo(i, 0); pen.lineTo(i + 0.5, 0); pen.lineTo(i + 0.5, a.deep); pen.lineTo(i, a.deep); pen.fill(); }
  pen.restore();
  // Everything paved, its edges first so that all of it joins.
  const shape = (grow: number, color: string, tint: string) => {
    pen.lineCap = 'butt'; for (const t of taxi) line(pen, color, t.wide + grow * 2, t.points, [], 1.1);
    pen.fillStyle = tint; slabs(pen, aprons, grow, 0.25);
  };
  if (paved) { shape(0.09, SHOULDER, RIM); for (const r of runways) { const { a: from, b: to } = reachOf(r, level); line(pen, SHOULDER, r.wide + 0.2, [from, to]); } shape(0, WAY, SLAB); for (const t of taxi) for (const [q, o] of [[t.points[0]!, t.points[1]!], [t.points.at(-1)!, t.points.at(-2)!]] as const) meet(pen, q, o, t.wide, a, level); }
  else for (const t of taxi) for (const [wide, tint] of [[1.1, 'rgba(206,212,130,0.45)'], [0.16, 'rgba(150,120,70,0.4)']] as const) for (const s of wide > 1 ? [0] : [-0.14, 0.14]) line(pen, tint, wide, shift(t.points, s)); // worn by the wheels
  if (close && paved) joints(pen, aprons);
  for (const r of runways) runway(pen, r, level, close, runways);
  if (paved) { for (const t of taxi) { line(pen, YELLOW, 0.036, t.points, [], 1.1); if (close) for (const s of [-1, 1]) line(pen, 'rgba(239,191,63,0.35)', 0.016, shift(t.points, s * (t.wide / 2 - 0.05)), [], 1.1); }
    for (const r of runways) holds(pen, r, level, a); }
  if (paved) service(pen, on(a.service), taxi, close);
  if (paved) roadsAndParks(pen, a, level); else for (const t of on(a.roads)) { line(pen, '#c9b083', t.wide + 0.06, t.points, [], 0.5); line(pen, '#b89a68', t.wide - 0.16, t.points, [], 0.5); line(pen, '#c9b083', t.wide - 0.38, t.points, [], 0.5); } // a track of earth
  for (const s of on(a.stands)) stand(pen, s, level, a);
  pen.restore();
}

// What is kept clear of snow: all that is paved, once it is.
export function clearAirfield(pen: Pen, a: Airport, level: AirportLevel, raw?: AirportLevel | 0): void {
  const at = raw ?? level; if (at < 2) return;
  const on = <T extends { from: number; to?: number }>(list: T[]) => list.filter(s => now(s, at)), all = 'rgba(0,0,0,0.92)';
  pen.save(); pen.lineJoin = 'round'; pen.lineCap = 'butt';
  for (const r of on(a.runways)) { const e = reachOf(r, at as AirportLevel); line(pen, all, r.wide, [e.a, e.b]); }
  for (const t of [...on(a.taxi), ...on(a.service), ...on(a.roads)]) line(pen, all, t.wide, t.points, [], 0.8);
  pen.fillStyle = all; slabs(pen, [...on(a.aprons), ...on(a.parks), ...on(a.walks), ...on(a.bays)], 0, 0.25);
  pen.restore();
}

// Where the ground is being made: earth, rolled flat, in the shape of what comes.
function earth(pen: Pen, a: Airport, level: AirportLevel, was: AirportLevel | 0): void {
  const on = <T extends { from: number; to?: number }>(list: T[]) => list.filter(s => now(s, level) && !(was && now(s, was)));
  pen.save(); pen.lineJoin = 'round'; pen.lineCap = 'butt';
  for (const [grow, color] of [[0.16, '#8a6742'], [0, '#a67f53']] as const) {
    pen.fillStyle = color; for (const s of [...on(a.taxi), ...on(a.roads)]) line(pen, color, s.wide + grow * 2, s.points, [], 0.6);
    slabs(pen, [...on(a.aprons), ...on(a.parks), ...on(a.walks)], grow, 0.3);
    for (const r of a.runways) if (now(r, level)) { const e = reachOf(r, level); line(pen, color, r.wide + grow * 2, [e.a, e.b]); }
  }
  for (const r of a.runways) if (now(r, level)) { const e = reachOf(r, level); for (const s of [-0.5, -0.2, 0.2, 0.5]) line(pen, 'rgba(110,80,50,0.35)', 0.09, shift([e.a, e.b], s), [0.5, 0.16]); } // the rollers' tracks
  pen.restore();
}

// A line beside this one.
const shift = (points: Point[], by: number): Point[] => points.map((q, i) => { const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!, l = Math.hypot(b.x - a.x, b.y - a.y) || 1, k = i && i < points.length - 1 ? by / Math.max(0.5, Math.cos(Math.abs(Math.atan2(b.y - q.y, b.x - q.x) - Math.atan2(q.y - a.y, q.x - a.x)) / 2)) : by; return p(q.x - (b.y - a.y) / l * k, q.y + (b.x - a.x) / l * k); });
// How far a point is from the inside of a line (not its ends).
function inside(q: Point, a: Point, b: Point): boolean { const l = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / l, uy = (b.y - a.y) / l, k = (q.x - a.x) * ux + (q.y - a.y) * uy; return k > 0.9 && k < l - 0.9 && Math.abs((q.y - a.y) * ux - (q.x - a.x) * uy) < 0.3; }
// The end of a taxiway: rounded into the side of a runway or of another taxiway, round at a corner, nothing on an apron.
function meet(pen: Pen, q: Point, o: Point, wide: number, a: Airport, level: AirportLevel): void {
  const paved = (z: Point) => a.aprons.some(s => now(s, level) && z.x > s.x - 0.1 && z.x < s.x + s.w + 0.1 && z.y > s.y - 0.1 && z.y < s.y + s.h + 0.1); pen.fillStyle = WAY;
  for (const r of a.runways) if (now(r, level)) { const e = reachOf(r, level); if (inside(q, e.a, e.b)) return fillet(pen, q, o, wide, e.a, e.b, r.wide, paved); }
  for (const t of a.taxi) if (now(t, level)) for (let i = 1; i < t.points.length; i++) if (inside(q, t.points[i - 1]!, t.points[i]!)) return fillet(pen, q, o, wide, t.points[i - 1]!, t.points[i]!, t.wide, paved);
  if (a.aprons.some(s => now(s, level) && q.x > s.x && q.x < s.x + s.w && q.y > s.y && q.y < s.y + s.h)) return;
  pen.beginPath(); pen.arc(q.x, q.y, wide / 2, 0, 7); pen.fill();
}
// Both inner corners where a way from o ends on the line a b, at whatever angle, filled with a curve.
function fillet(pen: Pen, q: Point, o: Point, wide: number, a: Point, b: Point, other: number, paved: (z: Point) => boolean): void {
  const l = Math.hypot(o.x - q.x, o.y - q.y), ux = (o.x - q.x) / l, uy = (o.y - q.y) / l, m = Math.hypot(b.x - a.x, b.y - a.y), tx = (b.x - a.x) / m, ty = (b.y - a.y) / m, cross = ux * ty - uy * tx, near = ux * tx + uy * ty; if (Math.abs(cross) < 0.2) return;
  for (const s of [-1, 1]) { // along the way k, along the line j: where the two edges cross
    const k = (other / 2 + s * near * wide / 2) / Math.abs(cross), way = s, c = p(q.x + ux * k, q.y + uy * k), nx = -uy * Math.sign(cross) * way, ny = ux * Math.sign(cross) * way, corner = p(c.x + nx * wide / 2, c.y + ny * wide / 2), side = Math.sign(tx * nx + ty * ny), sharp = side * near > 0, r = sharp ? 1.1 : 0.55; if (paved(p(corner.x + ux * 0.4, corner.y + uy * 0.4))) continue;
    pen.beginPath(); pen.moveTo(corner.x + ux * r, corner.y + uy * r); pen.quadraticCurveTo(corner.x, corner.y, corner.x + tx * side * r, corner.y + ty * side * r); pen.lineTo(corner.x - nx * 0.05 - ux * 0.05, corner.y - ny * 0.05 - uy * 0.05); pen.fill();
  }
}

function joints(pen: Pen, aprons: Slab[]): void {
  for (const s of aprons) { pen.save(); pen.beginPath(); pen.roundRect(s.x, s.y, s.w, s.h, 0.25); pen.clip();
    for (let x = Math.floor(s.x / 0.55) * 0.55; x < s.x + s.w; x += 0.55) for (let y = Math.floor(s.y / 0.55) * 0.55; y < s.y + s.h; y += 0.55) { const n = noise(Math.round(x * 20), Math.round(y * 20), 883); if (n > 0.7) { pen.fillStyle = `rgba(80,80,70,${((n - 0.7) * 0.32).toFixed(3)})`; pen.fillRect(x, y, 0.55, 0.55); } line(pen, '#a9a9a1', 0.013, [p(x, y), p(x, y + 0.55)]); line(pen, '#a9a9a1', 0.013, [p(x, y), p(x + 0.55, y)]); }
    pen.restore(); }
}

function runway(pen: Pen, r: Runway, level: AirportLevel, close: boolean, all: Runway[]): void {
  const { a, b } = reachOf(r, level), long = Math.hypot(b.x - a.x, b.y - a.y), w = level === 1 ? 1.2 : level === 2 ? 1.4 : r.wide, box = (color: string, x: number, y: number, wide: number, high: number) => { pen.fillStyle = color; pen.fillRect(x, y, wide, high); };
  pen.save(); pen.translate(a.x, a.y); pen.rotate(Math.atan2(b.y - a.y, b.x - a.x)); // from here it runs along x, its middle on y 0
  if (level === 1) { // grass cut short, white boards along it, worn where the wheels run
    box('rgba(206,212,130,0.55)', 0, -w / 2, long, w); for (const y of [-0.2, 0.08]) box('rgba(150,120,70,0.32)', 0.5, y, long - 1, 0.13);
    for (let x = 0; x <= long; x += 1.6) for (const s of [-1, 1]) box(WHITE, x - 0.12, s * w / 2 - 0.03, 0.24, 0.06);
    for (const x of [0, long]) for (let i = 0; i < 4; i++) box(i % 2 ? WHITE : '#e2672a', x - 0.05, -w / 2 + 0.1 + i * (w - 0.2) / 4, 0.1, (w - 0.2) / 4);
    pen.restore(); return;
  }
  box(TAR, 0, -w / 2, long, w);
  if (close) {
    for (let i = 0; i < long * 1.1; i++) box(i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)', 0.3 + noise(i, 1, 881) * (long - 1.6), -w / 2 + noise(i, 2, 881) * (w - 0.3), 0.4 + noise(i, 3, 881) * 0.9, 0.12 + noise(i, 4, 881) * 0.2);
    for (let x = 0.9; x < long; x += 0.9) box('rgba(0,0,0,0.13)', x, -w / 2, 0.012, w);
    for (const [x, way] of [[2.9, 1], [long - 2.9, -1]] as const) for (let i = 0; i < 30; i++) { const y = (i % 2 ? 1 : -1) * (0.16 + noise(i, 7, 882) * 0.2); line(pen, 'rgba(20,20,24,0.17)', 0.035 + noise(i, 5, 882) * 0.04, [p(x + way * noise(i, 6, 882) * 0.9, y), p(x + way * (1.2 + noise(i, 8, 882) * 2.2), y)]); }
  }
  for (const s of [-1, 1]) box(WHITE, 0.1, s * (w / 2 - 0.08) - 0.02, long - 0.2, 0.04);
  const keys = level === 2 ? 4 : 5, room = w - 0.42;
  for (const [end, way, name] of [[0, 1, r.names[0]], [long, -1, r.names[1]]] as const) {
    for (let i = 0; i < keys * 2; i++) box(WHITE, way > 0 ? end + 0.22 : end - 0.92, -room / 2 + (i + 0.5) * room / (keys * 2) - room / keys * 0.14 + (i < keys ? -0.03 : 0.03), 0.7, room / keys * 0.28);
    pen.save(); pen.translate(end + way * 1.36, 0); pen.rotate(way * Math.PI / 2); pen.fillStyle = WHITE; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.scale(0.8, 1); pen.font = '700 0.6px "Arial Narrow", Arial, sans-serif'; pen.fillText(name.replace(/\D/g, ''), 0, name.length > 2 ? -0.2 : 0.02); if (name.length > 2) { pen.font = '700 0.36px "Arial Narrow", Arial, sans-serif'; pen.fillText(name.slice(2), 0, 0.23); } pen.restore();
    if (level > 2) for (const s of [-1, 1]) { box(WHITE, way > 0 ? 3.1 : end - 3.75, s * 0.33 - 0.07, 0.65, 0.14); for (let k = 0; k < 2; k++) box(WHITE, way > 0 ? 4.5 : end - 4.95, s * (0.27 + k * 0.13) - 0.035, 0.45, 0.07); }
    if (level > 3) for (let i = 1; i < 5; i++) for (let k = -2; k <= 2; k++) { pen.fillStyle = '#e9e4cf'; pen.beginPath(); pen.arc(end - way * (i * 0.11 - 0.02), k * 0.17, 0.018, 0, 7); pen.fill(); }
  }
  for (let x = 2; x < long - 2.4; x += 1.04) box(WHITE, x, -0.025, 0.62, 0.05);
  for (let x = 0.3; x < long; x += 0.9) for (const s of [-1, 1]) { pen.fillStyle = '#fff6cf'; pen.beginPath(); pen.arc(x, s * (w / 2 + 0.05), 0.022, 0, 7); pen.fill(); } // its lamps
  void all; pen.restore();
}

// Where planes wait before a runway: two whole lines, two broken ones, across every taxiway that meets it.
function holds(pen: Pen, r: Runway, level: AirportLevel, a: Airport): void {
  const { a: from, b: to } = reachOf(r, level), long = Math.hypot(to.x - from.x, to.y - from.y), ux = (to.x - from.x) / long, uy = (to.y - from.y) / long;
  const off = (q: Point) => ({ along: (q.x - from.x) * ux + (q.y - from.y) * uy, side: -(q.x - from.x) * uy + (q.y - from.y) * ux });
  for (const t of a.taxi.filter(s => now(s, level))) for (let i = 1; i < t.points.length; i++) {
    const q = t.points[i - 1]!, o = t.points[i]!, m = off(q), n = off(o); if (Math.abs(m.side - n.side) < 0.3 || Math.max(m.along, n.along) < -0.2 || Math.min(m.along, n.along) > long + 0.2) continue;
    for (const s of [-1, 1]) { const want = s * (r.wide / 2 + 0.5), k = (want - m.side) / (n.side - m.side); if (k <= 0 || k >= 1) continue; const c = p(q.x + (o.x - q.x) * k, q.y + (o.y - q.y) * k), l = Math.hypot(o.x - q.x, o.y - q.y), dx = (o.x - q.x) / l, dy = (o.y - q.y) / l, way = Math.sign(n.side - m.side) * s; for (const [e, dash] of [[0, [0.07, 0.05]], [0.055, [0.07, 0.05]], [0.11, []], [0.165, []]] as const) { const x = c.x + dx * e * way, y = c.y + dy * e * way; line(pen, YELLOW, 0.022, [p(x - dy * 0.4, y + dx * 0.4), p(x + dy * 0.4, y - dx * 0.4)], [...dash]); } }
  }
}

// The road of the apron's own vehicles: white edges, a broken middle, and where it crosses a taxiway a ladder of white.
function service(pen: Pen, roads: Way[], taxi: Way[], close: boolean): void {
  for (const r of roads) line(pen, 'rgba(116,120,124,0.5)', r.wide, r.points, [], 0.3);
  for (const r of roads) { for (const s of [-1, 1]) line(pen, WHITE, 0.02, shift(r.points, s * r.wide / 2), [], 0.3); if (close) line(pen, WHITE, 0.014, r.points, [0.14, 0.12], 0.3); }
  for (const r of roads) for (let i = 1; i < r.points.length; i++) for (const t of taxi) for (let k = 1; k < t.points.length; k++) { const c = meeting(r.points[i - 1]!, r.points[i]!, t.points[k - 1]!, t.points[k]!); if (!c) continue; const a = t.points[k - 1]!, b = t.points[k]!, l = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l; for (const s of [-1, 1]) line(pen, WHITE, 0.05, [p(c.x + nx * s * 0.62 - ny * 0.2, c.y + ny * s * 0.62 + nx * 0.2), p(c.x + nx * s * 0.62 + ny * 0.2, c.y + ny * s * 0.62 - nx * 0.2)]); }
}
function meeting(a: Point, b: Point, c: Point, d: Point): Point | null { const x = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x); if (Math.abs(x) < 1e-6) return null; const k = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / x, m = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / x; return k >= 0 && k <= 1 && m >= 0 && m <= 1 ? p(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k) : null; }

const PAVED = '#ddd6c6';
function roadsAndParks(pen: Pen, a: Airport, level: AirportLevel): void {
  const on = <T extends { from: number; to?: number }>(list: T[]) => list.filter(s => now(s, level)), roads = on(a.roads), bays = on(a.bays), zebras = on(a.zebras), walks = on(a.walks).filter(w => !w.dome), parks = on(a.parks);
  for (const [list, color] of [[on(a.walks).filter(w => w.dome), PAVED], [on(a.gardens), '#7fae5c']] as const) { pen.fillStyle = '#c3bba9'; slabs(pen, list, 0.04, 0.06); pen.fillStyle = color; slabs(pen, list, 0, 0.04); } // round ones lie under the road that goes round them
  pen.fillStyle = '#c3bba9'; slabs(pen, walks, 0.03, 0.06); 
  for (const r of roads) line(pen, KERB, r.wide + 0.18, r.points, [], 0.55);
  pen.fillStyle = KERB; slabs(pen, parks, 0.07, 0.12);
  for (const r of roads) line(pen, ROAD, r.wide, r.points, [], 0.5); pen.fillStyle = '#6d727c'; slabs(pen, parks, 0, 0.08);
  pen.fillStyle = PAVED; slabs(pen, walks, 0, 0.04);
  for (const w of walks) if (w.w > 3) { pen.save(); pen.beginPath(); pen.rect(w.x, w.y, w.w, w.h); pen.clip(); for (let x = w.x; x < w.x + w.w; x += 0.24) line(pen, 'rgba(120,110,90,0.22)', 0.01, [p(x, w.y), p(x, w.y + w.h)]); for (let y = w.y; y < w.y + w.h; y += 0.24) line(pen, 'rgba(120,110,90,0.22)', 0.01, [p(w.x, y), p(w.x + w.w, y)]); pen.restore(); }
  // Bays along the kerb to stop in, each a car long.
  pen.fillStyle = '#7b8088'; slabs(pen, bays, 0, 0.1); for (const b of bays) for (let x = b.x + 0.05; x < b.x + b.w; x += 0.72) line(pen, WHITE, 0.018, [p(x, b.y), p(x, b.y + b.h)]);
  for (const b of bentBays(a, level)) { pen.save(); pen.translate(b.x, b.y); pen.rotate(-b.head); pen.fillStyle = '#7b8088'; pen.fillRect(-BAY.wide / 2 - 0.02, -BAY.long / 2 - 0.02, BAY.wide + 0.04, BAY.long + 0.04); pen.fillStyle = WHITE; for (const y of [-BAY.long / 2, BAY.long / 2]) pen.fillRect(-BAY.wide / 2, y - 0.009, BAY.wide, 0.018); pen.restore(); }
  for (const r of roads) if (!r.oneway) { if (r.wide > 0.5) line(pen, WHITE, 0.024, r.points, [0.28, 0.24], 0.5); }
    else { line(pen, WHITE, 0.022, r.points, [0.2, 0.22], 0.5); for (let i = 1; i < r.points.length; i++) { const q = r.points[i - 1]!, o = r.points[i]!, l = Math.hypot(o.x - q.x, o.y - q.y), n = Math.max(1, Math.round(l / 5)); for (let k = 0; k < n; k++) for (const s of [-1, 1]) arrow(pen, p(q.x + (o.x - q.x) * (k + 0.5) / n, q.y + (o.y - q.y) * (k + 0.5) / n), Math.atan2(o.y - q.y, o.x - q.x), s * r.wide / 4); } }
  for (const z of zebras) for (let y = z.y + 0.05; y < z.y + z.h - 0.03; y += 0.13) { pen.fillStyle = WHITE; pen.fillRect(z.x, y, z.w, 0.075); }
  // The open car park: two rows and the way between them, planted ends.
  for (const s of parks) { for (const y of [s.y + 0.1, s.y + s.h - 0.66]) for (let x = s.x + 0.92; x < s.x + s.w - 0.85; x += 0.34) line(pen, WHITE, 0.018, [p(x, y), p(x, y + 0.56)]); for (const k of [-1, 1]) arrow(pen, p(s.x + s.w / 2 + k * s.w / 4, s.y + s.h / 2), 0, 0); }
}
function arrow(pen: Pen, at: Point, way: number, off: number): void { pen.save(); pen.translate(at.x, at.y); pen.rotate(way); pen.translate(0, off); pen.fillStyle = WHITE; pen.fillRect(-0.2, -0.014, 0.24, 0.028); pen.beginPath(); pen.moveTo(0.18, 0); pen.lineTo(0.03, -0.065); pen.lineTo(0.03, 0.065); pen.fill(); pen.restore(); }

// A plane's place: a yellow line to where the nose wheel stops, a red box round it, its name.
function stand(pen: Pen, s: Stand, level: AirportLevel, a: Airport): void {
  const small = !s.bridge && s.takes(level)[0] !== 'cargo', kinds = s.takes(level)[0]!, half = small ? 0.79 : kinds === 'commuter' ? 1.25 : kinds === 'jet' ? 1.42 : 1.58, long = small ? 1.5 : kinds === 'commuter' ? 2.2 : kinds === 'jet' ? 2.7 : 3.2, stop = small ? 0.3 : 0.55;
  pen.save(); pen.translate(s.at.x, s.at.y); pen.rotate(s.turn * Math.PI / 2); // its nose towards +y, at 0
  const dark = level === 1 ? WHITE : YELLOW;
  if (level === 1) { for (const k of [-0.42, 0.42]) { pen.fillStyle = WHITE; pen.fillRect(k - 0.03, -0.55, 0.06, 0.06); } pen.restore(); return; }
  // In from the taxiway: how far that is.
  const back = a.kind === 'satellite' && s.turn % 1 ? 3.9 : small ? 2.6 : 4.2; line(pen, dark, 0.034, [p(0, -back), p(0, -stop)]); line(pen, dark, 0.045, [p(-0.17, -stop), p(0.17, -stop)]);
  if (s.turn % 1 === 0) for (const k of [-1, 1]) line(pen, RED, 0.026, [p(k * half * 0.42, 0.06), p(k * half, -half * 0.55), p(k * half, -long)], [0.16, 0.06]);
  pen.fillStyle = YELLOW; pen.fillRect(-0.52, -stop - 0.36, 0.28, 0.26); pen.fillStyle = '#23272e'; pen.font = '700 0.2px Arial, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.save(); pen.translate(-0.38, -stop - 0.225); pen.rotate(Math.PI); pen.fillText(s.id, 0, 0.01); pen.restore();
  pen.restore();
}
