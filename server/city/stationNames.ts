// What a city's stations are called. A station gets its name when its line first reaches it, from
// what is around it then, and keeps it (saved with the city, city.stations): a landmark built close
// by, else the folder whose building is nearest, else a place name that suits its district. No two
// are alike. The plan's own names (Red 4) are only its working names.
import { ZONES, type CityPlan, type Zone } from '../../shared/city/cityPlan.ts';
import { noise } from '../../shared/noise.ts';
import type { Rect } from '../../shared/town.ts';
import type { City } from './rebuild/rebuild.ts';

const CLOSE = { landmark: 6, folder: 4 }; // cells between the two
const LANDMARKS = ['Stadium', 'Hospital', 'University', 'Harbour'];
// Folders every project has: they say nothing about the place.
const PLAIN = new Set(['src', 'lib', 'libs', 'app', 'apps', 'dist', 'build', 'out', 'bin', 'tmp', 'temp', 'test', 'tests', 'spec', 'utils', 'util', 'helpers', 'common', 'core', 'main', 'index', 'public', 'assets', 'static', 'types', 'packages', 'modules', 'vendor', 'misc', 'new', 'old', 'central', ...LANDMARKS.map(l => l.toLowerCase())]);
const WAYS = ['Road', 'Street', 'Lane', 'Square', 'Gate', 'Cross'];
type Kind = 'centre' | 'homes' | 'works' | 'country' | 'shore';
const PLACES: Record<Kind, { first: string; last: string }> = {
  centre: { first: 'Market Exchange Guild Crown Mercer Lantern Clock Bridge Fountain Regent Mint Arcade Chapel Merchant Temple Banner Copper Silver Castle Abbey', last: 'Square Street Gate Cross Hall' },
  homes: { first: 'Elm Maple Rowan Hazel Linden Cedar Willow Juniper Aspen Laurel Ivy Primrose Acacia Holly Myrtle Alder Sycamore Bramble Fern Jasmine', last: 'Grove Park Gardens Hill Rise' },
  works: { first: 'Foundry Mill Kiln Anvil Forge Tanner Cooper Boiler Smelter Brick Loom Timber Quarry Rivet Chandler Piston Granary Turbine Ropewalk Slate', last: 'Lane Road Yard Works Junction' },
  country: { first: 'Orchard Barley Heron Meadow Clover Badger Thistle Shepherd Harvest Larch Otter Plover Heather Falcon Moss Sparrow Rook Briar Wren Fallow', last: 'Green End Field Halt Hollow' },
  shore: { first: 'Anchor Pebble Beacon Gull Coral Driftwood Mariner Sandy Tide Lighthouse Pelican Sailor Shell Compass Ferry Cove Seabird Marina Kelp Lagoon', last: 'Quay Point Bay Wharf Strand' },
};
const KIND: Record<Zone, Kind> = { downtown: 'centre', commercial: 'centre', entertainment: 'centre', education: 'centre', civic: 'centre', urbanResidential: 'homes', residential: 'homes', village: 'homes', industrial: 'works', farmland: 'country', waterfront: 'shore' };

const between = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
export const stationKey = ({ x, y }: { x: number; y: number }) => x + ',' + y;

// A folder's last part as a word or two for a sign, or nothing where it makes no name.
function wordOf(folder: string): string | undefined {
  const words = (folder.split('/').at(-1) ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[-_\s]+/), text = words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return words.length <= 2 && text.length <= 12 && words.every(w => /^[a-z]{3,}$/i.test(w) && !PLAIN.has(w.toLowerCase())) ? text : undefined;
}

// By the station's number in the plan. Those that have one keep it; the rest are what they'd get now.
export function stationNames(plan: Pick<CityPlan, 'sites' | 'districts' | 'district' | 'cols' | 'seed'>, city: Pick<City, 'sites' | 'addresses' | 'harbour' | 'stations'>): Map<number, string> {
  const names = new Map<number, string>(), used = new Set<string>(), first = (name: string) => name.replace(/ \S+$/, '');
  const stations = plan.sites.flatMap((s, i) => s.kind === 'station' ? [{ i, rect: s.rect, name: s.name === 'Central' ? 'Central' : city.stations?.[stationKey(s.rect)] }] : []);
  const give = (i: number, name: string) => { names.set(i, name); used.add(name).add(first(name)); };
  for (const s of stations) if (s.name) give(s.i, s.name);
  const standing = city.sites.filter(s => !s.reserved), at = new Map(standing.map(s => [s.id, s.rect]));
  // A harbour is no building: it stands on the land the plan kept for it.
  const landmarks = LANDMARKS.map(name => ({ name, on: name === 'Harbour' ? (city.harbour ? plan.sites.filter(s => s.kind === 'harbour').map(s => s.rect) : []) : standing.filter(s => s.kind === name).map(s => s.rect) }));
  const folders = city.addresses.flatMap(a => { const word = a.how === 'own' && wordOf(a.folder), rect = at.get(a.site); return word && rect ? [{ word, rect }] : []; });
  // The nearest station to a landmark has its name.
  for (const { name, on } of landmarks) {
    const near = stations.filter(s => !names.has(s.i)).map(s => ({ i: s.i, d: Math.min(...on.map(r => between(r, s.rect))) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d <= CLOSE.landmark && !used.has(name)) give(near.i, name);
  }
  for (const { i, rect } of stations) {
    if (names.has(i)) continue;
    const luck = (n: number, of: number) => Math.floor(noise(rect.x * 512 + rect.y, n, plan.seed) * of);
    const near = folders.map(f => ({ ...f, d: between(f.rect, rect) })).filter(f => f.d <= CLOSE.folder && !used.has(f.word)).sort((a, b) => a.d - b.d)[0];
    if (near) { give(i, `${near.word} ${WAYS[luck(1, WAYS.length)]}`); continue; }
    const zone = plan.districts[plan.district[Math.floor(rect.y + rect.h / 2) * plan.cols + Math.floor(rect.x + rect.w / 2)] ?? -1]?.zone ?? ZONES.at(-1)!;
    const lists = [PLACES[KIND[zone]], ...Object.values(PLACES)].map(p => ({ first: p.first.split(' '), last: p.last.split(' ') }));
    // Its own district's words first; a very big city goes on with the others'.
    const list = lists.find(l => l.first.some(w => !used.has(w)));
    if (!list) { give(i, `Station ${i}`); continue; }
    const free = list.first.filter(w => !used.has(w));
    give(i, `${free[luck(2, free.length)]} ${list.last[luck(3, list.last.length)]}`);
  }
  return names;
}
