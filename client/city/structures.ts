// The buildings and stations of a new city, from one side. Each is one picture cut into upright
// slices a street cell wide, each at the depth of the ground it stands on in front, so trees,
// lamps and neighbours pass before and behind big buildings the right way round.
import type * as Phaser from 'phaser';
import type { Turn } from '../../shared/city/turned.ts';
import type { Rect } from '../../shared/town.ts';
import { addPixels } from './sheets.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { slicesOf } from '../../shared/city/slices.ts';
import { iso, tileAt, TILE_W } from '../iso.ts';
import type { Picture, Pictures } from './pictures.ts';
import { lampGlow, type Windows } from './night.ts';
import { HALF } from '../../shared/city/roofs.ts';
import type { FairyLights } from './fairyLights.ts';
import { showing, type Allowance, type Snow } from './snow.ts';
import { BigSite } from './bigSite.ts';
import { RISE, Scaffold } from './scaffold.ts';
import { bedAt, fitBeside, trim, type Track } from './trim.ts';

const SHARP = 2; // pictures are twice the city's size
const WHOLE: Shown['slices'] = []; // from afar a building is one picture
const NEAR = 0.45; // zoomed in further than this, full pictures

export type Standing = { id: string; design: string; turn: number; rect: Rect; over?: boolean | number; flat?: boolean }; // flat: cars drive over it; an id with a # is a part of what comes before it; as the plan has it, in tiles; over: a roof or bridge above what stands there too, and by how much more than others
const FADED = 0.22; // how solid a building in the way stays
const TALL = 60; //    pixels above its land: hides the street behind it
const HIDES = 6; //    spots hidden, 8 pixels apart, before it counts as in the way
const STAYS = 800; //  milliseconds it stays faded after it last hid somebody
const KEPT = 24; //    pixels of the old building are left above its land when the new one takes over
export const DOWN = [0.1, 0.36] as const; // when the old one is taken down, from the top
const SWAP = [0.37, 0.43] as const, AGAIN = [0.46, 0.88] as const; // when the new one takes over, and when it rises
const FLOOR = 11; //   pixels: a floor's height
export type Building = { id: string; fresh: boolean; big?: boolean; was?: Standing | undefined; quick?: number; takes?: number; old?: Standing }; // big: a large project (shared/city/bigWorks.ts), or a small one that takes the place of another, in so many seconds (quick); old: what is taken down for it first
type Site = { shown: Shown; was?: Shown | undefined; fresh: boolean; scaffold?: Scaffold; big?: BigSite };
type View = { left: number; top: number; right: number; bottom: number };
type Shown = { sharp: number; id: string; alpha: number; wish: number; hid: number; share: number; cut: number; there: number; // share: of its height that stands, cut: as its pictures have it, there: 0 gone to 1
  slices: { from: number; to: number; depth: number }[]; lit: Phaser.GameObjects.Image[]; farLit?: Phaser.GameObjects.Image; snow?: Phaser.GameObjects.Image[] | undefined; farSnow?: Phaser.GameObjects.Image[] | undefined; whole?: boolean; fairy?: Phaser.GameObjects.Blitter[] | undefined; farFairy?: Phaser.GameObjects.Blitter[] | undefined; picture: string; far: Phaser.GameObjects.Image; near: Phaser.GameObjects.Image[]; box: View; rect: Rect; lift: number; ground?: number; at: { x: number; y: number } }; // ground: the depth of one that lies flat

// The land its picture covers, which may be less than its plot.
function footprint({ rect: { x, y, w, h }, box, at }: Shown): Rect {
  const f = Math.min(1, Math.max(at.x - box.left, box.right - at.x) / ((w + h) * TILE_W / 4));
  return { x: x + w * (1 - f) / 2, y: y + h * (1 - f) / 2, w: w * f, h: h * f };
}

const inside = (r: Rect, x: number, y: number): boolean => { const t = tileAt(x, y); return t.x >= r.x && t.x < r.x + r.w && t.y >= r.y && t.y < r.y + r.h; };

