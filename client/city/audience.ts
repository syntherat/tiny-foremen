// The inside of a stadium while something is on (docs/events.md): thousands in the stands, who plays, and the big
// screen. What they do: shared/city/audience.ts. The audience is painted into one picture, some times a second, and
// that is cut into the same slices as the stadium's own picture, so what stands in front of it stays in front.
import * as Phaser from 'phaser';
import { baseballAt, ballplayersAt } from '../../shared/city/baseball.ts';
import { gridBallAt, griddersAt } from '../../shared/city/gridiron.ts';
import { bandAt, beamsAt, cameToo, facing, grooveAt, layoutIn, onStage, STAGE, seesStage, sellersOf, standersOf, standing as danceOf, strollAt, type Layout, type Musician } from '../../shared/city/concert.ts';
import { ballAt, doing, moodAt, playersAt, playing, taken, type Mood, type Show } from '../../shared/city/audience.ts';
import { AWAY_FANS, BALL_SHOWS, BAND_SHOWS, CROWD_IDS, CROWD_SHOWS, GRID_SHOWS, FAN_SHOWS, folkFrame, HOME_FANS, PLAYER_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import { drawnAs, sheetName, type Pieces } from '../../shared/city/stagePieces.ts';
import { APART, BOWLS, FAIR, grassAt, SCREENS, seatsOf, seenAt, SPORTS } from '../../shared/city/stands.ts';
import { noise } from '../../shared/noise.ts';
import type { Point } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import { tileAt } from '../iso.ts';
import { ART } from './foreman.ts';
import { HIGH, paintScreen, paintWall, WIDE } from './screen.ts';
import type { Side } from './side.ts';
import { put, sheetOf } from './townspeople.ts';

const SCREEN = 12; //                     times a second the big screen changes
const FAN = 10.5, PLAYER = 13, HOP = 3.2; // pixels: how tall one is (as UNIT for the townspeople), and how high they jump
const HEAD = 90; //                       pixels over the picture of the festival ground, for the stage's roof
const PART = 700; //                       of them painted in one frame
const PAINTS = 14, FAR = 0.45, SLOW = 2, LEAST = 0.2; // times a second; from this zoom out less often, and from this one not at all

type Fan = { i: number; x: number; y: number; dir: number; who: string }; // x, y: pixels in the picture
// Where a place in the model is on the screen: x, up and z are cells from the middle of its plot.
type Map2 = { at: (x: number, up: number, z: number) => { x: number; y: number }; dir: (x: number, z: number) => number; size: number };
type Set3 = { cuts: Pieces; images: Map<string, HTMLImageElement> }; // scripts/render-stages.ts
// What is painted, from the back to the front: somebody in a seat, before the stage, selling or strolling, something that stands there, or some of the band.
type Step = { fan: Fan } | { stander: Fan; near: number } | { seller: Fan } | { stroller: number } | { piece: string; turn: number; x: number; y: number; scale: number } | { band: 'back' | 'front' } | { wall: true } | { front: { x: number; y: number } } | { cover: number[][]; dark: boolean }; // cover: a cloth over a closed seat
export type Standing3 = { image: CanvasImageSource & { width: number; height: number }; name: string; cards: { at: Point; up: number; cut: readonly number[]; scale: number }[] }; // for the live turn
export type Stage3 = { x: number; z: number; turn: number; up: number; layout: Layout }; // the stage and the stalls, for the live turn: the middle of the plot, in cells
export type Screen3 = { canvas?: HTMLCanvasElement; shine?: number; // no canvas: light, this bright
  corners: { at: Point; up: number }[] };

// Who is on the field and where the ball is, whatever they play. way: where they look or run; up: in cells.
type Team = { x: number; z: number; who: string; doing: string; way: { x: number; z: number }; t: number }[];
type Ball = { x: number; z: number; up: number; hidden?: boolean };
function field(t: number, s: Show): { team: Team; ball: Ball } {
  if (s.sport) return { ball: (s.sport === 'baseball' ? baseballAt : gridBallAt)(t, s.seed), team: (s.sport === 'baseball' ? ballplayersAt : griddersAt)(t, s.seed).map((p, i) => ({ ...p, t: p.t ?? t * 1.7 + i * 0.13 })) };
  const ball = ballAt(t, s.seed);
  return { ball: { ...ball, up: ball.up * 0.35 }, team: playersAt(t, s).map((p, i) => ({ ...p, way: p.doing === 'run' ? p.way : { x: ball.x - p.x, z: ball.z - p.z }, t: t * 1.7 + i * 0.13 })) };
}

type Sorted = { step: Step; y: number; behind: boolean };
const turnOf = (name: string): number => Number(name.slice(name.lastIndexOf('-') + 1)); // of a picture: which side it shows

let made = 0;
export class Inside {
  private readonly scene: Phaser.Scene;
  private readonly id: string;
  readonly design: string;
  private readonly cast: 'players' | 'ballplayers' | 'gridders';
  private readonly shows: Record<string, number>;
  private fans?: FolkSheet;
  private players?: FolkSheet;
  private key = '';
  private texture?: Phaser.Textures.CanvasTexture;
  private images: Phaser.GameObjects.Image[] = [];
  private list: Step[] = [];
  private steady: { before: Sorted[]; stage: Step[]; after: Sorted[]; last: Step[] } | undefined; // all but those who stroll
  private layout?: Layout | undefined; // what stands on the ground now: nothing during a match
  private cuts?: Pieces;
  private band?: FolkSheet;
  private crowd?: FolkSheet;
  private readonly sheets = new Map<string, HTMLImageElement | 'coming'>();
  private lit?: { texture: Phaser.Textures.CanvasTexture; image: Phaser.GameObjects.Image; x: number; y: number; w: number; h: number; at: { x: number; y: number }; r: number };
  private readonly beams: Phaser.GameObjects.Image[] = [];
  private painted = -Infinity;
  private readonly team: Phaser.GameObjects.Image[] = [];
  private ball?: Phaser.GameObjects.Image;
  private readonly flat?: HTMLCanvasElement;
  private board?: { texture: Phaser.Textures.CanvasTexture; image: Phaser.GameObjects.Image; at: string };
  private show?: Show;
  private wrote = -Infinity;

  private readonly side: number; // which way it looks: a stage stands so that you see the band

  constructor(scene: Phaser.Scene, id: string, design: string, side: number) {
    this.scene = scene; this.id = id; this.design = design; this.side = side;
    const sport = SPORTS[design];
    [this.cast, this.shows] = sport === 'baseball' ? ['ballplayers', BALL_SHOWS] : sport ? ['gridders', GRID_SHOWS] : ['players', PLAYER_SHOWS];
    if (SCREENS[design]) this.flat = Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH });
    void Promise.all([sheetOf(scene, 'fans'), sheetOf(scene, this.cast)]).then(([fans, players]) => { this.fans = fans; this.players = players; }, () => { /* said already */ });
  }

  get objects(): Phaser.GameObjects.Image[] { return [...this.images, ...this.team, ...this.ball ? [this.ball] : [], ...this.board ? [this.board.image] : [], ...this.lit ? [this.lit.image] : [], ...this.beams]; }

  private map(side: Side): Map2 | undefined {
    const top = (at: [number, number, number]) => side.structures.topOf(this.id, at), o = top([0, 0, 0]), x = top([1, 0, 0]), z = top([0, 0, 1]), up = top([0, 1, 0]);
    if (!o || !x || !z || !up) return undefined;
    const way = (p: { tile: Point }) => ({ x: p.tile.x - o.tile.x, y: p.tile.y - o.tile.y }), wx = way(x), wz = way(z);
    return {
      at: (a, b, c) => ({ x: o.x + (x.x - o.x) * a + (z.x - o.x) * c, y: o.y + (x.y - o.y) * a + (z.y - o.y) * c + (up.y - o.y) * b }),
      dir: (a, c) => facingOf(wx.x * a + wz.x * c, wx.y * a + wz.y * c, 3), size: o.size,
    };
  }

  update(side: Side, camera: Phaser.Cameras.Scene2D.Camera, show: Show, glow = 0): void {
    this.show = show;
    this.layout = show.kind === 'match' ? undefined : layoutIn(this.design, this.side, show.fair);
    const { fans, players } = this, there = side.structures.pictureOf(this.id), view = camera.worldView, now = performance.now() / 1000, t = show.minute * 60;
    const above = there && this.design === FAIR ? HEAD * there.sharp : 0, p = there && above ? { ...there, top: there.top - HEAD, info: { ...there.info, height: there.info.height + above } } : there; // the stage is higher than the picture of the ground
    const near = p && camera.zoom >= LEAST && p.left < view.right && p.top < view.bottom && p.left + p.info.width / p.sharp > view.x && p.top + p.info.height / p.sharp > view.y;
    const m = near && fans && players && p.info.seen ? this.map(side) : undefined;
    if (!p || !m || !fans || !players) { for (const o of this.objects) o.setVisible(false); return; }
    const stage = this.layout ? this.stageOf(p.name) : undefined;
    const key = [!!stage, show.fair, p.name, p.left, p.top, p.sharp, p.slices.map(s => s.depth)].join();
    if (key !== this.key) { this.key = key; this.lay(p, m, side, stage); }
    if (this.next || now - this.painted > 1 / (camera.zoom < FAR ? SLOW : PAINTS)) this.paint(p, m, fans, show, t, stage);
    for (const o of this.images) o.setVisible(true).setAlpha(p.alpha);
    this.play(p, m, players, show, t, side);
    this.light(m, show, t, side, p.alpha);
    this.glare(p, m, show, t, glow, side);
  }

  // Everybody's seat, and the picture they are painted in.
  private lay({ name, left, top, sharp, slices, info }: NonNullable<ReturnType<Side['structures']['pictureOf']>>, m: Map2, side: Side, stage?: Set3): void {
    const seats = seatsOf(this.design), seen = info.seen!;
    const fans = seats.flatMap((s, i): Fan[] => {
      if (!seenAt(seen, i)) return [];
      const p = m.at(s.x, s.up, s.z), from = s.away ? AWAY_FANS : HOME_FANS;
      return [{ i, x: (p.x - left) * sharp, y: (p.y - top) * sharp, dir: m.dir(Math.sin(s.face), Math.cos(s.face)), who: from[Math.floor(noise(i, 9, 736) * from.length)]! }];
    }).sort((a, b) => a.y - b.y);
    this.steady = undefined;
    if (stage) this.steady = this.steps(fans, stage, { name, left, top, sharp }, m); else this.list = fans.map(fan => ({ fan }));
    this.clear();
    if (stage) this.lamp({ left, top, sharp, info }, m, side);
    const texture = this.texture = this.scene.textures.createCanvas('audience-' + made++, info.width, info.height)!, whole = side.structures.before(this.id, left + info.width / sharp / 2, info.width / sharp / 2);
    this.images = (slices.length ? slices : [{ from: 0, to: info.width, depth: whole }]).filter(s => s.to > s.from).map(({ from, to, depth }, n) => {
      texture.add('s' + n, 0, from, 0, to - from, info.height);
      return this.scene.add.image(left + from / sharp, top, texture.key, 's' + n).setOrigin(0).setScale(1 / sharp).setDepth(depth + 0.003);
    });
    side.take(this.images);
    this.painted = -Infinity;
    this.next = 0;
  }

  // A part of them each frame, on a page behind the one that shows: thousands at once would make that frame late.
  private readonly page = document.createElement('canvas');
  private next = 0;
  private mood?: Mood;
  private paint({ left, top, sharp }: { left: number; top: number; sharp: number }, m: Map2, sheet: FolkSheet, show: Show, t: number, stage?: Set3): void {
    const front = this.texture!.context, { page } = this, c = page.getContext('2d')!, image = this.scene.textures.get('fans').getSourceImage() as HTMLImageElement, seats = seatsOf(this.design), k = FAN * m.size * sharp / sheet.tall, hop = HOP * m.size * sharp;
    if (!this.next) {
      this.mood = moodAt(t, show);
      if (this.steady) this.list = this.mingle(this.steady, m, { left, top, sharp }, t, show);
      if (page.width !== front.canvas.width || page.height !== front.canvas.height) { page.width = front.canvas.width; page.height = front.canvas.height; } else c.clearRect(0, 0, page.width, page.height);
    }
    const to = Math.min(this.list.length, this.next + PART);
    for (; this.next < to; this.next++) {
      const step = this.list[this.next]!;
      if (!('fan' in step)) { if (stage) this.onGrass(c, step, { m, sharp, k: FAN * m.size * sharp, hop, show, t, stage }); continue; }
      const { i, x, y, dir, who } = step.fan;
      if (!taken(i, seats.length, show)) continue;
      const d = doing(i, seats[i]!, this.mood!), [sx, sy, w, h, left, top] = sheet.frames[folkFrame(sheet, FAN_SHOWS, who, d.show, dir, d.t)]!;
      c.drawImage(image, sx, sy, w, h, x + left * k, y + top * k - d.jump * hop, w * k, h * k);
    }
    if (this.next < this.list.length) return;
    this.next = 0;
    this.painted = performance.now() / 1000;
    front.clearRect(0, 0, page.width, page.height);
    front.drawImage(page, 0, 0);
    this.texture!.refresh();
    if (this.lit) this.shine(this.lit);
  }

  // ---------- a concert (shared/city/concert.ts) ----------

  // The pictures for the side in view; undefined till they are all there.
  private stageOf(name: string): Set3 | undefined {
    const turn = turnOf(name), { over } = this.layout!, wanted = [...[0, 1, 2, 3].map(t => sheetName('stall', t)), ...this.design === FAIR ? [] : [sheetName('front-' + this.design, turn)], ...over ? [sheetName(over, turn)] : []];
    for (const id of wanted) if (!this.sheets.has(id)) {
      this.sheets.set(id, 'coming');
      const image = new Image(), failed = (e: Error) => console.warn("the stage can't be shown:", e.message);
      image.src = `${ART.from}stages/${id}.webp`;
      image.decode().then(() => { this.sheets.set(id, image); }, failed);
      if (this.sheets.size === 1) void Promise.all([fetch(ART.from + 'stages/stages.json').then(r => r.json() as Promise<Pieces>), sheetOf(this.scene, 'band'), sheetOf(this.scene, 'crowd')]).then(([cuts, band, crowd]) => { this.cuts = cuts; this.band = band; this.crowd = crowd; }, failed);
    }
    if (!this.cuts || !this.crowd || wanted.some(id => typeof this.sheets.get(id) !== 'object')) return undefined;
    return { cuts: this.cuts, images: this.sheets as Map<string, HTMLImageElement> };
  }
  // Is a place behind the stage, as it is seen now? The two ways of the model that go down the screen tell.
  private behind(m: Map2): (x: number, z: number) => boolean {
    const place = this.layout?.place;
    if (!place) return () => false;
    const o = m.at(0, 0, 0), ax = m.at(1, 0, 0), az = m.at(0, 0, 1), right = (p: Point) => p.x - o.x > 0 === p.y - o.y > 0, way = (p: Point) => Math.sign(p.y - o.y);
    const across = (x: number, z: number) => ({ u: (right(ax) ? x * way(ax) : 0) + (right(az) ? z * way(az) : 0), v: (right(ax) ? 0 : x * way(ax)) + (right(az) ? 0 : z * way(az)) });
    const ends = [-1, 1].map(k => { const q = onStage(place, k * STAGE.wide / 2, k * STAGE.deep / 2); return across(q.x, q.z); }), u = Math.min(ends[0]!.u, ends[1]!.u), v = Math.min(ends[0]!.v, ends[1]!.v);
    return (x, z) => { const q = across(x, z); return q.u < u || q.v < v; };
  }
  // In what order it all is painted. What is behind the stage comes before it, whatever is before it after it.
  private steps(seated: Fan[], { cuts }: Set3, { name, left, top, sharp }: { name: string; left: number; top: number; sharp: number }, m: Map2): NonNullable<Inside['steady']> {
    const layout = this.layout!, { place, over } = layout, { up } = BOWLS[this.design]!.pitch, seats = seatsOf(this.design), behind = this.behind(m), turn = turnOf(name);
    const pixel = (x: number, high: number, z: number) => { const q = m.at(x, high, z); return { x: (q.x - left) * sharp, y: (q.y - top) * sharp }; };
    const someone = (i: number) => CROWD_IDS[Math.floor(noise(i, 9, 770) * CROWD_IDS.length)]!;
    const piece = (model: string, at: { x: number; z: number }, turns: number, size: number): Step => ({ piece: model, turn: (turns + turn) % 4, ...pixel(at.x, up, at.z), scale: size / drawnAs(model) });
    const list: Sorted[] = seated.map(fan => {
      const s = seats[fan.i]!, there = behind(s.x, s.z);
      if (!place || seesStage(place, s)) return { step: { fan }, y: fan.y, behind: there };
      const cx = Math.cos(s.face) * APART * 0.62, cz = -Math.sin(s.face) * APART * 0.62, bx = -Math.sin(s.face) * 0.04, bz = -Math.cos(s.face) * 0.04;
      const cover = [[-1, 1, 0.085], [1, 1, 0.085], [1, -1, 0], [-1, -1, 0]].map(([a, b, high]) => { const q = pixel(s.x + cx * a! + bx * b!, s.up + high!, s.z + cz * a! + bz * b!); return [q.x, q.y]; });
      return { step: { cover, dark: s.row % 2 === 0 }, y: fan.y, behind: there };
    });
    const look = place ? facing(place) + Math.PI : 0;
    standersOf(layout).forEach((s, i) => { const p = pixel(s.x, up, s.z); list.push({ step: { stander: { i, ...p, dir: m.dir(Math.sin(look), Math.cos(look)), who: someone(i) }, near: s.near }, y: p.y, behind: behind(s.x, s.z) }); });
    sellersOf(layout).forEach((s, i) => { const p = pixel(s.x, up, s.z); list.push({ step: { seller: { i, ...p, dir: m.dir(s.way!.x, s.way!.z), who: someone(i + 7000) } }, y: p.y, behind: behind(s.x, s.z) }); });
    for (const t of layout.things) list.push({ step: piece(t.model, t, t.turn, t.size), y: pixel(t.x, up, t.z).y, behind: behind(t.x, t.z) });
    list.sort((a, b) => a.y - b.y);
    const stage: Step[] = [];
    if (place) {
      const front = onStage(place, 0, 1), back = onStage(place, 0, 0), part = (k: string) => piece('concert-' + k, place, place.turn, place.size);
      this.towards = m.at(front.x, 0, front.z).y > m.at(back.x, 0, back.z).y;
      if (this.towards) stage.push(part('deck'), part('rear'), { wall: true }, { band: 'back' }, part('gear'), { band: 'front' }, part('fore'), part('roof'));
      else stage.push(part('deck'), part('fore'), { band: 'front' }, part('gear'), { band: 'back' }, part('rear'), part('roof'));
    }
    const last: Step[] = [...over ? [piece(over, { x: 0, z: 0 }, 0, 1)] : [], ...cuts[`front-${this.design}@${turn}`] ? [{ front: pixel(0, 0, 0) }] : []];
    return { before: list.filter(q => q.behind), stage, after: list.filter(q => !q.behind), last };
  }
  // Those who stroll go among all that, each time where they are by now.
  private mingle({ before, stage, after, last }: NonNullable<Inside['steady']>, m: Map2, { left, top, sharp }: { left: number; top: number; sharp: number }, t: number, show: Show): Step[] {
    const layout = this.layout!, { up } = BOWLS[this.design]!.pitch, behind = this.behind(m), walkers: Sorted[] = [];
    this.where = { left, top };
    for (let i = 0; i < layout.strollers; i++) if (cameToo(i + 5000, show)) { const s = strollAt(i, t, layout); walkers.push({ step: { stroller: i }, y: (m.at(s.x, up, s.z).y - top) * sharp, behind: behind(s.x, s.z) }); }
    walkers.sort((a, b) => a.y - b.y);
    const merge = (still: Sorted[], moving: Sorted[]) => { const out: Step[] = []; let k = 0; for (const q of still) { while (k < moving.length && moving[k]!.y < q.y) out.push(moving[k++]!.step); out.push(q.step); } while (k < moving.length) out.push(moving[k++]!.step); return out; };
    return [...merge(before, walkers.filter(w => w.behind)), ...stage, ...merge(after, walkers.filter(w => !w.behind)), ...last];
  }
  private where = { left: 0, top: 0 };
  private towards = true; // does the stage look at us?

  private onGrass(c: CanvasRenderingContext2D, step: Exclude<Step, { fan: Fan }>, on: { m: Map2; sharp: number; k: number; hop: number; show: Show; t: number; stage: Set3 }): void {
    const { m, sharp, k, hop, show, t, stage: { cuts, images } } = on, layout = this.layout!, place = layout.place!, crowd = this.crowd!, { up } = BOWLS[this.design]!.pitch, { left, top } = this.where;
    const picture = (name: string) => this.scene.textures.get(name).getSourceImage() as HTMLImageElement;
    const draw = (from: CanvasImageSource, s: FolkSheet, frame: number, x: number, y: number, size: number) => { const [sx, sy, w, h, ox, oy] = s.frames[frame]!; c.drawImage(from, sx, sy, w, h, x + ox * size, y + oy * size, w * size, h * size); };
    const pixel = (x: number, high: number, z: number) => { const s = m.at(x, high, z); return { x: (s.x - left) * sharp, y: (s.y - top) * sharp }; };
    const lay = (id: string, turn: number, x: number, y: number, scale: number) => { const [sx, sy, w, h, ox, oy] = cuts[`${id}@${turn}`]!; c.drawImage(images.get(sheetName(id, turn))!, sx, sy, w, h, x + ox * scale, y + oy * scale, w * scale, h * scale); };
    const person = (who: string, show: keyof typeof CROWD_SHOWS, dir: number, at: number, x: number, y: number) => draw(picture('crowd'), crowd, folkFrame(crowd, CROWD_SHOWS, who, show, dir, at), x, y, k * layout.people / crowd.tall);
    if ('piece' in step) { lay(step.piece, step.turn, step.x, step.y, step.scale); return; }
    if ('cover' in step) { c.fillStyle = step.dark ? '#2c3140' : '#343a4b'; c.beginPath(); for (const [x, y] of step.cover) c.lineTo(x!, y!); c.fill(); return; }
    if ('front' in step) { // what a near stand hides of all this
      c.globalCompositeOperation = 'destination-out'; lay('front-' + this.design, turnOf(this.key.split(',')[2]!), step.front.x, step.front.y, 1); c.globalCompositeOperation = 'source-over';
      return;
    }
    if ('stander' in step) {
      const { i, x, y, dir, who } = step.stander;
      if (!cameToo(i, show)) return;
      const d = danceOf(i, step.near, t, this.groove(t, show));
      person(who, d.show, dir, d.t, x, y - d.jump * hop * layout.people);
      return;
    }
    if ('seller' in step) { person(step.seller.who, 'stand', step.seller.dir, 0, step.seller.x, step.seller.y); return; }
    if ('stroller' in step) {
      const s = strollAt(step.stroller, t, layout), p = pixel(s.x, up, s.z);
      person(CROWD_IDS[step.stroller % CROWD_IDS.length]!, s.walks ? 'walk' : 'stand', m.dir(s.way.x, s.way.z), s.t, p.x, p.y);
      return;
    }
    const spot = (a: number, high: number, f: number) => { const q = onStage(place, a, f); return pixel(q.x, up + high * place.size, q.z); };
    if ('wall' in step) {
      // The wall of screens, leaned the way it stands.
      const W = STAGE.wide / 2 - 0.16, f = -STAGE.deep / 2 + 0.145, a = spot(-W, STAGE.deck + 0.82, f), b = spot(W, STAGE.deck + 0.82, f), d = spot(-W, STAGE.deck + 0.14, f);
      c.save(); c.transform(b.x - a.x, b.y - a.y, d.x - a.x, d.y - a.y, a.x, a.y); paintWall(c, show, t); c.restore();
      return;
    }
    const band = this.band!, back = (b: Musician) => b.who === 'drummer' || b.who === 'keys';
    for (const b of bandAt(t, show).filter(b => back(b) === (step.band === 'back')).sort((a, b) => this.towards ? a.f - b.f : b.f - a.f)) {
      const q = spot(b.a, STAGE.deck + b.up, b.f), o = onStage(place, 0, 0), to = onStage(place, b.way.a, b.way.f);
      draw(picture('band'), band, folkFrame(band, BAND_SHOWS, b.who, b.show, m.dir(to.x - o.x, to.z - o.z), b.t), q.x, q.y, k * 1.12 * layout.people / band.tall);
    }
  }
  private corner?: { left: number; top: number; seen: string };
  private lately?: { t: number; groove: ReturnType<typeof grooveAt> };
  private groove(t: number, show: Show): ReturnType<typeof grooveAt> { if (this.lately?.t !== t) this.lately = { t, groove: grooveAt(t, show) }; return this.lately!.groove; }

  // After dark the stage and those before it are as bright as by day: that part of the picture once more, over the night, fading out.
  private lamp({ left, top, sharp, info }: { left: number; top: number; sharp: number; info: { width: number; height: number; seen?: string } }, m: Map2, side: Side): void {
    this.corner = { left, top, seen: info.seen! };
    const { lamp } = this.layout!, { up } = BOWLS[this.design]!.pitch, q = m.at(lamp.x, up + 0.35, lamp.z), one = m.at(1, 0, 0), o = m.at(0, 0, 0), r = Math.abs(one.x - o.x) * lamp.r * sharp, at = { x: (q.x - left) * sharp, y: (q.y - top) * sharp };
    const x = Math.max(0, Math.floor(at.x - r)), y = Math.max(0, Math.floor(at.y - r * 0.75)), w = Math.min(info.width, Math.ceil(at.x + r)) - x, h = Math.min(info.height, Math.ceil(at.y + r * 0.75)) - y;
    const texture = this.scene.textures.createCanvas('stage-' + made++, w, h)!;
    this.lit = { texture, x, y, w, h, r, at: { x: at.x - x, y: at.y - y }, image: this.scene.add.image(left + x / sharp, top + y / sharp, texture.key).setOrigin(0).setScale(1 / sharp).setData('light', 1).setDepth(side.structures.before(this.id, q.x, r / sharp) + 0.0036) };
    side.take([this.lit.image]);
  }
  private shine({ texture, x, y, w, h, at, r }: NonNullable<Inside['lit']>): void {
    const c = texture.context;
    c.globalCompositeOperation = 'copy';
    c.drawImage(this.page, x, y, w, h, 0, 0, w, h);
    c.globalCompositeOperation = 'destination-in';
    c.save(); c.translate(at.x, at.y); c.scale(1, 0.75);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, '#fff'); g.addColorStop(0.5, 'rgba(255,255,255,.96)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2); c.restore();
    c.globalCompositeOperation = 'source-over';
    texture.refresh();
  }
  // The beams, and how bright the stage is.
  private glare({ alpha }: { alpha: number }, m: Map2, show: Show, t: number, glow: number, side: Side): void {
    this.lit?.image.setVisible(glow > 0.01).setAlpha(glow * 0.94 * alpha);
    const place = this.layout?.place, list = this.lit && place ? beamsAt(t, show) : [], { up } = BOWLS[this.design]!.pitch;
    if (list.length && !this.scene.textures.exists('beam')) {
      const b = this.scene.textures.createCanvas('beam', 64, 128)!, c = b.context;
      for (let y = 0; y < 128; y++) { const half = 3 + 27 * y / 128, g = c.createLinearGradient(32 - half, 0, 32 + half, 0), a = (1 - y / 128) ** 0.8; g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(32 - half, y, half * 2, 1); }
      b.refresh();
    }
    if (this.beams.length < list.length) { const more = Array.from({ length: list.length - this.beams.length }, () => this.scene.add.image(0, 0, 'beam').setOrigin(0.5, 0).setBlendMode(Phaser.BlendModes.ADD).setData('light', 1)); this.beams.push(...more); side.take(more); }
    this.beams.forEach((o, i) => {
      const b = list[i];
      if (!b) { o.setVisible(false); return; }
      // A beam over the crowd ends where the grass can be seen: not on the stand before it.
      const over = i < 7, lands = (k: number) => { const q = onStage(place!, b.from[0] + (b.to[0] - b.from[0]) * k, b.from[2] + (b.to[2] - b.from[2]) * k), spot = grassAt(this.design, q.x, q.z); return spot >= 0 && seenAt(this.corner!.seen, seatsOf(this.design).length + spot); };
      let k = 1;
      while (over && k > 0.35 && !lands(k)) k -= 0.1;
      const to = over ? b.to.map((v, n) => n === 1 ? v : b.from[n]! + (v - b.from[n]!) * k) as typeof b.to : b.to;
      const from = over && !this.towards ? b.from.map((v, n) => v + (b.to[n]! - v) * 0.38) as typeof b.from : b.from; // from behind, the roof is before the lamps
      const [p, q] = [from, to].map(([a, high, f]) => { const s = onStage(place!, a, f); return m.at(s.x, up + high * place!.size, s.z); }) as [{ x: number; y: number }, { x: number; y: number }], long = Math.hypot(q.x - p.x, q.y - p.y);
      o.setVisible(true).setPosition(p.x, p.y).setRotation(Math.atan2(q.y - p.y, q.x - p.x) - Math.PI / 2).setDisplaySize(36 * m.size * place!.size, long * 1.05).setTint(b.colour).setAlpha(b.bright * (0.12 + 0.68 * glow) * alpha).setDepth(side.structures.before(this.id, p.x, 40 * m.size * place!.size) + 0.0045);
    });
  }
  private grassCards(show: Show, t: number, m: Map2, crowd: FolkSheet, card: (x: number, up: number, z: number, cut: readonly number[], scale: number, hop?: number) => Standing3['cards'][number]): Standing3['cards'] {
    const layout = this.layout!, { place } = layout, { up } = BOWLS[this.design]!.pitch, look = place ? facing(place) + Math.PI : 0, g = grooveAt(t, show), dir = m.dir(Math.sin(look), Math.cos(look)), size = FAN * m.size * layout.people;
    const person = (x: number, z: number, who: string, does: keyof typeof CROWD_SHOWS, dir: number, at: number, hop = 0) => card(x, up, z, crowd.frames[folkFrame(crowd, CROWD_SHOWS, who, does, dir, at)]!, size / crowd.tall, hop), someone = (i: number) => CROWD_IDS[Math.floor(noise(i, 9, 770) * CROWD_IDS.length)]!;
    return [
      ...standersOf(layout).flatMap((s, i) => { const d = danceOf(i, s.near, t, g); return cameToo(i, show) ? [person(s.x, s.z, someone(i), d.show, dir, d.t, d.jump * HOP * m.size * layout.people)] : []; }),
      ...sellersOf(layout).map((s, i) => person(s.x, s.z, someone(i + 7000), 'stand', m.dir(s.way!.x, s.way!.z), 0)),
      ...Array.from({ length: layout.strollers }, (_, i) => i).filter(i => cameToo(i + 5000, show)).map(i => { const s = strollAt(i, t, layout); return person(s.x, s.z, CROWD_IDS[i % CROWD_IDS.length]!, s.walks ? 'walk' : 'stand', m.dir(s.way.x, s.way.z), s.t); }),
    ];
  }

  // Two teams, who judges them, and the ball.
  private play({ info, alpha }: { info: { seen?: string }; alpha: number }, m: Map2, sheet: FolkSheet, show: Show, t: number, side: Side): void {
    const on = playing(show), { pitch } = BOWLS[this.design]!, seats = seatsOf(this.design).length, set = (o: Phaser.GameObjects.Image, x: number, z: number, up: number) => {
      const spot = grassAt(this.design, Math.max(-0.99, Math.min(0.99, x)) * pitch.w / 2, Math.max(-0.99, Math.min(0.99, z)) * pitch.d / 2), p = m.at(x * pitch.w / 2, pitch.up + up, z * pitch.d / 2);
      o.setVisible(up > 0.6 || spot >= 0 && seenAt(info.seen!, seats + spot)).setPosition(p.x, p.y).setAlpha(alpha).setDepth(side.structures.before(this.id, p.x, 4) + 0.0015 + p.y * 1e-7);
    };
    if (!on) { for (const o of [...this.team, this.ball]) o?.setVisible(false); return; }
    if (!this.ball) {
      if (!this.scene.textures.exists('football')) { const b = this.scene.textures.createCanvas('football', 16, 16)!, c = b.context; c.fillStyle = '#26302c'; c.beginPath(); c.arc(8, 8, 8, 0, 7); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(8, 8, 6.4, 0, 7); c.fill(); b.refresh(); }
      if (!this.scene.textures.exists('gridball')) { const b = this.scene.textures.createCanvas('gridball', 24, 16)!, c = b.context; c.fillStyle = '#f7efe0'; c.beginPath(); c.ellipse(12, 8, 12, 8, 0, 0, 7); c.fill(); c.fillStyle = '#8a4b26'; c.beginPath(); c.ellipse(12, 8, 10, 6.2, 0, 0, 7); c.fill(); c.fillStyle = '#ffffff'; c.fillRect(8, 7, 8, 2); b.refresh(); }
      this.ball = this.scene.add.image(0, 0, this.cast === 'gridders' ? 'gridball' : 'football').setOrigin(0.5, 1);
      side.take([this.ball]);
    }
    const { team, ball } = field(t, show), more: Phaser.GameObjects.Image[] = [];
    while (this.team.length + more.length < team.length) more.push(this.scene.add.image(0, 0, this.cast, 0));
    if (more.length) { this.team.push(...more); side.take(more); }
    this.team.slice(team.length).forEach(o => o.setVisible(false)); // in baseball there are now more of them, now fewer
    team.forEach((p, i) => {
      const o = this.team[i]!;
      put(o.setScale(PLAYER * m.size / sheet.tall), sheet, folkFrame(sheet, this.shows, p.who, p.doing, m.dir(p.way.x * pitch.w, p.way.z * pitch.d), p.t));
      set(o, p.x, p.z, 0);
    });
    set(this.ball.setDisplaySize((this.cast === 'gridders' ? 4.8 : 3.2) * m.size, 3.2 * m.size), ball.x, ball.z, ball.up);
    if (ball.hidden) this.ball.setVisible(false);
  }

  // The big screen, from where it can be seen: the flat picture, leaned the way the screen stands.
  private light(m: Map2, show: Show, t: number, side: Side, alpha: number): void {
    const s = SCREENS[this.design], { flat } = this;
    if (!s || !flat) return;
    // As you look at it, its left is at +z. It is seen when it looks towards you, down the screen.
    const a = m.at(s.x, s.to, s.z + s.half), b = m.at(s.x, s.to, s.z - s.half), c = m.at(s.x, s.from, s.z + s.half), seen = m.at(1, 0, 0).y > m.at(0, 0, 0).y;
    if (!seen) { this.board?.image.setVisible(false); return; }
    const fine = 4, left = Math.min(a.x, b.x), top = Math.min(a.y, b.y), w = Math.ceil(Math.abs(b.x - a.x) * fine), h = Math.ceil((Math.abs(b.y - a.y) + c.y - a.y) * fine), at = [left, top, w, h].join();
    if (this.board?.at !== at) {
      this.dropBoard();
      const texture = this.scene.textures.createCanvas('screen-' + made++, w, h)!;
      this.board = { texture, at, image: this.scene.add.image(left, top, texture.key).setOrigin(0).setScale(1 / fine).setData('light', 1) };
      side.take([this.board.image]);
    }
    // Some times a second is enough for what it shows.
    if (t - this.wrote >= 0 && t - this.wrote < 1 / SCREEN && this.board!.image.visible) return;
    this.wrote = t;
    paintScreen(flat.getContext('2d')!, show, t);
    const { texture, image } = this.board!, pen = texture.context;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, w, h);
    pen.setTransform((b.x - a.x) * fine / WIDE, (b.y - a.y) * fine / WIDE, 0, (c.y - a.y) * fine / HIGH, (a.x - left) * fine, (a.y - top) * fine);
    pen.imageSmoothingQuality = 'high'; pen.drawImage(flat, 0, 0);
    texture.refresh();
    image.setVisible(true).setAlpha(alpha).setDepth(side.structures.before(this.id, left + w / fine / 2, w / fine / 2) + 0.004);
  }

  // Everybody for the live turn, those hidden from here too.
  standing(side: Side): Standing3[] {
    const { fans, players, show } = this, m = this.map(side);
    if (!fans || !players || !show || !m || !this.images[0]?.visible) return [];
    const { textures } = this.scene, { layout } = this, t = show.minute * 60, seats = seatsOf(this.design), mood = moodAt(t, show), { pitch } = BOWLS[this.design]!, high = -(m.at(0, 1, 0).y - m.at(0, 0, 0).y);
    const card = (x: number, up: number, z: number, cut: readonly number[], scale: number, hop = 0) => { const p = m.at(x, 0, z); return { at: side.by.back(tileAt(p.x, p.y)), up: up * high + hop, cut, scale }; };
    const crowd = seats.flatMap((s, i) => {
      if (!taken(i, seats.length, show) || layout?.place && !seesStage(layout.place, s)) return [];
      const from = s.away ? AWAY_FANS : HOME_FANS, d = doing(i, s, mood);
      return [card(s.x, s.up, s.z, fans.frames[folkFrame(fans, FAN_SHOWS, from[Math.floor(noise(i, 9, 736) * from.length)]!, d.show, m.dir(Math.sin(s.face), Math.cos(s.face)), d.t)]!, FAN * m.size / fans.tall, d.jump * HOP * m.size)];
    });
    const team = playing(show) ? field(t, show).team.map(p => card(p.x * pitch.w / 2, pitch.up, p.z * pitch.d / 2, players.frames[folkFrame(players, this.shows, p.who, p.doing, m.dir(p.way.x * pitch.w, p.way.z * pitch.d), p.t)]!, PLAYER * m.size / players.tall)) : [];
    const image = (name: string) => textures.get(name).getSourceImage() as HTMLImageElement;
    return [{ name: 'fans', image: image('fans'), cards: crowd }, { name: this.cast, image: image(this.cast), cards: team }, ...layout && this.crowd ? [{ name: 'crowd', image: image('crowd'), cards: this.grassCards(show, t, m, this.crowd, card) }] : [], ...layout?.place && this.band ? [{ name: 'band', image: image('band'), cards: bandAt(t, show).map(b => { const place = layout.place!, at = onStage(place, b.a, b.f), to = onStage(place, b.a + b.way.a, b.f + b.way.f); return card(at.x, pitch.up + (STAGE.deck + b.up) * place.size, at.z, this.band!.frames[folkFrame(this.band!, BAND_SHOWS, b.who, b.show, m.dir(to.x - at.x, to.z - at.z), b.t)]!, FAN * 1.12 * m.size * layout.people / this.band!.tall); }) }] : []];
  }
  get stands(): Layout | undefined { return this.lit && this.layout; }
  screen(side: Side): Screen3 | undefined {
    const s = SCREENS[this.design], m = this.map(side);
    if (!s || !this.flat || !m || !this.show) return undefined;
    const high = m.at(0, 0, 0).y - m.at(0, 1, 0).y;
    return { canvas: this.flat, corners: ([[s.half, s.to], [-s.half, s.to], [-s.half, s.from], [s.half, s.from]] as const).map(([z, up]) => { const p = m.at(s.x + 0.01, 0, s.z + z); return { at: side.by.back(tileAt(p.x, p.y)), up: up * high }; }) };
  }

  lawn(side: Side, shine: number): Screen3 | undefined {
    const m = this.map(side), { w, d, up } = BOWLS[this.design]!.pitch;
    if (!m || shine < 0.01) return undefined;
    const high = m.at(0, 0, 0).y - m.at(0, 1, 0).y;
    return { shine, corners: ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, z]) => { const p = m.at(x * w / 2, 0, z * d / 2); return { at: side.by.back(tileAt(p.x, p.y)), up: (up + 0.025) * high }; }) };
  }

  private clear(): void { for (const o of this.images) o.destroy(); this.images = []; this.lit?.image.destroy(); if (this.lit) this.scene.textures.remove(this.lit.texture); delete this.lit; if (this.texture) this.scene.textures.remove(this.texture); delete this.texture; }
  private dropBoard(): void { if (this.board) { this.board.image.destroy(); this.scene.textures.remove(this.board.texture); delete this.board; } }
  destroy(): void { for (const o of [...this.team, ...this.beams, this.ball]) o?.destroy(); this.clear(); this.dropBoard(); }
}
