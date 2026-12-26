// Who is where at the airport (docs/airport.md): planes, their tugs, what serves them and the trucks on the apron, as the
// tower (shared/city/tower.ts) has it. How they look: planes.ts, client/three/planes.ts.
import type { AirportLevel, PlaneKind } from '../../shared/city/airport.ts';
import { placedAt, type Placed, type ViewAirport } from '../../shared/city/airportSite.ts';
import { beside, noseWay, parkedAt, STEP, Taxiways, tugAt, turnTo, type Track } from '../../shared/city/taxiways.ts';
import { helpers, Tower, type Plane } from '../../shared/city/tower.ts';
import type { CityView } from '../../shared/city/view.ts';

const FADE = 3, CREW = 3.5; // seconds in which one comes in sight or goes; to the doors and back
const RED = 0xff4030, GREEN = 0x38f08a, WHITE = 0xfff6dc;
const WING: Record<PlaneKind, [number, number, number]> = { light: [0.02, 0.56, 0.24], courier: [0.01, 0.72, 0.2], commuter: [0.02, 1.18, 0.42], jet: [-0.42, 1.06, 0.2], airliner: [-0.56, 1.58, 0.3], cargo: [-0.56, 1.58, 0.3] }; // its tips: forward, to the side, up
const TAIL: Record<PlaneKind, [number, number]> = { light: [-0.48, 0.16], courier: [-0.64, 0.38], commuter: [-1.08, 0.62], jet: [-1.3, 0.62], airliner: [-1.64, 0.6], cargo: [-1.64, 0.6] };

export type Pose = { x: number; y: number; up: number; head: number; tip: number }; // in the airport's own cells
// id: always the same one; plane: it is one, not a helper; moving: its lamps are on
export type Show = (id: string, model: string, p: Pose, alpha?: number, plane?: Plane, moving?: boolean) => void;

export class OnField {
  tower?: Tower | undefined;
  placed?: Placed;
  site: ViewAirport | undefined;
  private readonly seed: number;
  private readonly ways = new Map<string, Taxiways>();
  private clock = 0;
  private born = 0;

  constructor(view: CityView) { this.seed = view.world.seed; this.setCity(view); }

  // The airport as it is now: which taxiways there are, and which stands can be used.
  setCity(view: CityView): void {
    this.site = view.airport; const at = this.site, s = at?.now;
    if (!at || !s || !s.ground) { delete this.tower; return; }
    this.placed = placedAt(at);
    if (!s.open) { this.tower?.set(undefined); if (s.raw !== undefined && this.tower) this.tower.planes.length = this.tower.trucks.length = 0; return; }
    const key = [at.kind, at.shape, s.ground].join(); let ways = this.ways.get(key);
    if (!ways) this.ways.set(key, ways = new Taxiways(this.placed.airport, s.ground));
    if (this.tower) this.tower.set(ways, s.open); else this.tower = new Tower(ways, this.seed, this.clock, new Date().getHours(), s.open);
  }

  update(dt: number, hour: number, show: Show): void {
    this.clock += dt;
    const { tower, placed, site } = this; if (!tower || !placed || !site) return;
    const t = this.clock; this.born ||= t; tower.update(t, hour);
    const on = (k: Track, at: number): Pose => { const f = Math.max(0, Math.min(k.n - 1.001, at / STEP)), i = Math.floor(f), m = f - i, j = Math.min(k.n - 1, i + 1), mix = (a: Float32Array) => a[i]! + (a[j]! - a[i]!) * m; return { x: mix(k.x), y: mix(k.y), up: mix(k.up), tip: mix(k.tip), head: k.head[i]! + turnTo(k.head[i]!, k.head[j]!) * m }; };
    const level = site.now?.ground as AirportLevel, stands = new Map(tower.ways.stands.map(s => [s.id, s])), away = new Set<string>();
    for (const p of tower.planes) {
      if (p.state === 'away') continue;
      const s = stands.get(p.stand), since = p.trip ? t - p.start : 0;
      if (p.trip) {
        const at = on(p.trip, since), left = p.trip.long - since, still = p.state === 'out' && since < 4, seen = p.state === 'in' ? Math.min(1, since / FADE) : Math.min(1, left / FADE);
        show('plane' + p.id, `${p.kind}:${p.color}:${still ? 'still' : at.up > 1.3 ? 'up' : 'down'}`, at, Math.max(0, seen), p, !still);
        if (p.trip.tug && at.up < 0.1) { away.add(p.stand); show('tug' + p.id, 'apron-tug', on(p.trip.tug, since)); }
      } else if (s) show('plane' + p.id, `${p.kind}:${p.color}:still`, { ...parkedAt(s, p.kind), up: 0, tip: 0 }, Math.min(1, p.since <= this.born ? 1 : p.leaves - p.since < 3 ? (t - p.since) / 0.8 : 1), p);
      // What serves it comes when it has stopped, and is aside again before it is pushed back.
      if (s && (p.state === 'parked' || p.state === 'out' && since < CREW)) this.crew(show, s, p.kind, level, p.state === 'parked' ? Math.min(1, Math.max(0, (t - p.since - 1.5) / CREW)) : 1 - since / CREW);
    }
    for (const s of tower.ways.stands) {
      const p = tower.planes.find(q => q.stand === s.id && (q.state === 'parked' || q.state === 'out' && t - q.start < CREW)), kind = s.takes(level)[0]!; if (kind === 'light') continue;
      if (!away.has(s.id)) { const at = tugAt(s), n = noseWay(s); show('home' + s.id, 'apron-tug', { ...at, up: 0, tip: 0, head: Math.atan2(n.x, n.y) }); }
      if (!p) this.crew(show, s, kind, level, 0);
    }
    for (const c of tower.trucks) show('truck' + c.id, c.model, c.track ? on(c.track, t - c.start) : { ...c.at, up: 0, tip: 0 });
  }

  // An agent's call to a connected service, and its answer.
  call(who: string, colour: number): void { this.tower?.call(who, colour, this.clock); }
  answer(who: string): void { this.tower?.answer(who); }

  private crew(show: Show, s: Parameters<typeof beside>[0], kind: PlaneKind, level: AirportLevel, t: number): void {
    const n = noseWay(s), a = Math.atan2(n.x, n.y);
    for (const h of helpers(kind, !!s.bridge && s.bridge <= level, t)) show(h.model + s.id, h.model, { ...beside(s, h.back, h.side), up: 0, tip: 0, head: a + h.head });
  }

  // Its lamps now: forward, right, up, colour, how wide in cells, how bright; the last two shine ahead. In the airport's cells.
  lamps(plane: Plane, p: Pose): [number, number, number, number, number, number][] {
    const t = this.clock;
    const [f, w, u] = WING[plane.kind], [b, h] = TAIL[plane.kind], flash = (t * 0.9 + plane.id * 0.37) % 1, strobe = p.up > 0.02 && ((t * 0.8 + plane.id * 0.21) % 1) < 0.07;
    return [[f, w, u, GREEN, 0.26, 0.9], [f, -w, u, RED, 0.26, 0.9], [b, 0, h, WHITE, strobe ? 0.7 : 0.22, strobe ? 1 : 0.7], [0, 0, h * 0.75, RED, 0.5, flash < 0.13 ? 1 : 0], [-f * 0.2 + 0.3, 0.16, 0.16, WHITE, p.up > 0.02 ? 0.85 : 0.42, 0.9], [-f * 0.2 + 0.3, -0.16, 0.16, WHITE, p.up > 0.02 ? 0.85 : 0.42, 0.9]];
  }
}
