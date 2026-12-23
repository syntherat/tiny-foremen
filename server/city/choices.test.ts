import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowded, developed } from '../../scripts/migration/fixtures.ts';
import { AIR, isGreen, landOf } from '../../shared/city/land.ts';
import { sceneryOf, carriedLook } from '../../shared/city/scenery.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { terrainOf } from '../../shared/terrain.ts';
import type { CityView } from '../../shared/city/view.ts';
import { GARDEN_IN } from './choices.ts';
import { checkCity } from './rebuild/check.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { placementOf } from './grow.ts';
import { wayTo } from './spread.ts';
import { modernWorld } from '../../shared/worldShape.ts';
import { CITY_GROW, ZONES } from '../../shared/city/cityPlan.ts';
import type { Rect } from '../../shared/town.ts';
import { EDITS_EACH, support } from './support.ts';
import { viewOf } from './view.ts';

const middle = ({ rect: r }: { rect: { x: number; y: number; w: number; h: number } }) => [r.x + r.w / 2, r.y + r.h / 2] as const;
const near = (v: CityView, s: CityView['sites'][number]) => v.sites.some(g => isGreen(g) && Math.hypot(middle(g)[0] - middle(s)[0], middle(g)[1] - middle(s)[1]) <= 6);
const share = (v: CityView, ok: (s: CityView['sites'][number]) => boolean) => {
  const homes = v.sites.filter(s => s.people?.residents), all = homes.reduce((n, s) => n + s.people!.residents, 0);
  return homes.reduce((n, s) => n + (ok(s) ? s.people!.residents : 0), 0) / all;
};

for (const [name, town] of [['a mid-sized', developed()], ['a full', crowded()]] as const) {
  const { plan, city } = rebuild(town), before = structuredClone(city), old = support(plan, city).city, { city: now, built } = support(plan, { ...city, byLand: { edits: 0 } });
  const a = viewOf(plan, old, town), b = viewOf(plan, now, town), gardens = now.sites.filter(s => s.kind === 'Garden');

  test(name + ' city that goes by its land keeps every rule, and what stands', () => {
    assert.deepEqual(city, before);
    assert.deepEqual(now.sites.slice(0, city.sites.length), city.sites);
    checkCity(plan, now, { folders: new Set(town.buildings.map(x => x.folder)), edits: town.work!.folders });
    assert.deepEqual(support(plan, { ...city, byLand: { edits: 0 } }).city, now, 'the same each time');
    assert.equal(support(plan, now).built.length, 0, 'the same work never builds twice');
  });

  test(name + ' city that goes by its land gets gardens where people have none, out of what its work has earned', () => {
    assert.ok(!old.sites.some(s => s.kind === 'Garden'));
    assert.ok(gardens.length > 0 && gardens.length <= town.work!.total / EDITS_EACH / GARDEN_IN);
    assert.equal(built.filter(x => x.need === 'gardens').length, gardens.length);
    assert.ok(now.sites.length - city.sites.length <= town.work!.total / EDITS_EACH);
    assert.ok(share(b, s => near(b, s)) > share(a, s => near(a, s)) + 0.2);
  });

  test(name + ' city that goes by its land has no more people in bad air', () => {
    const smoky = (v: CityView) => { const l = landOf(v); return share(v, s => l.air[l.at(s)]! < AIR.from[1]!); };
    assert.ok(smoky(b) <= smoky(a) + 0.005, `${smoky(b)} was ${smoky(a)}`);
  });

  test(name + ' city shows its new gardens as gardens, with a street to each', () => {
    sceneryOf(b, terrainOf(b));
    for (const g of b.sites.filter(s => s.use === 'support' && s.kind === 'Garden')) { assert.ok(carriedLook(g)); assert.equal(g.people, undefined); assert.ok(now.streets.built.includes(g.door)); }
  });

  test(name + ' city gets gardens only for work done since it was turned on', () => {
    const late = support(plan, { ...city, byLand: { edits: town.work!.total } }).city;
    assert.ok(!late.sites.some(s => s.kind === 'Garden'));
  });
}

test('villas and the best flats stand on better land than before', () => {
  const town = crowded(), { plan, city } = rebuild(town);
  const worth = (c: typeof city) => { const v = viewOf(plan, c, town), l = landOf(v), s = v.sites.filter(s => s.use === 'support' && (s.kind === 'Villa' || s.design === 'gardenFlats')); return { n: s.length, value: s.reduce((n, x) => n + l.value[l.at(x)]!, 0) / s.length }; };
  const old = worth(support(plan, city).city), now = worth(support(plan, { ...city, byLand: { edits: 0 } }).city);
  assert.ok(now.n > 0 && (!old.n || now.value > old.value), JSON.stringify({ old, now }));
});

test('homes that go by the land leave the ground before the stations alone', () => {
  const town = crowded(), { plan, city } = rebuild(town), from = { ...city, byLand: { edits: 0 } }, view = viewOf(plan, from, town), { fronts } = sceneryOf(view, terrainOf(view));
  assert.ok(fronts.size > 0);
  const now = support(plan, from, undefined, undefined, undefined, () => fronts).city, on = new Set(city.sites.map(s => s.id));
  assert.ok(now.sites.length > city.sites.length);
  for (const s of now.sites) if (!on.has(s.id)) for (const i of cells(s.rect, plan.cols)) assert.ok(!fronts.has(i), s.id);
});

test('a new street never runs up against a flyover', () => {
  const { plan, city } = rebuild(crowded()), terrain = terrainOf(modernWorld(plan.seed, CITY_GROW)), beside = (i: number) => [i - 1, i + 1, i - plan.cols, i + plan.cols];
  const wayIn = (flyovers: number[][]) => {
    const p = placementOf({ ...plan, flyovers: flyovers.map(way => ({ way, climb: [0, 0] })) } as unknown as typeof plan, city);
    p.distance = p.plan.road.map(r => r ? 1 : -1) as unknown as typeof p.distance;
    return (rect: Rect) => wayTo(p, terrain, rect, true)?.way ?? [];
  };
  const before = wayIn([]), free = placementOf(plan, city), farm = ZONES.indexOf('farmland');
  // Farmland a little way from any street.
  const rect = plan.zone.reduce<Rect[]>((l, z, i) => z === farm && i % 41 === 0 && l.length < 60 ? [...l, { x: i % plan.cols, y: Math.floor(i / plan.cols), w: 2, h: 2 }] : l, [])
    .find(r => cells(r, plan.cols).every(i => plan.zone[i] === farm && free.isFree(i) && ![i, ...beside(i)].some(j => plan.road[j])) && before(r).length > 0)!;
  assert.ok(rect);
  const met = before(rect).flatMap(beside).filter(i => plan.road[i]);
  assert.ok(met.length > 0);
  assert.ok(!wayIn(met.map(i => [i]))(rect).some(i => beside(i).some(j => met.includes(j))));
});
