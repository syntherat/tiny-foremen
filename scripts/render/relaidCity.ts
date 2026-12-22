// One test city with its railway laid round it (server/city/railway/relay.ts), made in a worker.
// With `ages`: the same city from its first day, as made-up edits build it up to each of them.
import { parentPort, workerData } from 'node:worker_threads';
import { relay } from '../../server/city/railway/relay.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { support } from '../../server/city/support.ts';
import { follow } from '../../server/city/grow.ts';
import { noise } from '../../shared/noise.ts';
import { noWork, withLevels, type Work } from '../../shared/work.ts';
import { bridged, crowded, small } from '../migration/fixtures.ts';

const { name, ages } = workerData as { name: 'bridged' | 'crowded' | 'small'; ages?: number[] }, made = { bridged, crowded, small }[name]();
const none = { ...noWork(), trips: made.work?.trips ?? 0 }; // a harbour that was earned stays
const town = ages ? withLevels({ ...made, levels: undefined }, none) : made, built = rebuild(town);
const { plan, city, faults: f, plots, moved, unserved, stranded } = relay(built.plan, support(built.plan, built.city).city, town);
console.log(town.name, `${f.places.length} level crossings (${f.slanted.length} slanted, ${f.close.length} by a station), ${plan.flyovers!.length} flyovers, ${f.under.length} buildings with track under them,`,
  `${f.missed.length} of ${plan.sites.filter(s => s.kind === 'station').length - 1} stations without straight track (${f.missed.join(', ')}), ${moved} moved, ${unserved} line stops short of a platform, ${stranded} stranded; plots for later: ${plots.kept} kept, ${plots.trimmed} trimmed, ${plots.lost} gone`);
if (!ages) parentPort!.postMessage([{ plan, city, town }]);
else {
  // Some folders are worked on far more than others, as in a real project.
  const files = town.buildings.flatMap(b => b.desks.map(d => d.file)), folders = town.buildings.map(b => b.folder).filter((f, i, all) => all.indexOf(f) === i);
  const weights = folders.map((_, i) => noise(i, 5, 77) ** 4 + 0.01), sum = weights.reduce((a, b) => a + b);
  let now = city, work: Work = none;
  parentPort!.postMessage(ages.map(age => {
    for (let n = work.total; n < age; n = work.total) {
      const total = Math.min(age, n + 25);
      work = { ...work, total, folders: Object.fromEntries(folders.map((f, i) => [f, Math.max(work.folders[f] ?? 0, Math.floor(total * weights[i]! / sum))])) };
      now = support(plan, follow(plan, now, withLevels(town, work), files).city).city;
    }
    return { plan, city: now, town: withLevels(town, work), age };
  }));
}
