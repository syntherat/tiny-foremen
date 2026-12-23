// How many people each kind of building holds, employs and serves (docs/population.md).
// Each range runs from its smallest design at level 0 to its largest at level 4. The ranges marked
// approved come from docs/city-details.md, "Residents and jobs"; the rest are proposals.
import { catalogue } from './catalogue.ts';

export const NEEDS = ['homes', 'shops', 'industry', 'schools', 'health', 'entertainment', 'transport'] as const;
export type Need = typeof NEEDS[number];
type Range = readonly [number, number];
// serves: people it can look after, for shops, schools, health and entertainment.
export type Capacity = { residents?: Range; jobs?: Range; serves?: readonly [Need, ...Range]; approved?: true };

export const CAPACITY: Record<string, Capacity> = {
  'House': { residents: [2, 5], approved: true },
  'Villa': { residents: [3, 8], approved: true },
  'Apartments': { residents: [30, 150], jobs: [2, 10], approved: true },
  'Farmhouse': { residents: [3, 8], jobs: [2, 6] },
  'Mixed use': { residents: [4, 30], jobs: [4, 20], serves: ['shops', 50, 250] },
  'Office': { jobs: [20, 100], approved: true },
  'Skyscraper': { jobs: [200, 800], approved: true },
  'Landmark tower': { jobs: [300, 1000] },
  'Town hall or headquarters': { jobs: [30, 200] },
  'Administrative building': { jobs: [15, 80] },
  'Workshop or garage': { jobs: [4, 30] },
  'Factory': { jobs: [50, 300], approved: true },
  'Warehouse': { jobs: [15, 100] },
  'Industrial campus': { jobs: [150, 600] },
  'Data centre': { jobs: [10, 60] },
  'Laboratory': { jobs: [20, 120] },
  'Shop': { jobs: [3, 15], serves: ['shops', 150, 600] },
  'Restaurant': { jobs: [6, 30], serves: ['shops', 100, 400] },
  'Shopping mall': { jobs: [80, 400], serves: ['shops', 1500, 8000] },
  'Hotel': { jobs: [15, 120], serves: ['entertainment', 60, 400] },
  'Motel': { jobs: [4, 15], serves: ['entertainment', 20, 60] },
  'School': { jobs: [15, 80], serves: ['schools', 150, 1000] },
  'University': { residents: [100, 600], jobs: [100, 400], serves: ['schools', 800, 5000], approved: true },
  'Library or archive': { jobs: [6, 40], serves: ['entertainment', 100, 500] },
  'Hospital': { jobs: [100, 500], serves: ['health', 2500, 15000], approved: true },
  'Studio': { jobs: [30, 150] },
  'Theatre': { jobs: [10, 60], serves: ['entertainment', 200, 1200] },
  'Museum': { jobs: [10, 80], serves: ['entertainment', 200, 1000] },
  'Arena': { jobs: [40, 150], serves: ['entertainment', 2000, 8000] },
  'Stadium': { jobs: [60, 250], serves: ['entertainment', 5000, 30000] },
  'Convention centre': { jobs: [30, 200], serves: ['entertainment', 800, 5000] },
  'Architectural landmark': { jobs: [2, 20], serves: ['entertainment', 200, 1000] },
  'Church': { jobs: [1, 5], serves: ['entertainment', 60, 250] },
  'Police station': { jobs: [15, 120] },
  'Fire station': { jobs: [12, 80] },
  'Barn': { jobs: [2, 8] },
  'Silo': { jobs: [1, 3] },
  'Greenhouse': { jobs: [2, 12] },
  'Food plant': { jobs: [15, 120] },
  'Power station': { jobs: [20, 120] },
  'Water works': { jobs: [10, 60] },
  'Recycling centre': { jobs: [10, 60] },
  'Substation': { jobs: [1, 3] },
  'Parking garage': { jobs: [1, 6] },
  'Surface parking': {}, 'Stadium parking': {},
};
export const INDUSTRIAL = ['Factory', 'Warehouse', 'Industrial campus', 'Workshop or garage'];

const areas = new Map<string, Range>();
for (const { kind, width, depth } of catalogue) {
  const [lo, hi] = areas.get(kind) ?? [Infinity, 0], area = width * depth;
  areas.set(kind, [Math.min(lo, area), Math.max(hi, area)]);
}

// Half of the way up the range is size, half is level.
export function capacityOf(kind: string, area: number, level: number) {
  const c = CAPACITY[kind], [lo, hi] = areas.get(kind) ?? [area, area];
  const size = hi > lo ? Math.min(1, Math.max(0, (area - lo) / (hi - lo))) : 0, t = (size + level / 4) / 2;
  const at = (r?: Range) => r ? Math.round(r[0] + (r[1] - r[0]) * t) : 0;
  return { residents: at(c?.residents), jobs: at(c?.jobs), need: c?.serves?.[0], serves: c?.serves ? at([c.serves[1], c.serves[2]]) : 0 };
}
