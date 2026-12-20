// Draws a modern town's bridges (shared/modernBridges.ts): the outside road's big one, out
// to the edge of the map, and the small ones where streets cross rivers and lakes.
//
//   suspension            stayed (h, a or mast)    tiedArch           truss
//     |\_      _/|          /|\    /|\              ____             /\/\/\/\
//     |  \____/  |         / | \  / | \            / || \           |________|
//   ==|==========|==     ==========|=====       ===|====|===        ==========
//     |          |          |      |               |    |             |    |
//   viaduct: a concrete deck on pairs of columns    deckArch: an arch under it
//   boxGirder: a deep painted steel box on a few big piers   beam: low concrete beams
//
// Places on a bridge are (a, c, z): tiles along its line (a = k + 0.5 is the middle of the
// line's tile k), tiles across it from the middle (+ is the side that faces you), and pixels
// up from the ground. The sea is drawn on the ground, so whatever is below 0 hangs down in
// front of it and makes the bridge stand high over the water.
//
// Each tile of the line gets its own pieces, filed under that tile like the old bridges'
// (client/bigBridges.ts), so the groundwork lays them bit by bit and depth works out:
// the deck and what's under it lie flat, behind everything that stands; the far side's
// railings, cables and towers are behind a truck on the deck, the near side's in front.

import * as Phaser from 'phaser';
import { depthOf, iso, lighten, shade } from './iso.ts';
import { GLOW_DEPTH } from './harbour.ts';
import { solidsKit, type Sketch } from './structures.ts';
import type { Drawn } from './ways.ts';
import { crossingKey, deckTiles, type Crossing, type Stretch } from '../shared/modernBridges.ts';
import type { Terrain } from '../shared/terrain.ts';
import type { Point, Way } from '../shared/town.ts';

const LIFT = 2; //          pixels: the deck's top, over the ground
const DEEP = { big: 26, small: 15 }; // pixels down to the water, under the near side
const HALF = { big: 1.3, small: 0.8 }; // tiles: half the deck's width
const THICK = { big: 5, small: 3.5 }; // pixels: the deck's edge
const LAYER = { under: 0.3, deck: 0.34 }; // above the flat depth: over the ways, which end at the bridge
const FAR = -0.35, NEAR = 0.9; //        depth past the tile's, for the far and near side
const FINE = 6; //          slices a tile, for curves

const CONCRETE = 0xc4c0b6;
const ASPHALT = 0x55585e;
const KERB = 0xb9b7af;
const MARKING = 0xf1efe4;
const RAIL = 0xdadde0;

export type ModernBridgesView = {
  tiles: Map<string, Drawn[]>; //               "x,y" of each line tile -> its pieces
  live: Phaser.GameObjects.Graphics[]; //       the lamps' light: glows at night
  objects: Phaser.GameObjects.Graphics[]; //    those not filed under a tile
  links: Map<string, LinkParts>; //             a link to another island (crossingKey) -> its pieces, for an upgrade
  update(night: number): void;
  // A link being upgraded by the crew: what stands over its deck goes up from one end
  // out, `progress` 0 to 1; the deck itself stays open all the while. 1: all of it.
  build(key: string, progress: number): void;
  // Where the crew works at this progress: the tile of the deck at the front of the work.
  crewAt(key: string, progress: number): { x: number; y: number; task: 'build' } | null;
};

export type LinkParts = { crossing: Crossing; parts: { k: number; layer: Layer; g: Phaser.GameObjects.Graphics }[] };

// The roads without the stretches the bridges carry: those are drawn here.
export function roadsOffDecks(roads: Way[], crossings: Crossing[]): Way[] {
  const onDeck = new Set(crossings.flatMap(deckTiles).map((p) => `${p.x},${p.y}`));
  if (onDeck.size === 0) return roads;
  return roads.flatMap((way) => {
    const parts: Way[] = [{ points: [] }];
    for (const p of way.points) {
      if (!onDeck.has(`${p.x},${p.y}`)) parts.at(-1)!.points.push(p);
      else if (parts.at(-1)!.points.length > 0) parts.push({ points: [] });
    }
    return parts.filter((part) => part.points.length > 0);
  });
}