let made = 0;
// To read a picture's pixels with, always the same: a canvas the browser keeps at hand for that.
let desk: CanvasRenderingContext2D | undefined;
function reader(width: number, height: number): CanvasRenderingContext2D {
  desk ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  desk.canvas.width = width; desk.canvas.height = height; // and that empties it
  return desk;
}

export class Structures {
  private readonly scene: Phaser.Scene;
  private readonly pictures: Pictures;
  private readonly shown: Shown[] = [];
  private readonly sites = new Map<string, Site>();
  private readonly by: Turn;
  private readonly flat: number;
  private readonly plots: Map<string, Rect>;
  private readonly tracks: Track[];

  // plots: the land of its buildings, as the plan has it, which may reach under a track.
  constructor(scene: Phaser.Scene, pictures: Pictures, by: Turn, flat: number, plots: Map<string, Rect>, tracks: Track[]) {
    this.scene = scene;
    this.pictures = pictures;
    this.by = by;
    this.flat = flat;
    this.plots = plots;
    this.tracks = tracks;
  }

  // These are going up.
  start(building: Building[]): void {
    for (const { id, fresh, big, quick, takes, was, old: before } of building) {
      const shown = this.shown.find(s => s.id === id);
      if (!shown) continue;
      const half = (shown.rect.w + shown.rect.h) * TILE_W / 8, tall = Math.max(10, shown.at.y - shown.box.top - half * 0.6);
      const old = was && was.design + '-' + this.by.picture(was.turn) !== shown.picture ? this.add({ ...was, id: 'was:' + id }) : undefined;
      this.sites.set(id, { shown, was: old, fresh, ...(big ? { big: new BigSite(this.scene, id, shown.picture.slice(0, shown.picture.lastIndexOf('-')), Number(shown.picture.slice(shown.picture.lastIndexOf('-') + 1)), shown.rect, tall, this.flat, before && { design: before.design, turn: this.by.picture(before.turn), rect: this.by.rect(before.rect) }, quick, takes) } : { scaffold: new Scaffold(this.scene, footprint(shown), Math.max(tall, old ? old.at.y - old.box.top - (old.rect.w + old.rect.h) * TILE_W / 8 * 0.6 : 0), fresh, this.flat, old ? [DOWN[0], AGAIN[1]] : RISE) }) });
      for (const s of this.partsOf(id)) s.share = 0;
      this.build(id, 0, 0);
    }
  }

  add(s: Standing): Shown | undefined {
    const picture = s.design + '-' + this.by.picture(s.turn), { pictures, scene } = this;
    if (!pictures.has(picture)) return undefined;
    const plot = this.plots.get(s.id), fit = plot ? fitBeside(plot, this.tracks) : { x: 0, y: 0, size: 1 }, back = this.by.step(fit), sharp = SHARP / fit.size; // sharp: its picture's pixels to one of the city's
    const rect = this.by.rect(s.rect), at = iso(rect.x + rect.w / 2 + back.x, rect.y + rect.h / 2 + back.y), info = pictures.art.manifest[picture]!;
    const { key, frame, scale } = pictures.far(picture);
    const lift = s.over === true ? 0.3 : s.over || 0, left = at.x - info.originX / sharp, top = at.y - info.originY / sharp;
    const far = scene.add.image(left, top, key, frame).setOrigin(0).setScale(scale / sharp).setDepth(s.flat ? this.flat + 0.32 : rect.x + rect.y + (rect.w + rect.h) / 2 + lift);
    const shown: Shown = { sharp, id: s.id, alpha: 1, wish: 1, hid: -Infinity, share: 1, cut: 1, there: 1, slices: [], lit: [], picture, far, near: [], rect, lift, ...(s.flat ? { ground: this.flat + 0.32 } : {}), at, box: { left, top, right: left + info.width / sharp, bottom: top + info.height / sharp } };
    this.shown.push(shown);
    return shown;
  }

