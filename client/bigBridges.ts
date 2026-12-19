// Draws the big bridges between islands (shared/town.ts, BigBridge): stone arches
// over the sea, a paved deck three tiles wide between parapets, a pair of towers at
// each end, and lamps that glow at night.
//
//      /\          /\                          towers: at both ends, both sides
//     |__|________|__|__ . . .                 parapet
//     |  ___    ___  |                         arches, SPAN tiles each, down to the sea
//     |_/   \__/   \_|
//    ~~~~~~~~~~~~~~~~~~~
//
// The deck is level with the land, so workers walk straight on; the side that faces
// you goes on down below it, which makes it stand high over the water.
//
// Some open for ships (openingOf): between two taller pairs of towers out in the sea,
// the middle is two leaves that tip up, like Tower Bridge in London. Gates, below,
// keeps who asked for which; workers wait at the edge until it's down again.
//
// Each piece is filed under its tile on the bridge's middle line, where its road
// runs, so the groundwork lays it bit by bit like any other way (client/groundwork.ts).

import * as Phaser from 'phaser';
import { depthOf, iso, lighten, shade } from './iso.ts';
import { GLOW_DEPTH, STONE } from './harbour.ts';
import { solidsKit, type Sketch } from './structures.ts';
import type { Drawn } from './ways.ts';
import { noise } from '../shared/noise.ts';
import type { Biome, Terrain } from '../shared/terrain.ts';
import { deckOf, LEAF, openingOf, type BigBridge, type Point, type Rect, type TownMap, type Way } from '../shared/town.ts';

const LIFT = 2; //      pixels from the ground to the deck
const DEEP = 17; //     pixels from the ground down to the water under the near side
const PARAPET = 5; //   pixels, above the deck
const SPAN = 4; //      tiles from one pier to the next
const PIER = 0.55; //   tiles, how wide a pier is
const LAYER = { side: 0.3, deck: 0.34 }; // above flatDepth: over the ways, which end at the bridge
const FINE = 8; //      slices per tile, so the arches are round
const ROOF: Record<Biome, number> = { meadow: 0x8e3b2e, autumn: 0x7a3f2a, boreal: 0x3d5a80, desert: 0xc4693a, tropics: 0x2f8f7f, blossom: 0x8a4a6b };

const OPENS_IN = 3.5; //     seconds for the leaves to go up, or down
const WARNING = 1.2; //      seconds between closing the road and lifting it
const PAUSE = 40; //         seconds a bridge stays down, at least, before it opens again
const STEEPEST = 1.22; //    radians: how far the leaves tip up
const PIXELS_UP = 19.6; //   one tile, stood on end (as in structures.ts)
const THICK = 4; //          pixels, a leaf
const IRON = 0x3f6a7a;

// Which opening bridges are open, opening or closing. Kept by the scene, so that
// it lasts when the town is redrawn.
export class Gates {
  private states = new Map<number, { open: number; for: object | null; since: number }>(); // open: 0 (down) to 1 (up)
  private map: TownMap;
  private isBusy: (tiles: Rect) => boolean;
  private isBuilt: (tiles: Rect) => boolean;

  // `isBusy`: is a worker on these tiles? `isBuilt`: are they all laid?
  constructor(map: TownMap, isBusy: (tiles: Rect) => boolean, isBuilt: (tiles: Rect) => boolean) {
    this.map = map;
    this.isBusy = isBusy;
    this.isBuilt = isBuilt;
  }

  // Another layout altogether (not just a grown town) starts with every bridge down.
  setMap(map: TownMap): void {
    const key = (m: TownMap, i: number) => JSON.stringify(m.bridges?.[i]);
    for (const i of this.states.keys()) if (key(map, i) !== key(this.map, i)) this.states.delete(i);
    this.map = map;
  }

