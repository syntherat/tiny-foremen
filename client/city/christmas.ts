// Christmas in a city, from 19 to 26 December, and New Year, from 31 December to 10 January (docs/christmas.md): the same places, other things. shared/city/ornaments.ts says what stands where; here each
// is a picture of its 3D model (scripts/render/christmasModels.ts, newYearModels.ts), made when it is first needed, and at night its lights once more, bright.
import type * as Phaser from 'phaser';
import type { Light } from '../../shared/daylight.ts';
import { ornamentsOf, type Ornament } from '../../shared/city/ornaments.ts';
import type { Terrain } from '../../shared/terrain.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { shownAt, type Decor, type Feast } from '../../shared/city/season.ts';
import { LANDMARK, pieceAt } from '../../shared/city/festiveWorks.ts';
import { workAt } from '../../shared/city/bigWorks.ts';
import type { SiteWork } from '../../shared/city/siteTrucks.ts';
import type { CityView } from '../../shared/city/view.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { iso } from '../iso.ts';
import { BigSite } from './bigSite.ts';
import { frameOf } from './models.ts';
import type { Side } from './side.ts';
import type { Card } from './turn.ts';

const up1 = ({ up }: Decor): boolean => up >= 1;
const SHEET = 1024, GAP = 2, MARGIN = 120;
const ROUND = /tree|fir|pot|post/; // the same from every side
// From this zoom on each can be seen; the rest from FROM on.
const FROM = 0.3, SOONER: Record<string, number> = { 'xmas-tree-grand': 0, 'xmas-tree-town': 0.1, 'xmas-fir': 0.22, 'xmas-arch-span': 0.22, 'xmas-arch-post': 0.22 };

type Pic = { frame: string; originX: number; originY: number };
type Look = { plain: Pic; glow: Pic };
type Spot = { o: Ornament; id?: string; big?: BigSite | undefined; // id: of a big one, that is built (festiveWorks.ts)
  at: { x: number; y: number }; x: number; y: number; depth: number; look: string; from: number };
type Shown = { image: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; spot?: Spot; look?: Look; there?: number };

export class Christmas {
  private readonly scene: Phaser.Scene;
  private readonly looks = new Map<string, Look | 'coming'>();
  private readonly shown = new Map<Spot, Shown>();
  private readonly spare: Shown[] = [];
  private list: Ornament[] = [];
  private spots: Spot[] = [];
  private side?: Side;
  private sheet: Phaser.Textures.CanvasTexture;
  private pen = { x: GAP, y: GAP, row: 0 };
  private tint = -1;

  readonly feast: Feast;
  private readonly year: number;

  constructor(scene: Phaser.Scene, view: CityView, scenery: Scenery, land: Terrain, feast: Feast, now: Date) {
    this.scene = scene; this.feast = feast; this.year = now.getFullYear() + (now.getMonth() === 11 ? 1 : 0);
    this.sheet = scene.textures.createCanvas('city-christmas', SHEET, SHEET)!;
    this.setCity(view, scenery, land);
  }

  setCity(view: CityView, scenery: Scenery, land: Terrain): void {
    this.list = ornamentsOf(view, scenery, land);
    this.sites = new Map(view.sites.map(s => [s.id, s.rect]));
    if (this.side) this.place(this.side);
  }
  private sites = new Map<string, { x: number; y: number; w: number; h: number }>();