  // ---------- going up ----------

  // A building this far along, 0 to 1. At 1 it stands, and its scaffolding is gone.
  build(id: string, p: number, time: number, tint = 0xffffff): void {
    const site = this.sites.get(id);
    if (!site) return;
    if (site.big && p < 1) { // its own pictures, till it stands; what was there first makes way
      site.shown.share = 0;
      if (p <= 0 && site.was) return; // not its turn yet: the old one stands
      site.big.update(p, tint);
      if (site.was) site.was.there = site.big.old ? site.big.drawn ? 0 : 1 : Math.max(0, 1 - p * 80);
      return;
    }
    const { shown: s, was, fresh, scaffold } = site, [from, to] = was ? AGAIN : RISE, k = Math.max(0, Math.min(1, (p - from) / (to - from)));
    const land = (q: Shown) => (q.rect.w + q.rect.h) * TILE_W / 8;
    let high = (s.box.bottom - s.box.top) * k;
    if (fresh) { s.share = k; high -= land(s); }
    else if (was) {
      const over = Math.max(0, Math.min(1, (p - SWAP[0]) / (SWAP[1] - SWAP[0])));
      const kept = (q: Shown) => Math.min(0.8, (land(q) * 2 + KEPT) / (q.box.bottom - q.box.top));
      was.share = 1 - (1 - kept(was)) * Math.max(0, Math.min(1, (p - DOWN[0]) / (DOWN[1] - DOWN[0])));
      s.share = kept(s) + (1 - kept(s)) * k;
      s.there = Math.min(1, over * 2);
      was.there = Math.min(1, 2 - over * 2);
      const q = over < 0.5 ? was : s;
      high = q.share * (q.box.bottom - q.box.top) - land(q);
    }
    scaffold?.update(p, high, time);
    if (p < 1) return;
    s.share = s.there = 1;
    for (const part of this.partsOf(id)) part.share = 1;
    scaffold?.destroy();
    site.big?.done();
    if (was) { this.shown.splice(this.shown.indexOf(was), 1); this.drop(was); }
    this.sites.delete(id);
  }

  // Its builders and machines are drawn with it (siteLife.ts).
  manned(id: string): boolean { return !!this.sites.get(id)?.big; }

  // Where the old building comes down just now: the top of what still stands.
  falls(id: string, p: number): { x: number; y: number; half: number } | undefined {
    const was = this.sites.get(id)?.was;
    return was && !this.sites.get(id)!.big && p > DOWN[0] && p < DOWN[1] ? { x: was.at.x, y: was.box.bottom - was.share * (was.box.bottom - was.box.top) + (was.rect.w + was.rect.h) * TILE_W / 8, half: (was.rect.w + was.rect.h) * TILE_W / 8 } : undefined;
  }

  // Where its builders stand, along the two sides towards you; they move on now and then.
  spots(id: string, p: number): { middle: { x: number; y: number }; spots: { x: number; y: number }[] } | undefined {
    const s = this.shown.find(s => s.id === id);
    if (!s) return undefined;
    const { x, y, w, h } = footprint(s), round = w + h, shift = Math.floor(p * 5) * 0.23, out = 0.35;
    return { middle: { x: x + w / 2 - 0.5, y: y + h / 2 - 0.5 }, spots: [0.18, 0.52, 0.86].map(k => { const d = (k + shift) % 1 * round; return d < w ? { x: x + d, y: y + h + out } : { x: x + w + out, y: y + h - (d - w) }; }) };
  }

  // There, or not at all.
  have(id: string, on: boolean): void { const s = this.shown.find(s => s.id === id); if (s) s.share = on ? 1 : 0; }

  private partsOf(id: string): Shown[] { return this.shown.filter(s => s.id.startsWith(id + '#')); }

  static designs(list: Standing[], by: Turn): string[] { return [...new Set(list.map(s => s.design + '-' + by.picture(s.turn)))]; }

