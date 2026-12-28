// What is on in the stadiums and on the festival ground of the 3D city (docs/events.md): thousands in their seats, who plays,
// the band and its stage, the stalls and who strolls between them, the big screens, and the lamps after dark. Everybody does
// what they do in the pictures (client/city/audience.ts, stadium.ts): it all goes by the clock.
import * as THREE from 'three';
import { doing, moodAt, playing, taken, type Mood, type Show } from '../../shared/city/audience.ts';
import { bandAt, beamsAt, cameToo, facing, grooveAt, layoutIn, onStage, seesStage, sellersOf, STAGE, standersOf, standing, strollAt, type Layout } from '../../shared/city/concert.ts';
import { ahead, LAMPS, type Draw } from '../../shared/city/crowds.ts';
import { AWAY_FANS, BALL_SHOWS, BAND_SHOWS, CROWD_IDS, CROWD_SHOWS, FAN_SHOWS, folkFrame, GRID_SHOWS, HOME_FANS, PLAYER_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { APART, BOWLS, FAIR, SCREENS, seatsOf, SPORTS, type Seat } from '../../shared/city/stands.ts';
import { TURN_OF } from '../../shared/city/turned.ts';
import type { CityView, ViewSite } from '../../shared/city/view.ts';
import { noise } from '../../shared/noise.ts';
import type { Point } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import { field } from '../city/field.ts';
import { ART } from '../city/moves.ts';
import { HIGH, paintScreen, paintWall, WIDE } from '../city/screen.ts';
import { UP_PX } from '../city/turn.ts';
import { Cards } from './cards.ts';
import { GLOW, POOL, PX, SOFT, type Lights } from './lights.ts';
import type { Shine } from './shines.ts';
import { pieceOf } from './shapes.ts';
import { Shape, SOLID } from './solids.ts';
import { Stock } from './stock.ts';

const FAN = 10.5, PLAYER = 13, HOP = 3.2; //  the city's pixels: how tall one is, and how high they jump
const PAINTS = 14, SCREEN = 12, SLOW = 2, FAR = 0.45, LEAST = 0.2; // times a second they move, and a screen changes; from this zoom out less often, and from this one not at all
const PART = 900; //                          of the audience looked at in one picture
const RESORT = 0.3; //                        how far the city turns before they are put in order again, those further away first
const WHITE = 0xf4f8ff, GRASS = 0xdcffd0, WARM = 0xffd9a0, SOON = 4; // seconds till the lamps are all on, or off
const DIM = 0.22, HALO = 46, CORE = 15; //    how bright they are while a band plays; pixels
const SEEN = 0.55, FLOOD = 0.22, HAZE = 0.3; // of the night the floodlights take from the audience; how bright the grass is under them, and the air over the seats
const BRIGHT = 0.94; //                       how much of the night the stage's lamps take away

type Of = { sheet: FolkSheet; picture: HTMLImageElement };
const sheets = new Map<string, Promise<Of>>(), here = new Map<string, Of>();
// A sheet of people; undefined till it is there.
function sheetOf(name: string): Of | undefined {
  if (!sheets.has(name)) {
    const picture = new Image(); picture.src = `${ART.from}cast/${name}.png`;
    const all = Promise.all([fetch(`${ART.from}cast/${name}.json`).then(r => r.json() as Promise<FolkSheet>), picture.decode()]).then(([sheet]) => { const of = { sheet, picture }; here.set(name, of); return of; });
    sheets.set(name, all); all.catch((e: Error) => { sheets.delete(name); console.warn(`${name} can't be shown:`, e.message); });
  }
  return here.get(name);
}
// The stage and the stalls, one shape for all of a kind, made off the page's thread.
class Things {
  readonly stock = new Stock();
  readonly shines = new Map<string, Shine[]>();
  want(id: string): boolean {
    if (!this.shines.has(id)) { this.shines.set(id, []); pieceOf(id).then(p => { this.stock.lay(id, p.solid); this.shines.set(id, p.shines.each); }, (err: unknown) => console.warn("the stage can't be shown:", err)); }
    return this.stock.has(id);
  }
}
// The ball: one for football, one for the other game.
function balls(): HTMLCanvasElement {
  const c = Object.assign(document.createElement('canvas'), { width: 48, height: 16 }), p = c.getContext('2d')!;
  p.fillStyle = '#26302c'; p.beginPath(); p.arc(8, 8, 8, 0, 7); p.fill(); p.fillStyle = '#ffffff'; p.beginPath(); p.arc(8, 8, 6.4, 0, 7); p.fill();
  p.fillStyle = '#f7efe0'; p.beginPath(); p.ellipse(36, 8, 12, 8, 0, 0, 7); p.fill(); p.fillStyle = '#8a4b26'; p.beginPath(); p.ellipse(36, 8, 10, 6, 0, 0, 7); p.fill();
  return c;
}
type P3 = [x: number, up: number, z: number];

class Show3 {
  readonly group = new THREE.Group();
  readonly design: string; readonly rect: string;
  private readonly turn: number; private readonly mid: { x: number; z: number }; private readonly up: number; private readonly seats: readonly Seat[]; private readonly cast: 'players' | 'ballplayers' | 'gridders';
  private layout?: Layout | undefined; private laid = '';
  private readonly cards = new Map<string, Cards>(); private readonly ball = new Cards(balls());
  // Of everybody in the audience: which picture, and how high they jump just now (nobody there: -1).
  private readonly frame: Int32Array; private readonly hop: Float32Array;
  private order: number[] = []; private angle = NaN; private next = 0; private mood?: Mood; private painted = -Infinity; private wrote = -Infinity;
  private board?: { mesh: THREE.Mesh; canvas: HTMLCanvasElement; map: THREE.CanvasTexture } | undefined; private wall?: Show3['board']; private covers?: THREE.Mesh | undefined;

  constructor(site: Pick<ViewSite, 'rect' | 'design' | 'front'>) {
    const { rect: r, design } = site; this.design = design; this.rect = JSON.stringify([r, site.front]); this.turn = TURN_OF[site.front]; this.mid = { x: r.x + r.w / 2, z: r.y + r.h / 2 };
    this.up = BOWLS[design]!.pitch.up; this.seats = seatsOf(design); this.frame = new Int32Array(this.seats.length).fill(-1); this.hop = new Float32Array(this.seats.length);
    this.cast = SPORTS[design] === 'baseball' ? 'ballplayers' : SPORTS[design] ? 'gridders' : 'players'; this.group.add(this.ball.mesh);
    const s = SCREENS[design]; // as you look at it, its left is at +z
    if (s) this.board = this.screen([[s.x + 0.01, s.to, s.z + s.half], [s.x + 0.01, s.to, s.z - s.half], [s.x + 0.01, s.from, s.z - s.half], [s.x + 0.01, s.from, s.z + s.half]], WIDE, HIGH);
  }
  // From its model to the plan: a way, and a place in cells.
  private way(x: number, z: number): Point { const a = this.turn * Math.PI / 2, s = Math.round(Math.sin(a)), c = Math.round(Math.cos(a)); return { x: x * c + z * s, y: z * c - x * s }; }
  private place([x, up, z]: P3): THREE.Vector3 { const w = this.way(x, z); return new THREE.Vector3(this.mid.x + w.x, up, this.mid.z + w.y); }
  private tile(x: number, z: number): Point { const w = this.way(x, z); return { x: (this.mid.x + w.x) * CELL, y: (this.mid.z + w.y) * CELL }; }
  private screen(corners: P3[], width: number, height: number): NonNullable<Show3['board']> {
    const canvas = Object.assign(document.createElement('canvas'), { width, height }), map = new THREE.CanvasTexture(canvas), g = new THREE.BufferGeometry(); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(c => this.place(c).toArray()), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); g.setIndex([0, 2, 1, 0, 3, 2]);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map })); mesh.frustumCulled = false; this.group.add(mesh);
    return { mesh, canvas, map };
  }
  private unscreen(s: Show3['board']): void { if (!s) return; this.group.remove(s.mesh); s.mesh.geometry.dispose(); (s.mesh.material as THREE.Material).dispose(); s.map.dispose(); }
  private sheet(name: string): { of: FolkSheet; cards: Cards } | undefined {
    const got = sheetOf(name); if (!got) return undefined;
    let cards = this.cards.get(name); if (!cards) { this.cards.set(name, cards = new Cards(got.picture)); this.group.add(cards.mesh); }
    return { of: got.sheet, cards };
  }

  // What stands on the ground now: nothing during a match.
  private lay(show: Show): void {
    const kind = show.kind === 'match' ? '' : show.kind + show.fair; if (kind === this.laid) return; this.laid = kind;
    this.layout = kind ? layoutIn(this.design, this.turn, show.fair) : undefined; this.unscreen(this.wall); this.wall = undefined; if (this.covers) { this.group.remove(this.covers); this.covers.geometry.dispose(); this.covers = undefined; }
    const place = this.layout?.place; this.next = 0; this.painted = -Infinity; if (!place) return;
    // The wall of screens behind the band, and the cloth over the seats from which it can't be seen.
    const W = STAGE.wide / 2 - 0.16, f = -STAGE.deep / 2 + 0.145, at = (a: number, high: number): P3 => { const q = onStage(place, a, f); return [q.x, this.up + high * place.size, q.z]; };
    this.wall = this.screen([at(-W, STAGE.deck + 0.82), at(W, STAGE.deck + 0.82), at(W, STAGE.deck + 0.14), at(-W, STAGE.deck + 0.14)], 340, 120); (this.wall.mesh.material as THREE.Material).side = THREE.DoubleSide;
    const cloth = new Shape();
    for (const s of this.seats) if (!seesStage(place, s)) {
      const cx = Math.cos(s.face) * APART * 0.62, cz = -Math.sin(s.face) * APART * 0.62, bx = -Math.sin(s.face) * 0.04, bz = -Math.cos(s.face) * 0.04;
      const [a, b, c, d] = ([[-1, 1, 0.085], [1, 1, 0.085], [1, -1, 0.02], [-1, -1, 0.02]] as const).map(([p, q, high]) => this.place([s.x + cx * p + bx * q, s.up + high, s.z + cz * p + bz * q]).toArray()) as [P3, P3, P3, P3];
      cloth.quad(d, c, b, a, s.row % 2 ? 0x343a4b : 0x2c3140);
    }
    if (cloth.triangles) { this.covers = new THREE.Mesh(cloth.geometry(), SOLID); this.covers.frustumCulled = false; this.group.add(this.covers); }
  }

  // turned: a way on the plan, as it is seen.
  update(show: Show, angle: number, turned: (way: Point) => Point, zoom: number, dark: number, on: number, things: Things, lights: Lights): void {
    this.lay(show);
    const now = performance.now() / 1000, t = show.minute * 60, { layout, up } = this, place = layout?.place, dir = (x: number, z: number) => { const w = turned(this.way(x, z)); return facingOf(w.x, w.y, 3); };
    // How much of the night is gone here: the stage and those before it are as bright as by day.
    const lamp = layout?.lamp, lit = (x: number, z: number) => { if (!lamp) return 0; const k = Math.hypot(x - lamp.x, z - lamp.z) / lamp.r; return BRIGHT * Math.max(0, k < 0.5 ? 1 : 2 - k * 2); };
    const rate = zoom < FAR ? SLOW : PAINTS, moves = now - this.painted > 1 / rate;
    if (!(Math.abs(angle - this.angle) < RESORT)) { const c = Math.cos(angle), s = Math.sin(angle), far = this.seats.map(q => { const p = this.place([q.x, 0, q.z]); return p.x * (c - s) + p.z * (c + s); }); this.angle = angle; this.order = this.seats.map((_, i) => i).sort((a, b) => far[a]! - far[b]!); }
    if (this.next || moves) this.audience(show, t, dir, angle, now, layout ? lit : () => on * SEEN, place);
    if (layout && moves) this.ground(layout, show, t, dir, angle, zoom, lit);
    if (!layout) for (const name of ['crowd', 'band']) { const c = this.cards.get(name); if (c) { c.begin(angle); c.done(); } }
    this.play(show, t, dir, angle, on * dark);
    if (now - this.wrote > 1 / (zoom < FAR ? SLOW : SCREEN)) {
      this.wrote = now;
      if (this.board) { paintScreen(this.board.canvas.getContext('2d')!, show, t); this.board.map.needsUpdate = true; }
      if (this.wall) { const { canvas, map } = this.wall, c = canvas.getContext('2d')!; c.save(); c.scale(canvas.width, canvas.height); paintWall(c, show, t); c.restore(); map.needsUpdate = true; }
    }
    if (layout) this.stands(layout, things, lights, dark, lit);
    if (place) for (const b of beamsAt(t, show)) {
      const [p, q] = [b.from, b.to].map(([a, high, f]) => { const s = onStage(place, a, f); return this.place([s.x, up + high * place.size, s.z]); }) as [THREE.Vector3, THREE.Vector3];
      q.sub(p); lights.shaft(p.x, p.y, p.z, [q.x, q.y, q.z], 36 * place.size / PX, b.colour, b.bright * 0.12, b.bright * 0.68);
    }
  }
  // Those in the seats: a part of them in each picture, and all at once when each has been asked.
  private audience(show: Show, t: number, dir: (x: number, z: number) => number, angle: number, now: number, lit: (x: number, z: number) => number, place: Layout['place']): void {
    const fans = this.sheet('fans'); if (!fans || !this.seats.length) { this.painted = now; return; }
    const { seats, frame, hop } = this, { of, cards } = fans; if (!this.next) this.mood = moodAt(t, show);
    const to = Math.min(seats.length, this.next + PART);
    for (let i = this.next; i < to; i++) {
      const s = seats[i]!; if (!taken(i, seats.length, show) || place && !seesStage(place, s)) { frame[i] = -1; continue; }
      const d = doing(i, s, this.mood!), from = s.away ? AWAY_FANS : HOME_FANS;
      frame[i] = folkFrame(of, FAN_SHOWS, from[Math.floor(noise(i, 9, 736) * from.length)]!, d.show, dir(Math.sin(s.face), Math.cos(s.face)), d.t); hop[i] = d.jump * HOP;
    }
    this.next = to; if (to < seats.length) return;
    this.next = 0; this.painted = now; cards.begin(angle);
    for (const i of this.order) { const f = frame[i]!; if (f < 0) continue; const s = seats[i]!; cards.put(this.tile(s.x, s.z), s.up * UP_PX + hop[i]!, of.frames[f]!, FAN / of.tall, { lit: lit(s.x, s.z) }); }
    cards.done(true);
  }
  // Before the stage and between the stalls, and the band.
  private ground(layout: Layout, show: Show, t: number, dir: (x: number, z: number) => number, angle: number, zoom: number, lit: (x: number, z: number) => number): void {
    const { up } = this, { place, people } = layout, high = up * UP_PX, crowd = this.sheet('crowd'), band = place && this.sheet('band'); if (!this.seats.length) this.painted = performance.now() / 1000;
    if (crowd) {
      const { of, cards } = crowd, size = FAN * people / of.tall, look = place ? facing(place) + Math.PI : 0, ahead = dir(Math.sin(look), Math.cos(look)), g = grooveAt(t, show), someone = (i: number) => CROWD_IDS[Math.floor(noise(i, 9, 770) * CROWD_IDS.length)]!;
      const person = (x: number, z: number, who: string, does: keyof typeof CROWD_SHOWS, way: number, at: number, jump = 0) => cards.put(this.tile(x, z), high + jump * HOP * people, of.frames[folkFrame(of, CROWD_SHOWS, who, does, way, at)]!, size, { lit: lit(x, z) });
      cards.begin(angle);
      standersOf(layout).forEach((s, i) => { if (cameToo(i, show)) { const d = standing(i, s.near, t, g); person(s.x, s.z, someone(i), d.show, ahead, d.t, d.jump); } });
      sellersOf(layout).forEach((s, i) => { person(s.x, s.z, someone(i + 7000), 'stand', dir(s.way!.x, s.way!.z), 0); });
      if (zoom > 0.3) for (let i = 0; i < layout.strollers; i++) if (cameToo(i + 5000, show)) { const s = strollAt(i, t, layout); person(s.x, s.z, CROWD_IDS[i % CROWD_IDS.length]!, s.walks ? 'walk' : 'stand', dir(s.way.x, s.way.z), s.t); }
      cards.done();
    }
    if (band && place) {
      const { of, cards } = band, o = onStage(place, 0, 0); cards.begin(angle);
      for (const b of bandAt(t, show)) { const q = onStage(place, b.a, b.f), to = onStage(place, b.way.a, b.way.f); cards.put(this.tile(q.x, q.z), (up + (STAGE.deck + b.up) * place.size) * UP_PX, of.frames[folkFrame(of, BAND_SHOWS, b.who, b.show, dir(to.x - o.x, to.z - o.z), b.t)]!, FAN * 1.12 * people / of.tall, { lit: BRIGHT }); }
      cards.done();
    }
  }
  // Two teams, who judges them, and the ball.
  private play(show: Show, t: number, dir: (x: number, z: number) => number, angle: number, light: number): void {
    const { up, ball: one } = this, { pitch } = BOWLS[this.design]!, on = playing(show), of = on ? this.sheet(this.cast) : this.cards.has(this.cast) ? this.sheet(this.cast) : undefined; one.begin(angle); of?.cards.begin(angle);
    if (on && of) {
      const { team, ball } = field(t, show), shows: Record<string, number> = this.cast === 'players' ? PLAYER_SHOWS : this.cast === 'gridders' ? GRID_SHOWS : BALL_SHOWS, look = { lit: light * 0.6 };
      for (const p of team) of.cards.put(this.tile(p.x * pitch.w / 2, p.z * pitch.d / 2), up * UP_PX, of.of.frames[folkFrame(of.of, shows, p.who, p.doing, dir(p.way.x * pitch.w, p.way.z * pitch.d), p.t)]!, PLAYER / of.of.tall, look);
      if (!ball.hidden) one.put(this.tile(ball.x * pitch.w / 2, ball.z * pitch.d / 2), (up + ball.up) * UP_PX, this.cast === 'gridders' ? [24, 0, 24, 16, -12, -16] : [0, 0, 16, 16, -8, -16], 3.2 / 16, look);
    }
    one.done(); of?.cards.done();
  }
  // The stage, the stalls and all else that is only there while something is on.
  private stands({ place, things: list, over }: Layout, things: Things, lights: Lights, dark: number, lit: (x: number, z: number) => number): void {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), size = new THREE.Vector3(), y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3();
    const put = (id: string, x: number, z: number, turn: number, by: number) => {
      if (!things.want(id)) return;
      const at = this.place([x, this.up, z]), bright = Math.max(0.35, lit(x, z)); q.setFromAxisAngle(y, (turn + this.turn) * Math.PI / 2); things.stock.put(id, m.compose(at, q, size.setScalar(by)), 1, this.up, bright);
      if (dark > 0.02) for (const s of things.shines.get(id)!) { p.set(s.x, s.y, s.z).multiplyScalar(by).applyQuaternion(q).add(at); lights.add(GLOW, p.x, p.y, p.z, s.wide * by, s.colour, 0, 0.5); }
    };
    if (place) put('concert-stage', place.x, place.z, place.turn, place.size);
    for (const s of list) put(s.model, s.x, s.z, s.turn, s.size);
    if (over) put(over, 0, 0, 0, 1);
  }
  // A glow at every lamp, and their light on the grass. on: how far they are on.
  shine(on: number, lights: Lights): void {
    const l = LAMPS[this.design]!, fair = this.design === FAIR, { pitch } = l;
    for (const spot of l.at) {
      const p = this.place(ahead(l, spot, fair ? 0 : 0.3)), to = this.place(ahead(l, spot, 1)).sub(this.place(spot)), faces = fair ? undefined : { x: to.x, y: to.z };
      lights.add(GLOW, p.x, p.y, p.z, HALO / PX, fair ? WARM : WHITE, 0, on * (fair ? 0.5 : 0.24)); // from behind there is just their glow
      if (faces) lights.add(GLOW, p.x, p.y, p.z, HALO / PX, WHITE, 0, on * 0.26, faces);
      lights.add(SOFT, p.x, p.y, p.z, CORE / PX, WHITE, 0, on, faces);
    }
    const side = this.turn % 2, pool = (x: number, up: number, z: number, w: number, d: number, colour: number, much: number) => { const c = this.place([x, up, z]); lights.add(POOL, c.x, c.y, c.z, side ? d : w, colour, 0, on * much, undefined, side ? w : d); };
    if (fair) pool(0, pitch.up + 0.03, 0, pitch.w * 1.25, pitch.d * 1.25, WARM, 0.3);
    else for (const a of [-0.36, -0.12, 0.12, 0.36]) for (const b of [-0.24, 0.24]) pool(a * pitch.w, pitch.up + 0.03, b * pitch.d, pitch.w * 0.62, pitch.d * 1.05, GRASS, FLOOD * (l.flood ?? 1)); // many small ones: as bright at the goals as in the middle
    if (fair) return;
    // The seats have some of it too.
    pool(0, Math.max(...l.at.map(a => a[1])) * 0.8, 0, (pitch.w + 2.6) * 1.2, (pitch.d + 2.6) * 1.2, WHITE, HAZE);
  }
  drop(): void { for (const c of [...this.cards.values(), this.ball]) { c.mesh.geometry.dispose(); c.mesh.material.uniforms.map!.value.dispose(); c.mesh.material.dispose(); } this.unscreen(this.board); this.unscreen(this.wall); this.covers?.geometry.dispose(); this.group.removeFromParent(); }
}

