// The city plan of a world (step 8.6B, docs/city-planning.md): how its land is zoned,
// where the big sites go, which land stays open for good, and its roads, rail and plots.
// Built to the approved structure rules (docs/city-details.md, section 6):
//
//   centres -> rings round each (core, inner, middle, outer, outskirts, countryside),
//              bent by the coast and hills, cut into sectors (industry downwind)
//           -> the eleven zones, then the spacing rules: buffers where uses clash
//           -> villages out in the countryside, apart from the city
//           -> reserved sites: harbour, airport, utilities, stadium, hospital, university,
//              central station, freight yard
//           -> open land: coast, forests, green belts, so a quarter to a third stays natural
//           -> main roads, ring and radials, bridges, the outside road, the railway
//           -> streets by zone, plots of many sizes, parks where a zone would be too full
//
// Cells, as in shared/masterPlan.ts (CELL by CELL tiles). Worked out from the world the same
// way every time; a world saves its plan once (server/city/persistence/worlds.ts) so later
// changes to these rules never move it. Not used by towns until the approved rebuild (8.6E).

import type { HouseSpot } from './forecourt.ts';
import { noise } from '../noise.ts';
import type { Point, Rect } from '../town.ts';
import { flavourOf, type Flavour } from '../masterPlan.ts';
import { islesOf, type Terrain, type World } from '../terrain.ts';
import { newAirport, Placed, withFore, type AirportLand, type NewAirport } from './airportSite.ts';
import { drawnTrack } from './drawnTrack.ts';
import { dist, Grid, HEAD, headingOf, ROAD, STEPS, type Dir, type RailState } from './planGrid.ts';
import { groundSizes, opposite } from './stadiumGround.ts';

export { CELL, ROAD } from './planGrid.ts';

const UNDER_PLANES = 11; // cells from a runway's end within which no train runs
export const HOME_GROW = 1.1; // and the main island this much wider again, a fifth more land: room for the stadium and its car parks
export const CITY_GROW = 1.6; // worlds 1.6 times wider than today's, about 2.5 times the land
export const PLAN_RULES = 3; //   bump when these rules change (2 and 4: once the railway is laid, railway/relay.ts); saved plans keep theirs

export const ZONES = ['downtown', 'commercial', 'urbanResidential', 'residential', 'entertainment', 'education', 'civic', 'waterfront', 'industrial', 'village', 'farmland'] as const;
export type Zone = typeof ZONES[number];
export const HOMES: Zone[] = ['residential', 'urbanResidential', 'village'];
const CITY: Zone[] = ['downtown', 'commercial', 'urbanResidential', 'residential', 'entertainment', 'education', 'civic', 'waterfront', 'industrial'];

// What a cell is kept as, when it isn't for building.
export const OPEN = { none: 0, buffer: 1, natural: 2, park: 3, reserved: 4 } as const;

// The approved minimum distances, in cells: at least this many whole cells between the two.
export const RULES = {
  industryFromDowntown: 6,
  industryFromHomes: 3,
  heavyFromHomes: 8,
  harbourFromDowntown: 6,
  airportFromDowntown: 15,
  runwayEndsFromHomes: 6,
  villageFromCity: 8,
  stadiumFromSea: 8, stadiumFromDowntown: 70, hospitalFromIndustry: 6,
  universityFromIndustry: 6,
};

// Share of a zone's land (roads left out) that plots may take; the approved ranges, and for
// the four zones the rules gave none, values to tune on the plan sheet.
export const BUILT_SHARE: Record<Zone, [number, number]> = {
  downtown: [0.75, 0.85], commercial: [0.6, 0.7], urbanResidential: [0.6, 0.7], residential: [0.45, 0.55],
  industrial: [0.5, 0.6], village: [0.25, 0.35], farmland: [0.05, 0.1],
  entertainment: [0.45, 0.6], education: [0.35, 0.5], civic: [0.45, 0.6], waterfront: [0.4, 0.55],
};
export const NATURAL_SHARE: [number, number] = [0.25, 0.35];

export type Personality = 'balanced' | 'coastal resort' | 'manufacturing' | 'university town' | 'farming region' | 'technology metropolis';
const PERSONALITIES: [Personality, number][] = [
  ['balanced', 0.3], ['coastal resort', 0.15], ['manufacturing', 0.15], ['university town', 0.12], ['farming region', 0.13], ['technology metropolis', 0.15],
];

export type SiteKind = 'harbour' | 'airport' | 'station' | 'freightYard' | 'stadium' | 'hospital' | 'university' | 'powerPlant' | 'waterTreatment' | 'recycling';
export type Site = { kind: SiteKind; rect: Rect; runway?: [Point, Point]; facing?: Dir; name?: string; platforms?: number; house?: HouseSpot }; // rect in cells; platforms: a station's tracks; house: where its building stands (server/city/railway/relay.ts)
// A railway route: its own trains and timetable later (step 11). stops: indices into `sites`
// (stations, and the freight yard on a freight line), in the order the trains call.
export type RailLine = {
  name: string;
  colour: string;
  kind: 'loop' | 'freight';
  path: Point[]; //     the cells it runs on, in order (one step at a time)
  curve: Point[]; //    its centre line, in cells (fractions allowed): straight runs and arcs
  radius: number; //    its tightest curve, in cells
  platform?: number; // its platform track at Central, counted from the top or left
  tracks: 1 | 2; //     single or double track
  stops: number[];
};
export type Centre = { cell: Point; size: number; isle: number };
export type CityDistrict = { id: number; zone: Zone; isle: number; cells: number; seed: Point };
export type CityPlot = { rect: Rect; zone: Zone; district: number; front: Dir }; // rect in cells
export type BridgeSite = { from: Point; to: Point; isles: [number, number] };
export type Flight = { way: number[]; climb: [number, number] }; // a flyover: its street cells in order, and how many of them climb at each end

export type CityPlan = {
  seed: number;
  rules: number;
  cols: number;
  rows: number;
  flavour: Flavour;
  personality: Personality;
  wind: number; //              radians: the way the wind blows towards (industry goes that side)
  centres: Centre[]; //         the first is where the town starts
  villages: Point[];
  zone: Int8Array; //           per cell: index in ZONES, or -1
  open: Uint8Array; //          per cell: OPEN
  isle: Int16Array;
  district: Int16Array; //      per cell, or -1
  road: Uint8Array; //          per cell: ROAD
  rail: Uint8Array; //          per cell: 1 where the railway runs
  lines: RailLine[]; //         the railway's routes; all meet at the central station
  railScale: RailScale; //      how big this world's railway is: platforms, station sizes, double track
  districts: CityDistrict[];
  sites: Site[];
  plots: CityPlot[];
  parks: Rect[];
  bridges: BridgeSite[];
  ferried: number[];
  outside: Point[];
  missing: SiteKind[]; //       sites the land had no room for, with the rules kept
  // Only in a plan whose railway was laid again round its buildings (server/city/railway/relay.ts):
  laid?: { curve: Point[]; tracks: 1 | 2; line?: number }[]; // the finished tracks, each drawn once (line: the first one that runs on it); `lines` are the routes over them
  flyovers?: Flight[]; //                        streets over the railway, their cells joined to nothing else
  low?: number[]; // cells its planes come in over: nothing is built there (airportSite.ts)
  airport?: AirportLand | NewAirport; // the land kept for its airport: in a new city it is planned here (and says which airport); in an older one it is never saved with the plan, it comes from the city (server/city/spread.ts)
  home?: number; //      how much wider its main island is than the first cities' (planWorld.ts); none: as they were
};

// Ring edges in cells round a centre of size 1 (a centre of size s: s times these).
const RING = [8, 15, 24, 33, 45];
// Streets: every so many cells (multiples of 6, so the lattices of zones line up), with some
// stretches dropped for bigger blocks; and the plot sizes each zone draws from (w along the street, d deep).
const STREETS: Record<Zone, { every: number; drop: number; plots: [number, number][] }> = {
  downtown: { every: 6, drop: 0, plots: [[3, 3], [4, 4], [3, 4], [4, 3], [5, 5], [5, 3]] },
  commercial: { every: 6, drop: 0.1, plots: [[2, 2], [3, 3], [2, 3], [4, 4]] },
  urbanResidential: { every: 6, drop: 0.1, plots: [[2, 3], [3, 3], [3, 4], [2, 2]] },
  residential: { every: 6, drop: 0.25, plots: [[1, 1], [1, 2], [2, 2], [2, 1], [3, 2]] },
  entertainment: { every: 12, drop: 0.2, plots: [[5, 5], [5, 4], [4, 4], [3, 3]] },
  education: { every: 12, drop: 0.3, plots: [[4, 4], [5, 5], [3, 3]] },
  civic: { every: 6, drop: 0.1, plots: [[3, 3], [4, 4], [5, 5]] },
  waterfront: { every: 6, drop: 0.2, plots: [[2, 2], [3, 3], [4, 3]] },
  industrial: { every: 6, drop: 0.3, plots: [[3, 3], [4, 4], [5, 5], [5, 7]] },
  village: { every: 6, drop: 0.4, plots: [[1, 1], [2, 1], [2, 2]] },
  farmland: { every: 12, drop: 0.5, plots: [[2, 2], [3, 3]] },
};
// A stadium with its car parks: along the street in front, and back from it, big ones first.
const GROUND_SIZES = groundSizes();
const SITE_SIZE: Record<SiteKind, [number, number]> = {
  harbour: [10, 4], airport: [22, 8], station: [10, 6], freightYard: [6, 2], stadium: GROUND_SIZES[0]!, // station: Central, a junction with a platform track per row
  hospital: [5, 5], university: [9, 8], powerPlant: [6, 6], waterTreatment: [5, 5], recycling: [4, 4],
};
const LONGEST_BRIDGE = 11, SHORT_WATER = 5;
const BRIDGE_CLEAR = 2; // whole cells between a road bridge and the railway (approved 2026-12-22)
// Approved 2026-12-22: only where an older town already built a bridge. As long as a rail bridge may be.
export const EARNED_BRIDGE = 32;
// Stations: one about every `every` cells of track, never nearer than `apart` (centre to centre) to another.
// bridge: the most cells of water a railway may cross in one go (a long viaduct to another island).
// bridge: the most cells of open water a rail bridge spans. radius: the tightest curve track should
// take (cells); wide: the widest it is drawn with where there is room.
// How big a world's railway is, from its city (approved 2026-12-20: it varies world to world).
export type RailScale = { central: [number, number]; platforms: number; station: [number, number]; interchange: [number, number]; double: boolean };
export function railScaleOf(size: number, flavour: Flavour, seed: number): RailScale {
  const n = noise(seed, 59, 11);
  const platforms = Math.max(3, Math.min(8, Math.round(2 + size * 3.5 + (flavour === 'metro' ? 1 : 0) + (n - 0.5) * 2)));
  const length = Math.max(7, Math.min(12, Math.round(6 + size * 4 + n * 2)));
  const big = size >= 0.9;
  return {
    central: [length, platforms], platforms,
    station: big ? [4, 2] : [3, 2],
    interchange: big ? [5, 3] : [4, 2],
    double: size >= 0.7,
  };
}

export const RAIL = { every: 14, apart: 12, bridge: 32, radius: 4, wide: 12, straight: 4 }; // straight: cells between turns

const zoneIndex = (z: Zone) => ZONES.indexOf(z);

export function personalityOf(seed: number): Personality {
  let n = noise(seed, 43, 7);
  for (const [p, share] of PERSONALITIES) {
    if (n < share) return p;
    n -= share;
  }
  return 'balanced';
}

// earned: pairs of islands an older town already built a bridge between (none for a new town).
export function cityPlan(world: World, terrain: Terrain, earned: Isles[] = []): CityPlan {
  return new Planner(world, terrain, earned).plan();
}
export type Isles = BridgeSite['isles'];

// Only the synthetic comparison calls this second pass. Preserve the first
// pass's protected cells while cutting vacant plots around the civic parcel.
export function planWithHall(world: World, terrain: Terrain, hall: HallReservation, earned: Isles[] = []): CityPlan {
  return new Planner(world, terrain, earned).plan(hall);
}
type HallReservation = { lot: CityPlot; court: number[]; previous: CityPlan };