  // Show what's in view. Gives back the full pictures in use, and how many are still on their way.
  // glow: how bright its windows are, 0 by day.
  update(view: View, zoom: number, now: number, windows: Windows, glow: number, snow: Snow, fairy: FairyLights, room: Allowance): { using: Set<string>; waiting: number } {
    const using = new Set<string>();
    let waiting = 0;
    for (const s of this.shown) {
      const { box } = s, seen = box.left < view.right && box.right > view.left && box.top < view.bottom && box.bottom > view.top;
      const full = seen && zoom > NEAR ? this.pictures.full(s.picture, now) : undefined;
      if (full) {
        using.add(s.picture);
        if (!s.near.length) this.cut(s, full);
      }
      if (seen && zoom > NEAR && !full) waiting++;
      const wish = now - s.hid < STAYS ? FADED : s.wish;
      if (s.alpha !== wish) {
        s.alpha = Math.abs(s.alpha - wish) < 0.04 ? wish : s.alpha + (wish - s.alpha) * (wish < s.alpha ? 0.22 : 0.1);
      }
      const solid = s.alpha * s.there;
      if (s.far.alpha !== solid) for (const i of [s.far, ...s.near]) i.setAlpha(solid);
      if (s.cut !== s.share) this.crop(s);
      s.far.setVisible(seen && !full && s.share > 0);
      for (const i of s.near) i.setVisible(!!full && s.share > 0);
      const lit = seen && glow > 0.02 && s.share === 1;
      if (lit) this.light(s, !!full, windows);
      if (s.farLit) showing(s.farLit, lit && !full, glow * solid);
      for (const i of s.lit) showing(i, lit && !!full, glow * solid);
      const white = seen && snow.amount > 0 && s.share === 1;
      if (white && s.whole !== snow.whole && room.may()) { for (const i of [...s.snow ?? [], ...s.farSnow ?? []]) i.destroy(); s.snow = s.farSnow = undefined; s.whole = snow.whole; }
      if (white && !(full ? s.snow : s.farSnow) && !room.may()) { /* its turn comes */ } else if (white && full) s.snow ??= this.snowOn(s, s.slices, snow); else if (white) s.farSnow ??= this.snowOn(s, [{ from: 0, to: this.pictures.art.manifest[s.picture]!.width, depth: s.far.depth }], snow);
      for (const [list, on] of [[s.snow, !!full], [s.farSnow, !full]] as const) list?.forEach((i, n) => showing(i, white && on, (s.whole ? 1 : snow.shows[n % 2]!) * solid, snow.tint));
      const strung = seen && fairy.on && s.share === 1;
      if (strung && ((full ? s.fairy : s.farFairy) || room.may())) { const at = { left: s.box.left, top: s.box.top, sharp: s.sharp }, info = this.pictures.art.manifest[s.picture]!, luck = fairy.luckOf(s.id); if (full) s.fairy ??= fairy.over(s.picture, s.slices, at, false, luck, info); else s.farFairy ??= fairy.over(s.picture, [{ from: 0, to: Infinity, depth: s.far.depth }], at, true, luck, info); }
      for (const [list, on] of [[s.fairy, !!full], [s.farFairy, !full]] as const) if (list?.length) { const bright = fairy.shine(s.id, now) * solid; for (const i of list) showing(i, strung && on && bright > 0.01, bright); }
    }
    return { using, waiting };
  }

  // Show only the part that stands, from the ground up.
  private crop(s: Shown): void {
    s.cut = s.share;
    for (const i of [s.far, ...s.near]) {
      const { width, height } = i.frame;
      if (s.share >= 1) i.setCrop(); else i.setCrop(0, height * (1 - s.share), width, height * s.share);
    }
  }

  // ---------- agents about ----------

