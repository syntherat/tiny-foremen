// The streets round the stations, laid the way a city does it: the street comes first, and the
// station's house turns to face it. Also closes up dead ends along the streets the plan already has.
// All of it is on land nothing else has: no address, reserved site, water, hill or (off the plan) track.
//
// - A street runs straight past the house's doors and on, both ways, until it meets another street.
// - Central has a square in front of its house, and an avenue leading away from it where one fits.
// - A car park is on one of the streets round it, never at the end of a stub.
// - Where no through street fits, an avenue comes straight up to the doors: round a garden (a loop
//   for taxis and buses) if there's room, or to a short street in front of them.
// - Failing that, a short straight street ends in a turning circle; and where nothing fits, or the
//   city is still too far away, the station is only its platforms.
import type { Point, Rect } from '../town.ts';

export type Form = 'through' | 'loop' | 'axis' | 'stub' | 'end'; // end: a street that comes to one of the doors, for Central between buildings
export type Side = -1 | 1; // which long side of the station, counting its rows
export type Forecourt = {
  row: number; at: number; long: number; side: Side; // the house: its row, first cell and length; a row outside 0..deep-1 is beside the reserved land
  square: number[][]; //  rows of cells between the house and its street, from the doors out
  doors: number[]; //     the street cells in front
  form: Form;
  garden: number[]; //    the cells a loop runs round
  streets: number[]; //   the new street cells
  avenue: number[]; //    the ones leading straight away from the square, in order
  parking?: { rect: Rect; id: string; turn: number }; // in cells
};
export type HouseSpot = Pick<Forecourt, 'at' | 'long' | 'side' | 'form'>;
export type Ground = {
  cols: number; rows: number;
  free: (cell: number) => boolean; //   nothing on it, and dry and flat
  street: (cell: number) => boolean; // in use
  pond: (cell: number) => boolean; //   a pond with nothing on it: Central's street may cross one on a low bridge
  planned: (cell: number) => boolean; // a dry street of the plan, not in use yet: the best way to go
};

// The car parks (shared/city/catalogue.ts), big ones first: cells along the street and away from it.
// The biggest is for Central only.
const LOTS: [string, number, number][] = [['lot1', 5, 3], ['lot0', 3, 2], ['parking-solar', 2, 2], ['parking-lane', 1, 2], ['parking-pocket', 1, 1]];
const FAR = { central: 26, other: 9 }; // the most new street at either end
const MIDDLE = 1; // cells Central's house may stand from the very middle
const NEAR = 8; //   the furthest a car park is from the doors
const BEND = 5; //   a corner costs as much as this many cells, so streets are straight
const BESIDE = 4; // and each cell right beside another street this many
const POND = 2.5; // and a cell of pond this many
const STUB = 8; //   the longest street with a turning circle
const FURTHEST = { central: 20, other: 9 }; // the longest avenue
const SHORT = 8; // the longest way to close one off the plan's streets
const CLOSE = 16, ROUND = 7; // the longest way to close a dead end, and how far round it must save

const DIRS: Point[] = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: -1, y: 0 }]; // S E N W: a picture's front at turns 0 to 3

const step = (g: Ground, cell: number, dir: number): number => {
  const x = cell % g.cols + DIRS[dir]!.x, y = Math.floor(cell / g.cols) + DIRS[dir]!.y;
  return cell < 0 || x < 0 || y < 0 || x >= g.cols || y >= g.rows ? -1 : y * g.cols + x;
};
const open = (g: Ground, i: number) => i >= 0 && (g.street(i) || g.planned(i) || g.free(i));

// Would these new cells make a block of street two wide and two long? That is a car park, not a street.
function blob(g: Ground, cells: number[]): boolean {
  const own = new Set(cells), is = (i: number) => i >= 0 && (own.has(i) || g.street(i));
  return cells.some(i => !g.street(i) && [0, 1, 2, 3].some(d => { const a = step(g, i, d), b = step(g, i, (d + 1) % 4); return is(a) && is(b) && is(step(g, a, (d + 1) % 4)); }));
}

type Way = { cells: number[]; cost: number };

