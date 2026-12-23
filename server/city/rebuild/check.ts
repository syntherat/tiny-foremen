// Every rule a placed town must keep. Throws at the first one broken.
import { withStreets } from '../spread.ts';
import assert from 'node:assert/strict';
import type { City } from './rebuild.ts';
import { BUILDING_STEPS, levelFor } from '../../../shared/work.ts';
import { BUILT_SHARE, CELL, OPEN, type CityPlan } from '../../../shared/city/cityPlan.ts';
import { cells, frontage, inside } from '../../../shared/city/siteFit.ts';
import { ofStadium } from '../../../shared/city/stadiumGround.ts';
import { drawnTrack } from '../../../shared/city/drawnTrack.ts';
import { terrainOf } from '../../../shared/terrain.ts';
import { walks } from '../../../shared/city/selection.ts';
import { neighbours } from './ferries.ts';
import { workplaces } from './parking.ts';
import type { compare, Draft } from './addresses.ts';

export function checkComparison(review: Draft, result: ReturnType<typeof compare>) {
  const { city, folders, links, parkingReview } = result;
  const { plan: p, world, overlay } = review;
  const t = terrainOf(world);
  const occupied = new Set<number>();
  const original = new Set(p.plots.flatMap(l => cells(l.rect,p.cols)));
  for (const [id,s] of city.sites) {
    assert.ok(cells(frontage(s.rect,s.lot.front),p.cols).includes(s.door) && city.distance[s.door]! >= 0,id);
    for (const i of cells(s.rect,p.cols)) {
      assert.ok(!occupied.has(i) && !city.protectedCells.has(i) && !p.road[i] && !p.rail[i] && p.open[i] === OPEN.none,id);
      if (city.infill.has(s.lot)) assert.ok(!original.has(i));
      occupied.add(i);
    }
  }
  for (const [z,n] of city.used) assert.ok(n <= city.land.get(z)! * BUILT_SHARE[z][1]);
  const centre = p.centres[0]!.cell;
  const local = walks(p,centre.y*p.cols+centre.x);
  for (const link of links) {
    const path = [...link.approach,...link.water,...link.exit];
    const tile = (i: number) => (Math.floor(i/p.cols)*CELL+1)*t.width + i%p.cols*CELL+1;
    assert.equal(path[0],tile(link.from));
    assert.equal(path.at(-1),tile(link.to));
    assert.ok(local[link.from]! >= 0 && p.road[link.to] && p.isle[link.to] === link.island);
    assert.ok(link.water.length);
    for (const [k,i] of path.entries()) {
      if (k) assert.ok(neighbours(path[k-1]!,t.width,t.width*t.height).includes(i));
      const x = i%t.width, y = Math.floor(i/t.width);
      const j = Math.floor(y/CELL)*p.cols + Math.floor(x/CELL);
      const sailing = k >= link.approach.length && k < link.approach.length+link.water.length;
      assert.equal(t.isWater(x,y),sailing);
      assert.ok(!p.rail[j] && p.open[j] !== OPEN.reserved && (sailing ? !p.road[j] : !t.isHill(x,y) && !original.has(j)));
    }
  }
  assert.equal(folders.length,overlay.folders.length);
  assert.equal(new Set(folders.map(f => f.destination.id)).size,folders.length);
  for (const [i,f] of folders.entries()) {
    const old = overlay.folders[i]!;
    assert.deepEqual([f.path,f.edits,f.level],[old.folder.path,old.edits,old.level]);
    const s = city.sites.get(f.host)!;
    assert.equal(f.destination.door,s.door);
    assert.equal(f.history.at(-1)?.level,f.level);
    if (f.status === 'Suite') {
      assert.ok(f.suite && workplaces.includes(s.design.kind));
      assert.ok(folders.filter(g => g.host === f.host && g.status !== 'Parent').length <= s.rect.w*s.rect.h);
    }
  }
  if (!parkingReview) return;
  for (const id of parkingReview.lots.keys()) assert.ok(parkingReview.links.some(l => l.lot === id));
  for (const {route,lot,building} of parkingReview.links) {
    assert.equal(route[0],city.sites.get(lot)!.door);
    assert.equal(route.at(-1),city.sites.get(building)!.door);
    assert.ok(route.length <= 5);
    for (const [i,j] of route.entries()) {
      assert.ok(p.road[j]);
      if (i) assert.ok(neighbours(route[i-1]!,p.cols,p.road.length).includes(j));
    }
  }
}