class Planner {
  private readonly g: Grid;
  private readonly seed: number;
  private readonly flavour: Flavour;
  private readonly personality: Personality;
  private readonly wind: number;
  private readonly zone: Int8Array;
  private readonly open: Uint8Array;
  private readonly taken: Uint8Array;
  private centres: Centre[] = [];
  private villages: Point[] = [];
  private sites: Site[] = [];
  private missing: SiteKind[] = [];
  private own: { land: NewAirport; site: Site; fore: number[]; low: number[] } | undefined; // its airport, there before anything else
  private central: Site | undefined; // the central station, where every line meets
  private rail!: RailScale;
  private low!: Uint8Array; //      where planes come in: 1 low, 2 lower still, so near its runway
  private approach!: Uint8Array; // ground kept clear of other sites beyond Central's ends
  private owner!: Int16Array; //    per cell: its centre, or -1
  private scaled!: Float64Array; // per cell: land distance to its centre, divided by the centre's size

  private readonly world: World;
  private readonly earned: Isles[];

  constructor(world: World, terrain: Terrain, earned: Isles[]) {
    this.world = world;
    this.earned = earned;
    this.g = new Grid(terrain, world);
    this.seed = world.seed;
    this.flavour = flavourOf(world.seed);
    this.personality = personalityOf(world.seed);
    this.wind = noise(world.seed, 47, 3) * Math.PI * 2;
    const n = this.g.cols * this.g.rows;
    this.zone = new Int8Array(n).fill(-1);
    this.open = new Uint8Array(n);
    this.taken = new Uint8Array(n);
    this.approach = new Uint8Array(n); this.low = new Uint8Array(n);
  }

  plan(hall?: HallReservation): CityPlan {
    const g = this.g;
    this.keepAirport();
    this.placeCentres();
    this.zoneLand();
    if (this.own) for (const i of this.g.cellsOf(this.own.site.rect)!) this.setZone(i, undefined);
    this.keepApart();
    this.placeVillages();
    this.placeSites();
    this.keepApart();
    this.keepNatural();
    const outside = this.outsideRoad();
    this.mainRoads();
    const { bridges, ferried } = this.bridgeIsles();
    const lines = this.railway(outside);
    this.clearBridges(bridges, lines);
    this.streets();
    this.dropStubs();
    this.dropUnjoined(outside, ferried);
    this.joinStations();
    for (const i of this.own?.fore ?? []) { this.open[i] = OPEN.none; this.taken[i] = 1; } // its street is laid here when it opens
    const plots: CityPlot[] = [];
    if (hall) {
      const area = g.cellsOf(hall.lot.rect);
      if (!area || area.length !== 9 || hall.court.length !== 6) throw Error('Invalid hall parcel');
      for (const r of hall.previous.parks) for (const i of g.cellsOf(r)!) this.open[i] = OPEN.park;
      for (const i of [...area, ...hall.court]) {
        if (!g.buildable[i] || g.road[i] || g.rail[i] || this.open[i] !== OPEN.none) throw Error('Blocked hall parcel');
        this.setZone(i, 'civic');
        this.taken[i] = 1;
      }
      for (const i of hall.court) this.open[i] = OPEN.park;
      plots.push({ ...hall.lot });
    }
    const parks = this.cutPlots(plots);
    if (hall) parks.push(...hall.previous.parks, ...hall.court.map(i => ({ ...g.point(i), w: 1, h: 1 })));
    const { district, districts, joined } = this.makeDistricts();
    for (const p of plots) p.district = joined[g.at({ x: p.rect.x, y: p.rect.y })]!;
    return {
      seed: this.seed, ...(this.world.homeGrow ? { home: this.world.homeGrow } : {}), ...(this.own ? { airport: this.own.land, low: this.own.low } : {}), rules: PLAN_RULES, cols: g.cols, rows: g.rows, flavour: this.flavour, personality: this.personality, wind: this.wind,
      centres: this.centres, villages: this.villages, zone: this.zone, open: this.open, isle: g.isle, district, road: g.road, rail: g.rail,
      districts, sites: this.sites, plots, parks, bridges, ferried, outside, missing: this.missing, lines, railScale: this.rail,
    };
  }

  private zoneOf(i: number): Zone | undefined {
    const z = this.zone[i]!;
    return z >= 0 ? ZONES[z] : undefined;
  }
  private setZone(i: number, z: Zone | undefined): void {
    this.zone[i] = z ? zoneIndex(z) : -1;
  }
  private is(i: number, zones: Zone[]): boolean {
    const z = this.zoneOf(i);
    return !!z && zones.includes(z);
  }
  private free(i: number): boolean {
    return this.g.buildable[i] === 1 && this.open[i] === OPEN.none && !this.approach[i] && !this.low[i]; // not where the railway runs into Central
  }

