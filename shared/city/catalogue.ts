// The catalogue describes designs. A constructed site's ID, work and history belong to its world.
import { parkingStudy } from './parkingDesigns.ts';
import { compact } from './compact.ts';
import { sheets, allDistricts, works } from './designs.ts';

import { assignments } from './assignments.ts';
import type { DesignRules } from './designRules.ts';

type Model = {
  id: string; name: string; kind: string; collection: string; width: number; depth: number;
};
export type Design = Model & DesignRules;
const models: Model[] = [
  ...sheets.flatMap(([collection, , rows]) => rows.flatMap(([kind, , ...variants]) =>
    variants.map(([name, plot, model, home]) => {
      const [width, depth] = plot.split(' × ').map(Number);
      return { id: home ? model + '-' + home[0] : model, name, kind, collection, width: width!, depth: depth! };
    }))),
  ...allDistricts.flatMap(([collection, , rows]) => rows.flatMap(([key, kind, , ...variants]) =>
    variants.map(([name, width, depth, i]) => ({ id: key + i, name, kind, collection, width, depth })))),
  ...compact.flatMap(([kind, options]) => options.map(([key, name, width, depth]) => ({
    id: 'compact-' + key, name, kind, collection: 'compact', width, depth,
  }))),
  ...parkingStudy.flatMap(([section,,row]) => row.map(([key,name,width,depth]) => ({
    id: 'parking-' + key, name, width, depth, collection: 'parking-sites',
    kind: section === 'lots' ? 'Surface parking' : section === 'decks' ? 'Parking garage' :
      section === 'retail' ? 'Shopping mall' : key === 'side' ? 'Office' : key === 'rear' ? 'Workshop or garage' : 'Mixed use',
  }))),
  ...works.flatMap(([collection, , rows]) => rows.flatMap(([key, kind, , ...variants]) =>
    variants.map(([name, width, depth, i]) => ({ id: key + i, name, kind, collection, width, depth })))),
];

export const catalogue: Design[] = models.map(model => {
  const kind = assignments[model.kind];
  const variant = kind?.models[model.id];
  if (!kind || !variant) throw new Error('Missing design rules for ' + model.id);
  const { family, preferred, neighbours } = kind;
  return { ...model, family, preferred, neighbours, ...variant };
});

// Reproduce the approved Cedar Bay preview and the original migration baseline.
export const original126 = catalogue.filter(d => !['parking-sites', 'goods', 'utilities', 'grounds'].includes(d.collection));
export const original117 = original126.filter(d => d.collection !== 'compact');
