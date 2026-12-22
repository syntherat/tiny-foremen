import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { laidTrack } from './laidTrack.ts';

for (const [name, town] of [['an island city', bridged()], ['a crowded city', crowded()]] as const) {
  test(`the railway of ${name} has no loose ends, gaps or kinks`, () => {
    const runs = laidTrack(rebuild(town).plan.lines);
    assert.ok(runs.some(r => r.junction));
    const all = runs.flatMap((r, run) => r.points.map(p => ({ ...p, run })));
    runs.forEach((r, run) => {
      for (const end of [r.points[0]!, r.points.at(-1)!]) {
        const gap = Math.min(...all.filter(p => p.run !== run).map(p => Math.hypot(p.x - end.x, p.y - end.y)), ...(r.points.length > 100 ? [Math.hypot(r.points[0]!.x - r.points.at(-1)!.x, r.points[0]!.y - r.points.at(-1)!.y)] : []));
        assert.ok(gap < 0.25, `an end at ${end.x.toFixed(1)},${end.y.toFixed(1)} is ${gap.toFixed(2)} tiles from any track`);
      }
      for (let i = 1; i < r.points.length; i++) {
        const step = Math.hypot(r.points[i]!.x - r.points[i - 1]!.x, r.points[i]!.y - r.points[i - 1]!.y);
        assert.ok(step < 0.6, `a jump of ${step.toFixed(2)} tiles at ${r.points[i]!.x.toFixed(1)},${r.points[i]!.y.toFixed(1)}`);
      }
    });
  });
}
