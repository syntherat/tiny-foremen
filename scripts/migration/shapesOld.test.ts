// Saves the eight approved towns do not cover: every one is rebuilt whole, or refused with a reason.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepare, Unreadable } from '../../server/city/rebuild/prepare.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { buildTown } from '../../server/town/layout.ts';
import type { TownMap } from '../../shared/town.ts';
import { withLevels } from '../../shared/work.ts';
import { fixture, small } from './fixtures.ts';

const base = () => fixture('Shape', { '': [6, 60], src: [20, 50], docs: [5, 10], server: [30, 45] }, 1);
const saved = (town: TownMap, version = 2) => prepare(JSON.stringify({ version, town }));
const run = (town: TownMap, version = 2) => { const p = saved(town, version); return { ...p, ...rebuild(p.town) }; };

test('work in a folder with no building is kept and listed', () => {
  const t = base(), work = { ...t.work!, folders: { ...t.work!.folders, 'old/gone': 77 }, total: t.work!.total + 77 };
  const { city } = run(withLevels(t, work));
  assert.deepEqual(city.elsewhere, [{ folder: 'old/gone', edits: 77 }]);
  assert.equal(city.work.total, 242);
});

test('an older island town: every folder at level 0, today\'s yards and structures, no bridge', () => {
  const old = buildTown('/fixtures/Oldtown', ['README.md', ...Array.from({ length: 30 }, (_, i) => `src/m${i}/a.ts`)]);
  const { city, notes } = run(old, 1);
  assert.equal(city.addresses.length, old.buildings.length);
  assert.ok(city.addresses.every(a => a.level === 0 && a.edits === 0));
  assert.equal(city.sites.filter(s => s.use === 'yard').length, 3);
  assert.equal(city.bridges.length, 0);
  assert.ok(notes.some(n => n.startsWith('An older island town')));
});

test('a town saved before work, the depot or a yard got one is repaired on the copy only', () => {
  const t = small();
  delete t.work; delete t.levels; delete t.depot; delete t.outside;
  const before = structuredClone(t), { town, original, city } = run(t);
  assert.ok(town.depot && !original.depot);
  assert.deepEqual(original, JSON.parse(JSON.stringify(before)));
  assert.ok(city.sites.some(s => s.use === 'depot'));
  assert.equal(run({ ...base(), pasture: { x: 0, y: 0, w: 0, h: 0 } }).city.sites.filter(s => s.use === 'yard').length, 3);
});

test('a broken, empty or newer save is refused, never guessed at', () => {
  for (const bad of ['{"version":2,"tow', 'null', '{"version":2}', JSON.stringify({ version: 3, town: small() })]) assert.throws(() => prepare(bad), Unreadable);
});

// Heath this full is a town where one building under the track found nowhere to move to.
test('a full city keeps every building off the drawn railway', () => {
  const folders: Record<string, [number, number]> = { '': [6, 0] };
  for (let i = 0; i < 230; i++) folders['src/u' + i] = [3, 0];
  const { city } = run(fixture('Heath', folders, 0));
  assert.deepEqual(city.unplaced.filter(u => u.why.includes('railway')), []);
});
