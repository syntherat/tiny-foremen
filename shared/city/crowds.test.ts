import assert from 'node:assert/strict';
import test from 'node:test';
import { crowded } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import { busier, drawOf, gatesOf, parkPull, stayPull, type Draw } from './crowds.ts';
import { pull, type When } from './day.ts';
import type { CityEvent } from './events.ts';
import { sceneryOf } from './scenery.ts';
import { Strollers } from './strollers.ts';
import type { CityView } from './view.ts';
import { Walking } from './walking.ts';

const M = 60e3, START = new Date(2027, 0, 2, 15).getTime(), END = START + 120 * M;
const MATCH: CityEvent = { id: 'm', kind: 'match', name: 'Match', site: 'bowl', starts: START, ends: END, crowd: 5000 };
const BOWL = { id: 'bowl', rect: { x: 10, y: 10, w: 8, h: 6 } }, draw = (t: number, crowd = 5000) => drawOf({ ...MATCH, crowd }, BOWL, t);
const at = (d: Draw): When => ({ hour: 15, weekend: true, draws: [d] });

test('they stream in before it, are there while it is on, and stream out after', () => {
  const before = draw(START - 40 * M), during = draw(START + 60 * M), after = draw(END + 20 * M), late = draw(END + 60 * M);
  assert.ok(before.come > 0.8 && before.go === 0 && before.coming > 20 && before.going === 0);
  assert.ok(during.here === 1 && during.come === 0 && during.go === 0 && during.coming + during.going === 0);
  assert.ok(after.go > 0.8 && after.going > before.coming && after.coming === 0);
  assert.ok(late.here === 0 && late.go === 0);
  assert.ok(draw(END + 20 * M, 1e6).going <= 160, 'never more than the page can take');
});

test('cars come near it, stay while it is on, and leave after; far away nothing changes', () => {
  const by = { x: 57, y: 40 }, far = { x: 200, y: 200 }, plain: When = { hour: 15, weekend: true };
  const before = at(draw(START - 40 * M)), during = at(draw(START + 60 * M)), after = at(draw(END + 20 * M));
  assert.ok(parkPull('residential', by, before) > 3 * parkPull('residential', by, plain));
  assert.ok(stayPull('residential', by, during) > 0.95 && stayPull('residential', by, after) < 0.2);
  for (const w of [before, during, after]) { assert.equal(parkPull('downtown', far, w), pull('downtown', plain)); assert.equal(stayPull('downtown', far, w), pull('downtown', plain)); }
  assert.ok(busier(before) > 1.2 && busier(during) === 1 && busier(plain) === 1);
});

test('there are ways in on every side that has a street', () => {
  const site = { ...BOWL, door: 9 * 40 + 12, front: 'N' as const }, all = gatesOf(site, 40, () => true);
  assert.deepEqual([...new Set(all.map(g => g.front))].sort(), ['E', 'N', 'S', 'W']);
  assert.deepEqual(gatesOf(site, 40, () => false), [site]);
});

// A made-up city where one of the bigger buildings is a stadium.
function withBowl(): { v: CityView; walking: Walking; id: string } {
  const town = crowded(), { plan, city } = rebuild(town), v = viewOf(plan, city, town);
  const site = v.sites.filter(s => s.use === 'folder').sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h)[0]!;
  site.kind = 'Stadium'; site.use = 'support';
  for (const s of v.sites) if (s !== site && s.use === 'folder') s.people = { residents: 20, jobs: 0, serves: 0 };
  return { v, walking: new Walking(v, sceneryOf(v, new Terrain(v.world, v.width, v.height))), id: site.id };
}

test('fans walk to a match and home again, and none are left when it is over', () => {
  const { v, walking, id } = withBowl(), rect = v.sites.find(s => s.id === id)!.rect, when = (t: number): When => ({ hour: 15, weekend: true, draws: [drawOf(MATCH, { id, rect }, t)] });
  const s = new Strollers(v, walking, when(START - 40 * M)), count = (home: boolean) => s.parties.filter(p => p.fan?.home === home).reduce((n, p) => n + p.members.length, 0);
  const run = (seconds: number) => { for (let i = 0; i < seconds * 10; i++) s.update(0.1); };
  const off = (p: { x: number; y: number }) => Math.hypot(Math.max(rect.x * 3 - p.x, 0, p.x - (rect.x + rect.w) * 3), Math.max(rect.y * 3 - p.y, 0, p.y - (rect.y + rect.h) * 3));
  assert.ok(count(false) > 10 && count(true) === 0, `${count(false)} on their way as the page opens`);
  for (const p of s.parties) if (p.fan) { assert.ok(p.line.at(-1)!.x > rect.x * 3 && p.line.at(-1)!.y > rect.y * 3, 'through its doors'); assert.ok(off(p.line.at(-1)!) < 3, 'they end at the stadium'); assert.ok(off(p.line[0]!) > off(p.line.at(-1)!)); }
  const want = s.want;
  assert.ok(s.count >= Math.min(want, 1) * 0.5, 'the others are out as ever');
  s.when = when(START + 60 * M); run(150);
  assert.equal(count(false) + count(true), 0, 'all inside');
  s.when = when(END + 20 * M); run(60);
  assert.ok(count(true) > 10 && count(false) === 0, `${count(true)} on their way home`);
  for (const p of s.parties) if (p.fan) assert.ok(off(p.line[0]!) < 3);
  s.closed = q => q === id; run(150);
  assert.equal(count(true), 0, 'nobody at one that is being built');
  s.closed = () => false; s.when = { hour: 15, weekend: true }; run(150);
  assert.equal(count(true), 0);
});
