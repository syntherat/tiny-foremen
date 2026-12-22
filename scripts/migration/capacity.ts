// Read-only diagnostics over generated trials. Every probe gets a disposable placement.
import assert from 'node:assert/strict';
import { ZONES, type CityPlot } from '../../shared/city/cityPlan.ts';
import { unlocked, zoneFit } from '../../shared/city/designRules.ts';
import { original117 } from '../../shared/city/catalogue.ts';
import { Placement } from '../../shared/city/placement.ts';
import { STEPS } from '../../shared/city/planGrid.ts';
import { cells, frontage } from '../../shared/city/siteFit.ts';
import { folderKinds } from '../../shared/city/selection.ts';
import type { trial } from './trial.ts';

type Review = ReturnType<typeof trial>;

function borders(city: Placement, lot: CityPlot) {
  return STEPS.flatMap(([dir]) => cells(frontage(lot.rect, dir), city.plan.cols)
    .flatMap(i => ZONES[city.zones[i]!] ?? []));
}

export function capacity({ plan, overlay }: Review) {
  const fresh = () => new Placement(plan, overlay.styles, original117);
  const base = fresh();
  const reaches = (lot: CityPlot) => cells(frontage(lot.rect, lot.front), plan.cols)
    .some(i => base.distance[i]! >= 0);
  const reachable = plan.plots.filter(reaches);
  const source = { path: 'src/unit-1', files: 3 };
  const designs = original117.filter(d => unlocked(d, 0) && folderKinds(source).includes(d.kind));
  const eligible = reachable.filter(l => designs.some(d => zoneFit(d, l.zone, borders(base, l))));
  const fits = eligible.flatMap(l => {
    const probe = fresh();
    probe.lots = [l];
    const choice = probe.place({ id: 'probe', folder: source, level: 0 });
    return choice ? [choice] : [];
  });
  const zones = ZONES.map(zone => ({
    zone, total: plan.plots.filter(l => l.zone === zone).length,
    reachable: reachable.filter(l => l.zone === zone).length,
    eligible: eligible.filter(l => l.zone === zone).length,
    fits: fits.filter(c => c.lot.zone === zone).length,
  })).filter(z => z.total);

  function simulate(access: boolean, workshopFirst = false) {
    const city = fresh();
    for (const { id, folder } of overlay.folders) {
      // Bound the benefit of connecting every road component. No simulated trip times.
      if (access && folder.path) plan.road.forEach((r, i) => {
        if (r && city.distance[i]! < 0) city.distance[i] = plan.road.length;
      });
      if (workshopFirst && folderKinds(folder).includes('Workshop or garage')) {
        const choice = city.place({ id, kind: 'Workshop or garage', level: 0 });
        if (choice) {
          city.addresses.set(folder.path, id);
          continue;
        }
      }
      city.place({ id, folder, level: 0 });
    }
    return city;
  }

  const city = simulate(false);
  assert.equal(city.sites.size, overlay.folders.filter(f => !f.needsSite).length);
  const starts = [...city.sites.values()].map(c => ({
    zone: c.lot.zone, model: c.design.name, extra: c.extra.length,
  }));
  const conflicts = fits.filter(c => !startsAt(c.lot)).map(c => ({
    zone: c.lot.zone, x: c.lot.rect.x, y: c.lot.rect.y,
    occupiedCells: cells(c.rect, plan.cols).filter(i => city.occupied.has(i)).length,
  })).filter(c => c.occupiedCells > 0);
  function startsAt(lot: CityPlot) {
    return [...city.sites.values()].some(c => c.lot === lot);
  }
  const access = simulate(true);
  // Test how many additional addresses fit using existing approved footprint proxies.
  // Keep initial choices fixed. These requests stay outside the trial and its history.
  function extra(kind: string, residential = false, connected = false) {
    const copy = simulate(connected);
    if (residential) copy.lots = copy.lots.filter(l => l.zone === 'residential');
    const remaining = overlay.folders.length - copy.sites.size;
    let n = 0;
    while (n < remaining &&
      copy.place({ id: 'proxy-' + n, kind, level: 0 })) n++;
    return n;
  }
  const housing = extra('House', true);
  return {
    plots: plan.plots.length, reachable: reachable.length, eligible: eligible.length, fits: fits.length,
    zones, starts, folders: overlay.folders.length, own: city.sites.size, access: access.sites.size,
    shops: extra('Shop'), admin: extra('Administrative building'), housing,
    residential: reachable.filter(l => l.zone === 'residential').length,
    workshopFirst: simulate(false, true).sites.size, conflicts,
    accessWithShops: access.sites.size + extra('Shop', false, true),
  };
}
