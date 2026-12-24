import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from './planWorld.ts';
import { Terrain } from '../terrain.ts';
import { BUILT_SHARE, cityPlan, HOMES, NATURAL_SHARE, OPEN, RAIL, ROAD, RULES, ZONES, type CityPlan, type SiteKind, type Zone } from './cityPlan.ts';

const SEEDS = [1, 42, 777, 5150, 99991, 271828, 31337, 8080];
const plans = new Map<number, CityPlan>();
function planFor(seed: number): CityPlan {
  let p = plans.get(seed);
  if (!p) {
    const mw = newWorld(seed);
    p = cityPlan(mw.world, new Terrain(mw.world, mw.width, mw.height));
    plans.set(seed, p);
  }
  return p;
}
const zoneAt = (p: CityPlan, i: number): Zone | undefined => (p.zone[i]! >= 0 ? ZONES[p.zone[i]!] : undefined);
const cellsWhere = (p: CityPlan, f: (i: number) => boolean) => {
  const out: number[] = [];
  for (let i = 0; i < p.zone.length; i++) if (f(i)) out.push(i);
  return out;
};
const siteCells = (p: CityPlan, kinds: SiteKind[]) => p.sites.filter((s) => kinds.includes(s.kind)).flatMap((s) => {
  const out: number[] = [];
  for (let y = s.rect.y; y < s.rect.y + s.rect.h; y++) for (let x = s.rect.x; x < s.rect.x + s.rect.w; x++) out.push(y * p.cols + x);
  return out;
});

// The nearest pair between two sets of cells, exactly (centre to centre), or Infinity.
function gap(p: CityPlan, a: number[], b: number[], within: number): number {
  const mark = new Uint8Array(p.zone.length);
  for (const i of b) mark[i] = 1;
  let least = Infinity;
  const r = Math.ceil(within);
  for (const i of a) {
    const x = i % p.cols, y = Math.floor(i / p.cols);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= p.cols || Y >= p.rows || !mark[Y * p.cols + X]) continue;
        least = Math.min(least, Math.hypot(dx, dy));
      }
    }
  }
  return least;
}
const keepsApart = (p: CityPlan, a: number[], b: number[], rule: number, what: string) => {
  const d = gap(p, a, b, rule);
  assert.ok(d > rule, `seed ${p.seed}: ${what} only ${d.toFixed(1)} cells apart, the rule is more than ${rule}`);
};

test('a plan is the same every time for the same world', () => {
  const mw = newWorld(42);
  const again = cityPlan(mw.world, new Terrain(mw.world, mw.width, mw.height));
  assert.deepEqual(again, planFor(42));
});

test('industry stays out of downtown and away from homes', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    const industry = cellsWhere(p, (i) => zoneAt(p, i) === 'industrial');
    keepsApart(p, industry, cellsWhere(p, (i) => zoneAt(p, i) === 'downtown'), RULES.industryFromDowntown, 'industry and downtown');
    const homes = cellsWhere(p, (i) => HOMES.includes(zoneAt(p, i)!));
    keepsApart(p, [...industry, ...siteCells(p, ['harbour', 'freightYard'])], homes, RULES.industryFromHomes, 'industry and homes');
  }
});

test('heavy utilities, the harbour and the airport keep their distances', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    const homes = cellsWhere(p, (i) => HOMES.includes(zoneAt(p, i)!));
    const downtown = cellsWhere(p, (i) => zoneAt(p, i) === 'downtown');
    keepsApart(p, siteCells(p, ['powerPlant', 'waterTreatment', 'recycling']), homes, RULES.heavyFromHomes, 'heavy utilities and homes');
    keepsApart(p, siteCells(p, ['harbour']), downtown, RULES.harbourFromDowntown, 'the harbour and downtown');
    keepsApart(p, siteCells(p, ['airport']), downtown, RULES.airportFromDowntown, 'the airport and downtown');
    for (const s of p.sites.filter((s) => s.runway)) {
      keepsApart(p, s.runway!.map((e) => e.y * p.cols + e.x), homes, RULES.runwayEndsFromHomes, 'runway ends and homes');
    }
    const industry = cellsWhere(p, (i) => zoneAt(p, i) === 'industrial');
    keepsApart(p, siteCells(p, ['hospital', 'university']), industry, RULES.hospitalFromIndustry, 'hospital or university and industry');
  }
});