// Land the plan keeps for one kind of building, which may stand there.
const keptFor: Record<string, string> = { hospital: 'Hospital', university: 'University', stadium: 'Stadium', powerPlant: 'Power station', waterTreatment: 'Water works', recycling: 'Recycling centre' };

// The finished city, after everything is carried over. Also run on a city read back from the database.
export function checkCity(saved: CityPlan, city: City, { folders, edits }: { folders: Set<string>; edits: Record<string, number> }) {
  const plan = withStreets(saved, city);
  const taken = new Map<number, string>(), sites = new Map(city.sites.map(s => [s.id, s]));
  assert.equal(sites.size, city.sites.length, 'every site has its own id');
  for (const s of city.sites) {
    // A stadium opens onto the street its main walk leads to, in front of its car parks.
    const front = s.kind === 'Stadium' ? Math.max(0, ...city.sites.filter(o => ofStadium(o.id) === s.id && o.front === s.front).map(o => s.front === 'N' || s.front === 'S' ? o.rect.h : o.rect.w)) : 0;
    assert.ok(cells(frontage(s.rect, s.front, front), plan.cols).includes(s.door) && plan.road[s.door], s.id + ' opens onto a street');
    for (const i of cells(s.rect, plan.cols)) {
      assert.ok(!taken.has(i), `${s.id} and ${taken.get(i)} overlap`);
      const own = plan.open[i] === OPEN.reserved && plan.sites.some(r => (keptFor[r.kind] === s.kind || (r.kind === 'stadium' && ofStadium(s.id))) && inside(r.rect, i % plan.cols, Math.floor(i / plan.cols)));
      assert.ok(!plan.road[i] && (plan.open[i] === OPEN.none || own) && !plan.rail[i], s.id + ' stands on free land');
      taken.set(i, s.id);
    }
  }
  if (plan.laid) checkRailway(plan, city);
  assert.deepEqual(new Set(city.addresses.map(a => a.folder)), folders, 'every folder has an address');
  assert.equal(city.addresses.length, folders.size, 'and only one');
  for (const a of city.addresses) {
    assert.ok(sites.has(a.site), a.folder);
    assert.ok(a.edits >= (edits[a.folder] ?? 0), 'the edits of ' + a.folder);
    assert.ok(a.level >= levelFor(a.edits, BUILDING_STEPS), 'the level of ' + a.folder);
  }
  const sum = (list: { edits: number }[]) => list.reduce((n, x) => n + x.edits, 0);
  assert.equal(sum(city.addresses) + sum(city.elsewhere), Object.values(city.work.folders).reduce((a, b) => a + b, 0), 'no edit is lost or counted twice');
}

// Where the railway was laid round the city (railway/relay.ts): nothing stands on it, and a flyover
// is joined to the streets only at its two ends.
export function checkRailway(plan: CityPlan, city: City) {
  const track = drawnTrack(plan), n = plan.road.length, doors = new Map(city.sites.map(s => [s.door, s.id])), used = new Set(city.streets.built);
  for (const s of city.sites) if (!s.reserved) for (const i of cells(s.rect, plan.cols)) assert.ok(!track.has(i), s.id + ' is clear of the track');
  const ground = new Set<number>();
  for (const s of plan.sites.filter(s => s.kind === 'station')) for (const i of cells(s.rect, plan.cols)) {
    assert.ok(!ground.has(i) && !plan.road[i] && plan.open[i] === OPEN.reserved, s.name + ' has its own land');
    ground.add(i);
  }
  for (const s of city.sites) for (const i of cells(s.rect, plan.cols)) assert.ok(!ground.has(i), s.id + ' is not on a station');
  for (const { way } of plan.flyovers ?? []) {
    const own = new Set(way);
    assert.equal(own.size, way.length);
    for (const [k, i] of way.entries()) {
      const next = neighbours(i, plan.cols, n).filter(j => plan.road[j]);
      assert.equal(next.length, 2, 'nothing joins a flyover half way');
      assert.equal(next.filter(j => own.has(j)).length, k && k < way.length - 1 ? 2 : 1);
      assert.ok(!doors.has(i), doors.get(i) + ' opens onto a flyover');
      assert.ok(used.has(i) || plan.outside.some(p => p.y * plan.cols + p.x === i), 'a flyover is in use');
    }
  }
}