// From the end of a street straight on, the cheapest way to another street: along the plan's streets if it can.
function onward(g: Ground, from: number, dir: number, limit: number, not: Set<number>, only: (cell: number) => boolean = i => open(g, i), end: (cell: number) => boolean = g.street): Way | undefined {
  const best = new Map<number, number>(), back = new Map<number, number>(), queue: number[][] = []; // states: cell * 4 + direction
  const reach = (cell: number, d: number, cost: number, before: number) => {
    if (cell < 0 || not.has(cell) || !(end(cell) || (!g.street(cell) && only(cell)))) return;
    const s = cell * 4 + d;
    if (cost > limit + BEND * 2 || cost >= (best.get(s) ?? Infinity)) return;
    best.set(s, cost); back.set(s, before);
    (queue[Math.round(cost * 2)] ??= []).push(s);
  };
  const price = (cell: number) => g.street(cell) ? 0 : g.planned(cell) ? 0.5 : g.free(cell) ? 1 : POND;
  // Running right beside another street makes one wide mess of the two: join it instead.
  const beside = (cell: number, d: number) => end(cell) ? 0 : [(d + 1) % 4, (d + 3) % 4].filter(e => { const q = step(g, cell, e); return q >= 0 && g.street(q) && g.street(step(g, q, (d + 2) % 4)); }).length * BESIDE;
  const first = step(g, from, dir);
  reach(first, dir, first < 0 ? 0 : price(first) + beside(first, dir), -1);
  for (let k = 0; k < queue.length; k++) for (let n = 0; n < (queue[k]?.length ?? 0); n++) {
    const s = queue[k]![n]!, cell = Math.floor(s / 4), d = s % 4, cost = best.get(s)!;
    if (Math.round(cost * 2) !== k) continue;
    if (end(cell)) {
      const cells: number[] = [];
      for (let q = back.get(s)!; q >= 0; q = back.get(q)!) cells.push(Math.floor(q / 4));
      return cells.length <= limit ? { cells: cells.reverse(), cost } : undefined;
    }
    for (let e = 0; e < 4; e++) if (e !== (d + 2) % 4) { const q = step(g, cell, e); if (q >= 0) reach(q, e, cost + price(q) + beside(q, e) + (e === d ? 0 : BEND), s); }
  }
  return undefined;
}

// Streets that stop short run on along the plan to the next street, so blocks close. Ones the plan
// itself ends (a farm lane, a close of houses) stay. Returns the new cells.
export function closeUp(g: Ground, built: Set<number>, keep: Set<number>): number[] {
  const added: number[] = [];
  for (const start of [...built].sort((a, b) => a - b)) {
    if (keep.has(start)) continue;
    const beside = [0, 1, 2, 3].filter(d => built.has(step(g, start, d)));
    if (beside.length !== 1) continue;
    // Streets already a short way round don't count: that would be a loop round nothing.
    const near = new Set([start]);
    let edge = [start];
    for (let k = 0; k < ROUND; k++) { edge = edge.flatMap(i => [0, 1, 2, 3].map(d => step(g, i, d))).filter(q => built.has(q) && !near.has(q) && near.add(q)); }
    const ahead = (beside[0]! + 2) % 4;
    const ways = [ahead, (ahead + 1) % 4, (ahead + 3) % 4].map((d, i) => { const planned = onward(g, start, d, CLOSE, near, g.planned), w = planned && !blob(g, planned.cells) ? planned : i ? undefined : onward(g, start, d, SHORT, near); return w && !blob(g, w.cells) ? { ...w, cost: w.cost + (i ? BEND : 0) } : undefined; }).filter(w => w !== undefined);
    const way = ways.sort((a, b) => a.cost - b.cost)[0];
    if (way) for (const i of way.cells) { built.add(i); added.push(i); }
  }
  return added;
}

// rect: the station's reserved land. track: is this cell of it under a track? house: where its house
// was put when the railway was laid: it stays there, whatever streets and buildings come later.
export function forecourtOf(rect: Rect, track: (cell: number) => boolean, g: Ground, central: boolean, house?: HouseSpot): Forecourt | undefined {
  if (house && central) house = middleOf(rect, g.cols, track, i => g.free(i) && !g.street(i), house)?.spot ?? house;
  if (house) {
    for (const form of new Set<Form>([house.form, ...(central ? ['through', 'loop', 'axis', 'stub', 'end'] as const : ['through', 'axis', 'stub'] as const)])) {
      const court = form === 'loop' && house.long < 4 ? undefined : tryCourt(rect, track, g, central, house.long, form, house);
      if (court) return court;
    }
    // Built in on every side since: the house stays, with no street of its own.
    const alongX = rect.w >= rect.h, row = house.side > 0 ? (alongX ? rect.h : rect.w) - 1 : 0;
    const clear = Array.from({ length: house.long }, (_, k) => alongX ? { x: rect.x + house.at + k, y: rect.y + row } : { x: rect.x + row, y: rect.y + house.at + k }).every(p => !track(p.y * g.cols + p.x));
    if (clear) return { row, ...house, square: [], doors: [], garden: [], streets: [], avenue: [] };
  }
  const tries: [Form, number][] = central
    ? [['through', 4], ['loop', 4], ['axis', 4], ['through', 2], ['axis', 2], ['stub', 4], ['stub', 2], ['end', 4], ['end', 2]]
    : [['through', 2], ['axis', 2], ['stub', 2]];
  // Central's house belongs in the middle of its platforms: any street that reaches it there comes
  // before a better one further along.
  for (const off of central ? [0.5, MIDDLE, Infinity] : [Infinity]) for (const [form, size] of tries) {
    const court = tryCourt(rect, track, g, central, size, form, undefined, off);
    if (court) return court;
  }
  return undefined;
}