  // Where each is in this side's picture.
  private place(side: Side): void {
    for (const s of this.shown.values()) this.rest(s);
    this.shown.clear();
    this.clearSites();
    this.spots = this.list.map(o => {
      const { by } = side, p = by.point(o), at = iso(p.x, p.y), turn = ROUND.test(o.model) ? 0 : by.picture(o.turn);
      let depth = p.x + p.y + 0.3;
      if (o.model === 'xmas-arch-span') depth += CELL / 2 + 0.5; // over all that drives under it
      const rect = o.door && this.sites.get(o.site!);
      if (rect) { // before its building, seen from the front; its picture lies at the depth of the plot's near edge
        const r = by.rect({ x: rect.x * CELL, y: rect.y * CELL, w: rect.w * CELL, h: rect.h * CELL });
        if (by.picture(o.turn) < 2) depth += 2 * Math.max(0, Math.min(r.x + r.w - p.x, r.y + r.h - p.y));
      }
      return { o, at: { x: o.x, y: o.y }, x: at.x, y: at.y, depth, ...(LANDMARK.test(o.model) ? { id: 'festive:' + (o.site ?? `${o.x},${o.y}`) } : {}), look: `${this.modelOf(o)}:${turn}`, from: SOONER[o.model] ?? FROM };
    });
  }
  private modelOf({ model }: Ornament): string { return this.feast === 'christmas' ? model : model.replace('xmas', 'newyear') + (model === 'xmas-tree-grand' ? '-' + this.year : ''); }
  private rest(s: Shown): void { s.image.setVisible(false); s.glow.setVisible(false); delete s.spot; delete s.look; this.spare.push(s); }

  // Onto the side in view: a side takes what is on it when it goes, and a hidden one shows nothing.
  onto(side: Side): void { if (side === this.side) return; this.clearSites(); this.side = side; side.take([...this.shown.values(), ...this.spare].flatMap(s => [s.image, s.glow])); this.place(side); }

  // up: how much of it all is there yet (season.ts). closed: is this site still being built?
  update(side: Side, cam: Phaser.Cameras.Scene2D.Camera, light: Light, now: number, decor: Decor, closed: (id: string) => boolean): void {
    this.onto(side);
    const { up } = decor;
    this.now.clear();
    const { worldView: v, zoom } = cam, tinted = this.tint !== light.tint, dark = light.glow > 0.02;
    this.tint = light.tint;
    for (const spot of this.spots) {
      const there = spot.id && !closed(spot.o.site ?? '') ? this.piece(side, spot, decor) : up < 1 ? shownAt(up, spot.o.when ?? 0) : 1, seen = there > 0 && zoom >= spot.from && spot.x > v.x - MARGIN && spot.x < v.right + MARGIN && spot.y > v.y - 20 && spot.y < v.bottom + MARGIN * 1.6 && !(spot.o.site && closed(spot.o.site));
      let s = this.shown.get(spot);
      if (!seen) { if (s) { this.shown.delete(spot); this.rest(s); } continue; }
      if (!s) {
        const look = this.look(spot.look);
        if (!look) continue;
        s = this.spare.pop() ?? this.make(side);
        s.spot = spot; s.look = look; s.there = -1;
        for (const [image, pic, over] of [[s.image, look.plain, 0], [s.glow, look.glow, 0.001]] as const) image.setFrame(pic.frame).setDisplayOrigin(pic.originX, pic.originY).setScale(0.5).setPosition(spot.x, spot.y).setDepth(spot.depth + over);
        s.image.setVisible(true).setTint(light.tint);
        this.shown.set(spot, s);
      } else if (tinted) s.image.setTint(light.tint);
      if (s.there !== there) { s.there = there; s.image.setAlpha(there).setScale(0.5 * (0.6 + 0.4 * there)); s.glow.setScale(0.5 * (0.6 + 0.4 * there)); } // it fades in and grows
      s.glow.setVisible(dark);
      if (dark) s.glow.setAlpha(there * light.glow * (0.84 + 0.16 * Math.sin(now / 480 + spot.o.x * 3 + spot.o.y * 5)));
    }
  }