export function drawModernBridges(scene: Phaser.Scene, crossings: Crossing[], terrain: Terrain, map: { width: number; height: number }, flatDepth: number): ModernBridgesView {
  const lights: { glow: Phaser.GameObjects.Graphics; post: Phaser.GameObjects.Graphics }[] = [];
  const view: ModernBridgesView = {
    tiles: new Map(), live: [], objects: [], links: new Map(),
    update(night) {
      for (const { glow, post } of lights) glow.setVisible(night > 0.02 && post.visible).setAlpha(night * post.alpha);
    },
    build(key, progress) {
      const link = view.links.get(key);
      if (!link) return;
      const reach = frontOf(link.crossing, progress);
      for (const { k, layer, g } of link.parts) if (layer !== 'deck') g.setVisible(progress >= 1 || k <= reach);
    },
    crewAt(key, progress) {
      const link = view.links.get(key);
      if (!link || progress < 0 || progress >= 1) return null;
      const line = link.crossing.line, p = line[Math.max(0, Math.min(line.length - 1, Math.floor(frontOf(link.crossing, progress))))]!;
      return { x: p.x, y: p.y, task: 'build' };
    },
  };
  const kit = solidsKit(scene);
  for (const c of crossings) new Bridge(scene, kit, c, terrain, map, flatDepth, view, lights).draw();
  return view;
}

type Layer = 'under' | 'deck' | 'far' | 'near' | 'top';

// The tile of the line the work has reached: from the first land tile to the last, as it goes.
function frontOf(c: Crossing, progress: number): number {
  return Math.max(0, progress) * c.line.length - 0.5;
}

class Bridge {
  private c: Crossing;
  private scene: Phaser.Scene;
  private kit: Sketch;
  private terrain: Terrain;
  private map: { width: number; height: number };
  private flat: number;
  private view: ModernBridgesView;
  private lights: { glow: Phaser.GameObjects.Graphics; post: Phaser.GameObjects.Graphics }[];
  private pieces = new Map<string, Phaser.GameObjects.Graphics>();
  private d: Point; //     one step along the line
  private n: Point; //     one step across, towards you
  private half: number;
  private deep: number;
  private thick: number;
  private edge: number; // the first tile of the line off the map (or its length)

  constructor(scene: Phaser.Scene, kit: Sketch, c: Crossing, terrain: Terrain, map: { width: number; height: number }, flat: number, view: ModernBridgesView, lights: Bridge['lights']) {
    this.c = c;
    this.scene = scene;
    this.kit = kit;
    this.terrain = terrain;
    this.map = map;
    this.flat = flat;
    this.view = view;
    this.lights = lights;
    this.d = { x: c.line[1]!.x - c.line[0]!.x, y: c.line[1]!.y - c.line[0]!.y };
    this.n = c.alongX ? { x: 0, y: 1 } : { x: 1, y: 0 };
    const size = c.wide ? 'big' : 'small';
    this.half = HALF[size];
    this.deep = DEEP[size];
    this.thick = THICK[size];
    const off = c.line.findIndex((p) => p.x < 0 || p.y < 0 || p.x >= map.width || p.y >= map.height);
    this.edge = off < 0 ? c.line.length : off;
  }

  draw(): void {
    for (const s of this.c.stretches) {
      this.deckOf(s);
      this.railings(s);
      switch (s.kind) {
        case 'beam': case 'viaduct': this.columns(s); break;
        case 'boxGirder': this.girderPiers(s); break;
        case 'deckArch': this.deckArch(s); break;
        case 'tiedArch': this.tiedArch(s); break;
        case 'truss': this.truss(s); this.columns(s); break;
        case 'stayed': this.stayed(s); break;
        case 'suspension': this.suspension(s); break;
      }
    }
    if (this.c.wide) this.lamps();
    // Past the map's edge it fades into the haze.
    for (const [key, g] of this.pieces) {
      const k = Number(key.split(':')[0]);
      if (k >= this.edge) g.setAlpha(Math.max(0, 1 - (k - this.edge + 1) / (this.c.line.length - this.edge + 1)));
    }
  }

  // ---------- the deck ----------