  // See through whatever stands in front of these people. x, y: tiles as this side has them; high: pixels tall.
  reveal(people: { x: number; y: number; high: number }[], now: number): void {
    for (const p of people) {
      const at = iso(p.x, p.y);
      for (const s of this.shown) {
        if (now - s.hid < STAYS / 4 || at.x < s.box.left || at.x >= s.box.right || at.y < s.box.top || at.y - p.high >= s.box.bottom) continue;
        if (p.x >= s.rect.x + s.rect.w || p.y >= s.rect.y + s.rect.h) continue; // in front of it
        let n = 0;
        for (const k of [0.15, 0.5, 0.85]) if (this.solidAt(s, at.x, at.y - p.high * k)) n++;
        if (n > 1) s.hid = now;
      }
    }
  }
  private solidAt(s: Shown, x: number, y: number): boolean {
    return x >= s.box.left && x < s.box.right && y >= s.box.top + (s.box.bottom - s.box.top) * (1 - s.share) && y < s.box.bottom && this.pictures.solid(s.picture, (x - s.box.left) * s.sharp, (y - s.box.top) * s.sharp);
  }

  // Buildings an agent works in: a warm light at the door, and on its floor in anything tall.
  private readonly busy = new Map<string, { glow: Phaser.GameObjects.Image; up?: number; floor: Phaser.GameObjects.Image[]; on?: Shown['slices']; shown: Shown }>(); // up: how high its lit floor is; on: the slices that is cut to
  work(list: Map<string, { door: { x: number; y: number }; luck: number }>, now: number): void {
    for (const [id, b] of this.busy) if (!list.has(id)) { b.glow.destroy(); for (const i of b.floor) i.destroy(); this.busy.delete(id); }
    for (const [id, { door, luck }] of list) {
      let b = this.busy.get(id);
      if (!b) {
        const shown = this.shown.find(s => s.id === id);
        if (!shown) continue;
        const p = iso(door.x, door.y), glow = this.scene.add.image(p.x, p.y, lampGlow(this.scene)).setDisplaySize(64, 32).setTint(0xffc23d).setData('light', 1).setDepth(this.flat + 0.96);
        const tall = shown.at.y - shown.box.top - (shown.rect.w + shown.rect.h) * TILE_W / 8; // above the far corner of its plot
        b = { glow, floor: [], shown, ...(tall > 45 ? { up: Math.max(1, Math.round((0.2 + luck * 0.5) * tall / FLOOR)) * FLOOR } : {}) };
        this.busy.set(id, b);
      }
      const pulse = 0.72 + 0.2 * Math.sin(now / 320);
      b.glow.setAlpha(pulse);
      if (b.up === undefined) continue;
      const { shown: s } = b, on = s.near[0]?.visible ? s.slices : WHOLE;
      if (b.on !== on) {
        for (const i of b.floor) i.destroy();
        b.floor = this.floor(s, b.up, on);
        b.on = on;
      }
      for (const i of b.floor) i.setAlpha(pulse * Math.max(0.55, s.alpha)).setVisible(s.share === 1);
    }
  }

  // One floor of a building, lit: a band round its two near sides, cut to its picture. In the same slices as the
  // building, each just over its own, so whoever stands in front of the wall is in front of the band too.
  private floor(s: Shown, up: number, slices: Shown['slices']): Phaser.GameObjects.Image[] {
    const key = `floor:${s.picture}:${up}`, info = this.pictures.art.manifest[s.picture]!, { textures } = this.scene;
    if (!textures.exists(key)) {
      const t = textures.createCanvas(key, info.width, info.height)!, c = t.context, { x, y, w, h } = s.rect;
      const at = (tx: number, ty: number, z: number) => { const p = iso(tx, ty); return [(p.x - s.box.left) * s.sharp, (p.y - z - s.box.top) * s.sharp] as const; };
      c.fillStyle = 'rgba(255,196,64,.78)';
      c.beginPath();
      for (const q of [at(x, y + h, up), at(x + w, y + h, up), at(x + w, y, up), at(x + w, y, up + FLOOR), at(x + w, y + h, up + FLOOR), at(x, y + h, up + FLOOR)]) c.lineTo(...q);
      c.closePath(); c.fill();
      c.globalCompositeOperation = 'destination-in';
      c.drawImage(this.pictures.image(s.picture), 0, 0);
      t.refresh();
    }
    const texture = textures.get(key), parts = slices.length ? slices : [{ from: 0, to: info.width, depth: s.far.depth }];
    return parts.map(({ from, to, depth }) => {
      const name = `${from}-${to}`;
      if (!texture.has(name)) texture.add(name, 0, from, 0, to - from, info.height);
      return this.scene.add.image(s.box.left + from / s.sharp, s.box.top, key, name).setOrigin(0).setScale(1 / s.sharp).setData('light', 1).setDepth(depth + 0.002);
    });
  }