  // The airport's land comes first of all, at the size it may once have: the town is laid out beside it.
  private keepAirport(): void {
    const { g, world } = this, { wider } = world;
    if (!wider) return;
    const land = newAirport(world, wider.map), placed = new Placed({ ...land, rect: { x: land.x, y: land.y, w: land.w, h: land.h } }), whole = withFore(land, placed.front);
    const long = placed.airport.runways.reduce((a, b) => Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y) > Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y) ? b : a), end = (p: Point) => { const q = placed.point(p); return { x: Math.floor(q.x), y: Math.floor(q.y) }; };
    const site = this.reserve({ kind: 'airport', rect: whole, runway: [end(long.a), end(long.b)] }), own = new Set(placed.land(g.cols)); // less than its rectangle where its runways make an L
    this.own = { land, site, fore: g.cellsOf(whole)!.filter((i) => !own.has(i)), low: placed.low(g.cols, g.rows) };
    for (const i of this.own.low) this.low[i] = 1;
    for (const i of placed.low(g.cols, g.rows, UNDER_PLANES)) this.low[i] = 2;
  }

  // ---- Centres ---------------------------------------------------------------

  private placeCentres(): void {
    const g = this.g;
    const landOf = (isle: number) => {
      const cells: number[] = [];
      g.buildable.forEach((b, i) => { if (b && g.isle[i] === isle) cells.push(i); });
      return cells;
    };
    // Room round a cell: how far to the nearest cell that isn't flat land.
    const room = g.distanceTo((i) => !g.buildable[i]);
    const best = (cells: number[], score: (i: number) => number) => {
      let top = -1, topScore = -Infinity;
      for (const i of cells) {
        const s = score(i);
        if (s > topScore) [top, topScore] = [i, s];
      }
      return top;
    };
    let main = { metro: 1.15, mixed: 1, scattered: 0.65, rural: 0.45 }[this.flavour];
    if (this.personality === 'technology metropolis') main *= 1.15;
    if (this.personality === 'farming region') main *= 0.75;

    const away = this.own && g.distanceTo((i) => this.open[i] === OPEN.reserved), clear = (cells: number[], size: number) => { const out = away ? cells.filter((i) => away[i]! > RULES.airportFromDowntown + RING[0]! * size + 2) : cells; return out.length ? out : cells; };
    islesOf(this.world).forEach((isle, k) => {
      const cells = k ? landOf(k) : clear(landOf(k), main);
      if (cells.length < 200) return; // too small for a town of its own
      const middle = { x: isle.cx / 3, y: isle.cy / 3 };
      const at = best(cells, (i) => Math.min(room[i]!, 10) - dist(g.point(i), middle) / 6);
      if (at < 0) return;
      const size = k === 0 ? main : cells.length >= 2500 && this.flavour !== 'rural' ? 0.5 : 0.3;
      this.centres.push({ cell: g.point(at), size, isle: k });
      // A second downtown on a big home island, far enough from the first.
      if (k === 0 && (this.flavour === 'mixed' || this.flavour === 'metro') && cells.length >= 9000) {
        const reach = g.landDistance([at]);
        const far = RING[4]! * size + 14;
        const second = best(clear(landOf(k), 0.55).filter((i) => reach[i]! >= far && reach[i]! < Infinity), (i) => Math.min(room[i]!, 10) - reach[i]! / 20);
        if (second >= 0) this.centres.push({ cell: g.point(second), size: 0.55, isle: 0 });
      }
    });
    if (this.centres.length === 0) {
      const any = g.buildable.findIndex((b) => b === 1);
      this.centres.push({ cell: g.point(Math.max(0, any)), size: main, isle: 0 });
    }
  }

  // ---- Zones -----------------------------------------------------------------

  private zoneLand(): void {
    const g = this.g, n = g.cols * g.rows;
    this.owner = new Int16Array(n).fill(-1);
    this.scaled = new Float64Array(n).fill(Infinity);
    this.centres.forEach((c, k) => {
      const d = g.landDistance([g.at(c.cell)]);
      for (let i = 0; i < n; i++) {
        const s = d[i]! / c.size;
        if (s < this.scaled[i]!) { this.scaled[i] = s; this.owner[i] = k; }
      }
    });
    const seaNear = g.distanceTo((i) => g.sea[i] === 1);
    const sectors = this.centres.map((c) => this.sectorsOf(c));
    const angleTo = (c: Centre, i: number) => Math.atan2(Math.floor(i / g.cols) - c.cell.y, (i % g.cols) - c.cell.x);
    const within = (a: number, centre: number, width: number) => Math.abs(Math.atan2(Math.sin(a - centre), Math.cos(a - centre))) <= (width * Math.PI) / 360;
    const resort = this.personality === 'coastal resort', campus = this.personality === 'university town';

    for (let i = 0; i < n; i++) {
      if (!g.buildable[i]) {
        if (g.isLand(i)) this.open[i] = OPEN.natural; // hills, rough shores
        continue;
      }
      const k = this.owner[i]!;
      if (k < 0) { this.setZone(i, 'farmland'); continue; } // land no centre reaches
      const c = this.centres[k]!, s = sectors[k]!, a = angleTo(c, i);
      const p = { x: i % g.cols, y: Math.floor(i / g.cols) };
      const d = this.scaled[i]! + (noise(p.x / 5, p.y / 5, this.seed + 91) - 0.5) * 3; // bent a little
      const patch = noise(p.x / 4, p.y / 4, this.seed + 97);
      let z: Zone;
      if (c.size < 0.45) { // a small town: a main street, homes round it, farms beyond
        z = d < RING[0]! ? 'commercial' : d < RING[1]! ? (patch < 0.4 ? 'commercial' : 'urbanResidential') : d < RING[3]! ? 'residential' : 'farmland';
      } else if (d < RING[0]!) z = 'downtown';
      else if (d < RING[1]!) {
        if (within(a, s.civic, 40)) z = 'civic';
        else if (within(a, s.entertainment, resort ? 70 : 50)) z = 'entertainment';
        else if (campus && within(a, s.education, 70)) z = 'education';
        else z = patch < 0.45 ? 'commercial' : 'urbanResidential';
      } else if (d < RING[2]!) {
        if (within(a, s.entertainment, resort ? 70 : 50) && d < 19) z = 'entertainment';
        else if (within(a, s.education, campus ? 100 : 60)) z = 'education';
        else z = d < 19 && patch < 0.5 ? 'urbanResidential' : 'residential';
      } else if (d < RING[3]!) {
        z = within(a, s.education, campus ? 100 : 60) && d < 29 ? 'education' : 'residential';
      } else if (d < RING[4]!) {
        z = within(a, s.industry, s.industryWidth) ? 'industrial' : 'farmland';
      } else z = 'farmland';
      // Waterfront: city land by the sea, short of the outskirts.
      if (d >= RING[0]! && d < RING[3]! && c.size >= 0.45 && z !== 'industrial' && seaNear[i]! <= (resort ? 4 : 2.5)) z = 'waterfront';
      this.setZone(i, z);
    }
  }

  // Which way each kind of land lies from a centre: industry on the windward-to-leeward side
  // with the most outskirts land (the coast helps: a wharf later), the rest away from it.
  private sectorsOf(c: Centre): { industry: number; industryWidth: number; civic: number; entertainment: number; education: number } {
    const g = this.g;
    const k = this.centres.indexOf(c);
    const angles = Array.from({ length: 16 }, (_, j) => (j / 16) * Math.PI * 2);
    const seaNear = g.distanceTo((i) => g.sea[i] === 1);
    let industry = this.wind, top = -Infinity;
    for (const a of angles) {
      let land = 0, coast = 0;
      for (let i = 0; i < g.buildable.length; i++) {
        if (!g.buildable[i] || this.owner[i] !== k) continue;
        const d = this.scaled[i]!;
        if (d < RING[3]! || d >= RING[4]!) continue;
        const b = Math.atan2(Math.floor(i / g.cols) - c.cell.y, (i % g.cols) - c.cell.x);
        if (Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > Math.PI / 5) continue;
        land++;
        if (seaNear[i]! < 4) coast++;
      }
      const score = (land + coast * 0.5) * (1 + 0.35 * Math.cos(a - this.wind));
      if (score > top) [industry, top] = [a, score];
    }
    const width = this.personality === 'manufacturing' ? 110 : this.flavour === 'metro' ? 100 : 70;
    const turn = (f: number) => industry + Math.PI * f + (noise(c.cell.x, c.cell.y, this.seed + 101) - 0.5) * 0.4;
    return { industry, industryWidth: width, education: turn(0.6), entertainment: turn(1), civic: turn(1.4) };
  }

  // The spacing rules: industry well away from downtown, and a buffer of open land (a green
  // belt) between homes and industry, the harbour or heavy sites.
  private keepApart(): void {
    const g = this.g, n = g.cols * g.rows;
    const down = g.distanceTo((i) => this.is(i, ['downtown']));
    for (let i = 0; i < n; i++) if (this.is(i, ['industrial']) && down[i]! <= RULES.industryFromDowntown) this.setZone(i, 'farmland');
    const works = g.distanceTo((i) => this.is(i, ['industrial']) || this.siteAt(i, ['harbour', 'freightYard']));
    const heavy = g.distanceTo((i) => this.siteAt(i, ['powerPlant', 'waterTreatment', 'recycling']));
    const ends = g.distanceTo((i) => this.sites.some((s) => s.runway?.some((e) => g.at(e) === i)));
    const care = g.distanceTo((i) => this.siteAt(i, ['hospital', 'university']));
    for (let i = 0; i < n; i++) {
      if (this.is(i, HOMES) && (works[i]! <= RULES.industryFromHomes || heavy[i]! <= RULES.heavyFromHomes || ends[i]! <= RULES.runwayEndsFromHomes)) this.toBuffer(i);
      if (this.is(i, ['industrial']) && care[i]! <= RULES.hospitalFromIndustry) this.toBuffer(i);
    }
  }
  private toBuffer(i: number): void {
    this.setZone(i, undefined);
    if (this.open[i] === OPEN.none) this.open[i] = OPEN.buffer;
  }
  private siteAt(i: number, kinds: SiteKind[]): boolean {
    const x = i % this.g.cols, y = Math.floor(i / this.g.cols);
    return this.sites.some((s) => kinds.includes(s.kind) && x >= s.rect.x && y >= s.rect.y && x < s.rect.x + s.rect.w && y < s.rect.y + s.rect.h);
  }

  // Villages out in the countryside, with farmland or forest between them and the city.
  private placeVillages(): void {
    const g = this.g;
    const city = g.distanceTo((i) => this.is(i, CITY));
    let count = { rural: 4, scattered: 5, mixed: 3, metro: 1 }[this.flavour] + (this.personality === 'farming region' ? 2 : 0);
    const R = 3.5;
    for (const i of g.shuffled(Array.from(g.buildable.keys()).filter((i) => this.is(i, ['farmland']) && city[i]! > RULES.villageFromCity + R + 1), this.seed + 103)) {
      if (count <= 0) break;
      const p = g.point(i);
      if (this.villages.some((v) => dist(v, p) < 18)) continue;
      let cells = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (dist(p, q) <= R && g.canBuild(q) && this.is(g.at(q), ['farmland']) && city[g.at(q)]! > RULES.villageFromCity) cells++;
      }
      if (cells < 25) continue;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (dist(p, q) <= R && g.canBuild(q) && this.is(g.at(q), ['farmland']) && city[g.at(q)]! > RULES.villageFromCity) this.setZone(g.at(q), 'village');
      }
      this.villages.push(p);
      count--;
    }
  }

  // ---- Reserved sites --------------------------------------------------------

  private placeSites(): void {
    const g = this.g;
    const down = () => g.distanceTo((i) => this.is(i, ['downtown']));
    const homes = () => g.distanceTo((i) => this.is(i, HOMES));
    const industry = () => g.distanceTo((i) => this.is(i, ['industrial']));
    const sea = g.distanceTo((i) => g.sea[i] === 1);
    const main = this.centres[0]!.cell;
    const home = (i: number) => g.isle[i] === 0;

    // The cargo harbour: on the home island's coast, open sea in front, well out of downtown, by industry if it can.
    {
      const dDown = down(), dInd = industry();
      this.harbour(dDown, dInd);
    }
    // The airport: far out or on another island, its runway pointing away from the towers.
    if (!this.own) this.airport(down(), homes());
    // Heavy utilities: on the outskirts, well away from every home.
    for (const kind of ['powerPlant', 'waterTreatment', 'recycling'] as SiteKind[]) {
      const dHomes = homes(), dInd = industry();
      this.place(kind, (cells) => {
        if (!cells.every((i) => home(i) && this.free(i) && this.is(i, ['industrial', 'farmland']) && dHomes[i]! > RULES.heavyFromHomes)) return -Infinity;
        const c = cells[0]!;
        return -dInd[c]! * 2 - dist(g.point(c), main) * 0.3 + (kind === 'waterTreatment' && sea[c]! < 4 ? 20 : 0);
      });
    }
    // The central station, on the edge of the main downtown: placed before the other big sites take the room.
    {
      const dDown = down();
      this.rail = railScaleOf(this.centres[0]!.size, this.flavour, this.seed);
      this.central = this.place('station', (cells) => {
        if (!cells.every((i) => home(i) && this.free(i) && dDown[i]! <= 6 && dist(g.point(i), main) >= 3) || cells.every((i) => this.is(i, ['downtown'])) || !cells.some((i) => dDown[i]! <= 1)) return -Infinity; // by downtown, off the centre (the main roads start there)
        // Open ground beyond both ends of the platforms, for the tracks to run straight out.
        const xs = cells.map((i) => i % g.cols), ys = cells.map((i) => Math.floor(i / g.cols));
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        const across = x1 - x0 >= y1 - y0;
        // Track must run RAIL.straight + 2 cells straight out of both ends before it can curve.
        const reach = RAIL.straight + 2;
        let rows = 0;
        for (let t = across ? y0 : x0; t <= (across ? y1 : x1); t++) {
          let clearRow = true;
          for (let k = 1; k <= reach && clearRow; k++) {
            for (const q of across ? [{ x: x0 - k, y: t }, { x: x1 + k, y: t }] : [{ x: t, y: y0 - k }, { x: t, y: y1 + k }]) {
              if (!g.canBuild(q) || this.open[g.at(q)] !== OPEN.none) clearRow = false;
            }
          }
          if (clearRow) rows++;
        }
        const all = (across ? y1 - y0 : x1 - x0) + 1;
        if (rows < Math.max(2, Math.ceil(all * 0.6))) return -Infinity;
        // And room to curve into that straight: open ground 10 cells out, the platforms' width and 3 more each side.
        let open = 0, area = 0;
        for (let k = 1; k <= 10; k++) {
          for (let t = (across ? y0 : x0) - 3; t <= (across ? y1 : x1) + 3; t++) {
            for (const q of across ? [{ x: x0 - k, y: t }, { x: x1 + k, y: t }] : [{ x: t, y: y0 - k }, { x: t, y: y1 + k }]) {
              area++;
              if (g.canBuild(q) && this.open[g.at(q)] === OPEN.none) open++;
            }
          }
        }
        if (open < area * 0.7) return -Infinity;
        return -dist(g.point(cells[0]!), main) * 2 + rows + open * 0.05;
      }, 1, this.rail.central);
      if (this.central) {
        this.central.platforms = Math.min(this.central.rect.w, this.central.rect.h);
        const c = this.central.rect, across = c.w >= c.h;
        for (let k = 1; k <= 10; k++) {
          for (let t = (across ? c.y : c.x) - 3; t < (across ? c.y + c.h : c.x + c.w) + 3; t++) {
            for (const q of across ? [{ x: c.x - k, y: t }, { x: c.x + c.w - 1 + k, y: t }] : [{ x: t, y: c.y - k }, { x: t, y: c.y + c.h - 1 + k }]) {
              if (g.inside(q)) this.approach[g.at(q)] = 1;
            }
          }
        }
      }
    }
    // The stadium, at the edge of downtown or in the entertainment district.
    {
      const dDown = down(), sea = g.distanceTo((i) => g.sea[i] === 1);
      // With its car parks all round, in one piece (docs/events.md), and a street round the whole: a smaller city has a smaller one.
      const villages = new Set(this.villages.map((v) => g.at(v)));
      const streetRound = (cells: number[], w: number) => this.roundOf({ x: cells[0]! % g.cols, y: Math.floor(cells[0]! / g.cols), w, h: cells.length / w })?.every((i) => this.free(i) && g.isle[i] === g.isle[cells[0]!]) && !cells.some((i) => villages.has(i));
      // On the main island, if need be a smaller one; on another only if there is no room at all.
      const spot = (onHome: boolean) => (cells: number[]) => {
        if (onHome && !home(cells[0]!)) return -Infinity;
        if (!cells.every((i) => this.free(i) && this.is(i, ['entertainment', 'commercial', 'urbanResidential', 'residential', 'civic', 'waterfront', 'education', 'village', 'farmland']))) return -Infinity;
        if (cells.some((i) => sea[i]! < RULES.stadiumFromSea || dDown[i]! > RULES.stadiumFromDowntown)) return -Infinity; // in the city, never out on the coast
        if (!streetRound(cells, cells.findIndex((i, k) => k > 0 && i !== cells[0]! + k))) return -Infinity;
        return cells.filter((i) => this.is(i, ['entertainment'])).length * 2 - cells.filter((i) => this.is(i, ['farmland', 'village'])).length * 0.4 - dDown[cells[0]!]! * 1.5;
      };
      if (![true, false].some((onHome) => GROUND_SIZES.some((size) => this.place('stadium', spot(onHome), 1, size)))) this.missing.push('stadium');
    }
    // The hospital: central, away from industry.
    {
      const dInd = industry();
      this.place('hospital', (cells) => {
        if (!cells.every((i) => this.free(i) && this.is(i, ['civic', 'commercial', 'urbanResidential', 'residential']) && dInd[i]! > RULES.hospitalFromIndustry)) return -Infinity;
        return cells.filter((i) => this.is(i, ['civic'])).length * 2 - dist(g.point(cells[0]!), main);
      });
    }
    // The university: a campus near homes, away from industry.
    {
      const dInd = industry();
      this.place('university', (cells) => {
        if (!cells.every((i) => this.free(i) && this.is(i, ['education', 'residential', 'urbanResidential']) && dInd[i]! > RULES.universityFromIndustry)) return -Infinity;
        return cells.filter((i) => this.is(i, ['education'])).length - dist(g.point(cells[0]!), main) * 0.2;
      });
    }
    // The freight yard, in the industrial district, near the harbour.
    {
      const port = this.sites.find((s) => s.kind === 'harbour');
      this.place('freightYard', (cells) => {
        if (!cells.every((i) => home(i) && this.free(i) && this.is(i, ['industrial']))) return -Infinity;
        return port ? -dist(g.point(cells[0]!), { x: port.rect.x, y: port.rect.y }) : 0;
      });
    }
  }

  // Tries every place and both ways round (every `step` cells); keeps the best scoring one.
  private place(kind: SiteKind, score: (cells: number[]) => number, step = 1, size = SITE_SIZE[kind]): Site | undefined {
    const g = this.g, [w, h] = size;
    let best: Rect | undefined, top = -Infinity;
    const turns: [number, number][] = w === h ? [[w, h]] : [[w, h], [h, w]];
    for (const [rw, rh] of turns) {
      for (let y = 0; y + rh <= g.rows; y += step) {
        for (let x = 0; x + rw <= g.cols; x += step) {
          const r = { x, y, w: rw, h: rh };
          const cells = g.cellsOf(r)!;
          const s = score(cells);
          if (s > top) [best, top] = [r, s];
        }
      }
    }
    if (!best || top === -Infinity) {
      if (kind === 'stadium') return undefined; // the next size or island is tried
      if (kind === 'station' && w > 6 && h > 3) return this.place(kind, score, step, [w - 2, h - 1]); // a smaller junction
      this.missing.push(kind);
      return undefined;
    }
    return this.reserve({ kind, rect: best });
  }
  // The cells right round a piece of land, if they are all on the map.
  private roundOf(r: Rect): number[] | undefined {
    const inner = new Set(this.g.cellsOf(r)), all = this.g.cellsOf({ x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2 });
    return all?.filter((i) => !inner.has(i));
  }
  private reserve(site: Site): Site {
    for (const i of this.g.cellsOf(site.rect)!) { this.open[i] = OPEN.reserved; this.g.blocked[i] = 1; } // no road through it
    if (site.kind !== 'station') for (const i of this.g.cellsOf(site.rect)!) this.g.kept[i] = 1;
    if (site.kind === 'stadium') for (const i of this.roundOf(site.rect) ?? []) { this.approach[i] = 1; this.g.ring.add(i); } // for the street round it
    if (site.kind === 'stadium') for (const [x, y] of [[-2, -2], [site.rect.w, -2], [-2, site.rect.h], [site.rect.w, site.rect.h]] as const) // and outside its corners: a bend is drawn rounder than its cells
      for (const i of this.g.cellsOf({ x: site.rect.x + x, y: site.rect.y + y, w: 2, h: 2 }) ?? []) this.g.ring.add(i);
    if (site.kind === 'stadium') for (const i of opposite(site.rect).flatMap((r) => this.g.cellsOf(r) ?? [])) if (this.open[i] === OPEN.none) { this.open[i] = OPEN.park; this.g.blocked[i] = this.g.kept[i] = 1; } // trees
    this.sites.push(site);
    return site;
  }

  private harbour(dDown: Float64Array, dInd: Float64Array): void {
    const g = this.g, [along, deep] = SITE_SIZE.harbour;
    let best: Site | undefined, top = -Infinity;
    for (let y = 0; y < g.rows; y++) {
      for (let x = 0; x < g.cols; x++) {
        for (const [dir, dx, dy] of STEPS) {
          const r = dx !== 0
            ? { x: dx > 0 ? x - deep + 1 : x, y: y - Math.floor(along / 2), w: deep, h: along }
            : { x: x - Math.floor(along / 2), y: dy > 0 ? y - deep + 1 : y, w: along, h: deep };
          const cells = g.cellsOf(r);
          if (!cells) continue;
          let land = 0;
          for (const i of cells) {
            if (g.isle[i] !== 0 && !g.wet[i]) { land = -1; break; }
            if (g.buildable[i] && g.isle[i] === 0 && this.open[i] === OPEN.none) land++;
            if (dDown[i]! <= RULES.harbourFromDowntown) { land = -1; break; }
          }
          if (land < r.w * r.h * 0.75) continue;
          let sea = 0;
          for (let s = 1; s <= 6; s++) {
            for (let a = 0; a < along; a++) {
              const q = dx !== 0 ? { x: (dx > 0 ? r.x + r.w - 1 : r.x) + dx * s, y: r.y + a } : { x: r.x + a, y: (dy > 0 ? r.y + r.h - 1 : r.y) + dy * s };
              if (g.inside(q) && g.sea[g.at(q)]) sea++;
            }
          }
          if (sea < along * 6 * 0.8) continue;
          const homes = cells.filter((i) => this.is(i, HOMES)).length;
          const score = sea + land - Math.min(dInd[cells[0]!]!, 30) * 2 - homes * 3;
          if (score > top) [best, top] = [{ kind: 'harbour', rect: r, facing: dir }, score];
        }
      }
    }
    if (best) {
      this.reserve(best);
      for (const i of g.cellsOf(best.rect)!) if (g.wet[i]) this.open[i] = OPEN.none; // the water stays water
    } else this.missing.push('harbour');
  }

  private airport(dDown: Float64Array, dHomes: Float64Array): void {
    const g = this.g, [long, wide] = SITE_SIZE.airport;
    let best: Site | undefined, top = -Infinity;
    for (const across of [true, false]) {
      const rw = across ? long : wide, rh = across ? wide : long;
      for (let y = 0; y + rh <= g.rows; y += 2) {
        for (let x = 0; x + rw <= g.cols; x += 2) {
          const r = { x, y, w: rw, h: rh };
          const cells = g.cellsOf(r)!;
          let ok = true, nearest = Infinity;
          for (const i of cells) {
            if (!this.free(i) || this.is(i, [...HOMES, 'industrial', 'downtown']) || dDown[i]! <= RULES.airportFromDowntown) { ok = false; break; }
            nearest = Math.min(nearest, dHomes[i]!);
          }
          if (!ok) continue;
          // The runway: along the middle; its line, 25 cells out past each end, misses downtown by 10.
          const mid = across ? y + Math.floor(rh / 2) : x + Math.floor(rw / 2);
          const a = across ? { x, y: mid } : { x: mid, y }, b = across ? { x: x + rw - 1, y: mid } : { x: mid, y: y + rh - 1 };
          const ux = across ? 1 : 0, uy = across ? 0 : 1;
          let clear = true;
          for (let s = 1; s <= 25 && clear; s++) {
            for (const [p, sign] of [[a, -1], [b, 1]] as const) {
              const q = { x: p.x + ux * s * sign, y: p.y + uy * s * sign };
              if (g.inside(q) && dDown[g.at(q)]! <= 10) clear = false;
            }
          }
          if (!clear) continue;
          const isle = g.isle[cells[0]!]!;
          const score = Math.min(nearest, 20) + (isle !== 0 ? 15 : 0) - dist(a, this.centres[0]!.cell) * 0.05;
          if (score > top) [best, top] = [{ kind: 'airport', rect: r, runway: [a, b] }, score];
        }
      }
    }
    if (best) this.reserve(best);
    else this.missing.push('airport');
  }

  // ---- Open land ---------------------------------------------------------------

  // Beaches along the coast of the countryside, then forests over farmland until a quarter to a
  // third of the land is natural (hills and green belts count).
  private keepNatural(): void {
    const g = this.g, n = g.cols * g.rows;
    const sea = g.distanceTo((i) => g.sea[i] === 1);
    for (let i = 0; i < n; i++) if (this.is(i, ['farmland']) && this.open[i] === OPEN.none && sea[i]! <= 1) this.open[i] = OPEN.natural;
    const target = (NATURAL_SHARE[0] + NATURAL_SHARE[1]) / 2;
    const wood = new Float64Array(n);
    const farms: number[] = [];
    for (let i = 0; i < n; i++) {
      if (!this.is(i, ['farmland']) || this.open[i] !== OPEN.none) continue;
      const p = g.point(i);
      wood[i] = noise(p.x / 9, p.y / 9, this.seed + 107) * 0.8 + noise(p.x / 3, p.y / 3, this.seed + 109) * 0.2;
      farms.push(i);
    }
    let land = 0, natural = 0;
    for (let i = 0; i < n; i++) {
      if (!g.isLand(i)) continue;
      land++;
      if (this.open[i] === OPEN.natural || this.open[i] === OPEN.buffer) natural++;
    }
    farms.sort((a, b) => wood[a]! - wood[b]!);
    for (const i of farms) {
      if (natural >= target * land) break;
      this.open[i] = OPEN.natural;
      natural++;
    }
  }

  // ---- Roads and rail ----------------------------------------------------------

  // Where a site meets the road: the free land cell next to it nearest the main centre.
  private doorOf(site: Site): Point | undefined {
    const g = this.g, r = site.rect, main = this.centres[0]!.cell;
    let best: Point | undefined, least = Infinity;
    for (let y = r.y - 1; y <= r.y + r.h; y++) {
      for (let x = r.x - 1; x <= r.x + r.w; x++) {
        const inside = x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
        const p = { x, y };
        if (inside || !g.canBuild(p) || this.open[g.at(p)] === OPEN.reserved || this.open[g.at(p)] === OPEN.park) continue; // park: the trees opposite a stadium's ways in
        const d = dist(p, main);
        if (d < least) [best, least] = [p, d];
      }
    }
    return best;
  }

  private mainRoads(): void {
    const g = this.g;
    // Freight keeps out of neighbourhoods where it can.
    const freight = (i: number) => (this.is(i, HOMES) ? 4 : 0);
    // Radials from each city centre, and a ring road where the suburbs meet the outskirts.
    for (const c of this.centres.filter((c) => c.size >= 0.45)) {
      const ring: Point[] = [];
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + noise(c.cell.x, k, this.seed + 113) * 0.3;
        const reach = (r: number) => {
          for (let d = r; d > 2; d--) {
            const p = { x: Math.round(c.cell.x + Math.cos(a) * d), y: Math.round(c.cell.y + Math.sin(a) * d) };
            if (g.canBuild(p) && g.isle[g.at(p)] === c.isle && this.owner[g.at(p)] === this.centres.indexOf(c) && this.open[g.at(p)] !== OPEN.reserved && this.open[g.at(p)] !== OPEN.park) return p;
          }
          return undefined;
        };
        const far = reach(RING[4]! * c.size), mid = reach(RING[3]! * c.size);
        if (far) g.lay(g.route(c.cell, [far], SHORT_WATER), ROAD.main);
        if (mid) ring.push(mid);
      }
      ring.forEach((p, k) => { if (ring.length > 2) g.lay(g.route(p, [ring[(k + 1) % ring.length]!], SHORT_WATER, freight), ROAD.main); });
    }
    // A street all round the stadium and its car parks.
    const ground = this.sites.find((s) => s.kind === 'stadium');
    if (ground) for (const i of this.roundOf(ground.rect)!) g.road[i] ||= ROAD.street;
    // Then every centre, village and site joined to the network, nearest first.
    const targets: Point[] = [...this.centres.slice(1).map((c) => c.cell), ...this.villages];
    for (const s of this.sites) {
      const door = this.doorOf(s);
      if (door) targets.push(door);
    }
    const isles = islesOf(this.world).length;
    for (let isle = 0; isle < isles; isle++) {
      const mine = targets.filter((p) => g.isle[g.at(p)] === isle);
      const start = isle === 0 ? this.centres[0]!.cell : mine.shift();
      if (!start) continue;
      const net = () => {
        const out: Point[] = [start];
        g.road.forEach((r, i) => { if (r === ROAD.main && g.isle[i] === isle && !g.wet[i]) out.push(g.point(i)); });
        return out;
      };
      for (const p of mine.sort((a, b) => dist(a, start) - dist(b, start))) {
        g.lay(g.route(p, net(), SHORT_WATER, freight) ?? g.route(p, net(), LONGEST_BRIDGE, freight), ROAD.main);
      }
    }
  }

  // The railway (designed by syntherat, 2026-12-20). Every passenger line is a loop of its own: it
  // leaves Central from one end of its own platform, runs out to its places (the airport, another
  // town, a village, a far part of the island), turns there and comes back another way into the
  // other end of the same platform, so its trains always run forward. Central is the junction:
  // platform tracks side by side, the lines fanning in from both ends. Other islands are reached
  // over straight rail bridges at their narrowest crossings. Track is smoothed into straight runs
  // and curves no tighter than RAIL.radius. A freight line runs from the harbour's coast through
  // the freight yard into the network.
  private railway(outside: Point[]): RailLine[] {
    const g = this.g, central = this.central;
    if (!central) return [];
    central.name = 'Central';
    const main = this.centres[0]!;
    const c = central.rect, across = c.w >= c.h; // platforms run along the longer side
    const platforms = across ? c.h : c.w;
    const from = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
    const angleOf = (p: Point) => Math.atan2(p.y - from.y, p.x - from.x);
    const homeIsle = g.isle[g.at(c)]!;
    const edge = (i: number) => {
      const p = g.point(i);
      return STEPS.some(([, dx, dy]) => {
        const q = { x: p.x + dx, y: p.y + dy };
        return g.inside(q) && this.zone[g.at(q)] !== this.zone[i];
      });
    };
    // share: what running on track already laid costs; lines keep apart rather than run together.
    const costWith = (share: number) => (i: number) => Math.max(-0.6, (this.is(i, ['downtown']) ? 6 : 0) + (this.is(i, HOMES) ? 2 : 0) + (g.road[i] && !g.rail[i] ? 3 : 0) - (edge(i) ? 0.5 : 0) + (g.rail[i] ? share : 0) + (this.low[i]! > 1 ? 40 : 0)); // no train passes under a plane that touches down
    const near = (p: Point, r: number) => {
      const out: Point[] = [];
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (g.canBuild(q) && !g.blocked[g.at(q)]) out.push(q);
      }
      return out;
    };
    // The narrowest straight crossings of open water from the island to land the railway can reach.
    const crossings = (isle: number): { near: Point; far: Point; cells: Point[] }[] => {
      const found: { near: Point; far: Point; cells: Point[]; score: number }[] = [];
      for (let i = 0; i < g.cols * g.rows; i++) {
        if (!g.buildable[i] || g.isle[i] !== isle || (g.blocked[i] && !g.rail[i])) continue;
        const p = g.point(i);
        for (const [dx, dy] of HEAD) { // the four compass directions and the four diagonals
          const cells: Point[] = [p];
          for (let k = 1; k * Math.hypot(dx, dy) <= RAIL.bridge + 1; k++) {
            const q = { x: p.x + dx * k, y: p.y + dy * k };
            if (!g.inside(q)) break;
            cells.push(q);
            const j = g.at(q);
            if (g.wet[j] || !g.buildable[j] || g.isle[j] === isle) continue; // water, rough shore, or the island's own spits: the viaduct spans them
            // Ground to run straight on past both ends (no sea), so the track can curve away.
            const onLand = (from: Point, sx: number, sy: number) => {
              for (let t = 1; t <= RAIL.straight + 1; t++) {
                const r = { x: from.x + sx * t, y: from.y + sy * t };
                if (!g.inside(r) || g.sea[g.at(r)] || (g.blocked[g.at(r)] && !g.rail[g.at(r)])) return false;
              }
              return true;
            };
            if (k > 2 && (!g.blocked[j] || g.rail[j]) && g.isle[j] === homeIsle && onLand(q, dx, dy) && onLand(p, -dx, -dy)) { // from the home island, where the track can get to it
              found.push({ near: q, far: p, cells: cells.reverse(), score: k * Math.hypot(dx, dy) * 10 + (g.isle[j] === homeIsle ? 0 : 40) + dist(q, from) * 0.05 });
            }
            break;
          }
        }
      }
      found.sort((a, b) => a.score - b.score);
      const picked: typeof found = [];
      for (const f of found) if (picked.length < 4 && picked.every((o) => dist(o.near, f.near) > 8)) picked.push(f);
      return picked;
    };

    // Open land all round a cell, so track can pass it on a curve.
    const clearAround = (p: Point, r: number) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (!g.canBuild(q) || (g.blocked[g.at(q)] && !g.rail[g.at(q)])) return false;
      }
      return true;
    };
    // Where each line goes: the airport, every other town, villages, far points of the island.
    type End = { at: Point; goals: Point[]; isle: number; rank: number; name?: string; colour?: string };
    const ends: End[] = [];
    const airport = this.sites.find((s) => s.kind === 'airport');
    if (airport) {
      const r = airport.rect, goals: Point[] = [];
      for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
        const p = { x, y };
        if ((x < r.x || y < r.y || x >= r.x + r.w || y >= r.y + r.h) && g.canBuild(p) && !g.blocked[g.at(p)]) goals.push(p);
      }
      // The line turns on a loop beside the terminal: the airport's side facing the city.
      if (goals.length) {
        const middle = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
        const door = goals.reduce((a, b) => (dist(b, from) < dist(a, from) ? b : a));
        const len = dist(door, middle) || 1;
        const at = { x: Math.round(door.x + ((door.x - middle.x) / len) * 8), y: Math.round(door.y + ((door.y - middle.y) / len) * 8) };
        ends.push({ at: g.canBuild(at) ? at : door, goals: [door], isle: g.isle[g.at(door)]!, rank: -1, name: 'Airport Express', colour: '#8f3985' });
      }
    }
    for (const t of this.centres.slice(1)) {
      const goals = near(t.cell, 3);
      if (goals.length) ends.push({ at: t.cell, goals, isle: t.isle, rank: 0 });
    }
    for (const v of this.villages) {
      const goals = near(v, 2);
      if (goals.length && g.isle[g.at(v)] === homeIsle) ends.push({ at: v, goals, isle: homeIsle, rank: 1 });
    }
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + noise(k, 3, this.seed + 137) * 0.3;
      let far: Point | undefined;
      for (let d = RING[3]! * main.size + 6; d < 120; d++) {
        const p = { x: Math.round(main.cell.x + Math.cos(a) * d), y: Math.round(main.cell.y + Math.sin(a) * d) };
        if (!g.inside(p)) break;
        if (g.canBuild(p) && !g.blocked[g.at(p)] && g.isle[g.at(p)] === homeIsle && clearAround(p, 4)) far = p; // room to turn round
      }
      if (far) ends.push({ at: far, goals: [far], isle: homeIsle, rank: 2 });
    }
    const always = ends.filter((e) => e.rank <= 0).length; // the airport and every other town always get a line
    const want = Math.max(2, Math.round(main.size * 4) + (this.flavour === 'metro' ? 1 : 0)) + always;
    const gapOf = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const chosen: End[] = [];
    for (const e of ends.sort((a, b) => a.rank - b.rank || dist(b.at, from) - dist(a.at, from))) {
      if (chosen.length >= want) break;
      if (e.rank > 0 && chosen.some((o) => gapOf(angleOf(o.at), angleOf(e.at)) < (Math.PI * 2) / (want + 1) || (o.rank === -1 && dist(o.at, e.at) < 30))) continue; // not where another line already turns
      chosen.push(e);
    }

    // Out one way, back another: through a point either side of the straight way there.
    const aside = (towards: Point, turn: number): Point | undefined => {
      const a = angleOf(towards) + turn, d = Math.max(14, dist(towards, from) * 0.55);
      for (let r = 0; r <= 5; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const p = { x: Math.round(from.x + Math.cos(a) * d) + dx, y: Math.round(from.y + Math.sin(a) * d) + dy };
          if (g.canBuild(p) && !g.blocked[g.at(p)] && g.isle[g.at(p)] === homeIsle && dist(p, from) > 10 && clearAround(p, 2)) return p;
        }
      }
      return undefined;
    };
    // The two ends of a platform track: the cell just outside the station at each end.
    const throat = (k: number): [Point, Point, Point[]] => {
      const row = k % platforms;
      const cells: Point[] = [];
      for (let t = 0; t < (across ? c.w : c.h); t++) cells.push(across ? { x: c.x + t, y: c.y + row } : { x: c.x + row, y: c.y + t });
      const before = across ? { x: c.x - 1, y: c.y + row } : { x: c.x + row, y: c.y - 1 };
      const after = across ? { x: c.x + c.w, y: c.y + row } : { x: c.x + row, y: c.y + c.h };
      return [before, after, cells];
    };

    const COLOURS: [string, string][] = [['Red', '#d7263d'], ['Blue', '#2e86ab'], ['Green', '#3a7d44'], ['Orange', '#f46036'], ['Teal', '#1b998b'], ['Pink', '#e56399']];
    let colour = 0;
    const lines: RailLine[] = [];
    // Platforms whose track can leave the station at both ends.
    const straightRoom = (p: Point, sign: number) => {
      let n = 0;
      for (let q = p; n <= RAIL.straight + 2 && g.canBuild(q) && this.open[g.at(q)] !== OPEN.reserved; q = across ? { x: q.x + sign, y: q.y } : { x: q.x, y: q.y + sign }) n++;
      return n;
    };
    const roomAt = (k: number) => {
      const [a, b] = throat(k);
      return Math.min(straightRoom(a, -1), straightRoom(b, 1));
    };
    let usable = Array.from({ length: platforms }, (_, k) => k).filter((k) => roomAt(k) > RAIL.straight + 1);
    if (usable.length === 0) usable = Array.from({ length: platforms }, (_, k) => k).filter((k) => roomAt(k) > 0);
    if (usable.length === 0) return [];
    // Lines on the top or left platforms go out that way: the further a destination lies to that
    // side, the nearer its platform to it, so the tracks fan out without crossing near the station.
    const sideOf = (e: End) => (across ? e.at.y - from.y : e.at.x - from.x);
    chosen.sort((a, b) => sideOf(a) - sideOf(b));
    // Track can only turn 45 degrees at a time, after RAIL.straight cells straight (Grid.railRoute):
    // the line keeps its heading from leg to leg, so its curves stay wide everywhere.
    const L = RAIL.straight, share = costWith(6);
    const states = new Map<RailLine, RailState[]>();
    const mark = (cells: Point[]) => { for (const p of cells) { g.rail[g.at(p)] = 1; g.blocked[g.at(p)] = 1; } };
    const axisHead = (sign: number) => (across ? headingOf(sign, 0) : headingOf(0, sign));
    chosen.forEach((e, k) => {
      const platform = usable[Math.min(usable.length - 1, Math.floor((k * usable.length) / Math.max(1, chosen.length)))]!;
      const [before, after, cells] = throat(platform);
      // Leave from the end nearer the destination; come back into the other, running the same way.
      const [exit, entry, along] = dist(after, e.at) <= dist(before, e.at) ? [after, before, cells] : [before, after, [...cells].reverse()];
      const sign = across ? Math.sign(exit.x - along[0]!.x) : Math.sign(exit.y - along[0]!.y);
      const head = axisHead(sign);
      const spread = Math.min(0.5, 18 / Math.max(1, dist(e.at, from)) + 0.25);
      let out = e.isle === homeIsle ? aside(e.at, -spread) : undefined, back = e.isle === homeIsle ? aside(e.at, spread) : undefined; // an island line's bridges set its way
      if (out && back && dist(exit, out) + dist(entry, back) > dist(exit, back) + dist(entry, out)) [out, back] = [back, out];
      // Crossings that land where the track can go on to the destination (not in a pocket of the island).
      const bridges = e.isle !== homeIsle ? crossings(e.isle).filter((b) => {
        const d = { x: Math.sign(b.far.x - b.near.x), y: Math.sign(b.far.y - b.near.y) };
        return !!g.railRoute([{ p: b.far, h: headingOf(d.x, d.y), run: L }], e.goals, { straight: L, cost: () => 0, margin: 90 });
      }) : [];
      if (e.isle !== homeIsle && bridges.length === 0) return; // no crossing short enough
      // The platform first: run straight through it, then at least L cells straight out of it.
      const route: RailState[] = along.map((p, t) => ({ p, h: head, run: Math.min(t, 0) }));
      route[route.length - 1]!.run = 0;
      const laid: Point[] = [];
      // A waypoint is an area, any open cell within 3, so the track can come in the way it can turn.
      const area = (p: Point | undefined): Point[] | undefined => {
        if (!p) return undefined;
        const out: Point[] = [];
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const q = { x: p.x + dx, y: p.y + dy };
          if (dx * dx + dy * dy <= 9 && g.canBuild(q) && !g.ring.has(g.at(q)) && (!g.blocked[g.at(q)] || g.rail[g.at(q)])) out.push(q);
        }
        return out.length ? out : [p];
      };
      const go = (goals: Point[] | undefined, arrive?: number, arriveRun = 0): boolean => {
        if (!goals || goals.length === 0) return true;
        const leg = g.railRoute([route.at(-1)!], goals, { straight: L, cost: share, arrive, arriveRun });
        if (!leg) return false;
        route.push(...leg.slice(1));
        const cellsOf = g.railCells(leg);
        mark(cellsOf);
        laid.push(...cellsOf);
        return true;
      };
      const straightOver = (cellsOn: Point[]) => { // a bridge: straight on, the heading kept
        const h = headingOf(cellsOn[1]!.x - cellsOn[0]!.x, cellsOn[1]!.y - cellsOn[0]!.y);
        let run = route.at(-1)!.run;
        const start = route.length - 1;
        for (const p of cellsOn.slice(1)) { run = Math.min(run + 1, L); route.push({ p, h, run }); }
        const covered = g.railCells(route.slice(start));
        mark(covered);
        laid.push(...covered);
      };
      const bridgeHead = (cellsOn: Point[]) => headingOf(cellsOn[1]!.x - cellsOn[0]!.x, cellsOn[1]!.y - cellsOn[0]!.y);
      // One crossing only: a second track alongside it, so the line comes back on its own bridge.
      const twin = (b: { near: Point; far: Point; cells: Point[] }) => {
        const d = { x: Math.sign(b.cells[1]!.x - b.cells[0]!.x), y: Math.sign(b.cells[1]!.y - b.cells[0]!.y) };
        const side = d.x && d.y ? { x: d.x, y: 0 } : { x: -d.y, y: d.x }; // across the bridge (for a diagonal, sideways along x)
        for (const off of [2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
          const cellsOn = b.cells.map((p) => ({ x: p.x + side.x * off, y: p.y + side.y * off }));
          const [n0, f0] = [cellsOn[0]!, cellsOn.at(-1)!];
          if (!cellsOn.every((p) => g.inside(p))) continue;
          if (!g.canBuild(n0) || !g.canBuild(f0) || (g.blocked[g.at(n0)] && !g.rail[g.at(n0)]) || (g.blocked[g.at(f0)] && !g.rail[g.at(f0)])) continue;
          if (g.isle[g.at(n0)] !== g.isle[g.at(b.near)] || g.isle[g.at(f0)] !== g.isle[g.at(b.far)]) continue;
          if (cellsOn.slice(1, -1).some((p) => g.blocked[g.at(p)] && !g.rail[g.at(p)])) continue;
          return { near: n0, far: f0, cells: cellsOn };
        }
        return undefined;
      };
      // A turning loop round the destination: in on one side, round the far side, out the other.
      const balloon = (prev: Point): Point[][] => {
        const len = dist(prev, e.at) || 1;
        const u = { x: (e.at.x - prev.x) / len, y: (e.at.y - prev.y) / len };
        const spot = (x: number, y: number): Point | undefined => {
          for (let r = 0; r <= 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            const q = { x: Math.round(x) + dx, y: Math.round(y) + dy };
            if (g.canBuild(q) && !g.blocked[g.at(q)] && !g.ring.has(g.at(q)) && g.isle[g.at(q)] === e.isle && clearAround(q, 4)) return q; // room to curve through
          }
          return undefined;
        };
        // Round the destination, or if the coast is too close, a little way inland towards Central.
        const toCentral = dist(e.at, from) || 1;
        for (const shift of [0, 4, 8, 12]) {
        const at = { x: e.at.x + ((from.x - e.at.x) / toCentral) * shift, y: e.at.y + ((from.y - e.at.y) / toCentral) * shift };
        for (const scale of [1, 1.3, 0.8, 1.6]) {
          for (const twist of [0, 0.5, -0.5, 1, -1]) {
            const c = Math.cos(twist), sn = Math.sin(twist);
            const U = { x: u.x * c - u.y * sn, y: u.x * sn + u.y * c }, N = { x: -U.y, y: U.x }, r = 8 * scale;
            const pts = [spot(at.x + N.x * r, at.y + N.y * r), spot(at.x + U.x * r, at.y + U.y * r), spot(at.x - N.x * r, at.y - N.y * r)];
            if (!pts.every(Boolean)) continue;
            const [p0, p1, p2] = pts as Point[];
            if (dist(p0!, p2!) < r * 1.2 || dist(p0!, p1!) < r * 0.8 || dist(p1!, p2!) < r * 0.8) continue;
            return pts.map((q) => [q!]);
          }
        }
        }
        return [e.goals];
      };
      let ok = go(area(out)) || go(undefined);
      let home: { near: Point; far: Point; cells: Point[] } | undefined;
      let homes: { near: Point; far: Point; cells: Point[] }[] = [];
      if (ok && bridges.length) {
        ok = false;
        // Home over a crossing whose landing leads back to Central for curve-limited track.
        const leadsHome = (o: { near: Point; cells: Point[] } | undefined) => {
          if (!o) return false;
          const rev = [...o.cells].reverse();
          return !!g.railRoute([{ p: o.near, h: bridgeHead(rev), run: L }], [entry], { straight: L, cost: share, arrive: head, arriveRun: L, margin: 80 });
        };
        for (const b of bridges) {
          // Back over another crossing, a twin alongside, or the other track of the same viaduct.
          homes = [...bridges.filter((o) => o !== b), twin(b), b].filter((o): o is NonNullable<typeof o> => !!o && leadsHome(o));
          home = homes[0]; // checked before any track is laid
          if (!home || !go([b.near], bridgeHead(b.cells))) continue;
          straightOver(b.cells);
          ok = true;
          break;
        }
      }
      let used: Point[][] = [];
      if (ok) { used = balloon(route.at(-1)!.p); ok = used.every((to) => go(to.length === 1 ? area(to[0]) : to)); }
      if (ok && home) {
        ok = false;
        for (const h of homes) {
          const reversed = [...h.cells].reverse();
          if (!go([h.far], bridgeHead(reversed))) continue;
          straightOver(reversed);
          ok = true;
          break;
        }
      }
      if (ok && back && !bridges.length) ok = go(area(back));
      if (ok) ok = go([entry], head, L); // straight into the platform's other end
      if (!ok) {
        const kept = new Set(lines.flatMap((l) => l.path.map((p) => g.at(p))));
        for (const p of laid) if (!kept.has(g.at(p)) && !this.inCentral(g.at(p))) { g.rail[g.at(p)] = 0; g.blocked[g.at(p)] = 0; }
        return;
      }
      for (const p of along) g.rail[g.at(p)] = 1; // its platform track
      const [hue, code] = e.name ? [e.name, e.colour!] : COLOURS[colour++ % COLOURS.length]!;
      const line: RailLine = { name: e.name ?? `${hue} Line`, colour: code, kind: 'loop', path: g.railCells(route), curve: [], radius: 0, platform, tracks: this.rail.double || e.rank === -1 ? 2 : 1, stops: [] };
      lines.push(line);
      states.set(line, route);
    });
    // Freight: from the coast where the outside road leaves, straight through the freight yard, into the network.
    const yard = this.sites.find((s) => s.kind === 'freightYard');
    if (yard) {
      const coast = outside.find((p) => g.isLand(g.at(p)) && !g.isLand(g.at({ x: p.x + Math.sign((outside.at(-1)?.x ?? p.x) - p.x), y: p.y + Math.sign((outside.at(-1)?.y ?? p.y) - p.y) })));
      const r = yard.rect, long = r.w >= r.h;
      const mid = long ? r.y + Math.floor(r.h / 2) : r.x + Math.floor(r.w / 2);
      const siding: Point[] = [];
      for (let t = 0; t < (long ? r.w : r.h); t++) siding.push(long ? { x: r.x + t, y: mid } : { x: mid, y: r.y + t });
      const endA = long ? { x: r.x - 1, y: mid } : { x: mid, y: r.y - 1 }, endB = long ? { x: r.x + r.w, y: mid } : { x: mid, y: r.y + r.h };
      const [inEnd, , along] = coast && dist(coast, endA) <= dist(coast, endB) ? [endA, endB, siding] : [endB, endA, [...siding].reverse()];
      const inHead = headingOf(along[1]!.x - along[0]!.x, along[1]!.y - along[0]!.y);
      const route: RailState[] = [];
      if (coast) {
        const leg = g.railRoute(HEAD.map((_, h) => ({ p: coast, h, run: 0 })), [inEnd], { straight: L, cost: share, arrive: inHead, arriveRun: L });
        if (leg) { route.push(...leg); mark(g.railCells(leg)); }
      }
      let run = route.at(-1)?.run ?? L;
      for (const p of along) { run = Math.min(run + 1, L); route.push({ p, h: inHead, run }); }
      mark(along);
      // Onward into the passenger network, never back over its own track.
      const others: Point[] = [];
      for (const l of lines) for (const p of l.path) if (!this.inCentral(g.at(p))) others.push(p);
      const own = new Set(g.railCells(route).map((p) => g.at(p)));
      for (const i of own) g.rail[i] = 0;
      const onward = others.length ? g.railRoute([route.at(-1)!], others, { straight: L, cost: costWith(-0.6), arriveRun: L }) : undefined;
      for (const i of own) { g.rail[i] = 1; g.blocked[i] = 1; }
      if (onward) { route.push(...onward.slice(1)); mark(g.railCells(onward)); }
      else {
        // No way to join the network: no freight line, and its track goes.
        const kept = new Set(lines.flatMap((l) => l.path.map((p) => g.at(p))));
        for (const i of own) if (!kept.has(i)) { g.rail[i] = 0; if (this.open[i] !== OPEN.reserved) g.blocked[i] = 0; }
        route.length = 0;
      }
      if (route.length > 1) {
        const line: RailLine = { name: 'Harbour Freight', colour: '#5b4636', kind: 'freight', path: g.railCells(route), curve: [], radius: 0, tracks: 1, stops: [this.sites.indexOf(yard)] };
        lines.push(line);
        states.set(line, route);
      }
    }
    this.smooth(lines, states);
    this.stations(lines, central);
    return lines;
  }

  private inCentral(i: number): boolean {
    const c = this.central?.rect;
    if (!c) return false;
    const x = i % this.g.cols, y = Math.floor(i / this.g.cols);
    return x >= c.x && y >= c.y && x < c.x + c.w && y < c.y + c.h;
  }

  // The centre line of each line: straight runs between its routed turns, each turn rounded with
  // the widest arc its runs leave room for (at most RAIL.wide). Turns are 45 degrees and at least
  // RAIL.straight cells apart (Grid.railRoute), so no arc is tighter than RAIL.radius.
  private smooth(lines: RailLine[], states: Map<RailLine, RailState[]>): void {
    const centre = (p: Point) => ({ x: p.x + 0.5, y: p.y + 0.5 });
    for (const line of lines) {
      const route = states.get(line) ?? [];
      if (route.length < 2) { line.curve = route.map((s) => centre(s.p)); line.radius = RAIL.wide; continue; }
      // Corners: where the heading changes, at the cell before the change.
      const corners: Point[] = [centre(route[0]!.p)];
      for (let k = 1; k < route.length; k++) if (route[k]!.h !== route[k - 1]!.h) corners.push(centre(route[k - 1]!.p));
      corners.push(centre(route.at(-1)!.p));
      const curve: Point[] = [corners[0]!];
      let radius = RAIL.wide;
      for (let k = 1; k < corners.length - 1; k++) {
        const a = corners[k - 1]!, v = corners[k]!, b = corners[k + 1]!;
        const turn = turnAt(a, v, b);
        if (turn < 0.02) { curve.push(v); continue; }
        const room = Math.min(dist(a, v) * (k === 1 ? 1 : 0.5), dist(v, b) * (k === corners.length - 2 ? 1 : 0.5));
        const r = Math.min(RAIL.wide, room / Math.tan(turn / 2));
        radius = Math.min(radius, r);
        curve.push(...arcAt(a, v, b, r));
      }
      curve.push(corners.at(-1)!);
      line.curve = curve;
      line.radius = Math.round(radius * 10) / 10;
    }
  }

  // Stations along each line: shared where lines cross or meet (an interchange), otherwise one
  // every RAIL.every cells of track, never nearer than RAIL.apart to another, and one at each end.
  private stations(lines: RailLine[], central: Site): void {
    const g = this.g;
    const middle = (s: Site) => ({ x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2 });
    const stations = () => this.sites.filter((s) => s.kind === 'station');
    const fits = (p: Point, interchange = false): Site | undefined => {
      const [sw, sh] = interchange ? this.rail.interchange : this.rail.station;
      const sizes: [number, number][] = [[sw, sh], [sh, sw], [3, 2], [2, 3]];
      for (const [w, h] of sizes) {
        for (let dy = -h; dy <= 1; dy++) for (let dx = -w; dx <= 1; dx++) {
          const r = { x: p.x + dx, y: p.y + dy, w, h };
          const cells = g.cellsOf(r);
          if (!cells || !cells.every((i) => g.buildable[i] && this.open[i] === OPEN.none && !g.rail[i] && !g.road[i] && !this.low[i])) continue;
          const touches = cells.some((i) => STEPS.some(([, sx, sy]) => {
            const q = { x: (i % g.cols) + sx, y: Math.floor(i / g.cols) + sy };
            return g.inside(q) && g.rail[g.at(q)];
          }));
          if (touches) return { kind: 'station', rect: r, platforms: Math.min(w, h) };
        }
      }
      return undefined;
    };
    const stop = (line: RailLine, s: Site) => {
      const k = this.sites.indexOf(s);
      if (line.stops.at(-1) !== k && !(line.kind === 'loop' && line.stops[0] === k)) line.stops.push(k);
    };
    const shared = new Map<number, number>(); // track cell -> how many lines use it
    for (const l of lines) for (const p of new Set(l.path.map((q) => g.at(q)))) shared.set(p, (shared.get(p) ?? 0) + 1);
    const numbers = new Map<string, number>();
    const landmarks = this.sites.filter((s) => ['airport', 'university', 'stadium', 'hospital', 'harbour'].includes(s.kind));
    const LANDMARK: Partial<Record<SiteKind, string>> = { airport: 'Airport', university: 'University', stadium: 'Stadium', hospital: 'Hospital', harbour: 'Harbour' };
    const nameFor = (line: RailLine, p: Point) => {
      const by = landmarks.find((l) => dist(middle(l), p) <= 9 && !stations().some((s) => s.name === LANDMARK[l.kind]));
      if (by) return LANDMARK[by.kind]!;
      const short = line.name.replace(/ (Line|Express)$/, '');
      const k = (numbers.get(short) ?? 0) + 1;
      numbers.set(short, k);
      return `${short} ${k}`;
    };
    for (const line of lines.filter((l) => l.kind !== 'freight')) {
      let run = 0;
      line.path.forEach((p, k) => {
        run++;
        const here = stations().find((s) => p.x >= s.rect.x - 1 && p.y >= s.rect.y - 1 && p.x <= s.rect.x + s.rect.w && p.y <= s.rect.y + s.rect.h); // a station by this track
        if (here) { stop(line, here); run = 0; return; }
        const last = k === line.path.length - 1, interchange = (shared.get(g.at(p)) ?? 0) > 1;
        if (!(run >= RAIL.every || last || (interchange && run >= RAIL.apart / 2))) return;
        if (stations().some((s) => dist(middle(s), p) < RAIL.apart)) return;
        const site = fits(p, interchange);
        if (!site || stations().some((s) => dist(middle(s), middle(site)) < RAIL.apart)) return;
        site.name = nameFor(line, p);
        this.reserve(site);
        stop(line, site);
        run = 0;
      });
    }
    for (const s of stations()) if (s !== central && !s.name) s.name = 'Station';
    // A passenger line with fewer than two stops is no route: its track goes, unless another line uses it.
    for (const line of lines.filter((l) => l.kind !== 'freight' && l.stops.length < 2)) {
      lines.splice(lines.indexOf(line), 1);
      const kept = new Set(lines.flatMap((l) => l.path.map((p) => g.at(p))));
      for (const p of line.path) if (!kept.has(g.at(p))) { g.rail[g.at(p)] = 0; g.blocked[g.at(p)] = 0; }
    }
  }

  // Every station gets a street to its door, if none passes it.
  private joinStations(): void {
    const g = this.g;
    for (const s of this.sites.filter((s) => s.kind === 'station')) {
      const r = s.rect, ring: Point[] = [];
      for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
        if (x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h) continue;
        if (g.inside({ x, y })) ring.push({ x, y });
      }
      if (ring.some((p) => g.road[g.at(p)])) continue;
      const roads: Point[] = [];
      g.road.forEach((v, i) => { if (v && g.isle[i] === g.isle[g.at({ x: r.x, y: r.y })]) roads.push(g.point(i)); });
      g.rail.forEach((v, i) => { if (v && this.open[i] !== OPEN.reserved) g.blocked[i] = 0; }); // a level crossing if it must, never in a site
      for (const p of ring.filter((p) => g.canBuild(p) && !g.blocked[g.at(p)])) {
        const path = g.route(p, roads, SHORT_WATER, (i) => (g.rail[i] ? 6 : 0));
        if (path) { for (const q of path) if (!g.road[g.at(q)]) g.road[g.at(q)] = ROAD.street; break; }
      }
      g.rail.forEach((v, i) => { if (v) g.blocked[i] = 1; });
    }
  }

  // Streets: each zone's lattice, lined up from the main centre, less some dropped stretches.
  private streets(): void {
    const g = this.g, o = this.centres[0]!.cell;
    const ok = (p: Point) => g.canBuild(p) && this.zone[g.at(p)]! >= 0 && this.open[g.at(p)] === OPEN.none && !g.blocked[g.at(p)];
    for (const across of [true, false]) {
      const lines = across ? g.rows : g.cols, length = across ? g.cols : g.rows;
      for (let l = 0; l < lines; l++) {
        let stretch: Point[] = [];
        const finish = () => {
          if (stretch.length > 0) {
            const z = this.zoneOf(g.at(stretch[0]!))!;
            if (noise(stretch[0]!.x, stretch[0]!.y, this.seed + (across ? 73 : 79)) >= STREETS[z].drop) {
              for (const p of stretch) g.road[g.at(p)] = Math.max(g.road[g.at(p)]!, z === 'farmland' ? ROAD.lane : ROAD.street);
            }
          }
          stretch = [];
        };
        for (let k = 0; k < length; k++) {
          const p = across ? { x: k, y: l } : { x: l, y: k };
          const z = ok(p) ? this.zoneOf(g.at(p))! : undefined;
          const every = z ? STREETS[z].every : 0;
          if (!z || ((across ? l - o.y : l - o.x) % every + every) % every !== 0 || (stretch.length > 0 && this.zoneOf(g.at(stretch[0]!)) !== z)) {
            finish();
            if (!z || ((across ? l - o.y : l - o.x) % every + every) % every !== 0) continue;
          }
          stretch.push(p);
          const crossing = (((across ? p.x - o.x : p.y - o.y) % every) + every) % every === 0;
          if (crossing && stretch.length > 1) { finish(); stretch.push(p); }
        }
        finish();
      }
    }
  }

  // Streets that ran up to the trees across from a stadium's car parks go, back to the last crossing.
  private dropStubs(): void {
    const g = this.g, ground = this.sites.find((s) => s.kind === 'stadium');
    const beside = (i: number) => { const p = g.point(i); return STEPS.map(([, dx, dy]) => ({ x: p.x + dx, y: p.y + dy })).filter((q) => g.inside(q)).map((q) => g.at(q)); };
    for (const from of ground ? opposite(ground.rect).flatMap((r) => g.cellsOf(r) ?? []).flatMap(beside) : [])
      for (let i: number | undefined = from; i !== undefined && g.road[i] && g.road[i] !== ROAD.main;) {
        const on: number[] = beside(i).filter((j) => g.road[j]);
        if (on.length > 1) break;
        g.road[i] = ROAD.none;
        i = on[0];
      }
  }

  // Roads that don't join up: a street network cut off (by hills, the railway or a green belt)
  // gets a road linking it to the rest, crossing the railway on the level if it must; what still
  // can't be reached goes. In the end every road reaches the outside road (over bridges), or on
  // an island left for a ferry, that island's largest street network (approved 2026-12-21: the
  // other pieces there are joined to it or dropped by the same rule as on the home island).
  private dropUnjoined(outside: Point[], ferried: number[]): void {
    const g = this.g, n = g.cols * g.rows;
    const byShip = new Set(ferried);
    const mains: number[] = [];
    {
      const piece = new Uint8Array(n), best = new Map<number, number[]>();
      for (let i = 0; i < n; i++) {
        if (!g.road[i] || piece[i] || !byShip.has(g.isle[i]!)) continue;
        const cells = [i];
        piece[i] = 1;
        for (let head = 0; head < cells.length; head++) {
          const p = g.point(cells[head]!);
          for (const [, dx, dy] of STEPS) {
            const q = { x: p.x + dx, y: p.y + dy };
            if (!g.inside(q)) continue;
            const j = g.at(q);
            if (g.road[j] && !piece[j]) { piece[j] = 1; cells.push(j); }
          }
        }
        const isle = g.isle[i]!;
        if (cells.length > (best.get(isle)?.length ?? 0)) best.set(isle, cells);
      }
      for (const cells of best.values()) mains.push(cells[0]!);
    }
    const reach = () => {
      const seen = new Uint8Array(n), queue: number[] = [];
      const from = (i: number) => { if (g.road[i] && !seen[i]) { seen[i] = 1; queue.push(i); } };
      for (const p of outside) from(g.at(p));
      for (const i of mains) from(i); // an island reached by ferry keeps its largest street network
      for (let head = 0; head < queue.length; head++) {
        const p = g.point(queue[head]!);
        for (const [, dx, dy] of STEPS) {
          const q = { x: p.x + dx, y: p.y + dy };
          if (g.inside(q)) from(g.at(q));
        }
      }
      return seen;
    };
    let seen = reach();
    // The cut-off pieces, biggest first.
    const piece = new Int32Array(n).fill(-1), pieces: number[][] = [];
    for (let i = 0; i < n; i++) {
      if (!g.road[i] || seen[i] || piece[i]! >= 0) continue;
      const cells = [i];
      piece[i] = pieces.length;
      for (let head = 0; head < cells.length; head++) {
        const p = g.point(cells[head]!);
        for (const [, dx, dy] of STEPS) {
          const q = { x: p.x + dx, y: p.y + dy };
          if (!g.inside(q)) continue;
          const j = g.at(q);
          if (g.road[j] && !seen[j] && piece[j]! < 0) { piece[j] = pieces.length; cells.push(j); }
        }
      }
      pieces.push(cells);
    }
    pieces.sort((a, b) => b.length - a.length);
    const rail = (i: number) => (g.rail[i] ? 6 : 0);
    for (const cells of pieces) {
      if (cells.length < 6 || seen[cells[0]!]) continue;
      const goals: Point[] = [];
      seen.forEach((v, i) => { if (v && g.isle[i] === g.isle[cells[0]!] && !g.wet[i]) goals.push(g.point(i)); });
      if (goals.length === 0) continue;
      const start = g.point(cells.reduce((a, b) => (dist(g.point(a), this.centres[0]!.cell) < dist(g.point(b), this.centres[0]!.cell) ? a : b)));
      g.rail.forEach((r, i) => { if (r && this.open[i] !== OPEN.reserved) g.blocked[i] = 0; }); // a level crossing is allowed here, never in a site
      const path = g.route(start, goals, SHORT_WATER, rail);
      g.rail.forEach((r, i) => { if (r) g.blocked[i] = 1; });
      if (path) {
        for (const p of path) if (!g.road[g.at(p)]) g.road[g.at(p)] = ROAD.street;
        seen = reach();
      }
    }
    g.road.forEach((r, i) => { if (r && !seen[i]) g.road[i] = ROAD.none; });
  }

  private outsideRoad(): Point[] {
    const g = this.g, start = this.centres[0]!.cell;
    const options: { from: Point; dir: [number, number]; score: number }[] = [];
    for (let i = 0; i < g.cols * g.rows; i++) {
      if (!g.buildable[i] || g.isle[i] !== 0 || this.open[i] === OPEN.reserved) continue;
      const p = g.point(i);
      for (const [, dx, dy] of STEPS) {
        let len = 0, ok = true;
        for (let q = { x: p.x + dx, y: p.y + dy }; g.inside(q); q = { x: q.x + dx, y: q.y + dy }) {
          if (!g.sea[g.at(q)]) { ok = false; break; }
          len++;
        }
        if (ok && len > 0) options.push({ from: p, dir: [dx, dy], score: len + dist(p, start) * 0.15 });
      }
    }
    options.sort((a, b) => a.score - b.score);
    const best = options.find((o) => g.lay(g.route(o.from, [start], SHORT_WATER), ROAD.main)) ?? options[0];
    if (!best) return [];
    const cells: Point[] = [];
    for (let q = { ...best.from }; g.inside(q); q = { x: q.x + best.dir[0], y: q.y + best.dir[1] }) {
      cells.push(q);
      g.road[g.at(q)] = ROAD.main;
    }
    return cells;
  }

  private bridgeIsles(): { bridges: BridgeSite[]; ferried: number[] } {
    const g = this.g, start = this.centres[0]!.cell, count = islesOf(this.world).length;
    const bridges: BridgeSite[] = [], ferried: number[] = [];
    const joined = new Set([0]);
    const waiting = new Set(Array.from({ length: count - 1 }, (_, k) => k + 1));
    // The shortest bridge from a joined island to one still waiting.
    const shortest = (longest: number, wanted = (_a: number, _b: number) => true) => {
      let best: BridgeSite | undefined, bestScore = Infinity;
      for (let i = 0; i < g.cols * g.rows; i++) {
        if (!g.buildable[i] || !joined.has(g.isle[i]!) || this.open[i] === OPEN.reserved) continue;
        const p = g.point(i);
        for (const [, dx, dy] of STEPS) {
          for (let k = 1; k <= longest + 1; k++) {
            const q = { x: p.x + dx * k, y: p.y + dy * k };
            if (!g.inside(q)) break;
            const j = g.at(q);
            if (g.wet[j]) continue;
            const other = g.isle[j]!;
            if (k > 2 && g.buildable[j] && waiting.has(other) && this.open[j] !== OPEN.reserved && wanted(g.isle[i]!, other)) {
              const score = k * 10 + dist(p, start) * 0.05;
              if (score < bestScore) [best, bestScore] = [{ from: p, to: q, isles: [g.isle[i]!, other] }, score];
            }
            break;
          }
        }
      }
      return best;
    };
    // Earned bridges may be longer: between the same islands if they reach, else to another one,
    // so the town never has fewer bridges than it built.
    const longer = () => {
      if (!this.earned.length) return undefined;
      return shortest(EARNED_BRIDGE, (a, b) => this.earned.some((e) => e.includes(a) && e.includes(b)))
        ?? (bridges.length < this.earned.length ? shortest(EARNED_BRIDGE) : undefined);
    };
    while (waiting.size > 0) {
      const best = shortest(LONGEST_BRIDGE) ?? longer();
      if (!best) { for (const isle of waiting) ferried.push(isle); break; }
      bridges.push(best);
      joined.add(best.isles[1]);
      waiting.delete(best.isles[1]);
      const dx = Math.sign(best.to.x - best.from.x), dy = Math.sign(best.to.y - best.from.y);
      for (let p = { ...best.from }; ; p = { x: p.x + dx, y: p.y + dy }) {
        g.road[g.at(p)] = ROAD.main;
        if (p.x === best.to.x && p.y === best.to.y) break;
      }
      for (const end of [best.from, best.to]) {
        const isle = g.isle[g.at(end)]!;
        const goals: Point[] = [];
        g.road.forEach((r, i) => { if (r === ROAD.main && g.isle[i] === isle && !g.wet[i] && i !== g.at(end)) goals.push(g.point(i)); });
        if (goals.length) g.lay(g.route(end, goals, SHORT_WATER) ?? g.route(end, goals, LONGEST_BRIDGE), ROAD.main);
      }
    }
    return { bridges, ferried };
  }

  // The railway is laid after the road bridges and may take the same strait. The railway stays:
  // the road bridge moves to the shortest crossing between the same islands that is clear of it
  // (the nearest one, between equals).
  // With no such spot it keeps one cell clear, or shares as few cells as it can.
  private clearBridges(bridges: BridgeSite[], lines: RailLine[]): void {
    const g = this.g, track = drawnTrack({ lines, cols: g.cols });
    const far = g.distanceTo((i) => g.rail[i] === 1 || track.has(i));
    const span = (from: Point, to: Point) => {
      const n = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
      return Array.from({ length: n + 1 }, (_, k) => ({ x: from.x + Math.sign(to.x - from.x) * k, y: from.y + Math.sign(to.y - from.y) * k }));
    };
    const free = (p: Point) => g.canBuild(p) && this.open[g.at(p)] !== OPEN.reserved;
    for (const b of bridges) {
      const old = span(b.from, b.to);
      // How far off the railway, up to the rule. Below 0: minus the cells they share.
      const room = (cells: Point[]) => {
        const shared = cells.filter((p) => far[g.at(p)] === 0).length;
        return shared ? -shared : Math.min(BRIDGE_CLEAR + 1, Math.ceil(Math.min(...cells.map((p) => far[g.at(p)]!))));
      };
      const now = room(old);
      if (now > BRIDGE_CLEAR) continue;
      const longest = Math.max(LONGEST_BRIDGE, this.earned.length ? EARNED_BRIDGE : 0);
      let best: Point[] | undefined, least = Infinity, widest = now;
      for (let i = 0; i < g.cols * g.rows; i++) {
        const p = g.point(i);
        if (g.isle[i] !== b.isles[0] || !free(p)) continue;
        for (const [, dx, dy] of STEPS) {
          let k = 1;
          while (k <= longest && g.inside({ x: p.x + dx * k, y: p.y + dy * k }) && g.wet[g.at({ x: p.x + dx * k, y: p.y + dy * k })]) k++;
          const to = { x: p.x + dx * k, y: p.y + dy * k };
          if (k < 3 || !g.inside(to) || !free(to) || g.isle[g.at(to)] !== b.isles[1]) continue;
          const cells = span(p, to), gap = room(cells), score = k * 10 + dist(p, b.from);
          if (gap > widest || (best && gap === widest && score < least)) [best, least, widest] = [cells, score, gap];
        }
      }
      if (!best) continue;
      const kept = g.road.slice();
      // Only the water goes: roads on land may serve others by now.
      for (const p of old) if (g.wet[g.at(p)]) g.road[g.at(p)] = ROAD.none;
      const from = best[0]!, to = best.at(-1)!;
      const joined = [from, to].every((end) => {
        const goals: Point[] = [];
        g.road.forEach((r, i) => { if (r === ROAD.main && g.isle[i] === g.isle[g.at(end)] && !g.wet[i]) goals.push(g.point(i)); });
        if (g.lay(g.route(end, goals, SHORT_WATER), ROAD.main)) return true;
        // On the level over the railway if it must, never in a site.
        g.rail.forEach((v, i) => { if (v && this.open[i] !== OPEN.reserved) g.blocked[i] = 0; });
        const path = g.route(end, goals, SHORT_WATER, (i) => (g.rail[i] ? 6 : 0));
        g.rail.forEach((v, i) => { if (v) g.blocked[i] = 1; });
        return g.lay(path, ROAD.main);
      });
      if (!joined) { g.road.set(kept); continue; }
      for (const p of best) g.road[g.at(p)] = ROAD.main;
      b.from = from;
      b.to = to;
    }
  }

  // ---- Plots and parks ---------------------------------------------------------

  private cutPlots(plots: CityPlot[]): Rect[] {
    const g = this.g;
    for (let i = 0; i < g.cols * g.rows; i++) {
      if (!g.road[i]) continue;
      const at = g.point(i);
      for (const [dir, dx, dy] of STEPS) {
        const first = { x: at.x + dx, y: at.y + dy };
        if (!g.canBuild(first)) continue;
        const z = this.zoneOf(g.at(first));
        if (!z || this.open[g.at(first)] !== OPEN.none) continue;
        const sizes = STREETS[z].plots.map((s, k) => [noise(first.x + k, first.y, this.seed + 117), s] as const).sort((a, b) => a[0] - b[0]).map(([, s]) => s);
        const along: [number, number] = dx !== 0 ? [0, 1] : [1, 0];
        for (const [w, deep] of sizes) {
          const cells: Point[] = [];
          let ok = true;
          for (let a = 0; a < w && ok; a++) {
            const front = { x: at.x + along[0] * a, y: at.y + along[1] * a };
            if (!g.inside(front) || !g.road[g.at(front)]) ok = false;
            for (let k = 1; k <= deep && ok; k++) {
              const q = { x: front.x + dx * k, y: front.y + dy * k };
              const j = g.at(q);
              if (!g.canBuild(q) || g.road[j] || g.rail[j] || this.taken[j] || this.open[j] !== OPEN.none || this.zoneOf(j) !== z) ok = false;
              else cells.push(q);
            }
          }
          if (!ok) continue;
          for (const q of cells) this.taken[g.at(q)] = 1;
          const xs = cells.map((c) => c.x), ys = cells.map((c) => c.y);
          const corner = { x: Math.min(...xs), y: Math.min(...ys) };
          const front: Dir = dir === 'N' ? 'S' : dir === 'S' ? 'N' : dir === 'E' ? 'W' : 'E';
          plots.push({ rect: { x: corner.x, y: corner.y, w: Math.max(...xs) - corner.x + 1, h: Math.max(...ys) - corner.y + 1 }, zone: z, district: -1, front });
          break;
        }
      }
    }
    // A zone too full gives plots back as parks (fields, on farmland), the seeded order deciding which.
    const parks: Rect[] = [];
    const land = new Map<Zone, number>();
    for (let i = 0; i < g.cols * g.rows; i++) {
      const z = this.zoneOf(i);
      if (z && !g.road[i] && !g.rail[i] && this.open[i] !== OPEN.reserved) land.set(z, (land.get(z) ?? 0) + 1);
    }
    for (const z of ZONES) {
      const mine = plots.filter((p) => p.zone === z);
      let used = mine.reduce((a, p) => a + p.rect.w * p.rect.h, 0);
      const cap = BUILT_SHARE[z][1] * (land.get(z) ?? 0);
      const order = mine.map((p) => [noise(p.rect.x, p.rect.y, this.seed + 127), p] as const).sort((a, b) => a[0] - b[0]);
      for (const [, p] of order) {
        if (used <= cap) break;
        plots.splice(plots.indexOf(p), 1);
        used -= p.rect.w * p.rect.h;
        for (const i of g.cellsOf(p.rect)!) { this.taken[i] = 0; this.open[i] = z === 'farmland' ? OPEN.none : OPEN.park; }
        if (z !== 'farmland') parks.push(p.rect);
      }
    }
    return parks;
  }

  // ---- Districts ---------------------------------------------------------------

  // Each stretch of one zone, cut into districts about 10 cells across.
  private makeDistricts(): { district: Int16Array; districts: CityDistrict[]; joined: Int16Array } {
    const g = this.g, n = g.cols * g.rows;
    const district = new Int16Array(n).fill(-1), districts: CityDistrict[] = [];
    const seeds: number[] = [];
    for (const i of g.shuffled(Array.from({ length: n }, (_, i) => i).filter((i) => this.zone[i]! >= 0), this.seed + 131)) {
      const p = g.point(i);
      if (seeds.every((s) => this.zone[s] !== this.zone[i] || dist(g.point(s), p) >= 10)) seeds.push(i);
    }
    const queue: number[] = [];
    for (const s of seeds) {
      const id = districts.length;
      districts.push({ id, zone: this.zoneOf(s)!, isle: g.isle[s]!, cells: 1, seed: g.point(s) });
      district[s] = id;
      queue.push(s);
    }
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!, p = g.point(i), id = district[i]!;
      for (const [, dx, dy] of STEPS) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (!g.inside(q)) continue;
        const j = g.at(q);
        if (district[j] !== -1 || this.zone[j] !== this.zone[i]) continue;
        district[j] = id;
        districts[id]!.cells++;
        queue.push(j);
      }
    }
    // Approved 2026-12-21: a plot on a stretch cut off from its zone's seed (by a road or another
    // zone) joins the nearest district, preferring one of the same zone within 10 cells (a district's
    // width). Only plots use it: the cell map, frontage and district sizes stay as they were.
    const joined = district.slice();
    for (let s = 0; s < n; s++) {
      if (this.zone[s]! < 0 || joined[s] !== -1) continue;
      const stretch = [s], seen = new Set([s]);
      for (let k = 0; k < stretch.length; k++) {
        const p = g.point(stretch[k]!);
        for (const [, dx, dy] of STEPS) {
          const q = { x: p.x + dx, y: p.y + dy };
          if (!g.inside(q)) continue;
          const j = g.at(q);
          if (seen.has(j) || joined[j] !== -1 || this.zone[j] !== this.zone[s]) continue;
          seen.add(j);
          stretch.push(j);
        }
      }
      let any = -1, same = -1;
      const search = [...stretch], depth = stretch.map(() => 0), reached = new Set(stretch);
      for (let k = 0; k < search.length && same < 0; k++) {
        if (any >= 0 && depth[k]! >= 10) break;
        const p = g.point(search[k]!);
        for (const [, dx, dy] of STEPS) {
          const q = { x: p.x + dx, y: p.y + dy };
          if (!g.inside(q)) continue;
          const j = g.at(q);
          if (reached.has(j)) continue;
          reached.add(j);
          const d = district[j]!;
          if (d >= 0 && any < 0) any = d;
          if (d >= 0 && districts[d]!.zone === this.zoneOf(s)) { same = d; break; }
          search.push(j);
          depth.push(depth[k]! + 1);
        }
      }
      const id = same >= 0 ? same : any;
      if (id < 0) continue;
      for (const i of stretch) joined[i] = id;
    }
    return { district, districts, joined };
  }
}

