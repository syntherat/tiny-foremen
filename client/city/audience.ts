// The inside of a stadium while something is on (docs/events.md): thousands in the stands, who plays, and the big
// screen. What they do: shared/city/audience.ts. The audience is painted into one picture, some times a second, and
// that is cut into the same slices as the stadium's own picture, so what stands in front of it stays in front.
import * as Phaser from 'phaser';
import { baseballAt, ballplayersAt } from '../../shared/city/baseball.ts';
import { gridBallAt, griddersAt } from '../../shared/city/gridiron.ts';
import { ballAt, doing, moodAt, playersAt, playing, taken, type Mood, type Show } from '../../shared/city/audience.ts';
import { AWAY_FANS, BALL_SHOWS, GRID_SHOWS, FAN_SHOWS, folkFrame, HOME_FANS, PLAYER_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import { BOWLS, grassAt, SCREENS, seatsOf, seenAt, SPORTS } from '../../shared/city/stands.ts';
import { noise } from '../../shared/noise.ts';
import type { Point } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import { tileAt } from '../iso.ts';
import { HIGH, paintScreen, WIDE } from './screen.ts';
import type { Side } from './side.ts';
import { put, sheetOf } from './townspeople.ts';

const SCREEN = 12; //                     times a second the big screen changes
const FAN = 10.5, PLAYER = 13, HOP = 3.2; // pixels: how tall one is (as UNIT for the townspeople), and how high they jump
const PART = 700; //                       of them painted in one frame
const PAINTS = 14, FAR = 0.45, SLOW = 2, LEAST = 0.2; // times a second; from this zoom out less often, and from this one not at all

type Fan = { i: number; x: number; y: number; dir: number; who: string }; // x, y: pixels in the picture
// Where a place in the model is on the screen: x, up and z are cells from the middle of its plot.
type Map2 = { at: (x: number, up: number, z: number) => { x: number; y: number }; dir: (x: number, z: number) => number; size: number };
export type Standing3 = { image: CanvasImageSource & { width: number; height: number }; name: string; cards: { at: Point; up: number; cut: readonly number[]; scale: number }[] }; // for the live turn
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
  private list: Fan[] = [];
  private painted = -Infinity;
  private readonly team: Phaser.GameObjects.Image[] = [];
  private ball?: Phaser.GameObjects.Image;
  private readonly flat?: HTMLCanvasElement;
  private board?: { texture: Phaser.Textures.CanvasTexture; image: Phaser.GameObjects.Image; at: string };
  private show?: Show;
  private wrote = -Infinity;

  constructor(scene: Phaser.Scene, id: string, design: string) {
    this.scene = scene; this.id = id; this.design = design;
    const sport = SPORTS[design];
    [this.cast, this.shows] = sport === 'baseball' ? ['ballplayers', BALL_SHOWS] : sport ? ['gridders', GRID_SHOWS] : ['players', PLAYER_SHOWS];
    if (SCREENS[design]) this.flat = Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH });
    void Promise.all([sheetOf(scene, 'fans'), sheetOf(scene, this.cast)]).then(([fans, players]) => { this.fans = fans; this.players = players; }, () => { /* said already */ });
  }

  get objects(): Phaser.GameObjects.Image[] { return [...this.images, ...this.team, ...this.ball ? [this.ball] : [], ...this.board ? [this.board.image] : []]; }

  private map(side: Side): Map2 | undefined {
    const top = (at: [number, number, number]) => side.structures.topOf(this.id, at), o = top([0, 0, 0]), x = top([1, 0, 0]), z = top([0, 0, 1]), up = top([0, 1, 0]);
    if (!o || !x || !z || !up) return undefined;
    const way = (p: { tile: Point }) => ({ x: p.tile.x - o.tile.x, y: p.tile.y - o.tile.y }), wx = way(x), wz = way(z);
    return {
      at: (a, b, c) => ({ x: o.x + (x.x - o.x) * a + (z.x - o.x) * c, y: o.y + (x.y - o.y) * a + (z.y - o.y) * c + (up.y - o.y) * b }),
      dir: (a, c) => facingOf(wx.x * a + wz.x * c, wx.y * a + wz.y * c, 3), size: o.size,
    };
  }

  update(side: Side, camera: Phaser.Cameras.Scene2D.Camera, show: Show): void {
    this.show = show;
    const { fans, players } = this, p = side.structures.pictureOf(this.id), view = camera.worldView, now = performance.now() / 1000, t = show.minute * 60;
    const near = p && camera.zoom >= LEAST && p.left < view.right && p.top < view.bottom && p.left + p.info.width / p.sharp > view.x && p.top + p.info.height / p.sharp > view.y;
    const m = near && fans && players && p.info.seen ? this.map(side) : undefined;
    if (!p || !m || !fans || !players) { for (const o of this.objects) o.setVisible(false); return; }
    const key = [p.name, p.left, p.top, p.sharp, p.slices.map(s => s.depth)].join();
    if (key !== this.key) { this.key = key; this.lay(p, m, side); }
    if (this.next || now - this.painted > 1 / (camera.zoom < FAR ? SLOW : PAINTS)) this.paint(p, m, fans, show, t);
    for (const o of this.images) o.setVisible(true).setAlpha(p.alpha);
    this.play(p, m, players, show, t, side);
    this.light(m, show, t, side, p.alpha);
  }

  // Everybody's seat, and the picture they are painted in.
  private lay({ left, top, sharp, slices, info }: NonNullable<ReturnType<Side['structures']['pictureOf']>>, m: Map2, side: Side): void {
    const seats = seatsOf(this.design), seen = info.seen!;
    this.list = seats.flatMap((s, i): Fan[] => {
      if (!seenAt(seen, i)) return [];
      const p = m.at(s.x, s.up, s.z), from = s.away ? AWAY_FANS : HOME_FANS;
      return [{ i, x: (p.x - left) * sharp, y: (p.y - top) * sharp, dir: m.dir(Math.sin(s.face), Math.cos(s.face)), who: from[Math.floor(noise(i, 9, 736) * from.length)]! }];
    }).sort((a, b) => a.y - b.y);
    this.clear();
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
  private paint({ sharp }: { sharp: number }, m: Map2, sheet: FolkSheet, show: Show, t: number): void {
    const front = this.texture!.context, { page } = this, c = page.getContext('2d')!, image = this.scene.textures.get('fans').getSourceImage() as HTMLImageElement, seats = seatsOf(this.design), k = FAN * m.size * sharp / sheet.tall, hop = HOP * m.size * sharp;
    if (!this.next) {
      this.mood = moodAt(t, show);
      if (page.width !== front.canvas.width || page.height !== front.canvas.height) { page.width = front.canvas.width; page.height = front.canvas.height; } else c.clearRect(0, 0, page.width, page.height);
    }
    const to = Math.min(this.list.length, this.next + PART);
    for (; this.next < to; this.next++) {
      const { i, x, y, dir, who } = this.list[this.next]!;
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
    const { textures } = this.scene, t = show.minute * 60, seats = seatsOf(this.design), mood = moodAt(t, show), { pitch } = BOWLS[this.design]!, high = -(m.at(0, 1, 0).y - m.at(0, 0, 0).y);
    const card = (x: number, up: number, z: number, cut: readonly number[], scale: number, hop = 0) => { const p = m.at(x, 0, z); return { at: side.by.back(tileAt(p.x, p.y)), up: up * high + hop, cut, scale }; };
    const crowd = seats.flatMap((s, i) => {
      if (!taken(i, seats.length, show)) return [];
      const from = s.away ? AWAY_FANS : HOME_FANS, d = doing(i, s, mood);
      return [card(s.x, s.up, s.z, fans.frames[folkFrame(fans, FAN_SHOWS, from[Math.floor(noise(i, 9, 736) * from.length)]!, d.show, m.dir(Math.sin(s.face), Math.cos(s.face)), d.t)]!, FAN * m.size / fans.tall, d.jump * HOP * m.size)];
    });
    const team = playing(show) ? field(t, show).team.map(p => card(p.x * pitch.w / 2, pitch.up, p.z * pitch.d / 2, players.frames[folkFrame(players, this.shows, p.who, p.doing, m.dir(p.way.x * pitch.w, p.way.z * pitch.d), p.t)]!, PLAYER * m.size / players.tall)) : [];
    const image = (name: string) => textures.get(name).getSourceImage() as HTMLImageElement;
    return [{ name: 'fans', image: image('fans'), cards: crowd }, { name: this.cast, image: image(this.cast), cards: team }];
  }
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

  private clear(): void { for (const o of this.images) o.destroy(); this.images = []; if (this.texture) this.scene.textures.remove(this.texture); delete this.texture; }
  private dropBoard(): void { if (this.board) { this.board.image.destroy(); this.scene.textures.remove(this.board.texture); delete this.board; } }
  destroy(): void { for (const o of [...this.team, this.ball]) o?.destroy(); this.clear(); this.dropBoard(); }
}