  // These full pictures are about to leave the graphics card.
  forget(gone: Set<string>): void {
    for (const s of this.shown) if (gone.has(s.picture)) { for (const i of s.near) i.destroy(); s.near = []; }
  }

  // The snow on its roof, over each of its slices: two layers of each. Undefined: not painted yet.
  private snowOn(s: Shown, slices: Shown['slices'], snow: Snow): Phaser.GameObjects.Image[] | undefined {
    const parts = slices.map(q => snow.on(s.picture, q.from, q.to));
    if (parts.includes(undefined)) return undefined;
    return parts.flatMap((list, n) => list!.map(({ key, frame, x }) => this.scene.add.image(s.box.left + x / s.sharp, s.box.top + snow.top(s.picture) / s.sharp, key, frame).setOrigin(0).setScale(HALF / s.sharp).setData('light', 1).setDepth(slices[n]!.depth + 0.0005)));
  }

  // Its lit windows, over each of its pictures.
  private light(s: Shown, full: boolean, windows: Windows): void {
    if (full ? s.lit.length : s.farLit) return;
    const add = (from: number, to: number, depth: number) => {
      const f = windows.frame(s.picture, from, to);
      return f && this.scene.add.image(s.box.left + from / s.sharp, s.box.top, f.key, f.frame).setOrigin(0).setScale(SHARP / s.sharp).setData('light', 1).setDepth(depth + 0.001);
    };
    if (full) s.lit = s.slices.map(q => add(q.from, q.to, q.depth)).filter(i => i !== undefined);
    else s.farLit = add(0, this.pictures.art.manifest[s.picture]!.width, s.far.depth);
  }

  // ---------- pointing at them ----------