  // Would it open for a ship, now or soon?
  canOpen(bridge: number): boolean {
    const tiles = this.tilesOf(bridge), state = this.states.get(bridge);
    return !!tiles && this.isBuilt(tiles) && (!state || (!state.for && state.since > PAUSE));
  }

  // A ship wants through: keep asking until it's true, then sail, then release().
  request(bridge: number, ship: object): boolean {
    const state = this.states.get(bridge) ?? { open: 0, for: null, since: Infinity };
    this.states.set(bridge, state);
    if (!state.for && state.open === 0 && state.since > PAUSE) [state.for, state.since] = [ship, 0];
    return state.for === ship && state.open === 1;
  }

  release(ship: object): void {
    for (const state of this.states.values()) if (state.for === ship) [state.for, state.since] = [null, 0];
  }

  update(dt: number): void {
    for (const [bridge, state] of this.states) {
      state.since += dt;
      const starting = state.for && state.open === 0;
      if (starting && (state.since < WARNING || this.isBusy(this.tilesOf(bridge)!))) continue; // let whoever is on it get off
      state.open = Math.min(1, Math.max(0, state.open + (state.for ? dt : -dt) / OPENS_IN));
    }
  }

  openness(bridge: number): number {
    return this.states.get(bridge)?.open ?? 0;
  }

  // Is the road closed here, for a ship?
  isShut(p: Point): boolean {
    for (const [bridge, state] of this.states) {
      if (!state.for && state.open === 0) continue;
      const t = this.tilesOf(bridge);
      if (t && p.x >= t.x && p.y >= t.y && p.x < t.x + t.w && p.y < t.y + t.h) return true;
    }
    return false;
  }

  private tilesOf(bridge: number): Rect | undefined {
    const b = this.map.bridges?.[bridge];
    return b && openingOf(b)?.tiles;
  }
}

export type BigBridgesView = {
  tiles: Map<string, Drawn[]>; // "x,y" of each middle tile -> its pieces
  live: Phaser.GameObjects.Graphics[]; // what moves or glows: the lamps' light, and the leaves that lift
  objects: Phaser.GameObjects.Graphics[]; // those not filed under a tile
  update(night: number, openness: (bridge: number) => number): void;
};

// The roads without the stretches that run over big bridges: those are drawn here.
export function roadsOnLand(map: TownMap): Way[] {
  const onDeck = new Set((map.bridges ?? []).flatMap(middleLine).map((p) => `${p.x},${p.y}`));
  if (onDeck.size === 0) return map.roads;
  return map.roads.flatMap((way) => {
    const parts: Way[] = [{ points: [] }];
    for (const p of way.points) {
      if (!onDeck.has(`${p.x},${p.y}`)) parts.at(-1)!.points.push(p);
      else if (parts.at(-1)!.points.length > 0) parts.push({ points: [] });
    }
    return parts.filter((part) => part.points.length > 0);
  });
}

// The deck's three tiles beside and on this middle-line tile; [] if it's not on a big bridge.
export function deckAcross(map: TownMap, p: Point): Point[] {
  for (const b of map.bridges ?? []) {
    const alongX = b.from.y === b.to.y, deck = deckOf(b);
    const onLine = alongX ? p.y === b.from.y && p.x >= deck.x && p.x < deck.x + deck.w : p.x === b.from.x && p.y >= deck.y && p.y < deck.y + deck.h;
    if (onLine) return [-1, 0, 1].map((d) => (alongX ? { x: p.x, y: p.y + d } : { x: p.x + d, y: p.y }));
  }
  return [];
}

export function drawBigBridges(scene: Phaser.Scene, map: TownMap, terrain: Terrain, flatDepth: number): BigBridgesView {
  const view: BigBridgesView = {
    tiles: new Map(), live: [], objects: [],
    update(night, openness) {
      spans.forEach((span, i) => span.setOpen(openness(i)));
      // Not before its lamp is up, while the bridge is being built.
      for (const g of view.objects) if (g.getData('post')) g.setVisible(night > 0.02 && (g.getData('post') as Phaser.GameObjects.Graphics).visible).setAlpha(night);
    },
  };
  const kit = solidsKit(scene);
  const spans = (map.bridges ?? []).map((bridge) => new Span(scene, kit, bridge, terrain, flatDepth, view));
  for (const span of spans) span.draw();
  return view;
}

