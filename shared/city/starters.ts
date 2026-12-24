// How a building looks while its city is young (docs/growing-up.md): a cottage, a small shop, a
// timber workshop or a country schoolhouse on the plot its real design will fill. Only the look:
// the design, the plot and the address are saved as ever.
import { catalogue } from './catalogue.ts';

export const FAMILIES = ['home', 'shop', 'works', 'public'] as const;
export type Family = typeof FAMILIES[number];

// Kinds not listed fit a village as they are (barns, silos, churches, farmhouses), or are no building (parking).
const FAMILY: Record<string, Family> = {
  'House': 'home', 'Villa': 'home', 'Apartments': 'home', 'Motel': 'home', 'Hotel': 'home',
  'Shop': 'shop', 'Mixed use': 'shop', 'Restaurant': 'shop', 'Shopping mall': 'shop', 'Office': 'shop',
  'Factory': 'works', 'Warehouse': 'works', 'Workshop or garage': 'works', 'Industrial campus': 'works', 'Data centre': 'works', 'Studio': 'works', 'Laboratory': 'works',
  'School': 'public', 'University': 'public', 'Library or archive': 'public', 'Hospital': 'public', 'Police station': 'public', 'Fire station': 'public',
  'Administrative building': 'public', 'Town hall or headquarters': 'public', 'Museum': 'public', 'Theatre': 'public', 'Arena': 'public', 'Convention centre': 'public',
};
const NAMES: Record<Family, string> = { home: 'Cottages', shop: 'Village shop', works: 'Timber workshop', public: 'Country house' };

const looks = (w: number, d: number) => w * d <= 2 ? 3 : w * d <= 9 ? 2 : 1; // how many different ones there are of a size
const idOf = (family: Family, w: number, d: number, n: number) => `starter-${family}-${w}x${d}-${n}`;

// Every one there is a picture of: what a city can be given before it is modern (level 2 at most).
export const STARTERS: { id: string; family: Family; w: number; d: number; n: number }[] = [...new Map(catalogue.filter(d => FAMILY[d.kind] && d.minLevel <= 2)
  .flatMap(({ kind, width: w, depth: d }) => Array.from({ length: looks(w, d) }, (_, n) => { const family = FAMILY[kind]!, id = idOf(family, w, d, n); return [id, { id, family, w, d, n }] as const; }))).values()];
const known = new Set(STARTERS.map(s => s.id));

// The starter for a building this wide along its street and this deep. luck: 0 to 1. None: it keeps its own look.
export function starterOf(kind: string, w: number, d: number, luck: number): { id: string; name: string } | undefined {
  const family = FAMILY[kind];
  if (!family) return undefined;
  const id = idOf(family, w, d, Math.min(looks(w, d) - 1, Math.floor(luck * looks(w, d))));
  return known.has(id) ? { id, name: kind === 'Town hall or headquarters' ? 'Village hall' : kind === 'School' ? 'Village school' : NAMES[family] } : undefined;
}

// When a building nobody has worked on yet is made modern: one after another as the whole city is
// worked on, those nearest the town hall first. In edits of the city, so it never goes back.
const FROM = 50, TO = 500;
export const modernAt = (away: number, across: number) => FROM + (TO - FROM) * Math.sqrt(Math.min(1, away / (across / 2))); // the root: most buildings are near the hall
const RURAL = new Set(['village', 'farmland']);

type Building = { kind: string; w: number; d: number; level: number; zone: string; districtLevel: number; away: number; luck: number };
// The old look a building still has, if any. Its own work makes it modern at once; in a village or
// on farmland nothing else does until its district has risen.
export function stillOld(b: Building, city: { edits: number; across: number }): { id: string; name: string } | undefined {
  if (b.level > 0) return undefined;
  if (RURAL.has(b.zone) ? b.districtLevel > 0 : city.edits >= modernAt(b.away, city.across)) return undefined;
  return starterOf(b.kind, b.w, b.d, b.luck);
}

// What looks right on a dirt street: the starters, what belongs on a farm or in a village, and what
// is no building (yards, ponds, sports fields).
const COUNTRY = new Set(['Barn', 'Silo', 'Farmhouse', 'Greenhouse', 'Church', 'Food plant']);
const GROUNDS = new Set(['structure', 'yard', 'depot', 'event']);
export const fitsDirt = (s: { design: string; kind: string; use?: string }) => s.design.startsWith('starter-') || GROUNDS.has(s.use ?? '') || COUNTRY.has(s.kind);