export class Shows3 {
  readonly group = new THREE.Group();
  private readonly things = new Things();
  private readonly all = new Map<string, Show3>(); private readonly on = new Map<string, number>(); // how far the lamps are on, by site
  constructor() { this.group.add(this.things.stock.group); }

  // near: is a place in view? shut: is this one still being built?
  update(dt: number, view: CityView, draws: readonly Draw[], now: number, angle: number, turned: (way: Point) => Point, near: (p: Point) => boolean, zoom: number, level: number, dark: number, shut: (id: string) => boolean, lights: Lights): void {
    const { things: { stock }, all, on } = this; stock.begin(level);
    for (const id of new Set([...draws.map(d => d.site), ...on.keys()])) {
      const site = view.sites.find(s => s.id === id), d = draws.find(d => d.site === id);
      if (!site || !BOWLS[site.design] || shut(id)) { on.delete(id); all.get(id)?.drop(); all.delete(id); continue; }
      const minute = d ? (now - d.starts) / 6e4 : 0, full = site.design !== FAIR && d?.show.kind === 'concert' && minute >= 0 && minute < d.show.length ? DIM : 1, was = on.get(id) ?? 0, k = d && was > full ? Math.max(full, was - dt / SOON) : Math.max(0, Math.min(full, was + (d ? dt : -dt) / SOON));
      if (d || k > 0) on.set(id, k); else on.delete(id);
      const seen = zoom >= LEAST && near({ x: (site.rect.x + site.rect.w / 2) * CELL, y: (site.rect.y + site.rect.h / 2) * CELL }), had = all.get(id);
      let show = had?.design === site.design && had.rect === JSON.stringify([site.rect, site.front]) ? had : undefined; if (had && had !== show) { had.drop(); all.delete(id); }
      if (seen && !show) { all.set(id, show = new Show3(site)); this.group.add(show.group); }
      if (!show) continue;
      show.group.visible = seen && !!d; if (!seen) continue;
      if (d) show.update({ ...d.show, minute }, angle, turned, zoom, dark, k, this.things, lights); // by the second, also between two looks at who comes
      if (k * dark > 0.01 && LAMPS[site.design]) show.shine(k, lights);
    }
    for (const [id, s] of all) if (!on.has(id)) { s.drop(); all.delete(id); }
    stock.done();
  }
}
