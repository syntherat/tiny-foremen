import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowdAt, eventsNow, eventsOn, type CityEvent } from './events.ts';
import type { CityView, ViewSite } from './view.ts';

const site = (id: string, kind: string, people?: ViewSite['people'], design = kind === 'Stadium' ? 'oval' : ''): ViewSite => ({ id, use: 'support', design, name: id, kind, rect: { x: 0, y: 0, w: 1, h: 1 }, front: 'S', door: 0, level: 0, ...(people ? { people } : {}) });
const HOMES = site('homes', 'Apartments', { residents: 10000, jobs: 0, serves: 0 });
const ALL = [HOMES, site('bowl', 'Stadium', { residents: 0, jobs: 100, serves: 5000 }), site('cinema', 'Theatre', { residents: 0, jobs: 10, serves: 200 }), site('square', 'Fountain'), site('square2', 'Fountain'), site('hall', 'Town hall or headquarters'), site('garden', 'Botanic garden')];
const city = (sites: ViewSite[], seed = 7) => ({ name: 'Orchard', world: { seed }, sites }) as unknown as CityView;
const year = (view: CityView, y = 2026): CityEvent[] => Array.from({ length: 365 }, (_, d) => eventsOn(view, 'meadow', new Date(y, 0, 1 + d))).flat();
const of = (list: CityEvent[], kind: string) => list.filter(e => e.kind === kind);

test('the same city has the same events on the same day, another one has others', () => {
  assert.deepEqual(year(city(ALL)), year(city(ALL)));
  assert.notDeepEqual(of(year(city(ALL)), 'match').map(e => e.starts), of(year(city(ALL, 8)), 'match').map(e => e.starts));
  const ids = year(city(ALL)).map(e => e.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('a city has only events it has a place for', () => {
  assert.deepEqual(year(city([HOMES])), []);
  assert.deepEqual([...new Set(year(city([HOMES, site('square', 'Fountain')])).map(e => e.kind))].sort(), ['festival', 'food', 'market', 'newYear', 'winter']);
  assert.ok(year(city(ALL)).every(e => ALL.some(s => s.id === e.site)));
  // A new square or stadium doesn't move what was there.
  assert.deepEqual(of(year(city([...ALL, site('square3', 'Fountain'), site('bowl2', 'Stadium')])), 'match'), of(year(city(ALL)), 'match'));
  assert.deepEqual(of(year(city([...ALL, site('square3', 'Fountain')])), 'food'), of(year(city(ALL)), 'food'));
});

test('no match or concert at a stadium without seats for a crowd, such as one that stands for a file', () => {
  const bare = site('bare', 'Stadium', { residents: 0, jobs: 60, serves: 5000 }, 'structure-42'), games = (sites: ViewSite[]) => year(city(sites)).filter(e => e.kind === 'match' || e.kind === 'concert');
  assert.deepEqual(games([HOMES, bare]), []);
  assert.ok(games([bare, ...ALL]).length > 20 && games([bare, ...ALL]).every(e => e.site === 'bowl'), 'at the next one with seats');
  const inside = games([HOMES, bare, site('hall', 'Arena')]);
  for (const kind of ['match', 'concert']) assert.ok(inside.some(e => e.kind === kind), `a ${kind} in the arena`);
  assert.ok(inside.every(e => e.site === 'hall'), 'and all of them there');
});

test('matches: a season of about thirty at home, never in June or July, never on a festival or at Christmas', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const list = year(city(ALL, seed)), days = new Set(of(list, 'festival').map(e => new Date(e.starts).toDateString())), games = of(list, 'match');
    assert.ok(games.length >= 20 && games.length <= 38, `${games.length} with seed ${seed}`);
    assert.equal(days.size, 8, 'four festivals of two days');
    for (const e of games) { const d = new Date(e.starts); assert.ok(d.getMonth() !== 5 && d.getMonth() !== 6 && !days.has(d.toDateString()) && !(d.getMonth() === 11 && (d.getDate() === 24 || d.getDate() === 25))); }
  }
});

test('no more people come than live here or have a seat', () => {
  for (const e of year(city(ALL))) assert.ok(e.crowd > 0 && e.crowd <= ({ match: 3000, concert: 2500, film: 200, newYear: 2500 } as Record<string, number>)[e.kind]! || !['match', 'concert', 'film', 'newYear'].includes(e.kind), `${e.name} ${e.crowd}`);
});

test('stalls stay away in steady rain, a match goes on', () => {
  const list = Array.from({ length: 12 }, (_, i) => year(city(ALL, 40 + i))).flat(), off = list.filter(e => e.off);
  assert.ok(off.length > 0 && off.every(e => e.kind === 'market' || e.kind === 'food' || e.kind === 'festival'));
  assert.ok(of(off, 'market').length < of(list, 'market').length / 3);
  assert.equal(crowdAt(off[0]!, off[0]!.starts + 36e5).here, 0);
});

test('everybody who comes goes home again, and nobody before the start or long after the end', () => {
  const seen = new Set<string>();
  for (const e of year(city(ALL))) {
    if (e.off || seen.has(e.kind)) continue;
    seen.add(e.kind);
    let came = 0, left = 0, most = 0;
    for (let t = e.starts - 4 * 36e5; t <= e.ends + 4 * 36e5; t += 60e3) { const c = crowdAt(e, t); assert.ok(c.here >= 0 && c.here <= 1 && c.coming >= -1e-9 && c.leaving >= -1e-9); came += c.coming; left += c.leaving; most = Math.max(most, c.here); }
    assert.ok(Math.abs(came - 1) < 0.01 && Math.abs(left - 1) < 0.01, `${e.kind}: ${came} came, ${left} left`);
    assert.ok(most > (['match', 'concert', 'film', 'newYear'].includes(e.kind) ? 0.99 : 0.1), `${e.kind} at most ${most}`);
    assert.equal(crowdAt(e, e.starts - 3 * 36e5).here, 0);
    assert.equal(crowdAt(e, e.ends + 2 * 36e5).here, 0);
  }
  assert.equal(seen.size, 8);
});

test('where winters are long, most markets are held in the cold all the same', () => {
  const list = Array.from({ length: 20 }, (_, i) => Array.from({ length: 90 }, (_, d) => eventsOn(city(ALL, i), 'boreal', new Date(2027, 0, 1 + d))).flat()).flat(), markets = of(list, 'market');
  assert.ok(markets.filter(e => !e.off).length > markets.length * 0.5, `${markets.filter(e => e.off).length} of ${markets.length} called off`);
  assert.ok(markets.some(e => e.off === 'frost'));
});

test('New Year\'s Eve is still on after midnight', () => {
  assert.ok(eventsNow(city(ALL), 'meadow', new Date(2027, 0, 1, 0, 20)).some(e => e.kind === 'newYear'));
  assert.ok(!eventsNow(city(ALL), 'meadow', new Date(2027, 0, 1, 3)).some(e => e.kind === 'newYear'));
});