  // The building whose picture is at this place on the map, the front one first, and a solid one before a faded one.
  at(x: number, y: number): string | undefined {
    let best: Shown | undefined;
    for (const s of this.shown) {
      if (s.id.startsWith('signal-')) continue; // nothing to say about one
      if (x < s.box.left || x >= s.box.right || y < s.box.top || y >= s.box.bottom || (s.share < 1 && !this.sites.get(s.id)?.big)) continue;
      if ((!best || s.wish > best.wish || (s.wish === best.wish && s.far.depth > best.far.depth)) && (s.share < 1 ? inside(s.rect, x, y) : this.pictures.solid(s.picture, (x - s.box.left) * s.sharp, (y - s.box.top) * s.sharp))) best = s;
    }
    return best?.id.split('#')[0];
  }
  // Does one of them hide this place, so many pixels above the ground? In tiles of this side.
  covers(p: { x: number; y: number }, up: number): boolean {
    const at = iso(p.x, p.y), x = at.x, y = at.y - up;
    return this.shown.some(({ box, rect: r, picture, sharp }) => x >= box.left && x < box.right && y >= box.top && y < box.bottom && r.x + r.w > p.x && r.y + r.h > p.y && this.pictures.solid(picture, (x - box.left) * sharp, (y - box.top) * sharp));
  }
  // Where a spot of its model is, a chimney's top say, in road cells from the middle of its plot: across, up, and to its
  // front. In pixels, and in tiles of this side. Not while it goes up.
  // Asked for many times a frame for the same one (a stadium's lamps and players): it remembers where that is.
  private lately = 0;
  private one(id: string): Shown | undefined {
    if (this.shown[this.lately]?.id !== id) this.lately = Math.max(0, this.shown.findIndex(s => s.id === id));
    const s = this.shown[this.lately];
    return s?.id === id ? s : undefined;
  }
  topOf(id: string, [x, up, z]: readonly [number, number, number]): { x: number; y: number; tile: { x: number; y: number }; up: number; size: number; alpha: number; depth: number } | undefined {
    const s = this.one(id);
    if (!s || s.share < 1) return undefined;
    for (let n = Number(s.picture.slice(s.picture.lastIndexOf('-') + 1)); n > 0; n--) [x, z] = [z, -x]; // as scripts/render/page.ts turns the model
    const size = SHARP / s.sharp, by = iso(x * CELL * size, z * CELL * size), tile = tileAt(s.at.x + by.x, s.at.y + by.y), high = up * CELL * TILE_W * Math.sqrt(3 / 8) * size;
    return { x: s.at.x + by.x, y: s.at.y + by.y - high, tile, up: high, size, alpha: s.alpha * s.there, depth: s.far.depth };
  }
  // A stadium's picture as it stands here, for whoever draws in it (audience.ts).
  pictureOf(id: string): { name: string; left: number; top: number; sharp: number; slices: Shown['slices']; info: Picture; alpha: number } | undefined {
    const s = this.one(id), info = s && this.pictures.art.manifest[s.picture];
    return s && info && s.share >= 1 ? { name: s.picture, left: s.box.left, top: s.box.top, sharp: s.sharp, slices: s.slices, info, alpha: s.alpha * s.there } : undefined;
  }
  // In front of all of a picture that is within `half` pixels of x: a light that lies over several slices of it.
  before(id: string, x: number, half: number): number {
    const s = this.one(id);
    if (!s) return 0;
    let most = s.far.depth;
    for (const q of s.slices) if (q.depth > most && s.box.left + q.to / s.sharp > x - half && s.box.left + q.from / s.sharp < x + half) most = q.depth;
    return most;
  }
  boxOf(id: string): View | undefined { return this.shown.find(s => s.id === id)?.box; }

  // See through what hides these buildings or this land. `streets`: and through every tall one, to
  // see the streets behind.
  seeThrough(ids: string[], land: Rect | undefined, streets: boolean): void {
    const mine = this.shown.filter(s => ids.includes(s.id));
    for (const s of this.shown) {
      const own = mine.includes(s), tall = s.at.y - (s.rect.w + s.rect.h) * TILE_W / 8 - s.box.top > TALL;
      s.wish = !own && ((streets && tall) || (land !== undefined && this.hides(s, mine, land))) ? FADED : 1;
    }
  }

  // Is part of these buildings, or of their land, behind this one's picture?
  private hides(s: Shown, mine: Shown[], land: Rect): boolean {
    if (s.rect.x + s.rect.w <= land.x || s.rect.y + s.rect.h <= land.y) return false; // behind
    if (s.rect.x < land.x + land.w && s.rect.y < land.y + land.h) return false; // beside, behind or on it
    const solid = (q: Shown, x: number, y: number) => x >= q.box.left && x < q.box.right && y >= q.box.top && y < q.box.bottom && this.pictures.solid(q.picture, (x - q.box.left) * q.sharp, (y - q.box.top) * q.sharp);
    const step = TILE_W / 4, { left, right, top, bottom } = s.box;
    let n = 0;
    const over = (box: View, inside: (x: number, y: number) => boolean) => {
      for (let y = Math.max(top, box.top) + step / 2; y < Math.min(bottom, box.bottom); y += step) {
        for (let x = Math.max(left, box.left) + step / 2; x < Math.min(right, box.right); x += step) if (inside(x, y) && solid(s, x, y) && ++n > HIDES) return true;
      }
      return false;
    };
    const ground = { left: iso(land.x, land.y + land.h).x, right: iso(land.x + land.w, land.y).x, top: iso(land.x, land.y).y, bottom: iso(land.x + land.w, land.y + land.h).y };
    return mine.some(q => over(q.box, (x, y) => solid(q, x, y))) || over(ground, (x, y) => { const t = tileAt(x, y); return t.x >= land.x && t.x < land.x + land.w && t.y >= land.y && t.y < land.y + land.h; });
  }