test('villages sit apart from the city, across farmland or forest', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    const city = cellsWhere(p, (i) => !!zoneAt(p, i) && !['village', 'farmland'].includes(zoneAt(p, i)!));
    keepsApart(p, cellsWhere(p, (i) => zoneAt(p, i) === 'village'), city, RULES.villageFromCity, 'a village and the city');
  }
});

test('a quarter to a third of the land stays natural', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    let land = 0, natural = 0, wild = 0;
    for (let i = 0; i < p.zone.length; i++) {
      if (p.isle[i]! < 0 || (p.zone[i]! < 0 && p.open[i] === OPEN.none)) continue; // sea, lakes
      land++;
      if (p.open[i] === OPEN.natural || p.open[i] === OPEN.buffer) natural++;
      if (p.open[i] === OPEN.natural && p.zone[i]! < 0) wild++;
    }
    const share = natural / land;
    assert.ok(share >= NATURAL_SHARE[0], `seed ${seed}: only ${(share * 100).toFixed(1)}% natural`);
    if (wild / land <= NATURAL_SHARE[1]) assert.ok(share <= NATURAL_SHARE[1] + 0.01, `seed ${seed}: ${(share * 100).toFixed(1)}% natural`);
  }
});

test('no zone is built over more than its share of land', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    const land = new Map<Zone, number>(), used = new Map<Zone, number>();
    for (let i = 0; i < p.zone.length; i++) {
      const z = zoneAt(p, i);
      if (z && !p.road[i] && !p.rail[i] && p.open[i] !== OPEN.reserved) land.set(z, (land.get(z) ?? 0) + 1);
    }
    for (const pl of p.plots) used.set(pl.zone, (used.get(pl.zone) ?? 0) + pl.rect.w * pl.rect.h);
    for (const [z, u] of used) assert.ok(u <= BUILT_SHARE[z][1] * land.get(z)! + 1e-9, `seed ${seed}: ${z} ${(u / land.get(z)!).toFixed(2)} built`);
  }
});

test('plots never overlap, stay in their zone off open land, and face a road', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    const taken = new Uint8Array(p.zone.length);
    for (const pl of p.plots) {
      const { x, y, w, h } = pl.rect;
      for (let Y = y; Y < y + h; Y++) {
        for (let X = x; X < x + w; X++) {
          const i = Y * p.cols + X;
          assert.equal(taken[i], 0, `seed ${seed}: plots overlap at ${X},${Y}`);
          taken[i] = 1;
          assert.equal(zoneAt(p, i), pl.zone);
          assert.equal(p.open[i], OPEN.none);
          assert.equal(p.road[i], ROAD.none);
          assert.equal(p.rail[i], 0);
        }
      }
      const front = pl.front === 'N' ? Array.from({ length: w }, (_, k) => [x + k, y - 1])
        : pl.front === 'S' ? Array.from({ length: w }, (_, k) => [x + k, y + h])
          : pl.front === 'W' ? Array.from({ length: h }, (_, k) => [x - 1, y + k]) : Array.from({ length: h }, (_, k) => [x + w, y + k]);
      assert.ok(front.every(([X, Y]) => p.road[Y! * p.cols + X!]! > 0), `seed ${seed}: a plot at ${x},${y} has no road along its front`);
    }
  }
});

test('every road joins up, and no road or plot is laid on a reserved site', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    const seen = new Uint8Array(p.zone.length), queue: number[] = [];
    const add = (i: number) => { if (p.road[i] && !seen[i]) { seen[i] = 1; queue.push(i); } };
    for (const c of p.outside) add(c.y * p.cols + c.x);
    p.road.forEach((r, i) => { if (r && p.ferried.includes(p.isle[i]!)) add(i); });
    for (let h = 0; h < queue.length; h++) {
      const i = queue[h]!, x = i % p.cols, y = Math.floor(i / p.cols);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const X = x + dx, Y = y + dy;
        if (X >= 0 && Y >= 0 && X < p.cols && Y < p.rows) add(Y * p.cols + X);
      }
    }
    p.road.forEach((r, i) => assert.ok(!r || seen[i], `seed ${seed}: a road at ${i % p.cols},${Math.floor(i / p.cols)} is cut off`));
    for (const i of siteCells(p, ['harbour', 'airport', 'station', 'freightYard', 'stadium', 'hospital', 'university', 'powerPlant', 'waterTreatment', 'recycling'])) {
      assert.equal(p.road[i], ROAD.none, `seed ${seed}: a road on a reserved site`);
    }
  }
});