  private deckOf(s: Stretch): void {
    const h = this.half, z = LIFT, steel = s.kind === 'boxGirder' || s.kind === 'tiedArch' || s.kind === 'truss';
    const fascia = s.kind === 'boxGirder' ? this.c.paint : steel ? shade(this.c.paint, 0.8) : CONCRETE;
    const depthOfEdge = s.kind === 'boxGirder' ? (this.c.wide ? 11 : 7) : this.thick;
    for (let k = Math.floor(s.from); k < Math.ceil(s.to); k++) {
      const a0 = Math.max(k, s.from), a1 = Math.min(k + 1, s.to);
      const under = this.piece(k, 'under'), deck = this.piece(k, 'deck');
      if (!this.isWet(k)) {
        // Over land, at an end: a concrete abutment down to the ground, where the road comes on.
        this.strip(under, a0, a1, h, z, -1, shade(CONCRETE, 0.92));
      } else {
        // The shade the deck throws on the water, then its edge that faces you.
        this.strip(under, a0, a1, h + 0.3, z - depthOfEdge, -this.deep, 0x14283a, 0.35);
        this.strip(under, a0, a1, h, z, z - depthOfEdge, fascia);
        this.strip(under, a0, a1, h, z - depthOfEdge + 1.2, z - depthOfEdge, shade(fascia, 0.75));
      }
      // The top: pavement at the sides, kerbs, the road, its markings.
      this.flatPart(deck, a0, a1, -h, h, z, KERB);
      const walk = this.c.wide ? 0.28 : 0.18;
      this.flatPart(deck, a0, a1, -h + walk, h - walk, z, ASPHALT);
      for (let a = Math.ceil(a0 * 2) / 2; a < a1; a += 0.5) {
        if (Math.round(a * 2) % 2) continue;
        const b = Math.min(a1, a + 0.28);
        if (this.c.wide) {
          for (const lane of [-0.42, 0.42]) this.flatPart(deck, a, b, lane - 0.025, lane + 0.025, z, MARKING);
          this.flatPart(deck, a0, a1, -0.03, 0.03, z, 0xe0c24a); // the middle: a solid line
        } else {
          this.flatPart(deck, a, b, -0.025, 0.025, z, MARKING);
        }
      }
    }
  }

  private railings(s: Stretch): void {
    for (let k = Math.floor(s.from); k < Math.ceil(s.to); k++) {
      const a0 = Math.max(k, s.from), a1 = Math.min(k + 1, s.to);
      for (const side of [-1, 1]) {
        const g = this.piece(k, side < 0 ? 'far' : 'near'), c = side * (this.half - 0.03);
        this.line(g, a0, c, LIFT + 3, a1, c, LIFT + 3, 1.2, RAIL);
        this.line(g, a0, c, LIFT + 1.5, a1, c, LIFT + 1.5, 0.8, shade(RAIL, 0.8));
        for (let a = Math.ceil(a0 * 3) / 3; a < a1; a += 1 / 3) this.line(g, a, c, LIFT, a, c, LIFT + 3, 0.8, shade(RAIL, 0.75));
      }
    }
  }

  // ---------- what holds it up ----------

  // Concrete columns under the deck: a pair on a big bridge, one wall on a small one.
  private columns(s: Stretch): void {
    for (const a of s.piers) {
      if (!this.overWater(a)) continue;
      const g = this.piece(Math.floor(a), 'under'), top = LIFT - this.thick;
      if (this.c.wide) {
        for (const c of [-0.6, 0.6]) this.box(g, a - 0.22, a + 0.22, c - 0.22, c + 0.22, -this.deep, top, CONCRETE);
        this.box(g, a - 0.28, a + 0.28, -this.half + 0.1, this.half - 0.1, top - 4, top, shade(CONCRETE, 0.95)); // the cap
      } else {
        this.box(g, a - 0.13, a + 0.13, -this.half + 0.15, this.half - 0.15, -this.deep, top, CONCRETE);
      }
      this.foam(g, a);
    }
  }

