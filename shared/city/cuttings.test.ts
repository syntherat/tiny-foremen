import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import { cuttings } from './cuttings.ts';
import { laidTrack } from './laidTrack.ts';
import { Turn, TurnedTerrain } from './turned.ts';

for (const [name, town] of [['island city', bridged()], ['crowded city', crowded()], ['small town', small()]] as const) test(`${name}: no hill on the track or hiding it, from any side, and the rest stays`, () => {
  const { plan, city } = rebuild(town), v = viewOf(plan, city, town), raw = new Terrain(v.world, v.width, v.height), land = cuttings(raw, v), track = laidTrack(v.lines);
  let before = 0;
  for (const { points, double } of track) for (const p of points) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
    const h = double ? 1.03 : 0.5, x = Math.floor(p.x + dx * h * 0.7), y = Math.floor(p.y + dy * h * 0.7);
    before += Number(raw.isHill(x, y));
    assert.ok(!land.isHill(x, y), `a hill on the track at ${x},${y}`);
  }
  assert.ok(before > 0, 'there was something to cut');
  for (const turn of [0, 1, 2, 3]) {
    const by = new Turn(turn, v.width, v.height), seen = new TurnedTerrain(land, by);
    for (const { points } of track) for (let i = 0; i < points.length; i += 6) {
      const p = by.point(points[i]!);
      for (let k = 1; k < 9; k += 0.5) assert.ok(seen.heightAt(p.x + k, p.y + k) < k * 16, 'a hill in front hides the track'); // straight down the screen, 16 pixels a tile
    }
  }
  let same = 0, hills = 0;
  for (let y = 0; y < v.height; y++) for (let x = 0; x < v.width; x++) {
    if (raw.isHill(x, y)) { hills++; same += Number(land.heightAt(x + 0.5, y + 0.5) === raw.heightAt(x + 0.5, y + 0.5)); assert.ok(!land.isWater(x, y), 'no water where a hill was'); }
    else assert.equal(land.isWater(x, y), raw.isWater(x, y));
  }
  assert.ok(same > hills / 2, `${same} of ${hills} hill tiles as they were`);
});
