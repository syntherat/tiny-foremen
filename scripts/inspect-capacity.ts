// Only the three generated version 2 cases. No save path or project argument.
import { capacity } from './migration/capacity.ts';
import { small, developed, crowded } from './migration/fixtures.ts';
import { trial } from './migration/trial.ts';

for (const town of [small(), developed(), crowded()]) {
  const { zones, starts, ...summary } = capacity(trial(town));
  console.log(town.name, summary);
  console.table(zones);
  console.table(starts);
}