  private girderPiers(s: Stretch): void {
    for (const a of s.piers) {
      if (!this.overWater(a)) continue;
      const g = this.piece(Math.floor(a), 'under'), top = LIFT - (this.c.wide ? 11 : 7);
      this.box(g, a - 0.35, a + 0.35, -this.half + 0.35, this.half - 0.35, -this.deep, top, CONCRETE);
      this.box(g, a - 0.45, a + 0.45, -this.half + 0.25, this.half - 0.25, top - 3, top, shade(CONCRETE, 0.92));
      this.foam(g, a);
    }
  }

  // A concrete arch under the deck, with thin columns up to it.
  private deckArch(s: Stretch): void {
    const [a0, a1] = s.towers as [number, number], mid = (a0 + a1) / 2, halfSpan = (a1 - a0) / 2;
    const bottom = -this.deep, top = LIFT - this.thick - 1;
    const archZ = (a: number) => bottom + (top - bottom) * Math.sqrt(Math.max(0, 1 - ((a - mid) / halfSpan) ** 2));
    for (let k = Math.floor(a0); k < Math.ceil(a1); k++) {
      const g = this.piece(k, 'under');
      for (let i = 0; i < FINE; i++) {
        const p = Math.max(a0, k + i / FINE), q = Math.min(a1, k + (i + 1) / FINE);
        if (p >= q) continue;
        const zp = archZ(p), zq = archZ(q), zz = Math.max(zp, zq);
        // Looking in under the arch, then its ring.
        this.strip(g, p, q, this.half, zz - 3, bottom, 0x14283a, 0.5);
        this.face(g, [[p, this.half, zp], [q, this.half, zq], [q, this.half, zq - 3.5], [p, this.half, zp - 3.5]], CONCRETE);
        this.face(g, [[p, this.half, Math.min(top, zp + 0.01)], [q, this.half, Math.min(top, zq + 0.01)], [q, this.half, top], [p, this.half, top]], shade(CONCRETE, 0.9));
      }
      for (let a = k + 0.25; a < k + 1; a += 0.5) if (a > a0 && a < a1) this.line(g, a, this.half, archZ(a), a, this.half, top, 1, shade(CONCRETE, 0.8));
    }
    for (const a of [a0, a1]) this.foam(this.piece(Math.floor(a), 'under'), a);
  }

  // A steel arch each side, over the road, with hangers down to the deck.
  private tiedArch(s: Stretch): void {
    const [a0, a1] = s.towers as [number, number], mid = (a0 + a1) / 2, halfSpan = (a1 - a0) / 2;
    const z = (a: number) => LIFT + s.high * Math.max(0, 1 - ((a - mid) / halfSpan) ** 2);
    const lean = 0.25; // the two arches lean in towards each other at the top
    const c = (a: number, side: number) => side * (this.half + 0.05 - lean * (z(a) - LIFT) / s.high);
    for (const side of [-1, 1]) {
      const layer: Layer = side < 0 ? 'far' : 'near';
      this.curve(layer, a0, a1, (a) => c(a, side), z, this.c.wide ? 3.2 : 2.2, this.c.paint);
      for (let a = a0 + 0.5; a < a1; a += 0.5) {
        const g = this.piece(Math.floor(a), layer);
        this.line(g, a, c(a, side), z(a), a, side * this.half, LIFT, 0.8, shade(this.c.paint, 0.8));
      }
    }
    // Braces across the top, between the two arches.
    for (let a = a0 + halfSpan * 0.4; a <= a1 - halfSpan * 0.4 + 0.01; a += Math.max(1, halfSpan * 0.3)) {
      this.line(this.piece(Math.floor(a), 'top'), a, c(a, -1), z(a), a, c(a, 1), z(a), 1.6, shade(this.c.paint, 0.9));
    }
    for (const a of [a0, a1]) this.springing(a);
  }

