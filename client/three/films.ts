// A film is on (docs/events.md): the board and the carpet before the cinema, the lamps that run round it, and after dark
// two searchlights over the roof and light on the pavement. By day the lamps are seen too.
import * as THREE from 'three';
import { eventsNow } from '../../shared/city/events.ts';
import { BOARD, BULBS, bulbOn, FRONTS, showing } from '../../shared/city/films.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { TURN_OF } from '../../shared/city/turned.ts';
import type { CityView, ViewSite } from '../../shared/city/view.ts';
import type { Biome } from '../../shared/terrain.ts';
import type { Point } from '../../shared/town.ts';
import { DOT, GLOW, POOL, type Lights } from './lights.ts';
import { pieceOf } from './shapes.ts';
import { Stock } from './stock.ts';

const BULB = 0xffdf8a, WARM = 0xffb868, BEAM = 0xcfe0ff, UP = new THREE.Vector3(0, 1, 0);
const LEAST = 0.2, NEAR = 0.6; // zoom: from here out nothing, and from here in each lamp
type On = { site: ViewSite; much: number };

export class Films3 {
  readonly stock = new Stock();
  private readonly asked = new Set<string>();
  private last: { view: CityView; minute: number; events: ReturnType<typeof eventsNow> } | undefined;

  private on(view: CityView, biome: Biome, now: number): On[] {
    const minute = Math.floor(now / 6e4);
    if (this.last?.view !== view || this.last.minute !== minute) this.last = { view, minute, events: eventsNow(view, biome, new Date(now)).filter(e => e.kind === 'film') };
    return this.last.events.flatMap(e => { const site = view.sites.find(s => s.id === e.site), much = showing(e, now); return site && FRONTS[site.design] && much > 0 ? [{ site, much }] : []; });
  }
  update(view: CityView, biome: Biome, now: number, near: (p: Point) => boolean, zoom: number, level: number, shut: (id: string) => boolean, lights: Lights): void {
    this.stock.begin(level);
    if (zoom >= LEAST) for (const { site, much } of this.on(view, biome, now)) {
      const { rect: r, design } = site, mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      if (shut(site.id) || !near({ x: mid.x * CELL, y: mid.y * CELL })) continue;
      const id = 'film-' + design;
      if (!this.asked.has(id)) { this.asked.add(id); pieceOf(id).then(p => this.stock.lay(id, p.solid), (err: unknown) => console.warn("the cinema's board can't be shown:", err)); }
      if (this.stock.has(id)) this.light(site, id, mid, much, zoom, lights);
    }
    this.stock.done();
  }
  private light({ design, front }: ViewSite, id: string, mid: Point, much: number, zoom: number, lights: Lights): void {
    const q = new THREE.Quaternion().setFromAxisAngle(UP, TURN_OF[front] * Math.PI / 2), { board: [x, y, z], carpet } = FRONTS[design]!, t = performance.now() / 1000;
    const at = (a: number, up: number, b: number) => new THREE.Vector3(a, up, b).applyQuaternion(q).add(new THREE.Vector3(mid.x, 0, mid.y)), way = new THREE.Vector3(0, 0, 1).applyQuaternion(q), faces = { x: way.x, y: way.z };
    this.stock.put(id, new THREE.Matrix4().compose(at(0, 0, 0), q, new THREE.Vector3(1, 1, 1)), much, 0, 0.8);
    const face = z + BOARD.deep / 2 + 0.02, high = y + BOARD.h / 2;
    if (zoom > NEAR) BULBS.forEach(([a, b], i) => {
      const p = at(x + a, high + b, face), on = bulbOn(i, t); if (!on) return;
      lights.add(DOT, p.x, p.y, p.z, 0.034, BULB, much, 0, faces); lights.add(GLOW, p.x, p.y, p.z, 0.16, BULB, 0.25 * much, 0.35 * much, faces);
    });
    const c = at(x, high, face); lights.add(GLOW, c.x, c.y, c.z, 1.9, WARM, 0, 0.4 * much, faces);
    const p = at(carpet[0], 0.05, carpet[2]); lights.add(POOL, p.x, p.y, p.z, 2.4, WARM, 0, 0.55 * much);
    // Two searchlights that sweep slowly, from the pavement at each side of the carpet.
    for (const s of [-1, 1]) { const from = at(carpet[0] + s * 0.85, 0.06, carpet[2] - 0.1), a = Math.sin(t * 0.35 + s) * 0.9; lights.shaft(from.x, from.y, from.z, [s * 0.9 + a, 4.2, Math.cos(t * 0.27 + s * 2) * 0.8], 0.75, BEAM, 0, 0.6 * much); }
  }
}