  // Its picture without the lawn or paving that lies on a track's gravel, or as it is.
  private trimmed(s: Shown, key: string): string {
    const plot = this.plots.get(s.id), bed = plot && bedAt(plot, this.tracks).map(p => ({ ...this.by.point(p), reach: p.reach }));
    if (!bed?.length) return key;
    const name = `trim:${this.own}:${s.id}:${s.picture}`, { textures } = this.scene;
    if (textures.exists(name)) return name;
    const { width, height } = this.pictures.art.manifest[s.picture]!, c = reader(width, height);
    c.drawImage(this.pictures.image(s.picture), 0, 0);
    const image = c.getImageData(0, 0, width, height), { x, y, w, h } = s.rect;
    trim(image.data, width, height, (px, py) => {
      const g = tileAt(s.box.left + (px + 0.5) / s.sharp, s.box.top + (py + 0.5) / s.sharp);
      if (g.x < x - 1 || g.x > x + w + 1 || g.y < y - 1 || g.y > y + h + 1) return false; // up in the air
      return g.x < x || g.x > x + w || g.y < y || g.y > y + h || bed.some(p => Math.hypot(p.x - g.x, p.y - g.y) < p.reach);
    });
    addPixels(this.scene, name, image);
    this.trims.add(name);
    return name;
  }
  private readonly trims = new Set<string>();
  private readonly own = ++made; // the old and the new drawing of a city are there together for a moment: neither may throw away the other's pictures

  private cut(s: Shown, whole: string): void {
    const key = this.trimmed(s, whole);
    const info = this.pictures.art.manifest[s.picture]!, texture = this.scene.textures.get(key), half = TILE_W / 2;
    s.slices = [];
    for (const i of [...s.lit, ...s.snow ?? [], ...s.fairy ?? []]) i.destroy();
    s.lit = []; s.snow = s.fairy = undefined;
    const slices = slicesOf(s.rect, s.lift);
    slices.forEach(({ from: across, depth: stands }, n) => {
      const x0 = across * half, depth = s.ground ?? stands;
      const cutAt = (sx: number) => Math.max(0, Math.min(info.width, Math.round((info.originX + (sx - s.at.x) * s.sharp) / 2) * 2)); // a plot can be wider than its picture
      const from = n ? cutAt(x0) : 0, to = n < slices.length - 1 ? cutAt(x0 + CELL * half) : info.width;
      if (to <= from) return;
      const name = `${from}-${to}`;
      if (!texture.has(name)) texture.add(name, 0, from, 0, to - from, info.height);
      s.near.push(this.scene.add.image(s.box.left + from / s.sharp, s.box.top, key, name).setOrigin(0).setScale(1 / s.sharp).setAlpha(s.alpha * s.there).setDepth(depth));
      s.slices.push({ from, to, depth });
    });
    if (s.share < 1) this.crop(s);
  }

  private drop(s: Shown): void { s.far.destroy(); s.farLit?.destroy(); for (const i of [...s.near, ...s.lit, ...s.snow ?? [], ...s.farSnow ?? [], ...s.fairy ?? [], ...s.farFairy ?? []]) i.destroy(); }
  destroy(): void {
    for (const s of this.shown) this.drop(s);
    for (const { scaffold, big } of this.sites.values()) { scaffold?.destroy(); big?.destroy(); }
    this.work(new Map(), 0);
    for (const name of this.trims) this.scene.textures.remove(name);
  }
}