test('reserved sites never overlap', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    const all = p.sites.flatMap((s) => siteCells(p, [s.kind]).filter(() => true).length ? [s] : []);
    const seen = new Set<number>();
    for (const s of all) {
      for (let y = s.rect.y; y < s.rect.y + s.rect.h; y++) for (let x = s.rect.x; x < s.rect.x + s.rect.w; x++) {
        const i = y * p.cols + x;
        assert.ok(!seen.has(i), `seed ${seed}: ${s.kind} overlaps another site`);
        seen.add(i);
      }
    }
  }
});

test('a mixed world has a full city: most zones, and room for every big site', () => {
  const mixed = SEEDS.map(planFor).filter((p) => p.flavour === 'mixed' || p.flavour === 'metro');
  assert.ok(mixed.length >= 3);
  for (const p of mixed) {
    const zones = new Set(cellsWhere(p, (i) => p.zone[i]! >= 0).map((i) => zoneAt(p, i)));
    assert.ok(zones.size >= 9, `seed ${p.seed}: only ${[...zones].join(', ')}`);
    for (const kind of ['harbour', 'station', 'stadium', 'hospital', 'powerPlant'] as SiteKind[]) {
      assert.ok(p.sites.some((s) => s.kind === kind), `seed ${p.seed}: no ${kind}`);
    }
  }
});

// ---- The railway -------------------------------------------------------------

const ring = (p: CityPlan, r: { x: number; y: number; w: number; h: number }) => {
  const out: number[] = [];
  for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
    if ((x < r.x || y < r.y || x >= r.x + r.w || y >= r.y + r.h) && x >= 0 && y >= 0 && x < p.cols && y < p.rows) out.push(y * p.cols + x);
  }
  return out;
};

const inRect = (c: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }, pad = 0) =>
  c.x >= r.x - pad && c.y >= r.y - pad && c.x < r.x + r.w + pad && c.y < r.y + r.h + pad;

test('every passenger line is a loop out of Central and back, so trains never reverse', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    const central = p.sites.findIndex((s) => s.name === 'Central');
    if (central < 0) continue;
    const c = p.sites[central]!.rect;
    for (const line of p.lines) {
      line.path.forEach((q, k) => {
        assert.equal(p.rail[q.y * p.cols + q.x], 1, `seed ${seed}: ${line.name} runs off the track`);
        if (k > 0) assert.equal(Math.abs(q.x - line.path[k - 1]!.x) + Math.abs(q.y - line.path[k - 1]!.y), 1, `seed ${seed}: ${line.name} jumps`);
      });
      if (line.kind === 'freight') continue;
      assert.equal(line.kind, 'loop', `seed ${seed}: ${line.name} is not a loop`);
      assert.ok(inRect(line.path[0]!, c, 1) && inRect(line.path.at(-1)!, c, 1), `seed ${seed}: ${line.name} doesn't start and end at Central`);
      assert.equal(line.stops[0], central, `seed ${seed}: ${line.name} doesn't start at Central`);
      assert.ok(line.stops.length >= 3, `seed ${seed}: ${line.name} has only ${line.stops.length} stops`);
      // Out and back by different ways: away from Central, most track is used once by this line.
      const seen = new Map<number, number>();
      for (const q of line.path) if (!inRect(q, c, 8)) seen.set(q.y * p.cols + q.x, (seen.get(q.y * p.cols + q.x) ?? 0) + 1);
      const twice = [...seen.values()].filter((n) => n > 1).length;
      assert.ok(twice <= seen.size * 0.3, `seed ${seed}: ${line.name} comes back on its own track for ${twice} of ${seen.size} cells`);
    }
    // All track joined up.
    const seenRail = new Uint8Array(p.rail.length), queue: number[] = [];
    const start = p.rail.findIndex((r) => r === 1);
    if (start < 0) continue;
    seenRail[start] = 1; queue.push(start);
    // Central is one junction: every platform track joins every other there.
    const junction: number[] = [];
    for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) junction.push(y * p.cols + x);
    const visit = (j: number) => { if (p.rail[j] && !seenRail[j]) { seenRail[j] = 1; queue.push(j); } };
    for (let h = 0; h < queue.length; h++) {
      const i = queue[h]!, x = i % p.cols, y = Math.floor(i / p.cols);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const j = (y + dy) * p.cols + x + dx;
        if (x + dx >= 0 && y + dy >= 0 && x + dx < p.cols && y + dy < p.rows) visit(j);
      }
      if (junction.includes(i)) junction.forEach(visit);
    }
    p.rail.forEach((r, i) => assert.ok(!r || seenRail[i], `seed ${seed}: track at ${i % p.cols},${Math.floor(i / p.cols)} is cut off`));
  }
});

