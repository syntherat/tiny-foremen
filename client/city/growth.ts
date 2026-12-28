// What the city has just earned, going up for you to watch. The server has already saved it: this
// only works out what is new since the last picture and how far along each piece is, so another
// tab, a reload or an idle page never builds anything.
import { secondsFor } from '../../shared/city/bigWorks.ts';
import { surfaceOf } from '../../shared/city/parking.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { TURN_OF } from '../../shared/city/turned.ts';
import { isHouse, pieceKey, type StationPiece } from '../../shared/city/stations.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { ROAD_BRIDGE, roadBridgeKey } from '../../shared/city/roadBridges.ts';
import { sameCrossing, seaBridgeKey, type SeaBridge } from '../../shared/city/seaBridges.ts';
import type { CityView, ViewSite } from '../../shared/city/view.ts';
import { cellsOf, crossingKey } from '../../shared/modernBridges.ts';

export type Work = {
  id: string; // a site's; or 'streets', 'hydrants', 'harbour', 'bridge:' + its key, a sea bridge's 'sea:' key, a road bridge's 'span:' key
  kind: 'new' | 'upgrade';
  start: number; seconds: number; // on the scene's clock, in ms
  since?: number; //  a large project: when it began, in real ms. It goes on by the clock, page open or not
  was?: ViewSite; //  an upgrade: how it looked
  cells?: number[]; // streets, hydrants: the cells, in the order they're laid or put up
  station?: { was?: StationPiece | undefined }; // a station's house or part of its great roof, and what was there
  span?: { now: SeaBridge; was?: SeaBridge | undefined }; // a railway bridge over the sea, and the one it takes the place of
  air?: 'new' | 'gone'; // a building of the airport (airportWorks.ts)
  old?: Scenery; //   streets, harbour and car parks: as they were
};

const NEW = 18, UPGRADE = 11, REPLACE = 45, HOUSE = 17, HARBOUR = 18, HYDRANT = 3.5; // seconds
const GAP = 1500, AT_ONCE = 8, MOST = 40, MOST_CELLS = 150;
const HOUSES = 20; // stations with a crew at a time: when a line opens the rest just stand
const ORDER = ['folder', 'annex', 'structure', 'yard', 'depot', 'parking', 'support']; // what agents earned first

export class Growth {
  readonly works = new Map<string, Work>();

  // The large projects under way in this view (shared/city/bigWorks.ts), those already going up too.
  resume(view: CityView, had?: ReadonlyMap<string, ViewSite>): void {
    this.airport(view);
    for (const b of view.roadBridges ?? []) {
      const id = 'span:' + roadBridgeKey(b);
      if (b.since && !this.works.has(id) && Date.now() - b.since < ROAD_BRIDGE * 1000) this.works.set(id, { id, kind: 'new', start: 0, seconds: ROAD_BRIDGE, since: b.since });
    }
    for (const s of view.sites) {
      const seconds = s.since === undefined ? undefined : secondsFor(s.design), was = had?.get(s.id);
      if (!seconds || this.works.get(s.id)?.since === s.since || Date.now() - s.since! >= seconds * 1000) continue;
      this.works.set(s.id, { id: s.id, kind: was ? 'upgrade' : 'new', start: 0, seconds, since: s.since!, ...(was ? { was } : {}) });
    }
  }

  private airport(view: CityView): void {
    const jobs = new Map((view.airport?.now?.jobs ?? []).map(j => ['air:' + j.id, j]));
    for (const [id, w] of this.works) if (w.air && jobs.get(id)?.kind !== w.air) this.works.delete(id);
    for (const [id, j] of jobs) if (!this.works.has(id)) this.works.set(id, { id, kind: 'new', start: 0, seconds: j.seconds, since: j.since, air: j.kind });
  }