  // One of the big ones: whether it stands, or what they are building or taking down in its place.
  private readonly now = new Map<string, SiteWork>(); // the squares that are building sites just now
  private piece(side: Side, spot: Spot, decor: Decor): number {
    const { o } = spot, model = this.modelOf(o), at = up1(decor) ? 'stands' : pieceAt(model, o.when ?? 0, decor);
    if (typeof at === 'string') { if (spot.big) this.endSite(spot); return at === 'stands' ? 1 : 0; }
    const wide = /grand/.test(model) ? CELL * 1.3 : CELL, plot = o.site && this.sites.get(o.site), rect = plot ? { x: plot.x * CELL, y: plot.y * CELL, w: plot.w * CELL, h: plot.h * CELL } : { x: o.x - wide / 2, y: o.y - wide / 2, w: wide, h: wide };
    if (!spot.big) {
      const r = side.by.rect(rect), old = at.down ? { design: model, turn: 0, rect: r } : undefined;
      spot.big = new BigSite(this.scene, spot.id!, model, side.by.picture(0), r, /grand/.test(model) ? 135 : 80, r.x + r.y, old, undefined, at.takes);
      side.take(spot.big.objects);
    }
    spot.big.update(at.all, this.tint);
    if (o.site) this.now.set(o.site, { id: o.site, design: model, ...workAt(at.all, at.down) });
    if (!at.down && at.all > 0.9) this.look(spot.look); // its own picture is ready when it stands
    return at.down && !spot.big.drawn ? 1 : 0;
  }
  // What goes on there, for the lorries, and which squares nobody walks on.
  get works(): SiteWork[] { return [...this.now.values()]; }
  busy(id: string): boolean { return this.now.has(id); }
  private endSite(spot: Spot): void { spot.big!.done(); spot.big = undefined; }
  private clearSites(): void { for (const s of this.spots) if (s.big) { s.big.destroy(); s.big = undefined; } }

  private make(side: Side): Shown {
    const one = () => this.scene.add.image(0, 0, this.sheet.key).setVisible(false).setData('light', 1), s = { image: one(), glow: one() };
    side.take([s.image, s.glow]);
    return s;
  }

  // Its pictures, on the sheet; undefined while they are made.
  private look(key: string): Look | undefined {
    const had = this.looks.get(key);
    if (had) return had === 'coming' ? undefined : had;
    this.looks.set(key, 'coming');
    const [model, turn] = key.split(':') as [string, string], heading = Number(turn) * Math.PI / 2;
    void Promise.all([frameOf({ model, heading }), frameOf({ model, heading, glow: true })]).then(both => {
      const [plain, glow] = both.map(({ canvas, originX, originY }, n) => {
        const { pen, sheet } = this, { width: w, height: h } = canvas, frame = `${key}:${n}`;
        if (pen.x + w + GAP > SHEET) { pen.x = GAP; pen.y += pen.row + GAP; pen.row = 0; }
        sheet.context.drawImage(canvas, pen.x, pen.y); sheet.add(frame, 0, pen.x, pen.y, w, h);
        pen.x += w + GAP; pen.row = Math.max(pen.row, h);
        return { frame, originX, originY };
      }) as [Pic, Pic];
      this.sheet.refresh();
      this.looks.set(key, { plain, glow });
    }, (err: unknown) => console.warn('could not draw', key, err));
    return undefined;
  }
  get room(): number { return this.pen.y + this.pen.row; } // of the sheet that is used, for the checks

  // As they are now, for the live turn.
  cards(): Card[] {
    return [...this.shown.values()].flatMap(({ image, glow, spot, look }) => !spot || !look ? [] : [{ at: spot.at, up: 0, frame: image.frame, originX: look.plain.originX, originY: look.plain.originY, scale: 0.5 }, ...(glow.visible ? [{ at: spot.at, up: 0, frame: glow.frame, originX: look.glow.originX, originY: look.glow.originY, scale: 0.5, lit: true }] : [])]);
  }

  destroy(): void {
    for (const s of this.spots) if (s.big) this.endSite(s);
    for (const s of [...this.shown.values(), ...this.spare]) { s.image.destroy(); s.glow.destroy(); }
    this.scene.textures.remove(this.sheet);
  }
}