function middleLine(b: BigBridge): Point[] {
  const dx = Math.sign(b.to.x - b.from.x), dy = Math.sign(b.to.y - b.from.y);
  const points = [{ ...b.from }];
  for (let { x, y } = b.from; x !== b.to.x || y !== b.to.y;) points.push({ x: (x += dx), y: (y += dy) });
  return points;
}

// One bridge. Places on it are (a, c): tiles along it from its low end, and across
// it, 0 to 3, where 3 is the side that faces you.
class Span {
  private scene: Phaser.Scene;
  private kit: Sketch;
  private terrain: Terrain;
  private flat: number;
  private view: BigBridgesView;
  private alongX: boolean;
  private x: number; // the deck's corner
  private y: number;
  private length: number; // tiles
  private stone: number;
  private opening: { at: number; end: number } | undefined; // the stretch that lifts
  private piers: number[]; //     where they stand, the ends and towers included
  private still: Phaser.GameObjects.Graphics[] = []; // the lifting stretch, while it's down
  private leaves: Phaser.GameObjects.Graphics[][] = []; // and while it isn't: each leaf's far wall, deck and near wall
  private tip: { hinge: number; dir: 1 | -1; angle: number } | null = null; // set while a leaf is drawn: tips all that at() places
  private shown = 0; //           how open it's drawn

  constructor(scene: Phaser.Scene, kit: Sketch, bridge: BigBridge, terrain: Terrain, flatDepth: number, view: BigBridgesView) {
    const deck = deckOf(bridge);
    this.scene = scene;
    this.kit = kit;
    this.terrain = terrain;
    this.flat = flatDepth;
    this.view = view;
    this.alongX = bridge.from.y === bridge.to.y;
    this.x = deck.x;
    this.y = deck.y;
    this.length = Math.max(deck.w, deck.h);
    this.stone = STONE[terrain.biome];
    this.opening = openingOf(bridge);
    const { at, end } = this.opening ?? { at: this.length, end: this.length };
    this.piers = [...evenly(0, at), ...(this.opening ? evenly(end, this.length) : [])];
  }

  draw(): void {
    const lifts = (i: number) => !!this.opening && i >= this.opening.at && i < this.opening.end;
    const towers = [1, this.length - 2], big = this.opening ? [this.opening.at - 1, this.opening.end] : [];
    for (let i = 0; i < this.length; i++) {
      if (big.includes(i)) this.towerPier(i);
      this.side(i);
      this.deck(i);
      this.parapet(i, 0);
      this.parapet(i, 3);
      for (const c of [0, 3]) {
        if (towers.includes(i)) this.tower(i, c, 0.4, 36);
        else if (big.includes(i)) this.tower(i, c, 0.45, 50);
        else if (this.isPier(i) && !lifts(i)) this.lamp(i, c);
      }
      if (lifts(i)) this.still.push(...this.piecesOn(i));
    }
    if (!this.opening) return;
    this.leaves = [0, 1].map(() => [0, 1, 2].map(() => this.scene.add.graphics().setVisible(false)));
    this.view.live.push(...this.still, ...this.leaves.flat());
    this.view.objects.push(...this.leaves.flat());
  }

  // Show the middle this far up, 0 (down) to 1.
  setOpen(open: number): void {
    if (open === this.shown || !this.opening) return;
    this.shown = open;
    for (const g of this.still) g.setVisible(open === 0);
    for (const g of this.leaves.flat()) g.setVisible(open > 0);
    if (open === 0) return;
    const ease = open * open * (3 - 2 * open);
    this.leaf(this.leaves[0]!, this.opening.at, 1, ease * STEEPEST);
    this.leaf(this.leaves[1]!, this.opening.end, -1, ease * STEEPEST);
  }

