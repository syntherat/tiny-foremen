// The festival ground (docs/events.md): open land beside a street where a festival, a market or an open-air concert is
// put up for the day, and taken down after it. Nothing is built or saved: the page adds it to its own view of the city.
import type { Terrain } from '../terrain.ts';
import type { Dir } from '../masterPlan.ts';
import { eventsOn } from './events.ts';
import { sceneryOf } from './scenery.ts';
import { FAIR } from './stands.ts';
import type { CityView, ViewSite } from './view.ts';

export const FAIR_ID = 'fair', LONG = 8, DEEP = 6; // cells; its long front is on the street
const SETUP = 3, CLEAR = 1.5; // hours: up so long before it starts, gone so long after it

// The nearest free land to the middle of the city that is big enough, with its front on a street.
const known = new WeakMap<CityView, ViewSite | null>();
// Where it was last, by the land it is on. While nothing round it changes it stays there: looking for land takes long, and the
// city changes every few seconds while agents work.
const last = new Map<string, { site: ViewSite; round: string }>();
const MARGIN = 2; // cells round it
function roundIt(view: CityView, { rect: r }: ViewSite): string {
  const box = { x: r.x - MARGIN, y: r.y - MARGIN, w: r.w + MARGIN * 2, h: r.h + MARGIN * 2 }, inside: number[] = [], built = new Set(view.streets.built);
  const near = (o: { x: number; y: number; w: number; h: number }) => o.x < box.x + box.w && o.x + o.w > box.x && o.y < box.y + box.h && o.y + o.h > box.y;
  for (let y = Math.max(0, box.y); y < Math.min(view.rows, box.y + box.h); y++) for (let x = Math.max(0, box.x); x < Math.min(view.cols, box.x + box.w); x++) { const i = y * view.cols + x; if (built.has(i) || view.rail[i]) inside.push(built.has(i) ? i : -i); }
  return JSON.stringify([inside, view.sites.filter(s => near(s.rect)).map(s => s.rect), view.stations.filter(s => near(s.rect)).map(s => s.rect), view.airport && near(view.airport.rect) ? view.airport.now?.ground : 0, view.harbour?.level]);
}
// `bare`: this city's, if it is known already (scenery.ts); working it out takes the most time.
export function fairIn(view: CityView, land: Terrain, bare?: Uint8Array): ViewSite | undefined {
  let had = known.get(view);
  if (had === undefined) {
    const where = JSON.stringify([view.world, view.width, view.height]), was = last.get(where);
    had = was && roundIt(view, was.site) === was.round ? was.site : find(view, land, bare ?? sceneryOf(view, land).bare) ?? null;
    known.set(view, had);
    if (had) last.set(where, { site: had, round: roundIt(view, had) });
  }
  return had ?? undefined;
}
function find(view: CityView, land: Terrain, bare: Uint8Array): ViewSite | undefined {
  const { cols, rows, width, sites } = view, streets = new Set(view.streets.built);
  // How many free cells there are in the rectangle from 0, 0 up to each corner.
  const sums = new Int32Array((cols + 1) * (rows + 1)), sum = (x: number, y: number) => sums[y * (cols + 1) + x]!;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    let free = streets.has(y * cols + x) ? 0 : 1;
    for (let k = 0; free && k < 9; k++) { const tx = x * 3 + k % 3, ty = y * 3 + Math.floor(k / 3); if (bare[ty * width + tx] || land.isWater(tx, ty) || land.isHill(tx, ty)) free = 0; }
    sums[(y + 1) * (cols + 1) + x + 1] = free + sum(x, y + 1) + sum(x + 1, y) - sum(x, y);
  }
  const mid = sites.reduce((m, s) => ({ x: m.x + s.rect.x / sites.length, y: m.y + s.rect.y / sites.length }), { x: 0, y: 0 });
  let best: ViewSite | undefined, least = Infinity;
  for (const [w, h, fronts] of [[LONG, DEEP, ['S', 'N']], [DEEP, LONG, ['E', 'W']]] as [number, number, Dir[]][]) for (let y = 0; y + h <= rows; y++) for (let x = 0; x + w <= cols; x++) {
    if (sum(x + w, y + h) - sum(x, y + h) - sum(x + w, y) + sum(x, y) < w * h) continue;
    for (const front of fronts) {
      const along = Array.from({ length: LONG }, (_, k) => front === 'S' ? [x + k, y + h] : front === 'N' ? [x + k, y - 1] : front === 'E' ? [x + w, y + k] : [x - 1, y + k]).map(([a, b]) => a! >= 0 && a! < cols && streets.has(b! * cols + a!) ? b! * cols + a! : -1), doors = along.filter(c => c >= 0);
      const far = Math.hypot(x + w / 2 - mid.x, y + h / 2 - mid.y) - doors.length * 1.5;
      if (!doors.length || far >= least) continue;
      least = far;
      best = { id: FAIR_ID, use: 'event', design: FAIR, name: 'Festival ground', kind: 'Festival ground', rect: { x, y, w, h }, front, door: [3, 4, 2, 5, 1, 6, 0, 7].map(k => along[k]!).find(c => c >= 0)!, level: 0 };
    }
  }
  return best;
}
export function withFair(view: CityView, land: Terrain): CityView { const site = fairIn(view, land); return site ? { ...view, sites: [...view.sites, site] } : view; }

// The city with a ground that lies nowhere yet: enough to ask what is on there. Looking for land takes a while, so that waits till something is.
const asking = new WeakMap<CityView, CityView>();
export function withStub(view: CityView): CityView {
  let asked = asking.get(view);
  if (!asked) asking.set(view, asked = { ...view, sites: [...view.sites, { id: FAIR_ID, kind: 'Festival ground', design: FAIR } as ViewSite] });
  return asked;
}

// The city as it is at this hour: with the festival ground while something is on there, else just as it was.
const dressed = new WeakMap<CityView, CityView>();
export function viewAt(view: CityView, land: Terrain, now: Date): CityView {
  const asked = withStub(view), t = now.getTime(), day = (k: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
  if (![-1, 0, 1].some(k => eventsOn(asked, land.biome, day(k)).some(e => e.site === FAIR_ID && !e.off && t >= e.starts - SETUP * 36e5 && t <= e.ends + CLEAR * 36e5))) return view;
  let fair = dressed.get(view);
  if (!fair) dressed.set(view, fair = withFair(view, land));
  return fair;
}