  // A new view of the city: what of it is to be built?
  add(before: CityView, after: CityView, old: Scenery, now: Scenery, time: number, dug: number[] = []): void { // dug: street cells with road works of their own (roadSite.ts)
    // A car park whose road has been paved is paved too.
    const wasLook = surfaceOf(old.streets, before.cols), look = surfaceOf(now.streets, after.cols), at = (s: ViewSite) => [s.design, { x: s.rect.x * CELL, y: s.rect.y * CELL, w: s.rect.w * CELL, h: s.rect.h * CELL }, TURN_OF[s.front]] as const;
    const had = new Map(before.sites.map(s => [s.id, s])), list: Work[] = [], here = new Set(after.sites.map(s => s.id));
    for (const id of this.works.keys()) if (had.has(id) && !here.has(id)) this.works.delete(id);
    this.resume(after, had);
    for (const s of after.sites) {
      const was = had.get(s.id);
      if (this.works.has(s.id) || s.use === 'event') continue; // the festival ground is just there
      if (!was) list.push({ id: s.id, kind: 'new', start: 0, seconds: NEW });
      else if (was.design !== s.design || was.level < s.level || JSON.stringify(was.rect) !== JSON.stringify(s.rect) || wasLook(...at(was)) !== look(...at(s))) list.push({ id: s.id, kind: 'upgrade', start: 0, seconds: was.design !== s.design && s.use !== 'parking' ? REPLACE : UPGRADE, was, old }); // another building: the old one is taken down first
    }
    const uses = new Map(after.sites.map(s => [s.id, ORDER.indexOf(s.use)])), earned = (w: Work) => uses.get(w.id)! + (w.kind === 'upgrade' ? -0.5 : 0);
    list.sort((a, b) => earned(a) - earned(b));

    // Stations: a crew for each house that changes, and for the great roof.
    const stood = new Map(old.stations.map(p => [pieceKey(p), p])), houses = now.stations.filter(p => isHouse(p.id) || /-(shed\d|wing$)/.test(p.id)).map(p => ({ p, id: pieceKey(p), was: stood.get(pieceKey(p)) }));
    for (const id of this.works.keys()) if (this.works.get(id)!.station && !now.stations.some(p => pieceKey(p) === id)) this.works.delete(id);
    for (const { id, was } of houses.filter(h => h.was?.id !== h.p.id && !this.works.has(h.id)).slice(0, HOUSES)) this.works.set(id, { id, kind: was ? 'upgrade' : 'new', start: time + 1500, seconds: was ? HOUSE : NEW, station: { was } });

    const paved = now.stations.flatMap(p => { const id = pieceKey(p), was = stood.get(id); return was?.id === p.id && !this.works.has(id) && wasLook(p.id, was.rect, was.turn) !== look(p.id, p.rect, p.turn) ? [{ id, was }] : []; });
    for (const { id, was } of paved.slice(0, HOUSES)) this.works.set(id, { id, kind: 'upgrade', start: time + 1500, seconds: UPGRADE, station: { was }, old });

    const crossed = new Set(old.bridges.map(crossingKey)), links = now.bridges.filter(b => b.link && !crossed.has(crossingKey(b))), decks = new Set(links.flatMap(b => cellsOf(b, before.cols)));
    const cells = newCells(before.cols, old, now).filter(i => !dug.includes(i) && !decks.has(i)); // a new bridge's road comes with it
    if (cells.length && cells.length <= MOST_CELLS && !this.works.has('streets')) this.works.set('streets', { id: 'streets', kind: 'upgrade', start: time, seconds: Math.min(14, 2 + cells.length * 0.35), cells, old });
    // Fire hydrants, once their streets are there: the crew goes from one to the next nearest.
    const stands = new Set((before.hydrants ?? []).map(hydrantKey)), fresh = (after.hydrants ?? []).filter(h => !stands.has(hydrantKey(h))).map(h => h.cell);
    if (fresh.length && fresh.length <= MOST_CELLS && !this.works.has('hydrants')) this.works.set('hydrants', { id: 'hydrants', kind: 'new', start: time + (this.works.get('streets')?.seconds ?? 0) * 1000, seconds: fresh.length * HYDRANT, cells: inTurn(fresh, after.cols) });
    if (after.harbour && after.harbour.level !== before.harbour?.level) this.works.set('harbour', { id: 'harbour', kind: old.harbour ? 'upgrade' : 'new', start: time, seconds: HARBOUR, old });
    for (const b of links) this.works.set('bridge:' + crossingKey(b), { id: 'bridge:' + crossingKey(b), kind: 'new', start: time, seconds: HARBOUR });

    // The railway's sea bridges: a new kind, or wider for a second track. A line's first is there with its track.
    const spans = now.seaBridges.map(b => ({ id: seaBridgeKey(b), now: b, was: old.seaBridges.find(o => sameCrossing(o, b)) }));
    for (const id of this.works.keys()) if (id.startsWith('sea:') && !spans.some(s => s.id === id)) this.works.delete(id);
    for (const { id, ...span } of spans) if (span.was && looks(span.was) !== looks(span.now) && !this.works.has(id)) this.works.set(id, { id, kind: 'upgrade', start: time + 1500, seconds: HARBOUR, span });

    // A few at a time, one after another; far more than that is a new city, not growth: it just stands.
    const free = [...this.works.values()].filter(w => !w.since).filter(w => had.has(w.id) || here.has(w.id)).map(w => w.start + w.seconds * 1000).sort((a, b) => a - b);
    let last = time + (this.works.has('streets') ? 1500 : 0);
    for (const w of list.slice(0, MOST)) {
      const slot = free.length < AT_ONCE ? last : Math.max(last, free.splice(0, 1)[0]!);
      w.start = slot;
      last = slot + GAP;
      free.push(w.start + w.seconds * 1000);
      free.sort((a, b) => a - b);
      this.works.set(w.id, w);
    }
  }