  // One leaf, tipped up by `angle` round its hinge; `dir`: which way along the bridge it
  // reaches. It's painted just as it is when it's down, so it looks the same all the way.
  private leaf([far, middle, near]: Phaser.GameObjects.Graphics[], hinge: number, dir: 1 | -1, angle: number): void {
    const tiles = Array.from({ length: LEAF }, (_, n) => (dir > 0 ? hinge + n : hinge - 1 - n));
    const depth = this.depthAt(0, 1.5) + hinge + (dir > 0 ? 0.6 : -0.4);
    [far!, middle!].forEach((g, n) => g.clear().setDepth(depth + n * 0.01));
    near!.clear().setDepth(dir > 0 ? this.depthAt(hinge, 2) + 0.8 : depth + 0.02); // in front of the tower it starts from
    for (const i of tiles) this.paintShade(middle!, i, Math.cos(angle) ** 2);
    this.tip = { hinge, dir, angle };
    const seesTop = Math.cos(angle) - dir * Math.sin(angle) > 0;
    for (const i of tiles) {
      if (seesTop) this.paintDeck(middle!, i);
      else this.paintUnderside(middle!, i);
      this.paintGirder(middle!, i);
      this.paintParapet(far!, i, 0, seesTop);
      this.paintParapet(near!, i, 3, seesTop);
    }
    // Its free end, where the two leaves meet.
    const a = hinge + dir * LEAF;
    const corners = [this.at(a, 0, LIFT), this.at(a, 3, LIFT), this.at(a, 3, LIFT - THICK), this.at(a, 0, LIFT - THICK)];
    if (dir > 0) middle!.fillStyle(shade(IRON, 0.85)).fillPoints(corners, true);
    this.tip = null;
  }

  // ---------- pieces ----------

  // The wall that faces you: arches over water, a plain step on land.
  private side(i: number): void {
    const g = this.piece(i, this.flat + LAYER.side);
    if (this.opening && i >= this.opening.at && i < this.opening.end) {
      this.paintShade(g, i, 1);
      this.paintGirder(g, i);
      return;
    }
    for (let n = 0; n < FINE; n++) {
      const a = i + n / FINE, b = i + (n + 1) / FINE;
      const bottom = this.isOverWater(a) ? -DEEP : 0;
      const open = this.isOverWater(a) && this.isOverWater(b) ? Math.max(this.archAt(a), this.archAt(b)) : bottom;
      if (open > bottom) {
        // Looking in under the arch: its dark underside, then shaded water.
        this.quad(g, a, b, 3, open, bottom, 0x14283a, 0.62);
        this.quad(g, a, b, 3, open, Math.max(bottom, open - 3), shade(this.stone, 0.4));
      }
      this.quad(g, a, b, 3, LIFT, open, shade(this.stone, 0.72));
      // The ring of stones round the arch.
      if (open > bottom) this.quad(g, a, b, 3, open + 1.8, open, shade(this.stone, n % 2 ? 0.95 : 0.86));
    }
    // Courses of stone, and weed and foam where a pier stands in the sea.
    const middle = i + 0.5;
    if (!this.isOverWater(middle)) return;
    const p0 = this.at(i, 3, LIFT - 3), p1 = this.at(i + 1, 3, LIFT - 3);
    g.lineStyle(1, shade(this.stone, 0.56), 0.7).lineBetween(p0.x, p0.y, p1.x, p1.y);
    if (!this.isPier(i)) return;
    const pier = this.boxOf(i - PIER / 2, 2.9, i + PIER / 2, 3.2);
    this.kit.box(g, ...pier, -DEEP, -DEEP + 3, 0x4a5546); // weed at the waterline
    this.kit.box(g, ...pier, -DEEP + 3, LIFT - 1, shade(this.stone, 0.88)); // the pier, up to the deck
    const foot = this.at(i, 3.25, -DEEP);
    g.fillStyle(0xe8f6fa, 0.4).fillEllipse(foot.x, foot.y + 1, 20, 6);
  }