  // Steel trusses either side, a zigzag between two chords, one truss from pier to pier.
  private truss(s: Stretch): void {
    const ends = [s.from, ...s.piers, s.to];
    const top = LIFT + s.high, width = this.c.wide ? 2 : 1.5;
    for (let i = 0; i + 1 < ends.length; i++) {
      const p = ends[i]! + 0.1, q = ends[i + 1]! - 0.1, panels = Math.max(2, Math.round((q - p) / 0.9));
      const at = (n: number) => p + ((q - p) * n) / panels;
      for (const side of [-1, 1]) {
        const layer: Layer = side < 0 ? 'far' : 'near', c = side * (this.half + 0.04);
        const color = side < 0 ? shade(this.c.paint, 0.82) : this.c.paint;
        this.segment(layer, at(1), c, top, at(panels - 1), c, top, width + 0.6, color); // the top chord
        this.segment(layer, p, c, LIFT, at(1), c, top, width, color); // the sloping ends
        this.segment(layer, at(panels - 1), c, top, q, c, LIFT, width, color);
        for (let n = 1; n < panels; n++) {
          this.segment(layer, at(n), c, LIFT, at(n), c, top, width * 0.6, color);
          if (n + 1 < panels) this.segment(layer, at(n), c, n % 2 ? top : LIFT, at(n + 1), c, n % 2 ? LIFT : top, width * 0.6, color);
        }
      }
      for (let n = 1; n < panels; n += 2) this.line(this.piece(Math.floor(at(n)), 'top'), at(n), -this.half, top, at(n), this.half, top, 1.2, shade(this.c.paint, 0.9));
    }
  }

  // Towers with cables fanned straight down to the deck.
  private stayed(s: Stretch): void {
    const shape = this.c.pylon;
    const top = LIFT + s.high;
    const reach = s.towers.length > 1 ? (s.towers[1]! - s.towers[0]!) / 2 : (s.to - s.from) / 2;
    for (const t of s.towers) {
      this.pylon(t, top, shape);
      const cables = Math.max(3, Math.round(reach / 0.8));
      for (let n = 1; n <= cables; n++) {
        const along = (reach - 0.3) * (n / cables), anchor = top - s.high * 0.28 * (1 - n / cables) - 4;
        for (const dir of [-1, 1]) {
          const a = t + dir * along;
          if (a <= s.from || a >= s.to) continue;
          for (const side of shape === 'mast' ? [0] : [-1, 1]) {
            const cTop = shape === 'h' ? side * (this.half + 0.12) : 0;
            const layer: Layer = side < 0 ? 'far' : side > 0 ? 'near' : 'top';
            this.segment(layer, t, cTop, anchor, a, shape === 'mast' ? 0 : side * (this.half - 0.05), LIFT + 0.5, 0.7, 0xe9e9e4);
          }
        }
      }
    }
    for (const a of s.piers) this.springing(a);
  }

  // A stayed bridge's tower at `a`, up to `top` pixels.
  private pylon(a: number, top: number, shape: 'h' | 'a' | 'mast'): void {
    const w = this.c.wide ? 0.2 : 0.13, color = this.c.wide ? CONCRETE : lighten(CONCRETE, 0.1);
    const k = Math.floor(a);
    // Its footing in the water, across the whole width.
    this.box(this.piece(k, 'under'), a - 0.45, a + 0.45, -this.half - 0.35, this.half + 0.35, -this.deep, LIFT - this.thick, shade(CONCRETE, 0.9));
    this.foam(this.piece(k, 'under'), a);
    if (shape === 'mast') {
      this.box(this.piece(k, 'top'), a - w, a + w, -w, w, LIFT, top, color);
      return this.beacon(k, a, 0, top);
    }
    for (const side of [-1, 1]) {
      const layer: Layer = side < 0 ? 'far' : 'near', g = this.piece(k, layer);
      const foot = side * (this.half + (shape === 'a' ? 0.45 : 0.15));
      if (shape === 'h') {
        this.box(g, a - w, a + w, foot - w, foot + w, LIFT - this.thick, top, color);
      } else {
        this.leg(g, a, foot, LIFT - this.thick, side * 0.1, top, w); // leaning in, to meet the other at the top
      }
    }
    if (shape === 'a') this.box(this.piece(k, 'top'), a - w, a + w, -w * 1.6, w * 1.6, top - 2, top + 6, color); // where the legs meet
    if (shape === 'h') {
      this.box(this.piece(k, 'top'), a - w * 0.8, a + w * 0.8, -this.half - 0.15, this.half + 0.15, top - 8, top - 3, shade(color, 0.92));
      this.box(this.piece(k, 'top'), a - w * 0.8, a + w * 0.8, -this.half - 0.15, this.half + 0.15, LIFT + (top - LIFT) * 0.45, LIFT + (top - LIFT) * 0.45 + 4, shade(color, 0.92));
    }
    this.beacon(k, a, 0, top + 2);
  }