// Central's house stands in the very middle, on the side it was given: on the station's own land, or
// right beside it if tracks fill that. Where something was already there it keeps the spot it has.
export function middleOf(rect: Rect, cols: number, track: (cell: number) => boolean, free: (cell: number) => boolean, house: HouseSpot): { spot: HouseSpot; cells: number[] } | undefined {
  const alongX = rect.w >= rect.h, long = alongX ? rect.w : rect.h, edge = house.side > 0 ? (alongX ? rect.h : rect.w) - 1 : 0;
  const line = (at: number, size: number, row: number) => Array.from({ length: size }, (_, k) => alongX ? (rect.y + row) * cols + rect.x + at + k : (rect.y + at + k) * cols + rect.x + row);
  if (Math.abs(house.at + house.long / 2 - long / 2) <= 0.5) return undefined;
  for (const size of [4, 2]) {
    const at = Math.floor((long - size) / 2);
    if (at < 0) continue;
    const own = line(at, size, edge), beside = line(at, size, edge + house.side), cells = own.every(i => !track(i)) ? own : beside.every(free) ? beside : undefined;
    if (cells) return { spot: { ...house, at, long: size }, cells };
  }
  return undefined;
}

// The cells that house may need beside the station: as long as it can be, on both sides.
export function besideMiddle(r: Rect, cols: number): number[] {
  const alongX = r.w >= r.h, long = alongX ? r.w : r.h, size = Math.min(4, long), at = Math.floor((long - size) / 2);
  return Array.from({ length: size }, (_, k) => alongX
    ? [(r.y - 1) * cols + r.x + at + k, (r.y + r.h) * cols + r.x + at + k]
    : [(r.y + at + k) * cols + r.x - 1, (r.y + at + k) * cols + r.x + r.w]).flat();
}

