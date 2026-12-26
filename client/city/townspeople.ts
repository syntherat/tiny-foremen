// The townspeople on the screen (docs/townspeople.md): a picture for each one near the camera, of all there are
// (shared/city/strollers.ts), and the building crew. Their two sheets are fetched when first needed.
import type { Barriers } from '../../shared/city/barriers.ts';
import type * as Phaser from 'phaser';
import type { When } from '../../shared/city/day.ts';
import { CREW_IDS, CREW_SHOWS, folkFrame, FOLK_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import { Strollers, type Member } from '../../shared/city/strollers.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Walking } from '../../shared/city/walking.ts';
import type { Light } from '../../shared/daylight.ts';
import type { Point, Rect } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import type { MoveName } from '../builders.ts';
import type { Player } from '../crew.ts';
import { iso } from '../iso.ts';
import { ART, UNIT } from './foreman.ts';
import { guests } from './guests.ts';
import { UP, type Side } from './side.ts';
import { colourOf, rainOf, TALL, umbrella, underOne } from './umbrellas.ts';

export const SIZE = 0.84; //    next to an agent, who should stand out
const ROUND = 30; //     pixels round the screen where they are drawn already
const PLATFORM = 0.13 * UP; // pixels a platform is high (scripts/render/stationModels.ts)
const FROM = 0.3; //     zoomed out further than this they are too small to see
const sheets = new WeakMap<Phaser.Textures.TextureManager, Map<string, Promise<FolkSheet>>>();

type SheetName = 'townspeople' | 'crew' | 'guests' | 'porters' | 'fans' | 'players' | 'ballplayers' | 'gridders' | 'band' | 'crowd';
export function sheetOf(scene: Phaser.Scene, name: SheetName): Promise<FolkSheet> {
  const { textures } = scene, all = sheets.get(textures) ?? new Map<string, Promise<FolkSheet>>();
  sheets.set(textures, all);
  let sheet = all.get(name);
  if (!sheet) {
    const picture = new Image();
    picture.src = `${ART.from}cast/${name}.png`;
    all.set(name, sheet = Promise.all([fetch(`${ART.from}cast/${name}.json`).then(r => r.json() as Promise<FolkSheet>), picture.decode()]).then(([sheet]) => {
      const texture = textures.addImage(name, picture)!;
      sheet.frames.forEach(([x, y, w, h], i) => texture.add(i, 0, x, y, w, h));
      return sheet;
    }));
    sheet.catch((e: Error) => { all.delete(name); console.warn(`${name} can't be shown:`, e.message); });
  }
  return sheet;
}
export const put = (image: Phaser.GameObjects.Image, sheet: FolkSheet, i: number) => { const [, , w, h, left, top] = sheet.frames[i]!; image.setFrame(i, true, false).setOrigin(-left / w, -top / h); };

// Just before the piece of a station they stand on, and behind a train that is before it (slices.ts).
const onFloor = (r: Rect) => r.x + r.y + (r.w + r.h) / 2 + 0.005;
// Before a bus shelter, or behind it: its picture is at a depth of its own (side.ts).
const byRoof = (side: Side, { at, road }: { at: Point; road: Point }) => { const p = side.by.point(at), to = side.by.step(road); return Math.floor(p.x) + Math.floor(p.y) + (to.x + to.y > 0 ? 0.45 : 0.1); };

export class Townspeople {
  readonly strollers: Strollers;
  private readonly shown = new Map<Member, { image: Phaser.GameObjects.Image; dir: number; at: Point; up: number; over?: Phaser.GameObjects.Image | undefined }>();
  private readonly folded: Phaser.GameObjects.Image[] = [];
  private rain = 0;
  private readonly spare: Phaser.GameObjects.Image[] = [];
  private sheet?: FolkSheet;
  private side?: Side;
  private up: (p: Point, h: Point) => number;
  private walking: Walking;
  private readonly scene: Phaser.Scene;

  // `ground`: the streets, and how high they are.
  constructor(scene: Phaser.Scene, view: CityView, ground: { walking: Walking; up: (p: Point, h: Point) => number }, share: number, when: When, bars?: Barriers) {
    this.scene = scene; this.up = ground.up; this.walking = ground.walking;
    this.strollers = new Strollers(view, ground.walking, when, share, bars);
    if (share) sheetOf(scene, 'townspeople').then(s => { this.sheet = s; }, () => { /* said already */ });
  }
  setCity(view: CityView, ground: { walking: Walking; up: (p: Point, h: Point) => number }): void { this.up = ground.up; this.walking = ground.walking; this.strollers.setCity(view, ground.walking); }

  // `held`: the view is turning, and everybody waits.
  update(dt: number, side: Side, camera: Phaser.Cameras.Scene2D.Camera, light: Light, when: When, held: boolean): void {
    this.strollers.when = when;
    if (!held) this.strollers.update(dt);
    const rain = rainOf(when.air), most = dt / 12; // within some seconds they are all up, or down
    this.rain += Math.max(-most, Math.min(most, rain - this.rain));
    const { sheet } = this;
    if (!sheet) return;
    if (side !== this.side) { this.side = side; side.take([...[...this.shown.values()].flatMap(s => s.over ? [s.image, s.over] : [s.image]), ...this.spare, ...this.folded]); } // the spare ones too: the old side takes what it still has with it
    const { left, right, top, bottom } = camera.worldView, seen = new Set<Member>();
    if (camera.zoom > FROM) for (const party of this.strollers.parties) {
      if (party.away) continue;
      // Quickly past those far away: the first one says where they all are.
      const first = side.by.point(this.strollers.stand(party, party.members[0]!).at), q = iso(first.x, first.y);
      if (q.x < left - ROUND || q.x > right + ROUND || q.y < top - ROUND || q.y > bottom + ROUND * 2) continue;
      for (const m of party.members) {
        const s = this.strollers.stand(party, m), way = side.by.step(s.way), at = side.by.point(s.at), p = iso(at.x, at.y), up = s.floor ? s.floor.up * PLATFORM : this.up(s.at, s.way);
        const on = s.floor || s.roof ? undefined : this.walking.bridgeAt(s.at); // a bridge over the sea
        let o = this.shown.get(m);
        if (!o) {
          const image = this.spare.pop() ?? this.scene.add.image(0, 0, 'townspeople', 0).setScale(UNIT * SIZE / sheet.tall);
          this.shown.set(m, o = { image: image.setVisible(true), dir: 3, at: s.at, up });
          side.take([image]);
        }
        o.dir = facingOf(way.x, way.y, o.dir); o.at = s.at; o.up = up;
        put(o.image, sheet, folkFrame(sheet, FOLK_SHOWS, m.who, s.walking ? 'walk' : 'stand', o.dir, s.step));
        o.image.setPosition(p.x, p.y - up).setDepth(s.floor ? onFloor(side.by.rect(s.floor.rect)) + (at.x + at.y - s.floor.rect.x - s.floor.rect.y) % 1 * 0.004 : s.roof ? byRoof(side, s.roof) + (at.x + at.y) % 1 * 0.04 : on ? side.onSpan(on.bridge, on.s, 0.5, at.x + at.y) : Math.floor(at.x) + Math.floor(at.y) + 0.45 + (at.x + at.y) % 1 * 0.04).setAlpha(s.seen).setTint(light.tint);
        const dry = !!s.roof || !!s.floor || !underOne(m, this.rain);
        if (dry && o.over) { this.folded.push(o.over.setVisible(false)); o.over = undefined; }
        if (!dry) {
          if (!o.over) { o.over = (this.folded.pop() ?? umbrella(this.scene)).setFrame(colourOf(m)).setOrigin(0.5, 1).setVisible(true); side.take([o.over]); }
          o.over.setPosition(p.x, p.y - up + (TALL - UNIT * SIZE)).setDepth(o.image.depth + 0.0004).setAlpha(o.image.alpha);
        }
        seen.add(m);
      }
    }
    for (const [m, { image, over }] of this.shown) if (!seen.has(m)) { this.shown.delete(m); if (over) this.folded.push(over.setVisible(false)); this.spare.push(image.setVisible(false)); }
  }

  // Those on the screen as they stand, for the live turn.
  cards() { return [...this.shown.values()].flatMap(({ image, over, at, up }) => (over ? [image, over] : [image]).map(({ frame, scaleX, originX, originY }) => ({ at, up, frame, scale: scaleX, originX, originY }))); }
}

// One of the building crew, for client/crew.ts. `site`: where; a teammate's crew has red helmets (guests.ts).
export class CrewMember implements Player {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly tools = true;
  private sheet?: FolkSheet;
  private readonly who: string;
  private readonly scene: Phaser.Scene;
  private since = 0;
  private move: MoveName = 'stand';
  step = 0;

  private readonly site: string | undefined;
  private wears: 'crew' | 'guests' | undefined;

  constructor(scene: Phaser.Scene, i: number, site?: string) {
    this.scene = scene; this.site = site; this.who = CREW_IDS[i % CREW_IDS.length]!;
    this.sprite = scene.add.sprite(0, 0, '__DEFAULT').setVisible(false);
    this.dress();
  }
  private dress(): void {
    const wears = this.site !== undefined && guests.has(this.site) ? 'guests' : 'crew';
    if (this.wears === 'guests' || wears === this.wears) return; // they go home as they came
    this.wears = wears;
    sheetOf(this.scene, wears).then(sheet => { if (!this.sprite.scene || wears !== this.wears) return; this.sheet = sheet; this.sprite.setTexture(wears, 0).setScale(UNIT / sheet.tall).setVisible(true); }, () => { /* said already */ });
  }
  // The blow lands at the end of a swing, or with the shovel right down.
  get lands(): number { return this.move === 'hammer' ? 7 : 4; }
  show(move: MoveName, dir: number, start = 0): void {
    if (move !== this.move) { this.move = move; this.since = this.scene.time.now - start * 1000; }
    this.dress();
    if (!this.sheet) return;
    const show = move === 'hammer' ? 'hammer' : move === 'tend' ? 'dig' : move === 'walk' ? 'walk' : 'stand', t = (this.scene.time.now - this.since) / (show === 'walk' ? 420 : show === 'dig' ? 1300 : 900);
    this.step = Math.floor(t % 1 * CREW_SHOWS[show]);
    put(this.sprite, this.sheet, folkFrame(this.sheet, CREW_SHOWS, this.who, show, dir, t));
  }
}
