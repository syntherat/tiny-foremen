import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, developed, small } from '../../scripts/migration/fixtures.ts';
import { CITY_GROW, OPEN, ZONES } from '../../shared/city/cityPlan.ts';
import { besideMiddle } from '../../shared/city/forecourt.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { modernWorld } from '../../shared/worldShape.ts';
import { checkCity } from './rebuild/check.ts';
import { travel } from './rebuild/ferries.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { hallOf, joinFerries, withStreets } from './spread.ts';
import { support } from './support.ts';

const all = [small, developed, crowded, bridged].map(make => { const town = make(); return { town, ...rebuild(town) }; });

test('a ferry whose landing is cut off gets another one, and everybody can get home', () => {
  let tried = 0;
  for (const { town, plan, city } of all) for (const f of city.ferries) {
    const terrain = terrainOf(modernWorld(plan.seed, CITY_GROW));
    assert.equal(joinFerries(plan, city, terrain), city, 'nothing changes while every landing is reached');
    // Close the street at its landing, if nobody's door is there.
    if (city.sites.some(s => s.door === f.from) || city.ferries.some(o => o !== f && o.from === f.from)) continue;
    const road = plan.road.slice(); road[f.from] = 0;
    const cut = { ...plan, road }, had = structuredClone(city), next = joinFerries(cut, city, terrain);
    assert.deepEqual(city, had, 'the city given is not changed');
    if (next === city) continue; // the shore has no other landing
    tried++;
    const now = travel(cut, hallOf(next), next.ferries), moved = next.ferries.filter((o, i) => o !== city.ferries[i]), on = new Set(next.streets.built);
    assert.ok(moved.every(o => now[o.to]! >= 0 && on.has(o.from)));
    assert.deepEqual(next.sites, city.sites, 'no building moves');
    for (const s of next.sites) if (moved.some(o => o.island === plan.isle[s.door])) assert.ok(now[s.door]! >= 0, s.id);
    checkCity(cut, next, { folders: new Set(town.buildings.map(b => b.folder)), edits: town.work?.folders ?? {} });
  }
  assert.ok(tried > 0);
});

test('a grown city builds beside its plots too, by every rule; a young one does not', () => {
  const { town, plan, city } = all[2]!, folders = new Set(town.buildings.map(b => b.folder));
  const plots = new Set(plan.plots.map(p => JSON.stringify(p.rect))), beside = (c: typeof city) => c.sites.filter(s => s.use === 'support' && !plots.has(JSON.stringify(s.lot))).length;
  assert.equal(beside(support(plan, city, 150).city), beside(city));
  const grown = support(plan, city, 20000).city;
  assert.ok(beside(grown) >= 5, `${beside(grown)} beside`);
  checkCity(plan, grown, { folders, edits: town.work!.folders });
  const far = travel(withStreets(plan, grown), hallOf(grown), grown.ferries);
  for (const s of grown.sites) if (s.use === 'support') assert.ok(far[s.door]! >= 0, s.id);
});

test('a big city lays side streets and spreads over farmland, and nothing else; the plan itself stays as saved', () => {
  const { town, plan, city } = all[2]!, was = structuredClone(plan), grown = support(plan, city, 20000).city, { added = [], suburbs = [] } = grown.streets;
  assert.deepEqual(plan, was);
  assert.ok(added.length > 0 && suburbs.length > 0, `${added.length} cells of street, ${suburbs.length} of suburb`);
  const now = withStreets(plan, grown), farm = ZONES.indexOf('farmland'), stands = new Set(city.sites.flatMap(s => cells(s.lot, plan.cols)));
  for (const [i, zone, district] of suburbs) {
    assert.ok(plan.zone[i] === farm && plan.open[i] === OPEN.none && !stands.has(i));
    assert.equal(now.districts[district]!.zone, ZONES[zone]);
  }
  for (const i of added) assert.ok(!plan.road[i] && plan.open[i] === OPEN.none && !stands.has(i));
  const beside = new Set(besideMiddle(plan.sites.find(s => s.kind === 'station')!.rect, plan.cols));
  for (const s of grown.sites.slice(city.sites.length)) for (const i of cells(s.lot, plan.cols)) assert.ok(!beside.has(i), "the middle of Central is kept for its house");
  assert.deepEqual(grown.sites.slice(0, city.sites.length), city.sites, 'what stood stays');
  assert.equal(support(plan, grown, 20000).built.length, 0, 'the same work never builds twice');
  const small = support(plan, city, 590).city.streets;
  assert.ok(!small.suburbs && !small.added, 'a small city keeps its farms');
  assert.ok(town.buildings.length > 0);
});
