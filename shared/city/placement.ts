// In-memory site selection. Never mutate the saved plan or infer work from elapsed time.
import { groundId, groundOn } from './stadiumGround.ts';
import type { Rect } from '../town.ts';
import { noise } from '../noise.ts';
import { catalogue, type Design } from './catalogue.ts';
import { BUILT_SHARE, OPEN, RULES, ZONES, type CityPlan, type CityPlot, type Zone } from './cityPlan.ts';
import { STEPS } from './planGrid.ts';
import { unlocked, zoneFit, type DevelopmentLevel } from './designRules.ts';
import { cells, footprints, frontage, inside } from './siteFit.ts';
import { clearance } from './clearance.ts';
import { folderKinds, styleMatch, styleTarget, walks, type Architecture, type Folder } from './selection.ts';

export const SMALL_LOTS = ['parking-pocket', 'parking-lane'];
export type Request ={ id: string; level: DevelopmentLevel } & ({ folder: Folder } | { kind: string });
type Lot = CityPlot & { reservedFor?: string; back?: number }; // back: cells from its street, with a stadium's car parks between
export type Choice = {
  lot: Lot; design: Design; rect: Rect; door: number; extra: number[];
};
const reserved: Record<string, [string, Zone]> = {
  hospital: ['Hospital', 'civic'], university: ['University', 'education'], stadium: ['Stadium', 'entertainment'],
  powerPlant: ['Power station', 'industrial'], waterTreatment: ['Water works', 'industrial'], recycling: ['Recycling centre', 'industrial'],
};

export function sizePreference(files: number, design: Pick<Design, 'width' | 'depth'>) {
  const target = files < 20 ? 0 : files < 80 ? 1 : 2;
  const area = design.width * design.depth;
  return Math.abs(target - (area <= 6 ? 0 : area <= 12 ? 1 : 2));
}

function compare(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
}

export class Placement {
  designs: readonly Design[];
  plan: CityPlan;
  styles: Architecture;
  lots: Lot[];
  zones: Int8Array;
  // Optional constraints for temporary access paths and destination-specific sites.
  protectedCells = new Set<number>();
  // Road cells no new address may open onto: level crossings, road bridges and their ramps.
  noDoors = new Set<number>();
  infill = new Set<CityPlot>();
  grounds = false; // it keeps land for a stadium with its car parks: no other place will do
  private held = new Map<number, string>();
  occupied = new Map<number, string>();
  sites = new Map<string, Choice>();
  shared = new Map<string, string>();
  distance: Int32Array;
  land = new Map<Zone, number>();
  used = new Map<Zone, number>();

  constructor(plan: CityPlan, styles: Architecture, designs: readonly Design[] = catalogue) {
    this.designs = designs;
    this.plan = plan;
    this.styles = styles;
    this.zones = plan.zone.slice();
    this.protectedCells = new Set(plan.low); // where planes come in low
    this.lots = [...plan.plots];
    for (const s of plan.sites) {
      const spec = reserved[s.kind];
      if (!spec) continue;
      const grounds = s.kind === 'stadium' ? STEPS.flatMap(([front]) => { const g = groundOn(s.rect, front); return g ? [{ front, rect: g.stadium.rect, back: g.back, reservedFor: spec[0], zone: spec[1], district: -1 }] : []; }) : [];
      if (grounds.length) this.grounds = true;
      this.lots.push(...grounds);
      if (!grounds.length) for (const [front] of STEPS) this.lots.push({ front, rect: s.rect, reservedFor: spec[0], zone: spec[1], district: -1 });
    }
    const centre = plan.centres[0]!.cell;
    this.distance = walks(plan, centre.y * plan.cols + centre.x);
    for (let i = 0; i < plan.zone.length; i++) {
      const z = ZONES[plan.zone[i]!];
      if (z && !plan.road[i] && !plan.rail[i] && plan.open[i] !== OPEN.reserved)
        this.land.set(z, (this.land.get(z) ?? 0) + 1);
    }
  }

  private touching(lot: Lot) {
    const zones = new Set<Zone>();
    for (const [dir] of STEPS) {
      for (const i of cells(frontage(lot.rect, dir), this.plan.cols)) {
        const z = ZONES[this.zones[i]!];
        if (z) zones.add(z);
      }
    }
    return [...zones];
  }

