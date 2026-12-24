// Concerts and festivals: everybody has a place, inside the grounds, and nobody jumps.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Show } from './audience.ts';
import { bandAt, beamsAt, CONCERTS, grooveAt, inside, layoutIn, onStage, seesStage, sellersOf, STAGE, standersOf, standing, strollAt, type FairKind, type Layout } from './concert.ts';
import { eventsOn } from './events.ts';
import { FAIR, seatsOf } from './stands.ts';
import type { CityView } from './view.ts';

const show: Show = { kind: 'concert', minute: 0, length: 180, seed: 5, here: 1 } as Show, KINDS: FairKind[] = ['concert', 'festival', 'market', 'food', 'winter'];
const all: { name: string; design: string; layout: Layout }[] = [0, 1, 2, 3].flatMap(side => [...CONCERTS.map(design => ({ name: `${design} ${side}`, design, layout: layoutIn(design, side)! })), ...KINDS.map(kind => ({ name: `${kind} ${side}`, design: FAIR, layout: layoutIn(FAIR, side, kind)! }))]);

test('the stage, the stalls and all the people are inside the grounds', () => {
  for (const { name, design, layout } of all) {
    const { place } = layout, ok = (p: { x: number; z: number }, what: string) => assert.ok(inside(design, p), `${name}: ${what} at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    if (place) for (const a of [-1, 1]) for (const f of [-1, 1]) ok(onStage(place, a * STAGE.wide / 2, f * STAGE.deep / 2), 'the stage');
    for (const t of layout.things) ok(t, t.model);
    for (const s of [...standersOf(layout), ...sellersOf(layout)]) ok(s, 'somebody');
    for (let i = 0; i < layout.strollers; i++) for (let t = 0; t < 200; t += 7) ok(strollAt(i, t, layout), 'who strolls');
  }
});

test('nobody stands on the stage, its walkway or in a stall', () => {
  for (const { name, layout } of all) {
    const { place } = layout;
    for (const s of standersOf(layout)) {
      const x = s.x - place!.x, f = (place!.turn === 1 ? x : -x) / place!.size, a = (s.z - place!.z) / place!.size;
      assert.ok(f > STAGE.deep / 2 && (Math.abs(a) > 0.2 || f > STAGE.deep / 2 + STAGE.walk), name + ': on the stage');
    }
    const stalls = layout.things.filter(t => t.model.startsWith('stall'));
    for (let i = 0; i < layout.strollers; i++) for (let t = 0; t < 120; t += 3) { const p = strollAt(i, t, layout); assert.ok(!stalls.some(s => Math.max(Math.abs(s.x - p.x), Math.abs(s.z - p.z)) < 0.13 * s.size), `${name}: in a stall`); }
  }
});

test('the ground is roomy: a crowd before the stage, and open land to walk on', () => {
  const crowd = standersOf(layoutIn(FAIR, 0, 'concert')!).length;
  assert.ok(crowd > 300 && crowd < 900, String(crowd));
  for (const kind of KINDS) assert.ok(layoutIn(FAIR, 0, kind)!.areas.reduce((n, [a, b, c, d]) => n + (c - a) * (d - b), 0) > 6, kind);
  for (const design of CONCERTS) assert.ok(standersOf(layoutIn(design, 0)!).length > 400, design);
});

test('the seats behind the stage stay empty, those at its sides and before it do not', () => {
  for (const design of CONCERTS) {
    const { place } = layoutIn(design, 0)!, seats = seatsOf(design), open = seats.filter(s => seesStage(place!, s)).length / seats.length;
    assert.ok(open > 0.5 && open < 0.95, `${design}: ${open}`);
    assert.ok(!seesStage(place!, onStage(place!, 0, -2)) && seesStage(place!, onStage(place!, 0, 2)) && seesStage(place!, onStage(place!, 3, -0.5)), design);
  }
});

test('those who stroll and the band never jump', () => {
  for (const { name, layout } of all.slice(0, CONCERTS.length + KINDS.length)) for (let i = 0; i < 20; i++) for (let t = 0; t < 60; t += 0.1) {
    const p = strollAt(i, t, layout), q = strollAt(i, t + 0.1, layout);
    assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 0.1 * layout.people, `${name}: ${i} at ${t}`);
  }
  for (let t = -15; t < 900; t += 0.1) { const a = bandAt(t, show), b = bandAt(t + 0.1, show); if (a.length && b.length) a.forEach((p, i) => assert.ok(Math.hypot(p.a - b[i]!.a, p.f - b[i]!.f) < 0.08, `${p.who} at ${t.toFixed(1)}`)); }
});

test('the band plays from the start to the end, and the crowd dances', () => {
  assert.equal(bandAt(-60, show).length, 0);
  assert.equal(bandAt(30, show).filter(b => b.show === 'play').length, 5);
  assert.equal(beamsAt(-5, show).length, 0);
  assert.ok(beamsAt(60, show).length > 5);
  const g = grooveAt(50, show), moves = new Set(Array.from({ length: 200 }, (_, i) => standing(i, 0.8, 50, g).show));
  assert.ok(moves.size >= 3, [...moves].join());
});

test('on the festival ground there is only one thing at a time, and it is used all year', () => {
  const city = (seed: number) => ({ name: 'Home', world: { seed }, sites: ['Festival ground', 'Fountain', 'Stadium'].map((kind, i) => ({ id: 's' + i, kind, design: ['fair0', '', 'oval'][i], people: { residents: 20000, jobs: 0, serves: 20000 } })) }) as unknown as CityView;
  for (let seed = 1; seed < 12; seed++) {
    const year = Array.from({ length: 365 }, (_, d) => eventsOn(city(seed), 'meadow', new Date(2026, 0, 1 + d))).flat().filter(e => e.site === 's0');
    year.forEach((e, i) => { const next = year[i + 1]; if (next) assert.ok(next.starts - e.ends >= 30 * 60e3, `${e.name} and ${next.name}, ${new Date(e.starts)}`); });
    assert.ok(new Set(year.map(e => e.kind)).size === 6 && year.length > 60, String(year.length));
  }
});