  // Two tall towers, main cables over them, hangers down to the deck, anchors at the ends.
  private suspension(s: Stretch): void {
    const [t0, t1] = s.towers as [number, number], top = LIFT + s.high, low = LIFT + 5;
    const sag = (a: number): number => {
      if (a <= t0) return LIFT + 3 + (top - LIFT - 3) * ((a - s.from) / (t0 - s.from)) ** 1.3;
      if (a >= t1) return LIFT + 3 + (top - LIFT - 3) * ((s.to - a) / (s.to - t1)) ** 1.3;
      const m = (t0 + t1) / 2, h = (t1 - t0) / 2;
      return low + (top - low) * ((a - m) / h) ** 2;
    };
    for (const side of [-1, 1]) {
      const layer: Layer = side < 0 ? 'far' : 'near', c = side * (this.half + 0.08);
      this.curve(layer, s.from + 0.3, s.to - 0.3, () => c, sag, this.c.wide ? 2.2 : 1.6, shade(this.c.paint, side < 0 ? 0.8 : 1));
      for (let a = Math.ceil((s.from + 0.6) * 2) / 2; a < s.to - 0.6; a += 0.5) {
        if (Math.abs(a - t0) < 0.3 || Math.abs(a - t1) < 0.3) continue;
        this.line(this.piece(Math.floor(a), layer), a, c, sag(a), a, side * (this.half - 0.03), LIFT, 0.6, shade(this.c.paint, 0.7));
      }
    }
    for (const t of [t0, t1]) {
      const k = Math.floor(t), w = this.c.wide ? 0.22 : 0.15;
      const color = this.c.paint === 0xe8e6df || this.c.paint === 0x8c98a6 ? CONCRETE : this.c.paint;
      this.box(this.piece(k, 'under'), t - 0.5, t + 0.5, -this.half - 0.4, this.half + 0.4, -this.deep, LIFT - this.thick, shade(CONCRETE, 0.9));
      this.foam(this.piece(k, 'under'), t);
      for (const side of [-1, 1]) {
        const c = side * (this.half + 0.08);
        this.box(this.piece(k, side < 0 ? 'far' : 'near'), t - w, t + w, c - w, c + w, LIFT - this.thick, top + 4, color);
      }
      for (const z of [LIFT + (top - LIFT) * 0.55, top - 2]) {
        this.box(this.piece(k, 'top'), t - w * 0.7, t + w * 0.7, -this.half, this.half, z, z + 5, shade(color, 0.9));
      }
      this.beacon(k, t, -this.half - 0.08, top + 5);
      this.beacon(k, t, this.half + 0.08, top + 5);
    }
    // The anchorages: big concrete blocks where the cables come down.
    for (const a of [s.from + 0.3, s.to - 0.3]) {
      const k = Math.floor(a);
      if (k >= this.c.line.length) continue;
      for (const side of [-1, 1]) {
        this.box(this.piece(k, side < 0 ? 'far' : 'near'), a - 0.4, a + 0.4, side * this.half - 0.25, side * this.half + 0.25, LIFT - this.thick, LIFT + 6, shade(CONCRETE, 0.95));
      }
    }
  }

  // Where an arch or a tower stands on the water: a block of concrete.
  private springing(a: number): void {
    if (!this.overWater(a)) return;
    const g = this.piece(Math.floor(a), 'under');
    this.box(g, a - 0.4, a + 0.4, -this.half - 0.2, this.half + 0.2, -this.deep, LIFT - this.thick, shade(CONCRETE, 0.92));
    this.foam(g, a);
  }

  // ---------- lights ----------