  private candidates(lot: Lot, design: Design, existing?: Choice, shape = design): Choice[] {
    const { cols, rows, road, rail, open } = this.plan;
    const out: Choice[] = [];
    for (const rect of footprints(lot, shape)) {
      if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > cols || rect.y + rect.h > rows) continue;
      if (lot.back && (rect.w !== lot.rect.w || rect.h !== lot.rect.h)) continue; // the stadium its ground is made for
      const edge = frontage(rect, lot.front, lot.back);
      if (edge.x < 0 || edge.y < 0 || edge.x + edge.w > cols || edge.y + edge.h > rows) continue;
      const doors = cells(edge, cols).filter(i => road[i] && this.distance[i]! >= 0 && (existing || !this.noDoors.has(i)));
      if (!doors.length || (existing && !doors.includes(existing.door))) continue;
      const door = existing?.door ?? doors[Math.floor(doors.length / 2)]!;
      const area = cells(rect, cols);
      if (existing && !cells(existing.rect, cols).every(i => area.includes(i))) continue;
      const extra = area.filter(i => !inside(lot.rect, i % cols, Math.floor(i / cols)));
      if (this.infill.has(lot) && extra.length) continue;
      if (area.some(i => {
        if (this.protectedCells.has(i)) return true;
        if (existing && inside(existing.rect, i % cols, Math.floor(i / cols))) return false;
        if (this.held.has(i) && !(existing && inside(lot.rect, i % cols, Math.floor(i / cols)))) return true;
        return this.occupied.has(i) || road[i] || rail[i] || this.zones[i]! < 0 ||
          (open[i] !== OPEN.none && !(lot.reservedFor && !extra.includes(i) && open[i] === OPEN.reserved));
      })) continue;
      out.push({ lot, design, rect, door, extra });
    }
    return out;
  }

  // Check limits on both sides of a changed zone boundary before claiming any cells.
  private valid(c: Choice, existing?: Choice) {
    const { plan } = this, { lot, design } = c;
    const land = new Map(this.land), used = new Map(this.used);
    const area = cells(c.rect, plan.cols);
    const old = existing ? cells(existing.rect, plan.cols) : [];
    for (const i of area) {
      if (old.includes(i)) continue;
      const from = ZONES[this.zones[i]!]!;
      if (plan.open[i] !== OPEN.reserved) {
        land.set(from, land.get(from)! - 1);
        land.set(lot.zone, (land.get(lot.zone) ?? 0) + 1);
        used.set(lot.zone, (used.get(lot.zone) ?? 0) + 1);
      }
    }
    // A zone that is over its share already (a railway laid later took some of its land) stops only what would add to it.
    for (const [z, n] of used) if (n > land.get(z)! * BUILT_SHARE[z][1] && (n > (this.used.get(z) ?? 0) || land.get(z)! < (this.land.get(z) ?? 0))) return false;
    for (const i of area) {
      if (lot.zone === 'industrial' && !old.includes(i)) {
        for (const site of this.sites.values()) {
          const { x, y, w, h } = site.rect;
          const X = i % plan.cols, Y = Math.floor(i / plan.cols);
          const gap = Math.hypot(Math.max(0, x - X, X - x - w + 1), Math.max(0, y - Y, Y - y - h + 1));
          if (['Hospital', 'University'].includes(site.design.kind) && gap <= RULES.hospitalFromIndustry) return false;
          if (['House', 'Villa', 'Farmhouse', 'Apartments'].includes(site.design.kind) && gap <= RULES.industryFromHomes) return false;
        }
      }
      if (!old.includes(i) && !clearance(plan, this.zones, i, lot.zone, design.kind)) return false;
    }
    return { land, used };
  }

  private claim(id: string, c: Choice, existing?: Choice) {
    const budgets = this.valid(c, existing);
    if (!budgets) return undefined;
    this.land = budgets.land;
    this.used = budgets.used;
    for (const i of cells(c.rect, this.plan.cols)) {
      this.occupied.set(i, id);
      this.zones[i] = ZONES.indexOf(c.lot.zone);
    }
    for (const i of cells(c.lot.rect, this.plan.cols)) this.held.set(i, id);
    this.sites.set(id, c);
    return c;
  }

  // A wing uses one more strip inside the existing plot. Keep the model and door.
  wing(id: string) {
    const old = this.sites.get(id);
    if (!old) return;
    const { lot, design, rect } = old;
    const sideways = lot.front === 'E' || lot.front === 'W';
    for (const [w, h] of [[rect.w + 1, rect.h], [rect.w, rect.h + 1]] as const) {
      if (w > lot.rect.w || h > lot.rect.h) continue;
      const shape = { ...design, width: sideways ? h : w, depth: sideways ? w : h };
      for (const c of this.candidates(lot, design, old, shape)) {
        if (this.claim(id, c, old)) return c;
      }
    }
  }

  place(request: Request, upgrade?: Design, parent?: Choice) {
    if (this.shared.has(request.id)) return;
    const chosen = this.select(request, upgrade, parent);
    if (chosen || upgrade || !('folder' in request) || !request.folder.path || this.sites.has(request.id)) return chosen;
    const fallback = this.select(request, undefined, undefined, ['Office', 'Workshop or garage', 'Mixed use']);
    if (fallback) {
      this.fallbacks.add(request.id);
      return fallback;
    }
    let path = request.folder.path;
    while (path) {
      path = path.split('/').slice(0, -1).join('/');
      const host = this.addresses.get(path);
      if (host) {
        this.shared.set(request.id, host);
        this.addresses.set(request.folder.path, host);
        return this.sites.get(host);
      }
    }
  }

  addresses = new Map<string, string>();
  fallbacks = new Set<string>();

  // Keep the original entrance and every occupied cell. No adjacent land.
  integrateParking(id: string, level: DevelopmentLevel) {
    const old = this.sites.get(id);
    if (!old || this.plan.rail[old.door]) return;
    for (const design of this.designs) {
      if (design.collection !== 'parking-sites' || design.kind !== old.design.kind ||
          design.primary !== old.design.primary || !unlocked(design, level)) continue;
      if (!zoneFit(design, old.lot.zone, this.touching(old.lot))) continue;
      for (const c of this.candidates(old.lot, design, old)) {
        if (!c.extra.length && this.claim(id,c,old)) return c;
      }
    }
  }

  // Approved 2026-12-21: no garage unlocks at level 0, so the two small lots may serve
  // a level 0 building downtown. Every other zone, size and level rule is unchanged.
  parking(id: string, level: DevelopmentLevel, rank: (site: Choice) => number[] | undefined) {
    const designs = this.designs;
    if (level === 0) this.designs = designs.map(d => SMALL_LOTS.includes(d.id) && !d.preferred.includes('downtown') ?
      { ...d, preferred: [...d.preferred, 'downtown'] } : d);
    try {
      return this.select({ id, kind: 'Surface parking', level }, undefined, undefined,
        ['Surface parking', 'Parking garage'], rank);
    } finally { this.designs = designs; }
  }

  // A yard, depot or structure an older town already had: its own size, not a catalogue design.
  // Every land, spacing and zone share rule still applies.
  facility(id: string, design: Design, rank: (site: Choice) => number[] | undefined) {
    const ranked: { c: Choice; score: number[] }[] = [];
    for (const lot of this.lots) {
      if (lot.reservedFor || cells(lot.rect, this.plan.cols).some(i => this.held.has(i) || this.occupied.has(i))) continue;
      for (const c of this.candidates(lot, design)) {
        const score = rank(c);
        if (score) ranked.push({ c, score: [...score, c.extra.length, noise(c.door, 61, this.plan.seed)] });
      }
    }
    ranked.sort((a, b) => compare(a.score, b.score));
    for (const { c } of ranked) if (this.claim(id, c)) return c;
  }

  // A building the city needs, not a folder's (server/city/support.ts).
  support(id: string, kind: string, level: DevelopmentLevel, rank: (site: Choice) => number[] | undefined) {
    return this.select({ id, kind, level }, undefined, undefined, undefined, rank);
  }

  private free(l: Lot) { return !l.reservedFor && !cells(l.rect, this.plan.cols).some(i => this.held.has(i) || this.occupied.has(i)); }
  freeLots(wanted: (lot: CityPlot) => boolean) { return this.lots.filter(l => wanted(l) && this.free(l)).length; }
  isFree(i: number) { return !this.held.has(i) && !this.occupied.has(i) && !this.protectedCells.has(i); }
  freePlots(zone: Zone) { return this.lots.filter(l => l.zone === zone && this.free(l)).map(l => l.rect); }

  // Cells these zones may still build on, by their share.
  roomIn(zones: readonly Zone[]) {
    return zones.reduce((n, z) => n + Math.max(0, Math.floor((this.land.get(z) ?? 0) * BUILT_SHARE[z][1]) - (this.used.get(z) ?? 0)), 0);
  }

  // Move a building to other land, keeping its design and size. The same island first
  // (local sites before ferries, as for new addresses), then the same zone, then the shortest way
  // from its old door. It stays where it is if nothing fits.
  move(id: string) {
    const old = this.sites.get(id);
    if (!old || old.lot.reservedFor) return;
    this.release(id);
    const sideways = old.lot.front === 'E' || old.lot.front === 'W';
    const shape = { ...old.design, width: sideways ? old.rect.h : old.rect.w, depth: sideways ? old.rect.w : old.rect.h };
    const steps = walks(this.plan, old.door), ranked: { c: Choice; score: number[] }[] = [];
    for (const lot of this.lots) {
      if (lot.reservedFor || cells(lot.rect, this.plan.cols).some(i => this.held.has(i) || this.occupied.has(i))) continue;
      const listed = old.design.collection !== 'carried'; // a carried structure has no approved zones of its own
      if (listed ? !zoneFit(old.design, lot.zone, this.touching(lot)) : lot.zone !== old.lot.zone) continue;
      for (const c of this.candidates(lot, old.design, undefined, shape)) {
        const near = steps[c.door]! >= 0;
        ranked.push({ c, score: [near ? 0 : 1, lot.zone === old.lot.zone ? 0 : 1, near ? steps[c.door]! : this.distance[c.door]!,
          c.extra.length, noise(c.door, 61, this.plan.seed)] });
      }
    }
    ranked.sort((a, b) => compare(a.score, b.score));
    for (const { c } of ranked) if (this.claim(id, c)) return c;
    const back = this.protectedCells;
    this.protectedCells = new Set();
    this.claim(id, old);
    this.protectedCells = back;
  }

  // Put back what a saved city already has. Its place was checked when it was built, so only the
  // land accounts are brought up to date, as claim() does.
  restore(id: string, c: Choice) {
    for (const i of cells(c.rect, this.plan.cols)) {
      const from = ZONES[this.zones[i]!]!;
      if (this.plan.open[i] !== OPEN.reserved) {
        this.land.set(from, this.land.get(from)! - 1);
        this.land.set(c.lot.zone, (this.land.get(c.lot.zone) ?? 0) + 1);
        this.used.set(c.lot.zone, (this.used.get(c.lot.zone) ?? 0) + 1);
      }
      this.occupied.set(i, id);
      this.zones[i] = ZONES.indexOf(c.lot.zone);
    }
    for (const i of cells(c.lot.rect, this.plan.cols)) this.held.set(i, id);
    this.sites.set(id, c);
  }

  // The car parks round a stadium that has just been placed on its ground, all in one go.
  parkingRound(id: string): string[] {
    const { lot } = this.sites.get(id)!, { cols } = this.plan, kept = this.plan.sites.find(s => s.kind === 'stadium')?.rect, ground = lot.back && kept ? groundOn(kept, lot.front) : undefined;
    return (ground?.parking ?? []).flatMap(({ design, rect, front }, n) => {
      const doors = cells(frontage(rect, front), cols), door = doors.toSorted((a, b) => Math.abs(doors.indexOf(a) - doors.length / 2) - Math.abs(doors.indexOf(b) - doors.length / 2)).find(i => this.plan.road[i]);
      if (door === undefined) return [];
      this.restore(groundId(id, n + 1), { lot: { front, rect, zone: lot.zone, district: lot.district }, design: this.designs.find(d => d.id === design)!, rect, door, extra: [] });
      return [groundId(id, n + 1)];
    });
  }

  // Give a building's land back, as it was in the plan.
  release(id: string) {
    const c = this.sites.get(id);
    if (!c) return;
    const { plan } = this, zone = c.lot.zone;
    for (const i of cells(c.rect, plan.cols)) {
      const from = ZONES[plan.zone[i]!]!;
      if (plan.open[i] !== OPEN.reserved) {
        this.used.set(zone, this.used.get(zone)! - 1);
        this.land.set(zone, this.land.get(zone)! - 1);
        this.land.set(from, (this.land.get(from) ?? 0) + 1);
      }
      this.zones[i] = plan.zone[i]!;
      this.occupied.delete(i);
    }
    for (const [i, owner] of this.held) if (owner === id) this.held.delete(i);
    this.sites.delete(id);
  }

  // The same city with these designs, free to change without touching this one.
  copy(designs = this.designs) {
    const city = new Placement(this.plan, this.styles, designs);
    city.distance = this.distance.slice();
    city.zones = this.zones.slice();
    city.land = new Map(this.land);
    city.used = new Map(this.used);
    city.held = new Map(this.held);
    city.occupied = new Map(this.occupied);
    city.protectedCells = new Set(this.protectedCells);
    city.infill = new Set(this.infill);
    city.noDoors = new Set(this.noDoors);
    city.sites = new Map(this.sites);
    return city;
  }

  private select(request: Request, upgrade?: Design, parent?: Choice, fallback?: string[],
    rank?: (site: Choice) => number[] | undefined) {
    const existing = this.sites.get(request.id);
    if (!!existing !== !!upgrade) return undefined;
    const folder = 'folder' in request ? request.folder : undefined;
    const root = folder?.path === '';
    const kinds = fallback ?? ('kind' in request ? [request.kind] : folderKinds(request.folder));
    const target = styleTarget(this.plan.seed, request.id, this.styles);
    const designs = this.designs.filter(d => unlocked(d, request.level) && (existing ?
      d.id === upgrade!.id && d.kind === existing.design.kind && d.primary === existing.design.primary &&
      d.width * d.depth > existing.design.width * existing.design.depth : kinds.includes(d.kind)));
    const distances = parent ? walks(this.plan, parent.door) : this.distance;
    const ranked: { c: Choice; score: number[] }[] = [];
    for (const lot of existing ? [existing.lot] : this.lots) {
      if (!existing && cells(lot.rect, this.plan.cols).some(i => this.held.has(i) || this.occupied.has(i))) continue;
      if (lot.reservedFor && !kinds.includes(lot.reservedFor)) continue;
      const options = designs.filter(d => d.preferred.includes(lot.zone) || d.neighbours.includes(lot.zone));
      if (!options.length) continue;
      const borders = this.touching(lot);
      for (const d of options) {
        if (d.kind === 'Stadium' && this.grounds && !lot.back) continue;
        if (parent && (d.primary !== parent.design.primary || d.kind !== parent.design.kind)) continue;
        const fit = zoneFit(d, lot.zone, borders);
        if (!fit || (lot.reservedFor && lot.reservedFor !== d.kind)) continue;
        for (const c of this.candidates(lot, d, existing)) {
          const walk = distances[c.door]!;
          if (walk < 0) continue;
          const priority = rank ? rank(c) : [];
          if (!priority) continue;
          const score = [...priority, parent && lot.district !== parent.lot.district ? 1 : 0, root ? walk : 0, kinds.indexOf(d.kind), lot.reservedFor ? 0 : 1,
            fit === 'preferred' ? 0 : 1,
            folder && !existing ? sizePreference(folder.files, d) : 0,
            folder && !existing && folder.files < 20 && d.collection !== 'compact' ? 1 : 0,
            styleMatch(d, target, this.styles) ? 0 : 1,
            d.id === 'ballpark0' && lot.front === 'N' ? 1 : 0, // its open side would look away from us
            walk, c.extra.length, noise(c.door, catalogue.indexOf(d), this.plan.seed)];
          ranked.push({ c, score });
        }
      }
    }
    ranked.sort((a, b) => compare(a.score, b.score));
    for (const { c } of ranked) {
      if (!this.claim(request.id, c, existing)) continue;
      if (folder) this.addresses.set(folder.path, request.id);
      if (root && !existing) this.distance = walks(this.plan, c.door);
      return c;
    }
    return undefined;
  }
}
