// What moves at the airport (docs/airport.md): planes, their tugs, what serves them, and the trucks on the apron. The
// tower (shared/city/tower.ts) says who is where; here each is a picture of its 3D model from the way it heads
// (models.ts), made when it is first needed and kept while it is of use. By night their lamps shine: red and green at
// the wing tips, white behind, a red one that flashes on the back, and two bright ones ahead near the runway.
import type * as Phaser from 'phaser';
import { mixColor, type Light } from '../../shared/daylight.ts';
import type { AirportLevel, PlaneKind } from '../../shared/city/airport.ts';
import { placedAt, type Placed, type ViewAirport } from '../../shared/city/airportSite.ts';
import { beside, noseWay, parkedAt, STEP, Taxiways, tugAt, turnTo, type Track } from '../../shared/city/taxiways.ts';
import { helpers, Tower, type Plane } from '../../shared/city/tower.ts';
import type { CityView } from '../../shared/city/view.ts';
import { iso, tileAt } from '../iso.ts';
import { HIGH, UNIT } from './airportLamps.ts';
import { Arrivals } from './dropOff.ts';
import { lightsOf } from '../../shared/city/airportLights.ts';
import { frameOf } from './models.ts';
import { softDot } from './night.ts';
import type { Side } from './side.ts';
import type { Card } from './turn.ts';

const HEADINGS = 64, TIPS = 0.05, MOST = 220; //   pictures all round; one more for so much nose up; so many are kept
const GROUND = -1.04, FADE = 3, FROM = 0.16; //    the shadows' depth; seconds in which one comes in sight or goes; from this zoom on
const SHADOW = 0.2, CREW = 3.5; //                 how dark; seconds to the doors and back
const RED = 0xff4030, GREEN = 0x38f08a, WHITE = 0xfff6dc;
const WING: Record<PlaneKind, [number, number, number]> = { light: [0.02, 0.56, 0.24], courier: [0.01, 0.72, 0.2], commuter: [0.02, 1.18, 0.42], jet: [-0.42, 1.06, 0.2], airliner: [-0.56, 1.58, 0.3], cargo: [-0.56, 1.58, 0.3] }; // its tips: forward, to the side, up
const TAIL: Record<PlaneKind, [number, number]> = { light: [-0.48, 0.16], courier: [-0.64, 0.38], commuter: [-1.08, 0.62], jet: [-1.3, 0.62], airliner: [-1.64, 0.6], cargo: [-1.64, 0.6] };

type Pic = { key: string; originX: number; originY: number; used: number };
type Pose = { x: number; y: number; up: number; head: number; tip: number }; // in the airport's own cells
type Drawn = { image: Phaser.GameObjects.Image; shade: Phaser.GameObjects.Image; lamps: Phaser.GameObjects.Image[]; seen: number; pic?: Pic };

export class Planes {
  tower?: Tower;
  private readonly scene: Phaser.Scene;
  private readonly pics = new Map<string, Pic | 'coming'>();
  private readonly drawn = new Map<string, Drawn>();
  private readonly seed: number;
  private ways = new Map<string, Taxiways>();
  private front?: Arrivals | undefined; // the street's side
  private frontOf = '';
  private site: ViewAirport | undefined;
  private placed?: Placed;
  private side?: Side;
  private clock = 0;
  private frame = 0;
  private born = 0;

  constructor(scene: Phaser.Scene, view: CityView) { this.scene = scene; this.seed = view.world.seed; this.setCity(view); }

  // The airport as it is now: which taxiways there are, and which stands can be used.
  setCity(view: CityView): void {
    this.site = view.airport; const at = this.site, s = at?.now, face = at && s?.ground && s.open ? [at.kind, at.shape, s.ground].join() : '';
    if (face !== this.frontOf) { this.frontOf = face; this.front?.destroy(); this.front = face ? new Arrivals(this.scene, placedAt(at!), s!.ground as AirportLevel, this.seed) : undefined; }
    if (!at || !s || !s.ground) { delete this.tower; return; }
    this.placed = placedAt(at);
    if (!s.open) { this.tower?.set(undefined); if (s.raw !== undefined && this.tower) this.tower.planes.length = this.tower.trucks.length = 0; return; }
    const key = [at.kind, at.shape, s.ground].join(); let ways = this.ways.get(key);
    if (!ways) this.ways.set(key, ways = new Taxiways(this.placed.airport, s.ground));
    if (this.tower) this.tower.set(ways, s.open); else this.tower = new Tower(ways, this.seed, this.clock, new Date().getHours(), s.open);
  }

  // An agent's call to a connected service, and its answer.
  call(who: string, colour: number): void { this.tower?.call(who, colour, this.clock); }
  answer(who: string): void { this.tower?.answer(who); }