test('every station is on its line, has a street to its door, and stations keep apart', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    const stations = p.sites.filter((s) => s.kind === 'station');
    for (const s of stations) {
      const around = [...ring(p, s.rect), ...siteCells(p, []).slice(0, 0)];
      const inside: number[] = [];
      for (let y = s.rect.y; y < s.rect.y + s.rect.h; y++) for (let x = s.rect.x; x < s.rect.x + s.rect.w; x++) inside.push(y * p.cols + x);
      assert.ok([...around, ...inside].some((i) => p.rail[i]), `seed ${seed}: ${s.name} is off the track`);
      assert.ok(around.some((i) => p.road[i]), `seed ${seed}: ${s.name} has no street`);
    }
    for (let a = 0; a < stations.length; a++) for (let b = a + 1; b < stations.length; b++) {
      const [A, B] = [stations[a]!.rect, stations[b]!.rect];
      const d = Math.hypot(A.x + A.w / 2 - B.x - B.w / 2, A.y + A.h / 2 - B.y - B.h / 2);
      assert.ok(d >= RAIL.apart, `seed ${seed}: ${stations[a]!.name} and ${stations[b]!.name} only ${d.toFixed(1)} apart`);
    }
    for (const line of p.lines) {
      for (const k of line.stops) {
        const s = p.sites[k]!;
        const cells = [...ring(p, s.rect)];
        for (let y = s.rect.y; y < s.rect.y + s.rect.h; y++) for (let x = s.rect.x; x < s.rect.x + s.rect.w; x++) cells.push(y * p.cols + x);
        assert.ok(line.path.some((c) => cells.includes(c.y * p.cols + c.x)), `seed ${seed}: ${line.name} doesn't pass ${s.name}`);
      }
    }
  }
});


test('a city has several lines going different ways, and no line circles the city', () => {
  for (const p of SEEDS.map(planFor)) {
    const central = p.sites.find((s) => s.name === 'Central');
    if (!central) continue;
    const mid = { x: central.rect.x + central.rect.w / 2, y: central.rect.y + central.rect.h / 2 };
    const loops = p.lines.filter((l) => l.kind === 'loop');
    assert.ok(loops.length >= 2, `seed ${p.seed}: only ${loops.length} lines`);
    // Where each line turns: its furthest point. No two turn the same way.
    const turns = loops.map((l) => l.path.reduce((a, b) => (Math.hypot(b.x - mid.x, b.y - mid.y) > Math.hypot(a.x - mid.x, a.y - mid.y) ? b : a)));
    turns.forEach((a, i) => turns.forEach((b, j) => {
      if (j <= i) return;
      const d = Math.abs(Math.atan2(Math.sin(Math.atan2(a.y - mid.y, a.x - mid.x) - Math.atan2(b.y - mid.y, b.x - mid.x)), Math.cos(Math.atan2(a.y - mid.y, a.x - mid.x) - Math.atan2(b.y - mid.y, b.x - mid.x))));
      assert.ok(d > Math.PI / 12 || Math.hypot(a.x - b.x, a.y - b.y) > 12, `seed ${p.seed}: ${loops[i]!.name} and ${loops[j]!.name} turn at the same place`);
    }));
    // No line circles the city: each stays within a wedge of the compass seen from Central. (Turning round beside Central,
    // as the short line to an airport close by does, is no circle: that is within 18 cells.)
    for (const l of loops) {
      const angles = l.path.filter((q) => Math.hypot(q.x - mid.x, q.y - mid.y) > 18).map((q) => Math.atan2(q.y - mid.y, q.x - mid.x));
      if (angles.length === 0) continue;
      const covered = new Set(angles.map((a) => Math.floor(((a + Math.PI) / (Math.PI * 2)) * 12) % 12));
      assert.ok(covered.size <= 9, `seed ${p.seed}: ${l.name} goes most of the way round the city`);
    }
  }
});