function tryCourt(rect: Rect, track: (cell: number) => boolean, g: Ground, central: boolean, size: number, form: Form, fixed?: HouseSpot, off = Infinity): Forecourt | undefined {
  const alongX = rect.w >= rect.h, long = alongX ? rect.w : rect.h, deep = alongX ? rect.h : rect.w;
  const at = (a: number, b: number) => alongX ? { x: rect.x + a, y: rect.y + b } : { x: rect.x + b, y: rect.y + a };
  const cell = (a: number, b: number) => { const p = at(a, b); return p.x < 0 || p.y < 0 || p.x >= g.cols || p.y >= g.rows ? -1 : p.y * g.cols + p.x; };
  const free = (i: number) => i >= 0 && g.free(i) && !g.street(i);
  const reachOut = central ? FURTHEST.central : FURTHEST.other;
  const bonus = central ? [0, 5, 7] : [0, -1]; // for a deeper square
  const more = alongX ? 1 : 0, less = alongX ? 3 : 2; // directions along the station
  let best: { score: number; court: Forecourt } | undefined;
  for (const side of [1, -1] as const) {
    const edge = side > 0 ? deep - 1 : 0, out = alongX ? (side > 0 ? 0 : 2) : side > 0 ? 1 : 3;
    for (let start = 0; start + size <= long; start++) {
      if (fixed ? fixed.side !== side || fixed.at !== start : Math.abs(start + size / 2 - long / 2) > off) continue;
      const line = Array.from({ length: size }, (_, k) => start + k);
      // The house on the station's own outer row, or if tracks fill that, right beside it.
      const inside = line.every(a => !track(cell(a, edge))), row = inside ? edge : edge + side;
      if (!inside && !line.every(a => free(cell(a, row)))) continue;
      if (form === 'end') {
        // Buildings stand along the rest of its front: one street, straight up to a door.
        const front = line.map(a => cell(a, row + side)), not = new Set([...front, ...line.map(a => cell(a, row))]);
        for (const [k, door] of front.entries()) {
          if (!open(g, door)) continue;
          const there = g.street(door) && [0, 1, 2, 3].some(d => { const q = step(g, door, d); return q >= 0 && g.street(q) && !front.includes(q); });
          const way: Way | undefined = there ? { cells: [], cost: 0 } : onward(g, door, out, reachOut, not);
          if (!way || (!there && !way.cells.length && !g.street(step(g, door, out)))) continue;
          const streets = [door, ...way.cells].filter(i => !g.street(i)), score = way.cost + Math.abs(k - (size - 1) / 2) * 3;
          if (blob(g, streets) || (best && score >= best.score)) continue;
          best = { score, court: { row, at: start, long: size, side, square: [], doors: [door], form, garden: [], streets, avenue: [] } };
        }
        continue;
      }
      const house = line.map(a => cell(a, row)), square: number[][] = [];
      for (let depth = 0; depth <= (central ? 2 : 1); depth++) {
        if (depth) {
          const cells = line.map(a => cell(a, row + side * depth));
          if (!cells.every(free)) break;
          square.push(cells);
        }
        const doors = line.map(a => cell(a, row + side * (depth + 1)));
        if (!doors.every(i => open(g, i))) continue;
        const not = new Set([...house, ...square.flat(), ...doors]);
        const limit = central ? FAR.central : FAR.other;
        // A street already there that goes on somewhere needs nothing more.
        const goesOn = (i: number) => g.street(i) && [0, 1, 2, 3].some(d => { const q = step(g, i, d); return q >= 0 && g.street(q) && !doors.includes(q); });
        const join = (i: number, d: number, avoid: Set<number>): Way | undefined => goesOn(i) ? { cells: [], cost: 0 } : onward(g, i, d, limit, avoid, q => open(g, q) || (central && g.pond(q)));
        // Straight away, to the next street: from the middle, or off a loop from its corners too.
        // Under the plain rules it may turn once it is well clear.
        const avenue = (row: number[], not: Set<number>, straight: boolean): Way | undefined =>
          (form === 'loop' ? [...row.slice(1, -1), row[0]!, row.at(-1)!] : [row[size / 2 - 1]!, row[size / 2]!])
            .map(from => onward(g, from, out, reachOut, not)).filter(w => w && w.cells.length > 0 && (!straight || w.cost < BEND + w.cells.length)).sort((p, q) => p!.cost - q!.cost)[0];
        const run = (way: Way) => { const by = way.cells.length > 1 ? way.cells[1]! - way.cells[0]! : 0, n = way.cells.findIndex((c, k) => k > 0 && c - way.cells[k - 1]! !== by); return n < 0 ? way.cells : way.cells.slice(0, n); };
        if (form === 'loop' || form === 'axis') {
          if (size === 2) { // three cells of street, so the avenue meets its middle
            const wider = [[start - 1, 0], [start + 2, 2]].map(([a, at]) => { const i = cell(a!, row + side * (depth + 1)); return at ? [...doors, i] : [i, ...doors]; })
              .filter(bar => bar.every(i => open(g, i)) && !bar.some(i => g.street(i)) && !blob(g, bar))
              .map(bar => ({ bar, way: onward(g, bar[1]!, out, reachOut, new Set([...not, ...bar])) })).filter(q => q.way && q.way.cells.length > 0 && !blob(g, [...q.bar, ...q.way.cells])).sort((p, q) => p.way!.cost - q.way!.cost)[0];
            if (!wider) continue;
            const { bar, way } = wider, score = way!.cost + Math.abs(start + size / 2 - long / 2) * 0.6 + (inside ? 0 : 1) - bonus[depth]!;
            if (!best || score < best.score) best = { score, court: { row, at: start, long: size, side, square: square.map(r => [...r]), doors, form, garden: [], streets: [...bar, ...way!.cells], avenue: [] } };
            continue;
          }
          const ahead = (n: number) => line.map(a => cell(a, row + side * (depth + 1 + n)));
          const middle = form === 'loop' ? ahead(1) : [], garden = middle.slice(1, -1), far = form === 'loop' ? ahead(2) : doors;
          if (![...middle, ...far].every(i => open(g, i)) || !garden.every(free)) continue;
          const ring = [...new Set([...doors, ...middle.filter(i => !garden.includes(i)), ...far])];
          const way = avenue(far, new Set([...house, ...square.flat(), ...ring, ...garden]), false);
          if (!way) continue;
          if (blob(g, [...ring, ...way.cells])) continue;
          const score = way.cost + Math.abs(start + size / 2 - long / 2) * 0.6 + (inside ? 0 : 1) - bonus[depth]!;
          if (!best || score < best.score) best = { score, court: { row, at: start, long: size, side, square: square.map(r => [...r]), doors, form, garden, streets: [...ring, ...way.cells].filter(i => !g.street(i)), avenue: run(way) } };
          continue;
        }
        let a = join(doors[0]!, less, not), b = a && join(doors.at(-1)!, more, new Set([...not, ...a.cells]));
        if (form === 'through' && (!a || !b)) continue;
        if (form === 'stub') {
          // One way only, and dead straight.
          const ends = [[doors[0]!, less], [doors.at(-1)!, more]].map(([i, d]) => join(i!, d!, not)).filter(w => w && w.cost <= STUB && w.cells.length <= STUB).sort((p, q) => p!.cost - q!.cost);
          a = ends[0]; b = { cells: [], cost: 0 };
          if (!a) continue;
        }
        const streets = [...new Set([...a!.cells, ...doors, ...b!.cells])].filter(i => !g.street(i));
        if (blob(g, streets)) continue;
        const score = a!.cost + b!.cost + doors.filter(i => !g.street(i) && !g.planned(i)).length * 0.5 + doors.filter(i => !g.street(i) && g.street(step(g, i, out))).length * BESIDE
          + Math.abs(start + size / 2 - long / 2) * 0.6 + (inside ? 0 : 1) - bonus[depth]!;
        if (best && score >= best.score) continue;
        best = { score, court: { row, at: start, long: size, side, square: square.map(r => [...r]), doors, form, garden: [], streets, avenue: [] } };
        if (central) {
          const way = avenue(doors, new Set([...not, ...streets]), true);
          if (way && way.cells.length > 1 && !blob(g, [...streets, ...way.cells])) { best.court.avenue = run(way); best.court.streets.push(...way.cells); }
        }
      }
    }
  }
  if (!best) return undefined;
  const court = best.court;
  court.parking = parkingOf(court, rect, g, central, line => at(line, court.row), cell);
  return court;
}