  onto(side: Side): void {
    if (side === this.side) return; this.side = side; this.front?.onto(side); if (this.beacon) side.take(this.beacon);
    side.take([...this.drawn.values()].flatMap(d => [d.shade, d.image, ...d.lamps]));
  }

  // clock: seconds that run on; hour: of the day.
  update(dt: number, side: Side, cam: Phaser.Cameras.Scene2D.Camera, light: Light, hour: number): void {
    this.onto(side); this.clock += dt; this.frame++; this.front?.update(dt, side, cam, light, hour, this.clock * 1000);
    const { tower, placed, site } = this;
    if (tower && placed && site) {
      const t = this.clock; this.born ||= t; tower.update(t, hour);
      const { worldView: v, zoom } = cam;
      const show = (id: string, model: string, p: Pose, alpha = 1, plane?: Plane, moving = false) => {
        const at = placed.tile(p), q = side.by.point(at), foot = iso(q.x, q.y), high = p.up * HIGH, room = 260;
        if (zoom < FROM || foot.x < v.x - room || foot.x > v.right + room || foot.y - high < v.y - room || foot.y - high > v.bottom + room) return;
        const d = side.by.step(placed.step({ x: Math.sin(p.head), y: Math.cos(p.head) })), pic = this.picture(model, Math.atan2(d.x, d.y), p.tip), shadow = this.picture(model.replace(/:(up|down|still)$/, ':up'), Math.atan2(d.x, d.y), 0, true);
        let o = this.drawn.get(id); if (!o && !pic) return;
        if (!o) { o = { image: this.scene.add.image(0, 0, pic!.key).setScale(0.5), shade: this.scene.add.image(0, 0, pic!.key).setScale(0.5).setVisible(false).setDepth(GROUND), lamps: [], seen: 0 }; this.drawn.set(id, o); side.take([o.shade, o.image]); }
        o.seen = this.frame;
        if (pic && pic !== o.pic) { o.pic = pic; o.image.setTexture(pic.key).setOrigin(pic.originX, pic.originY); }
        // In the air above all that stands; on the ground among it.
        o.image.setPosition(foot.x, foot.y - high).setAlpha(alpha).setTint(mixColor(light.tint, 0xfff2dc, light.glow * (p.up > 0.05 ? 0.12 : 0.34))).setVisible(true).setDepth(q.x + q.y + (plane ? 0.7 : 0.35) + Math.min(1, p.up) * 60);
        if (shadow && shadow.key) o.shade.setTexture(shadow.key).setOrigin(shadow.originX, shadow.originY).setPosition(foot.x + 3 + high * 0.5, foot.y + 1 + high * 0.12).setAlpha(alpha * SHADOW / (1 + p.up * 0.5)).setTint(0x1c2438).setVisible(true);
        this.lamps(o, side, placed, p, plane, light.glow * alpha, t, moving);
      };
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
    this.turnBeacon(side, light.glow);
    for (const [id, d] of this.drawn) if (d.seen !== this.frame) { for (const o of [d.image, d.shade, ...d.lamps]) o.destroy(); this.drawn.delete(id); }
    this.tidy();
  }

  private crew(show: (id: string, model: string, p: Pose) => void, s: Parameters<typeof beside>[0], kind: PlaneKind, level: AirportLevel, t: number): void {
    const n = noseWay(s), a = Math.atan2(n.x, n.y);
    for (const h of helpers(kind, !!s.bridge && s.bridge <= level, t)) show(h.model + s.id, h.model, { ...beside(s, h.back, h.side), up: 0, tip: 0, head: a + h.head });
  }

  private lamps(o: Drawn, side: Side, placed: Placed, p: Pose, plane: Plane | undefined, glow: number, t: number, moving: boolean): void {
    const on = plane && moving && glow > 0.04; if (!on) { for (const l of o.lamps) l.setVisible(false); return; }
    if (!o.lamps.length) { o.lamps = Array.from({ length: 6 }, () => this.scene.add.image(0, 0, softDot(this.scene)).setBlendMode('ADD').setData('light', 1)); side.take(o.lamps); }
    const s = Math.sin(p.head), c = Math.cos(p.head), [f, w, u] = WING[plane.kind], [b, h] = TAIL[plane.kind], flash = (t * 0.9 + plane.id * 0.37) % 1, strobe = p.up > 0.02 && ((t * 0.8 + plane.id * 0.21) % 1) < 0.07, near = p.up > 0.02 || Math.hypot(s, c) > 0 && moving;
    // forward, right, up, colour, how wide in cells, how bright
    const all: [number, number, number, number, number, number][] = [[f, w, u, GREEN, 0.26, 0.9], [f, -w, u, RED, 0.26, 0.9], [b, 0, h, WHITE, strobe ? 0.7 : 0.22, strobe ? 1 : 0.7], [0, 0, h * 0.75, RED, 0.5, flash < 0.13 ? 1 : 0], [-f * 0.2 + 0.3, 0.16, 0.16, WHITE, p.up > 0.02 ? 0.85 : 0.42, near ? 0.9 : 0], [-f * 0.2 + 0.3, -0.16, 0.16, WHITE, p.up > 0.02 ? 0.85 : 0.42, near ? 0.9 : 0]];
    const face = placed.step({ x: s, y: c }), seen = side.by.step(face); // the bright ones ahead only from before it
    all.forEach(([a, r, up, colour, wide, bright], i) => { const q = side.by.point(placed.tile({ x: p.x + s * a - c * r, y: p.y + c * a + s * r })), at = iso(q.x, q.y), ahead = i > 3 ? Math.max(0, (seen.x + seen.y) * 0.6 + 0.35) : 1; o.lamps[i]!.setPosition(at.x, at.y - (p.up + up) * HIGH).setDisplaySize(wide * UNIT, wide * UNIT).setTint(colour).setAlpha(Math.min(1, bright * glow * ahead)).setVisible(bright > 0).setDepth(o.image.depth + 0.1); });
  }

  // The tower's beacon goes round all night, white one way and green the other: bright when it points at you.
  private beacon?: Phaser.GameObjects.Image[];
  private turnBeacon(side: Side, glow: number): void {
    const level = this.site?.now?.open, at = level && glow > 0.04 ? lightsOf(this.placed!.airport, level).beacon : null;
    if (!at) { for (const b of this.beacon ?? []) b.setVisible(false); return; }
    if (!this.beacon) { this.beacon = [WHITE, GREEN].map(c => this.scene.add.image(0, 0, softDot(this.scene)).setBlendMode('ADD').setTint(c).setData('light', 1)); side.take(this.beacon); }
    const q = side.by.point(this.placed!.tile(at)), p = iso(q.x, q.y);
    this.beacon.forEach((b, i) => { const face = Math.max(0, Math.cos(this.clock * 1.4 + i * Math.PI)) ** 6; b.setPosition(p.x, p.y - (at.up + 0.12) * HIGH).setDisplaySize((0.5 + face * 1.5) * UNIT, (0.5 + face * 1.5) * UNIT).setAlpha(face * glow).setDepth(q.x + q.y + 1).setVisible(face > 0.01); });
  }

  // The picture of this model seen this way: the one there is, and meanwhile the nearest there is.
  private picture(model: string, head: number, tip: number, shade = false): Pic | undefined {
    const of = ((Math.round(head / (2 * Math.PI) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS, up = Math.round(tip / TIPS), key = [model, of, up, shade ? 's' : ''].join('|'), got = this.pics.get(key);
    if (got && got !== 'coming') { got.used = this.frame; return got; }
    if (!got) {
      this.pics.set(key, 'coming');
      void frameOf({ model, heading: of / HEADINGS * 2 * Math.PI, up: up * TIPS, shade }).then(({ canvas, originX, originY }) => {
        const id = 'air|' + key; if (!this.scene.textures.exists(id)) this.scene.textures.addCanvas(id, canvas);
        this.pics.set(key, { key: id, originX: originX / canvas.width, originY: originY / canvas.height, used: this.frame });
      }, () => { this.pics.delete(key); });
    }
    if (shade) return undefined;
    for (let k = 1; k <= HEADINGS / 8; k++) for (const s of [-k, k]) { const o = this.pics.get([model, (of + s + HEADINGS) % HEADINGS, up, ''].join('|')); if (o && o !== 'coming') { o.used = this.frame; return o; } }
    return undefined;
  }

  // Pictures nobody has needed for longest go first.
  private tidy(): void {
    if (this.pics.size <= MOST || this.frame % 60) return;
    const all = [...this.pics].filter((e): e is [string, Pic] => e[1] !== 'coming' && e[1].used < this.frame - 120).sort((a, b) => a[1].used - b[1].used), used = new Set([...this.drawn.values()].flatMap(d => [d.image.texture.key, d.shade.texture.key]));
    for (const [key, p] of all.slice(0, this.pics.size - MOST)) if (!used.has(p.key)) { this.pics.delete(key); this.scene.textures.remove(p.key); }
  }

  // As they are now, for the live turn.
  cards(): Card[] {
    const side = this.side; if (!side) return [];
    return [...this.front?.cards() ?? [], ...[...this.drawn.values()].filter(d => d.image.visible && d.pic).map(({ image, pic }) => { const at = side.by.back(tileAt(image.x, image.y)); return { at, up: 0, frame: image.frame, originX: pic!.originX, originY: pic!.originY, scale: 0.5 }; })];
  }
}