  // 0 before its turn, 1 once it stands.
  progress(w: Work, time: number): number { return Math.max(0, Math.min(1, (w.since ? Date.now() - w.since : time - w.start) / 1000 / w.seconds)); }

  // Those that are finished, once each.
  finished(time: number): Work[] {
    const done = [...this.works.values()].filter(w => this.progress(w, time) >= 1);
    for (const w of done) this.works.delete(w.id);
    return done;
  }
}

const looks = (b: SeaBridge) => JSON.stringify([b.kind, b.form, b.tracks.map(t => t.double)]);

const hydrantKey = (h: { cell: number; side: string }) => h.cell + h.side;
function inTurn(cells: number[], cols: number): number[] {
  const left = cells.slice(1), out = cells.slice(0, 1), far = (i: number) => Math.hypot(i % cols - out.at(-1)! % cols, Math.floor(i / cols) - Math.floor(out.at(-1)! / cols));
  while (left.length) out.push(...left.splice(left.reduce((a, i, n) => far(i) < far(left[a]!) ? n : a, 0), 1));
  return out;
}

// Street cells that are new or look different, each next to one before it where it can be.
function newCells(cols: number, old: Scenery, now: Scenery): number[] {
  const look = (s: Scenery) => new Map(s.streets.map(q => [q.cy * cols + q.cx, q.piece.id + q.piece.turn + (q.upgrade?.kind ?? '')]));
  const a = look(old), left = new Set([...look(now)].filter(([i, l]) => a.get(i) !== l).map(([i]) => i)), out: number[] = [];
  while (left.size) {
    const edge = [...left].find(i => [i - 1, i + 1, i - cols, i + cols].some(q => a.has(q) && !left.has(q))) ?? [...left][0]!;
    const line = [edge];
    left.delete(edge);
    for (const i of line) { out.push(i); for (const q of [i - 1, i + 1, i - cols, i + cols]) if (left.delete(q)) line.push(q); }
  }
  return out;
}

// Does this change what the city looks like? Edits and files alone don't.
export function looksOf(v: CityView): string {
  const { sites, streets, hydrants, levels, bridges, ferries, harbour, townLevel, airport: a, roadBridges } = v;
  return JSON.stringify([sites.map(({ id, design, rect, front, level }) => [id, design, rect, front, level]), streets, hydrants, levels, bridges, ferries.length, harbour, townLevel, roadBridges, a && [a.kind, a.shape, a.rect, a.turn, a.level, a.now?.stage, a.now?.ground, a.now?.jobs.map(j => j.id)]]);
}