  // Street lights along both sides of the big bridge, every few tiles.
  private lamps(): void {
    const from = this.c.stretches[0]!.from + 1, to = this.c.stretches.at(-1)!.to;
    for (let a = from; a < to; a += 3) {
      for (const side of [-1, 1]) {
        const k = Math.floor(a), g = this.piece(k, side < 0 ? 'far' : 'near'), c = side * (this.half - 0.06);
        this.line(g, a, c, LIFT + 3, a, c, LIFT + 15, 1.2, 0x5c6168);
        this.line(g, a, c, LIFT + 15, a, c - side * 0.3, LIFT + 15.5, 1.2, 0x5c6168);
        const p = this.at(a, c - side * 0.3, LIFT + 15);
        g.fillStyle(0xfff1c2).fillRect(p.x - 1.5, p.y - 0.5, 3, 1.5);
        this.light(k, p, 0xffd98a, 16, g);
      }
    }
  }

  // A red light on top of a tower, for aircraft, at night.
  private beacon(k: number, a: number, c: number, z: number): void {
    const p = this.at(a, c, z);
    const g = this.piece(k, c < 0 ? 'far' : 'near');
    g.fillStyle(0xb8322a).fillCircle(p.x, p.y, 1.4);
    this.light(k, p, 0xff4a3a, 7, g);
  }

  private light(k: number, p: Phaser.Math.Vector2, color: number, radius: number, post: Phaser.GameObjects.Graphics): void {
    const glow = this.scene.add.graphics().setPosition(p.x, p.y).setDepth(GLOW_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    for (let n = 1; n <= 14; n++) glow.fillStyle(color, 0.035).fillCircle(0, 0, radius * (n / 14) ** 1.4);
    this.lights.push({ glow, post });
    this.view.live.push(glow);
    this.view.objects.push(glow);
  }

  // ---------- drawing ----------

  // The graphics for this tile of the line, at one layer.
  private piece(k: number, layer: Layer): Phaser.GameObjects.Graphics {
    const key = `${k}:${layer}`;
    const found = this.pieces.get(key);
    if (found) return found;
    const t = this.tileAt(k);
    const base = depthOf(t.x, t.y);
    const depth = layer === 'under' ? this.flat + LAYER.under : layer === 'deck' ? this.flat + LAYER.deck
      : layer === 'far' ? base + FAR : layer === 'near' ? base + NEAR + this.half : base + NEAR + this.half + 0.05;
    const g = this.scene.add.graphics().setDepth(depth);
    this.pieces.set(key, g);
    if (this.c.link) {
      const id = crossingKey(this.c);
      if (!this.view.links.has(id)) this.view.links.set(id, { crossing: this.c, parts: [] });
      this.view.links.get(id)!.parts.push({ k, layer, g });
    }
    const tileKey = `${t.x},${t.y}`;
    this.view.tiles.set(tileKey, [...(this.view.tiles.get(tileKey) ?? []), g]);
    return g;
  }

  private tileAt(k: number): Point {
    const line = this.c.line;
    if (k < line.length && k >= 0) return line[k]!;
    const last = line.at(-1)!, over = k - (line.length - 1);
    return { x: last.x + this.d.x * over, y: last.y + this.d.y * over };
  }

  // In tiles, on the ground.
  private place(a: number, c: number): { u: number; v: number } {
    const o = this.c.line[0]!;
    return { u: o.x + 0.5 + this.d.x * (a - 0.5) + this.n.x * c, v: o.y + 0.5 + this.d.y * (a - 0.5) + this.n.y * c };
  }

  private at(a: number, c: number, z: number): Phaser.Math.Vector2 {
    const { u, v } = this.place(a, c);
    const p = iso(u, v);
    return new Phaser.Math.Vector2(p.x, p.y - z);
  }

  // Is the line's tile k over water (or off the map, all sea)?
  private isWet(k: number): boolean {
    const t = this.tileAt(k);
    if (t.x < 0 || t.y < 0 || t.x >= this.map.width || t.y >= this.map.height) return true;
    return this.terrain.isWater(t.x, t.y);
  }

  // Is there water in front of the near side here (or is it off the map, all sea)?
  private overWater(a: number): boolean {
    const { u, v } = this.place(a, this.half + 0.6);
    const x = Math.floor(u), y = Math.floor(v);
    if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) return true;
    return this.terrain.isWater(x, y);
  }

  private face(g: Phaser.GameObjects.Graphics, points: [number, number, number][], color: number, alpha = 1): void {
    g.fillStyle(color, alpha).fillPoints(points.map(([a, c, z]) => this.at(a, c, z)), true);
  }

