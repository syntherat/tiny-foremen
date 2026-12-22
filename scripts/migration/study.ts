import assert from 'node:assert/strict';
import type { Placement } from '../../shared/city/placement.ts';
import { fitsPlot } from '../../shared/city/designRules.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { frontageLots } from '../../server/city/rebuild/frontage.ts';
import { planWithHall } from '../../shared/city/cityPlan.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { hallParcel } from '../../server/city/rebuild/hall.ts';
import { trial } from './trial.ts';
import { compare } from '../../server/city/rebuild/addresses.ts';
import { builtBridges, carry } from '../../server/city/rebuild/carry.ts';
import { checkComparison } from '../../server/city/rebuild/check.ts';
import type { TownMap } from '../../shared/town.ts';

export function study(town: TownMap) {
  const review = trial(town);
  if (review.overlay.folders.find(f => !f.folder.path)?.target === null) {
    const terrain = terrainOf(review.world);
    const parcel = hallParcel(review.plan, terrain);
    if (!parcel) throw Error('No legal civic site in ' + town.name);
    review.plan = planWithHall(review.world.world, terrain, { ...parcel, previous: review.plan }, builtBridges(town));
  }
  const stages = [
    ['Compact designs', compare(review,'compact')],
    ['With frontage', compare(review,'frontage')],
    ['Ferries · parking last', compare(review,'connected',false)],
    ['Ferries · parking early', compare(review,'connected',true)],
    ['Approved parking', compare(review,'connected',true,true)],
  ] as const;
  for (const [,result] of stages) checkComparison(review,result);
  const before = stages[3][1], after = stages[4][1];
  assert.deepEqual(after.folders,before.folders);
  for (const [id,old] of before.city.sites) {
    const current = after.city.sites.get(id)!;
    assert.equal(current.door,old.door);
    assert.deepEqual(current.lot,old.lot);
    if (!after.parkingReview!.integrated.has(id)) assert.deepEqual(current.rect,old.rect);
  }
  const retail = mallFits(after.city,terrainOf(review.world));
  const carried = carry(review,after);
  return { review, stages, retail, carried };
}

// Each store and its forecourt compete for one intact plot in a disposable copy.
function mallFits(city: Placement, terrain: ReturnType<typeof terrainOf>) {
  return city.designs.filter(d => d.collection === 'parking-sites' && d.kind === 'Shopping mall').map(design => {
    const probe = city.copy([design]);
    probe.sites.clear();
    for (const site of city.sites.values())
      for (const i of cells(site.lot.rect,city.plan.cols)) probe.protectedCells.add(i);
    probe.lots = [...city.lots.filter(l => fitsPlot(design,l)),...frontageLots(probe,terrain,'retail')];
    probe.infill = new Set(probe.lots);
    const fit = probe.place({id:'mall-fit',kind:design.kind,level:design.minLevel});
    return { design, fits: !!fit };
  });
}
