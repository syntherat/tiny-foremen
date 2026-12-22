import test from 'node:test';
import assert from 'node:assert/strict';
import { crowded, developed, small, harbour } from './fixtures.ts';
import { study } from './study.ts';
import { walks } from '../../shared/city/selection.ts';
import { catalogue } from '../../shared/city/catalogue.ts';
import { travel } from '../../server/city/rebuild/ferries.ts';

test('compact variants preserve their approved kinds, sizes, styles and levels', () => {
  const models = catalogue.filter(d => d.collection === 'compact');
  assert.equal(models.length,9);
  for (const [i,d] of models.entries()) {
    assert.equal(d.minLevel,i%3===2 ? 1 : 0);
    assert.deepEqual([d.width,d.depth],[[1,1],[1,2],[2,2]][i%3]);
    assert.equal(d.secondary.length,0);
    assert.equal(d.kind,['Office','Workshop or garage','Mixed use'][Math.floor(i/3)]);
  }
});

test('Quarry keeps independent progress and needs verified island connections', () => {
  const { review, stages, retail } = study(crowded());
  assert.deepEqual(retail.map(r=>[r.design.width,r.design.depth,r.fits]),[[8,9,false],[10,11,false],[12,13,false]]);
  const updated = stages[4][1], park = updated.parkingReview!;
  assert.deepEqual([park.lots.size,park.integrated.size,park.links.length,park.missing.length],[7,4,36,62]);
  for (const id of park.integrated) {
    const old = stages[3][1].city.sites.get(id)!, current = updated.city.sites.get(id)!;
    assert.equal(old.design.kind,current.design.kind);
    assert.equal(old.design.primary,current.design.primary);
    assert.equal(current.extra.length,0);
  }
  assert.ok([...updated.city.sites.values()].every(s=>s.design.kind !== 'Shopping mall'));
  const [[,compact],[,land],[,last],[,early]] = stages;
  assert.equal(review.overlay.folders.filter(f => !f.needsSite).length,6);
  assert.ok(compact.overflow > 0 && compact.suites > 0);
  assert.deepEqual([land.own, land.suites], [80, 18]);
  assert.equal(early.own,98);
  assert.equal(last.own,early.own);
  assert.equal(early.links.length,3);
  for (const link of early.links) {
    assert.ok(walks(review.plan,link.to).filter(n => n>=0).length > 300);
    assert.equal(travel(review.plan,link.from,[])[link.to],-1);
    assert.ok(travel(review.plan,link.from,early.links)[link.to]! > 0);
  }
  assert.ok(early.parkingReview!.links.length > last.parkingReview!.links.length);
  for (const [,s] of stages) {
    assert.equal(s.progress.districts.reduce((a,b) => a+b.edits,0),review.overlay.work.total);
    assert.equal(s.own+s.suites+s.overflow,98);
    for (const f of s.folders.filter(f => f.status === 'Suite')) {
      assert.equal(s.city.shared.get(f.id),f.host);
      assert.notEqual(f.destination.id,f.host);
    }
  }
});

test('parking requires a served building, short street route and available space', () => {
  const pine = study(small()).stages[3][1];
  assert.equal(pine.parkingReview!.lots.size,0);
  assert.equal(pine.parkingReview!.missing.length,2);
  const delta = study(developed()).stages[3][1];
  assert.ok(delta.parkingReview!.links.length > delta.parkingReview!.lots.size);
  const port = study(harbour()).stages[3][1];
  assert.ok(port.parkingReview!.links.some(l => l.route.length > 1));
});

test('buildings with no edits only share parking built for others', () => {
  for (const town of [small(),developed(),crowded(),harbour()]) {
    for (const [,s] of study(town).stages) {
      const park = s.parkingReview;
      if (!park) continue;
      const idle = new Set(s.folders.filter(f => f.status === 'Own' &&
        s.folders.every(g => g.host !== f.host || g.status === 'Parent' || !g.edits)).map(f => f.host));
      for (const id of idle) {
        assert.ok(!park.integrated.has(id));
        assert.ok(!park.lots.has('parking-' + id));
        const link = park.links.find(l => l.building === id);
        if (link) assert.ok(park.links.some(l => l.lot === link.lot && !idle.has(l.building)));
        else if (park.missing.includes(id)) assert.ok(park.waiting.has(id));
      }
    }
  }
});

test('small lots serve level 0 downtown buildings once they have edits', async () => {
  const { parking } = await import('../../server/city/rebuild/parking.ts');
  const { SMALL_LOTS } = await import('../../shared/city/placement.ts');
  const { terrainOf } = await import('../../shared/terrain.ts');
  const { review, stages } = study(small());
  const city = stages[4][1].city;
  const ids = [...city.sites.keys()];
  assert.ok(ids.every(id => city.sites.get(id)!.lot.zone === 'downtown'));
  const park = parking(city,terrainOf(review.world),ids.map(id => ({ id, edits: 5, level: 0 })));
  assert.equal(park.missing.length,0);
  for (const link of park.links) {
    const lot = park.lots.get(link.lot)!;
    assert.ok(SMALL_LOTS.includes(lot.design.id));
    assert.ok(link.route.length-1 <= 4);
  }
  // Higher levels keep the approved zones: no surface lot downtown.
  const later = study(small()).stages[4][1].city;
  const upper = parking(later,terrainOf(review.world),ids.map(id => ({ id, edits: 5, level: 1 })));
  for (const link of upper.links) assert.notEqual(upper.lots.get(link.lot)!.design.kind,'Surface parking');
});

test('Vale reserves the hall before ordinary sites and preserves protected land', async () => {
  const { vale } = await import('./fixtures.ts');
  const { trial } = await import('./trial.ts');
  const { OPEN, ZONES } = await import('../../shared/city/cityPlan.ts');
  const before = trial(vale());
  assert.equal(before.overlay.folders[0]!.target, null);
  const { review, stages } = study(vale());
  const p = review.plan;
  assert.deepEqual(p.road, before.plan.road);
  assert.deepEqual(p.rail, before.plan.rail);
  before.plan.open.forEach((v,i) => { if (v) assert.equal(p.open[i],v); });
  const civic = p.zone.map(z => Number(ZONES[z!] === 'civic'));
  assert.equal(civic.filter(Boolean).length,15);
  assert.equal(p.open.filter((v,i) => civic[i] && v === OPEN.park).length,6);
  for (const [,s] of stages) {
    assert.equal(s.city.sites.get('folder-0')!.design.id,'hall0');
    assert.equal(s.own,6);
  }
});