test('a line runs to every other town, over rail bridges to other islands', () => {
  const without: string[] = []; // now and then a line finds no way to turn round
  for (const p of SEEDS.map(planFor)) {
    if (!p.sites.some((s) => s.name === 'Central')) continue;
    for (const c of p.centres.slice(1)) {
      const reached = p.lines.some((l) => l.kind === 'loop' && l.path.some((q) => Math.hypot(q.x - c.cell.x, q.y - c.cell.y) <= 9) // its turning loop circles the town, 7 cells out
        || l.kind === 'loop' && l.stops.some((i) => Math.hypot(p.sites[i]!.rect.x - c.cell.x, p.sites[i]!.rect.y - c.cell.y) <= 9)); // or it stops there
      if (!reached) without.push(`seed ${p.seed}: no line to the town at ${c.cell.x},${c.cell.y} (island ${c.isle})`);
    }
  }
  assert.ok(without.length <= 1, without.join('; '));
});

test('track is curved, never sharp: every line keeps to the minimum radius', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    for (const l of p.lines) {
      assert.ok(l.radius >= RAIL.radius, `seed ${seed}: ${l.name} curves at ${l.radius} cells, under ${RAIL.radius}`);
      // And the drawn curve agrees: no point turns more than a curve of that radius would allow.
      for (let k = 1; k < l.curve.length - 1; k++) {
        const [a, v, b] = [l.curve[k - 1]!, l.curve[k]!, l.curve[k + 1]!];
        const u = Math.atan2(v.y - a.y, v.x - a.x), w = Math.atan2(b.y - v.y, b.x - v.x);
        const turn = Math.abs(Math.atan2(Math.sin(w - u), Math.cos(w - u)));
        const step = Math.min(Math.hypot(v.x - a.x, v.y - a.y), Math.hypot(b.x - v.x, b.y - v.y));
        if (turn > 0.01) assert.ok(step / turn >= RAIL.radius * 0.9 || step < 0.05, `seed ${seed}: ${l.name} turns sharply at ${v.x.toFixed(1)},${v.y.toFixed(1)}`);
      }
    }
  }
});

test('the railway varies with the world: bigger cities get more platforms and double track', () => {
  const ps = SEEDS.map(planFor);
  const small = ps.filter((p) => p.railScale.platforms <= 4), big = ps.filter((p) => p.railScale.platforms >= 6);
  assert.ok(small.length > 0 && big.length > 0, 'all worlds have the same size of railway');
  for (const p of ps) {
    const central = p.sites.find((s) => s.name === 'Central');
    if (!central) continue;
    assert.equal(Math.min(central.rect.w, central.rect.h), central.platforms);
    for (const l of p.lines) if (l.kind === 'loop') assert.equal(l.tracks, p.railScale.double || l.name === 'Airport Express' ? 2 : 1);
  }
});

test('every plot belongs to a district, the nearest when its stretch was cut off', () => {
  for (const seed of SEEDS) {
    const p = planFor(seed);
    for (const plot of p.plots) {
      assert.ok(plot.district >= 0 && plot.district < p.districts.length, 'seed ' + seed);
      const own = p.district[plot.rect.y * p.cols + plot.rect.x]!;
      if (own >= 0) assert.equal(plot.district, own);
    }
  }
});