  // An upright strip along the bridge at `c`, from z0 down to z1, lit by which way it faces.
  private strip(g: Phaser.GameObjects.Graphics, a0: number, a1: number, c: number, z0: number, z1: number, color: number, alpha = 1): void {
    if (z0 <= z1 || a1 <= a0) return;
    this.face(g, [[a0, c, z0], [a1, c, z0], [a1, c, z1], [a0, c, z1]], shade(color, this.c.alongX ? 0.92 : 1.06), alpha);
  }

  private flatPart(g: Phaser.GameObjects.Graphics, a0: number, a1: number, c0: number, c1: number, z: number, color: number): void {
    this.face(g, [[a0, c0, z], [a1, c0, z], [a1, c1, z], [a0, c1, z]], color);
  }

  private box(g: Phaser.GameObjects.Graphics, a0: number, a1: number, c0: number, c1: number, z0: number, z1: number, color: number): void {
    const p = this.place(a0, c0), q = this.place(a1, c1);
    this.kit.box(g, Math.min(p.u, q.u), Math.min(p.v, q.v), Math.max(p.u, q.u), Math.max(p.v, q.v), z0, z1, color);
  }

  // A square post from (a, c0) at z0 to (a, c1) at z1: upright, or leaning across the bridge.
  private leg(g: Phaser.GameObjects.Graphics, a: number, c0: number, z0: number, c1: number, z1: number, w: number): void {
    const ring = (c: number, z: number) => [[-w, -w], [w, -w], [w, w], [-w, w]].map(([da, dc]) => {
      const { u, v } = this.place(a + da!, c + dc!);
      return { x: u, y: v, z };
    });
    const bottom = ring(c0, z0), top = ring(c1, z1), color = CONCRETE;
    const faces = [{ points: bottom, color }, { points: top, color }];
    for (let i = 0; i < 4; i++) faces.push({ points: [bottom[i]!, bottom[(i + 1) % 4]!, top[(i + 1) % 4]!, top[i]!], color });
    this.kit.solid(g, faces);
  }

  private line(g: Phaser.GameObjects.Graphics, a0: number, c0: number, z0: number, a1: number, c1: number, z1: number, width: number, color: number): void {
    const p = this.at(a0, c0, z0), q = this.at(a1, c1, z1);
    g.lineStyle(width, color).lineBetween(p.x, p.y, q.x, q.y);
  }

  // A straight line that may run over many tiles: each tile draws its own part.
  private segment(layer: Layer, a0: number, c0: number, z0: number, a1: number, c1: number, z1: number, width: number, color: number): void {
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
    const point = (a: number): [number, number, number] => {
      const t = a1 === a0 ? 0 : (a - a0) / (a1 - a0);
      return [a, c0 + (c1 - c0) * t, z0 + (z1 - z0) * t];
    };
    if (hi - lo < 1e-6) return this.line(this.piece(Math.floor(a0), layer), a0, c0, z0, a1, c1, z1, width, color);
    for (let k = Math.floor(lo); k < Math.ceil(hi); k++) {
      const p = Math.max(lo, k), q = Math.min(hi, k + 1);
      if (q <= p) continue;
      this.line(this.piece(k, layer), ...point(p), ...point(q), width, color);
    }
  }

  // A curve along the bridge: across `c(a)`, up `z(a)`, drawn tile by tile.
  private curve(layer: Layer, a0: number, a1: number, c: (a: number) => number, z: (a: number) => number, width: number, color: number): void {
    for (let k = Math.floor(a0); k < Math.ceil(a1); k++) {
      const g = this.piece(k, layer);
      for (let i = 0; i < FINE; i++) {
        const p = Math.max(a0, k + i / FINE), q = Math.min(a1, k + (i + 1) / FINE);
        if (q > p) this.line(g, p, c(p), z(p), q, c(q), z(q), width, color);
      }
    }
  }

  private foam(g: Phaser.GameObjects.Graphics, a: number): void {
    const p = this.at(a, 0, -this.deep);
    g.fillStyle(0xe8f6fa, 0.35).fillEllipse(p.x, p.y + 1, this.c.wide ? 40 : 24, this.c.wide ? 12 : 7);
  }
}