// How far a path turns at v, going a -> v -> b: 0 straight on, up to pi turning right back.
function turnAt(a: Point, v: Point, b: Point): number {
  const u = Math.atan2(v.y - a.y, v.x - a.x), w = Math.atan2(b.y - v.y, b.x - v.x);
  return Math.abs(Math.atan2(Math.sin(w - u), Math.cos(w - u)));
}

// The arc of radius r rounding the corner a -> v -> b, from where it leaves the first run to
// where it joins the second, as points about a fifth of a cell apart.
function arcAt(a: Point, v: Point, b: Point, r: number): Point[] {
  const turn = turnAt(a, v, b), t = r * Math.tan(turn / 2);
  const la = dist(a, v) || 1, lb = dist(v, b) || 1;
  const u = { x: (v.x - a.x) / la, y: (v.y - a.y) / la }, w = { x: (b.x - v.x) / lb, y: (b.y - v.y) / lb };
  const side = Math.sign(u.x * w.y - u.y * w.x) || 1;
  const t1 = { x: v.x - u.x * t, y: v.y - u.y * t };
  const centre = { x: t1.x - u.y * r * side, y: t1.y + u.x * r * side };
  const start = Math.atan2(t1.y - centre.y, t1.x - centre.x);
  const steps = Math.max(2, Math.ceil((turn * r) / 0.2));
  const out: Point[] = [];
  for (let k = 0; k <= steps; k++) {
    const ang = start + side * turn * (k / steps);
    out.push({ x: centre.x + Math.cos(ang) * r, y: centre.y + Math.sin(ang) * r });
  }
  return out;
}

// Where the line through a and v meets the line through w and b, if they aren't parallel.
function meet(a: Point, v: Point, w: Point, b: Point): Point | undefined {
  const d1 = { x: v.x - a.x, y: v.y - a.y }, d2 = { x: b.x - w.x, y: b.y - w.y };
  const den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < 1e-6) return undefined;
  const t = ((w.x - a.x) * d2.y - (w.y - a.y) * d2.x) / den;
  if (t < 0) return undefined;
  return { x: a.x + d1.x * t, y: a.y + d1.y * t };
}
