import { catalogue } from './catalogue.ts';
import { assignments } from './assignments.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { fitsPlot, matchesStyle, unlocked, zoneFit } from './designRules.ts';

test('edge fit needs both an allowed zone and a border with a preferred zone', () => {
  const rules = { family: 'Commercial', preferred: ['commercial'], neighbours: ['residential'] } as const;
  assert.equal(zoneFit(rules, 'commercial', []), 'preferred');
  assert.equal(zoneFit(rules, 'residential', ['commercial']), 'edge');
  assert.equal(zoneFit(rules, 'residential', ['village']), undefined);
  assert.equal(zoneFit(rules, 'industrial', ['commercial']), undefined);
});

test('a secondary style matches without changing identity and unlocks last through level four', () => {
  const rules = { primary: 'green', secondary: ['coastal', 'contemporary'], minLevel: 1 } as const;
  assert.ok(matchesStyle(rules, 'green'));
  assert.ok(matchesStyle(rules, 'coastal'));
  assert.ok(matchesStyle(rules, 'contemporary'));
  assert.ok(!matchesStyle(rules, 'industrial'));
  assert.equal(rules.primary, 'green');
  assert.ok(!unlocked(rules, 0));
  assert.ok(unlocked(rules, 1));
  assert.ok(unlocked(rules, 4));
});

test('plot fit respects street frontage on all four sides without shrinking the building', () => {
  const design = { width: 3, depth: 2 };
  const rect = { x: 0, y: 0, w: 3, h: 2 };
  for (const front of ['N', 'S', 'E', 'W'] as const) {
    assert.equal(fitsPlot(design, { front, rect }), front === 'N' || front === 'S');
    assert.equal(fitsPlot(design, { front, rect: { ...rect, w: 2, h: 3 } }), front === 'E' || front === 'W');
    assert.ok(!fitsPlot({ width: 7, depth: 5 }, { front, rect: { ...rect, w: 5, h: 5 } }));
  }
});

test('all assignments match a model, with downtown towers and the approved thresholds', () => {
  assert.deepEqual(Object.values(assignments).flatMap(k => Object.keys(k.models)).sort(), catalogue.map(d => d.id).sort());
  assert.deepEqual([0, 1, 2, 3, 4].map(n => catalogue.filter(d => !['goods', 'utilities', 'grounds'].includes(d.collection) && d.minLevel === n).length), [53, 35, 27, 18, 5]);
  for (const d of catalogue) {
    assert.ok(d.preferred.length && !d.neighbours.some(z => d.preferred.includes(z)));
    assert.ok(!d.secondary.includes(d.primary));
    if (d.kind === 'Skyscraper' || d.kind === 'Landmark tower') {
      assert.deepEqual(d.preferred, ['downtown']);
      assert.deepEqual(d.neighbours, []);
      assert.equal(d.minLevel, d.kind === 'Skyscraper' ? 3 : 4);
    }
  }
});
