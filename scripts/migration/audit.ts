import { yardsOf, type TownMap } from '../../shared/town.ts';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { walks } from '../../shared/city/selection.ts';
import { builtBridges } from '../../server/city/rebuild/carry.ts';

function tally(kinds: string[]) {
  const counts = new Map<string, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  return Array.from(counts, ([k, n]) => n + ' ' + k.replace(/([A-Z])/g, ' $1').toLowerCase()).join(', ') || 'None';
}

export function inventory(t: TownMap, p: CityPlan) {
  const centre = p.centres[0]!.cell;
  const distance = walks(p, centre.y * p.cols + centre.x);
  const disconnected = p.road.reduce((n, r, i) => n + Number(r && distance[i]! < 0), 0);
  const crossings = p.rail.reduce((n, r, i) => n + Number(r && !!p.road[i]), 0);
  const rows = [
    ['Roads', t.roads.length + ' built routes', p.road.filter(Boolean).length + ' planned cells',
      disconnected + ' cells outside the central road network. Check routes and parking access.'],
    ['Outside access', t.depot ? 'Depot and approach' : 'No depot', p.outside.length + ' approach cells', 'Check depot placement'],
    ['Island links', builtBridges(t).length + ' bridges, ' + (t.ferries?.length ?? 0) + ' ferries',
      p.bridges.length + ' bridge sites, ' + p.ferried.length + ' islands needing ferries', 'Check service and bridge tiers'],
    ['Harbour', t.harbourAt ? 'Built' : 'Absent', p.sites.some(s => s.kind === 'harbour') ? 'Reserved' : 'Missing',
      t.harbourAt ? 'Reconcile earned facilities' : 'Keep unbuilt'],
    ['Street upgrades', tally(Object.values(t.streetUpgrades ?? {}).map(u => u.kind)), 'No assignments', 'Check retained upgrades'],
    ['Yards', tally(yardsOf(t).filter(y => y.rect.w).map(y => y.kind)), 'No assignments', 'Locate working yards'],
    ['Supporting sites', tally(t.structures.map(s => s.kind)), 'No assignments', 'Review replacements'],
    ['Rail', 'None', p.lines.length + ' lines, ' + crossings + ' road crossings', 'Review crossings before use'],
    ['Reservations', 'Separate old layout', tally(p.sites.map(s => s.kind)), 'Missing sites: ' + tally(p.missing)],
  ];
  return rows;
}