  // The side of the stretch that lifts: an iron girder, and the shaded water under it.
  private paintGirder(g: Phaser.GameObjects.Graphics, i: number): void {
    this.quad(g, i, i + 1, 3, LIFT, LIFT - THICK, IRON);
  }

  private paintShade(g: Phaser.GameObjects.Graphics, i: number, strength: number): void {
    this.quad(g, i, i + 1, 3, LIFT - THICK, -DEEP, 0x14283a, 0.62 * strength);
  }

  // What you see of a leaf from below: planks on iron beams.
  private paintUnderside(g: Phaser.GameObjects.Graphics, i: number): void {
    const z = LIFT - THICK;
    g.fillStyle(shade(this.stone, 0.62)).fillPoints([this.at(i, 0, z), this.at(i + 1, 0, z), this.at(i + 1, 3, z), this.at(i, 3, z)], true);
    for (const a of [i + 0.25, i + 0.75]) {
      const p = this.at(a, 0.1, z), q = this.at(a, 2.9, z);
      g.lineStyle(2, shade(IRON, 0.8)).lineBetween(p.x, p.y, q.x, q.y);
    }
  }

  private deck(i: number): void {
    this.paintDeck(this.piece(i, this.flat + LAYER.deck), i);
  }

  private paintDeck(g: Phaser.GameObjects.Graphics, i: number): void {
    const face = (c0: number, c1: number, color: number) =>
      g.fillStyle(color).fillPoints([this.at(i, c0, LIFT), this.at(i + 1, c0, LIFT), this.at(i + 1, c1, LIFT), this.at(i, c1, LIFT)], true);
    face(0, 3, shade(this.stone, 0.9));
    // The roadway: setts in rows, no two quite alike, between two kerbs.
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 5; k++) {
        const a0 = i + row / 3, a1 = a0 + 1 / 3, c0 = 0.6 + (k + (row % 2) * 0.5) * 0.36, c1 = Math.min(2.4, c0 + 0.36);
        const tone = 0.74 + noise(Math.round(a0 * 3) + this.x, k + this.y, 71) * 0.16;
        g.fillStyle(shade(this.stone, tone)).fillPoints([this.at(a0, c0, LIFT), this.at(a1, c0, LIFT), this.at(a1, c1, LIFT), this.at(a0, c1, LIFT)], true);
      }
    }
    for (const c of [0.55, 2.45]) {
      const p = this.at(i, c, LIFT), q = this.at(i + 1, c, LIFT);
      g.lineStyle(1.6, lighten(this.stone, 0.25)).lineBetween(p.x, p.y, q.x, q.y);
    }
  }

  // The wall along one edge: behind whoever walks there (c 0), or in front of them (c 3).
  private parapet(i: number, c: number): void {
    const near = c === 3;
    this.paintParapet(this.piece(i, this.depthAt(i, near ? 2 : 0) + (near ? 0.8 : -0.6)), i, c, true);
  }

  // `seesTop`: do you see it from above (not when a leaf tips away from you)?
  private paintParapet(g: Phaser.GameObjects.Graphics, i: number, c: number, seesTop: boolean): void {
    const near = c === 3;
    const [c0, c1] = near ? [2.82, 3] : [0, 0.18];
    const top = LIFT + PARAPET;
    this.quad(g, i, i + 1, c1, top, LIFT, shade(this.stone, near ? 0.8 : 0.84));
    if (near) this.quad(g, i + 0.2, i + 0.8, c1, top - 1.5, LIFT + 1, shade(this.stone, 0.7)); // a sunk panel
    if (seesTop) g.fillStyle(lighten(this.stone, 0.22)).fillPoints([this.at(i, c0, top), this.at(i + 1, c0, top), this.at(i + 1, c1, top), this.at(i, c1, top)], true);
  }

  // Both big towers of a pair stand on one pier across the whole bridge, down in the
  // sea: with the middle up, it's all you see holding that end.
  private towerPier(i: number): void {
    const g = this.piece(i, this.flat + LAYER.side - 0.02);
    const pier = this.boxOf(i, -0.65, i + 1, 3.6); // no longer than its tile: the leaf starts there
    const foot = [[i + 1.05, 1.5], [i + 0.5, 3.65], [i - 0.05, 1.5]] as const;
    for (const [a, c] of foot) {
      const p = this.at(a, c, -DEEP);
      g.fillStyle(0xe8f6fa, 0.35).fillEllipse(p.x, p.y + 1, 44, 14);
    }
    this.kit.box(g, ...pier, -DEEP, -DEEP + 3, 0x4a5546); // weed at the waterline
    this.kit.box(g, ...pier, -DEEP + 3, LIFT - 1, shade(this.stone, 0.86));
  }

  // `r`: half its width in tiles; `top`: how high its walls go, in pixels.
  private tower(i: number, c: number, r: number, top: number): void {
    const near = c === 3;
    // The far tower past the middle stands in front of the leaf that's hinged there.
    const byLeaf = !near && i === this.opening?.end;
    const g = this.piece(i, this.depthAt(i, near ? 3 : byLeaf ? 0 : -1) + (near ? 0.2 : byLeaf ? 1.2 : 0.4));
    const [a, b] = [i + 0.5, near ? 3.05 : -0.05], { u, v } = this.place(a, b);
    const foot = near && this.isOverWater(a) ? -DEEP : 0;
    const box = (r: number, z0: number, z1: number, color: number, r1 = r) => this.kit.prism(g, 4, u, v, r, z0, r1, z1, color);
    box(Math.min(0.5, r + 0.1), foot, LIFT + 4, shade(this.stone, 0.9));
    box(r, LIFT + 4, top, this.stone);
    box(r + 0.07, top, top + 3, lighten(this.stone, 0.15));
    box(r + 0.1, top + 3, top + 19, ROOF[this.terrain.biome], 0.02);
    // A slit of a window on each side you see.
    for (const [du, dv, along] of [[r, 0, 'v'], [0, r, 'u']] as const) {
      const w = 0.09;
      const at = (d: number, z: number): [number, number, number] => (along === 'v' ? [u + du, v + d, z] : [u + d, v + dv, z]);
      this.kit.patch(g, 0x2b3440, [at(-w, top - 17), at(w, top - 17), at(w, top - 8), at(0, top - 5.5), at(-w, top - 8)]);
    }
    const tip = this.kit.at(u, v, top + 19);
    g.lineStyle(1, 0x4a4e55).lineBetween(tip.x, tip.y, tip.x, tip.y - 9);
    g.fillStyle(0xe3c14d).fillTriangle(tip.x, tip.y - 9, tip.x + 8, tip.y - 6.5, tip.x, tip.y - 4);
  }

  private lamp(i: number, c: number): void {
    const near = c === 3;
    const p = this.at(i, near ? 2.91 : 0.09, LIFT + PARAPET);
    const g = this.piece(i, this.depthAt(i, near ? 2 : 0) + (near ? 0.85 : -0.55));
    g.lineStyle(1.5, 0x2f3338).lineBetween(p.x, p.y, p.x, p.y - 15);
    g.fillStyle(0xffe49a).fillRect(p.x - 2, p.y - 19, 4, 4.5).lineStyle(1, 0x2f3338).strokeRect(p.x - 2, p.y - 19, 4, 4.5);
    const glow = this.scene.add.graphics().setPosition(p.x, p.y - 17).setDepth(GLOW_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    for (let n = 1; n <= 16; n++) glow.fillStyle(0xffd27a, 0.03).fillCircle(0, 0, 18 * (n / 16) ** 1.4);
    glow.setData('post', g);
    this.view.live.push(glow);
    this.view.objects.push(glow);
  }

  // ---------- where things are ----------

  // A pier stands here, with a lamp on each side above it. The towers have feet of their own.
  private isPier(i: number): boolean {
    return this.piers.includes(i) && i > 2 && i < this.length - 3 && i !== this.opening?.at && i !== this.opening?.end;
  }

  // How high the arch's underside is at `a`, in pixels (the water's level where a pier stands).
  private archAt(a: number): number {
    const n = this.piers.findIndex((p) => p > a);
    if (n <= 0) return -DEEP;
    const p = this.piers[n - 1]!, q = this.piers[n]!, from = a - (p + q) / 2, half = (q - p - PIER) / 2;
    const k = 1 - (from / half) ** 2;
    return k <= 0 ? -DEEP : -DEEP + (DEEP - 3) * Math.sqrt(k);
  }

  // Is there water right in front of the near side here?
  private isOverWater(a: number): boolean {
    const { u, v } = this.place(Math.min(this.length - 0.01, Math.max(0, a)), 3.5);
    return this.terrain.isWater(Math.floor(u), Math.floor(v));
  }

  private place(a: number, c: number): { u: number; v: number } {
    return this.alongX ? { u: this.x + a, v: this.y + c } : { u: this.x + c, v: this.y + a };
  }

  private at(a: number, c: number, z: number): Phaser.Math.Vector2 {
    if (this.tip) {
      const { hinge, dir, angle } = this.tip, s = (a - hinge) * dir, up = z - LIFT;
      a = hinge + dir * (s * Math.cos(angle) - (up / PIXELS_UP) * Math.sin(angle));
      z = LIFT + s * Math.sin(angle) * PIXELS_UP + up * Math.cos(angle);
    }
    const { u, v } = this.place(a, c);
    return this.kit.at(u, v, z);
  }

  private boxOf(a0: number, c0: number, a1: number, c1: number): [number, number, number, number] {
    const p = this.place(a0, c0), q = this.place(a1, c1);
    return [p.u, p.v, q.u, q.v];
  }

  private depthAt(i: number, c: number): number {
    return depthOf(this.x, this.y) + i + c;
  }

  // An upright strip of the side at `c`, from height z0 down to z1.
  private quad(g: Phaser.GameObjects.Graphics, a: number, b: number, c: number, z0: number, z1: number, color: number, alpha = 1): void {
    if (z0 <= z1) return;
    const light = this.alongX ? 0.92 : 1.08; // the two ways a side can face catch the light differently
    g.fillStyle(shade(color, light), alpha).fillPoints([this.at(a, c, z0), this.at(b, c, z0), this.at(b, c, z1), this.at(a, c, z1)], true);
  }

  private piecesOn(i: number): Phaser.GameObjects.Graphics[] {
    const { u, v } = this.place(i, 1);
    return (this.view.tiles.get(`${u},${v}`) ?? []) as Phaser.GameObjects.Graphics[];
  }

  private piece(i: number, depth: number): Phaser.GameObjects.Graphics {
    const { u, v } = this.place(i, 1), key = `${u},${v}`;
    const g = this.scene.add.graphics().setDepth(depth);
    this.view.tiles.set(key, [...(this.view.tiles.get(key) ?? []), g]);
    return g;
  }
}

// Places from `a` to `b`, both included, about SPAN apart, on whole tiles.
function evenly(a: number, b: number): number[] {
  const count = Math.max(1, Math.round((b - a) / SPAN));
  return Array.from({ length: count + 1 }, (_, n) => Math.round(a + ((b - a) * n) / count));
}