// The biggest car park that fits on one of the streets close by, as near the doors as it goes.
function parkingOf(court: Forecourt, rect: Rect, g: Ground, central: boolean, at: (a: number) => Point, cell: (a: number, b: number) => number): Forecourt['parking'] {
  const own = new Set(court.streets), isStreet = (i: number) => i >= 0 && (g.street(i) || own.has(i));
  const no = new Set([...court.square.flat(), ...court.garden, ...Array.from({ length: court.long }, (_, k) => cell(court.at + k, court.row))]);
  const mid = at(court.at + (court.long - 1) / 2), roads: number[] = [];
  for (let y = Math.max(0, Math.floor(mid.y) - NEAR); y <= Math.min(g.rows - 1, mid.y + NEAR); y++) for (let x = Math.max(0, Math.floor(mid.x) - NEAR); x <= Math.min(g.cols - 1, mid.x + NEAR); x++) {
    const i = y * g.cols + x;
    if (isStreet(i) && [0, 1, 2, 3].filter(d => isStreet(step(g, i, d))).length > 1) roads.push(i); // not the end of a stub
  }
  for (const [id, w, d] of central ? LOTS : LOTS.slice(1)) {
    let nearest = Infinity, parking: Forecourt['parking'];
    for (const s of roads) for (const [dir, out] of DIRS.entries()) for (let shift = 0; shift < w; shift++) {
      const sx = s % g.cols, sy = Math.floor(s / g.cols);
      const lot = out.y !== 0 ? { x: sx - shift, y: out.y > 0 ? sy + 1 : sy - d, w, h: d } : { x: out.x > 0 ? sx + 1 : sx - d, y: sy - shift, w: d, h: w };
      const gap = Math.hypot(lot.x + (lot.w - 1) / 2 - mid.x, lot.y + (lot.h - 1) / 2 - mid.y);
      if (gap >= nearest || lot.x < 0 || lot.y < 0 || lot.x + lot.w > g.cols || lot.y + lot.h > g.rows) continue;
      let fits = true;
      for (let y = lot.y; y < lot.y + lot.h && fits; y++) for (let x = lot.x; x < lot.x + lot.w && fits; x++) {
        const i = y * g.cols + x;
        fits = g.free(i) && !isStreet(i) && !g.planned(i) && !no.has(i) && !(x >= rect.x && y >= rect.y && x < rect.x + rect.w && y < rect.y + rect.h);
      }
      if (fits) { nearest = gap; parking = { id, rect: lot, turn: (dir + 2) % 4 }; }
    }
    if (parking && nearest <= NEAR + 1) return parking;
  }
  return undefined;
}
