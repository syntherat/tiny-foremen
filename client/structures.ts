// The things a town puts up besides buildings: statues, windmills, lighthouses...
//
//   kind         what you see                                   what moves
//   statue       a bronze worker, hammer raised, on a plinth    -
//   fountain     a stone basin with a bowl in the middle        falling water, ripples
//   obelisk      a carved needle with a gold tip, on steps      -
//   windmill     a tapered white tower with a wooden cap        four turning sails
//   lighthouse   red and white bands on a rock                  a beam that sweeps round at night
//   pavilion     columns under a pagoda roof, or a dome         -
//   watchtower   a roofed platform on wooden legs               its flag
//   mine         a timbered way into a mound of rock            a cart going in and out
//   stoneCircle  standing stones round an altar                 its runes glow at night
//   camp         tents round a fire                             the flame, smoke
//   greenhouse   glass walls and roof, green inside             -
//   smithy       a forge under an open shed, an anvil           the forge glows, smoke
//
// Small ones, 2 by 2:
//   well         a stone ring under a little roof, a bucket     -
//   shrine       a stone niche with a candle                    the candle glows at night
//   beehives     three hives on legs                            bees
//
// Landmarks, 5 by 5, one for every 60 buildings of a big town:
//   castle       curtain walls, four round towers, a keep       its flag
//   colossus     a giant bronze figure holding up a torch       the torch burns at night
//   amphitheatre tiers of stone seats round a sandy stage       -
//   pyramid      stepped, with a gold cap (in the desert)       -
//   greatTree    an ancient tree, lanterns in its branches      the lanterns glow at night
//
// By the pier, 4 by 4, every town has one (the harbour, client/ships.ts):
//   docks        a brick warehouse, stacks of painted cargo      a steam crane that swings,
//                containers, barrels, bollards, a lamp           hard while a ship unloads
//
// All of it is drawn in code as small lit solids, the same way (and with the
// same light) as the buildings' roofs, so it needs no images.
//
// Places inside a structure are (u, v, z): tiles from the middle of its plot
// (2, 3 or 5 tiles square: so -1.5 to 1.5 for most), and pixels above the ground. +u goes down-right on
// screen, +v down-left, towards the side its path arrives at.
//
// Depth: nobody can walk on the plot, so one depth does for the whole thing,
// its middle tile's: it's in front of everyone behind the plot (at most
// x + y + 1) and behind everyone in front of it (at least x + y + 3).

import * as Phaser from 'phaser';
import { puff } from './construction.ts';
import { depthOf, iso, shade } from './iso.ts';
import { noise } from '../shared/noise.ts';
import type { DockKind } from '../shared/harbourDesign.ts';
import type { Biome } from '../shared/terrain.ts';
import type { ModernStructureKind, Structure, StructureKind } from '../shared/town.ts';

export type StructureView = {
  structure: Structure;
  objects: Phaser.GameObjects.GameObject[]; // everything drawn, to destroy on redraw
  live: Phaser.GameObjects.GameObject[]; //    the parts that move or glow (kept out of the far view's picture)
  update(time: number, night: number): void; // moving parts; night 0..1 (how dark it is)
  build(progress: number): boolean; // show it 0..1 built; true when finished
  setBusy(on: boolean): void; // for the docks: a ship is unloading
};

export const STRUCTURE_LABEL: Record<StructureKind, string> = {
  statue: 'statue of a builder',
  fountain: 'fountain',
  obelisk: 'obelisk',
  windmill: 'windmill',
  lighthouse: 'lighthouse',
  pavilion: 'pavilion',
  watchtower: 'watchtower',
  mine: 'mine',
  stoneCircle: 'stone circle',
  camp: 'camp',
  well: 'well',
  shrine: 'wayside shrine',
  beehives: 'beehives',
  greenhouse: 'greenhouse',
  smithy: 'smithy',
  castle: 'castle',
  colossus: 'colossus',
  amphitheatre: 'amphitheatre',
  pyramid: 'pyramid',
  greatTree: 'great tree',
  docks: 'docks: ships bring in web pages and packages',
  // a modern town's (client/modernStructures.ts)
  waterTower: 'water tower',
  windTurbine: 'wind turbines',
  busStop: 'bus stop',
  playground: 'playground',
  modernFountain: 'fountain',
  monument: 'monument',
  radioMast: 'radio mast',
  tankFarm: 'tank farm',
  stadium: 'stadium',
  tvTower: 'TV tower',
  botanicGarden: 'botanic garden',
};

type Graphics = Phaser.GameObjects.Graphics;
type P3 = { x: number; y: number; z: number };
type P2 = Phaser.Math.Vector2; // a point on screen
type Face = { points: P3[]; color: number };

// Local stone, so a desert's monuments are sandstone and a cold land's are grey.
const STONE: Record<Biome, number> = {
  meadow: 0xc9c2b2, autumn: 0xc8b8a0, boreal: 0xb9c0c8, desert: 0xe0bd88, tropics: 0xd2cbb4, blossom: 0xd3ccca,
};
const DOMED: Biome[] = ['desert', 'meadow']; // pavilions here have a dome, elsewhere a pagoda roof

const WOOD = 0x8f6238;
const WOOD_LIGHT = 0xb9854f;
const PLASTER = 0xf1e8d6;
const WATER = 0x5fb6d6;
const GOLD = 0xf2c14e;
const LAMP = 0xffd27a;

// Lights go over the night shade (SHADE_DEPTH in townScene.ts, 999,997), as
// lit windows do, so they glow instead of being darkened with the rest.
const GLOW_DEPTH = 999_997.15;

const PIXELS_PER_TILE_UP = 19.6; // something one tile long, stood on end, is this tall on screen
const PAVED_BY = 0.12; //  share of the build when the ground is done and the first piece comes
const DROP = 16; //        pixels a piece falls into place
const MILL_SPEED = 0.6; // radians per second: lazy
const BEAM_SPEED = 0.7;
const BEAM_TILES = 6;
const SMOKE_EVERY_MS = 700;

export function drawStructure(scene: Phaser.Scene, s: Structure, biome: Biome, flatDepth: number): StructureView {
  const sketch = new Sketch(scene, s, flatDepth);
  DRAW[s.kind as Exclude<StructureKind, ModernStructureKind>]?.(sketch, biome); // a modern one: client/modernStructures.ts
  return sketch;
}

type Part = { g: Graphics; home: number; z: number; from: number; to: number; landed: boolean };
type Mover = (time: number, night: number) => void;

// The same solids, lit the same way, for things that aren't structures (the
// ships): (u, v, z) are from tile (0, 0), so place the graphics at the thing's middle.
export function solidsKit(scene: Phaser.Scene): Sketch {
  return new Sketch(scene, { kind: 'statue', rect: { x: 0, y: 0, w: 0, h: 0 } }, 0);
}

// What the drawing functions below draw on. They add parts in the order the
// parts are built, which is also back to front.
export class Sketch implements StructureView {
  readonly structure: Structure;
  readonly objects: Phaser.GameObjects.GameObject[] = [];
  readonly live: Phaser.GameObjects.GameObject[] = [];
  readonly scene: Phaser.Scene;
  readonly depth: number;
  readonly seed: number; // the same for a structure every time it's drawn
  readonly half: number; // tiles from the middle to the plot's edge: 1, 1.5 or 2.5
  private readonly flatDepth: number;
  private readonly middle: { x: number; y: number }; // in tiles
  private parts: Part[] = [];
  private floors: Graphics[] = [];
  private glows: Graphics[] = [];
  private movers: Mover[] = [];
  private scaffold: { back: Graphics; front: Graphics; half: number; top: number; shown: number } | null = null;
  private built = true; // until build() says otherwise: most are already there
  private started = false;
  busy = false; // see setBusy

  constructor(scene: Phaser.Scene, structure: Structure, flatDepth: number) {
    const { x, y } = structure.rect;
    this.scene = scene;
    this.structure = structure;
    this.flatDepth = flatDepth;
    this.half = structure.rect.w / 2;
    this.middle = { x: x + this.half, y: y + structure.rect.h / 2 };
    this.depth = depthOf(x + (structure.rect.w - 1) / 2, y + (structure.rect.h - 1) / 2);
    this.seed = Math.floor(noise(x, y, 77) * 10_000);
  }

  // ---------- for the drawing functions ----------

  // Where (u, v, z) is on screen.
  at(u: number, v: number, z = 0): P2 {
    const p = iso(this.middle.x + u, this.middle.y + v);
    return new Phaser.Math.Vector2(p.x, p.y - z);
  }

  // Something that lies on the ground.
  floor(): Graphics {
    const g = this.scene.add.graphics().setDepth(this.flatDepth);
    this.objects.push(g);
    this.floors.push(g);
    return g;
  }

  // A piece that drops into place as one; `z` is where it lands (for the dust).
  part(z = 0): Graphics {
    const g = this.scene.add.graphics().setDepth(this.depth + this.parts.length * 0.01);
    this.objects.push(g);
    this.parts.push({ g, home: 0, z, from: 0, to: 1, landed: false });
    return g;
  }

  // A soft light round a point, for the dark. Its mover sets how strong it is.
  glow(u: number, v: number, z: number, color: number, radius: number, strength: (time: number, night: number) => number): void {
    const p = this.at(u, v, z);
    const g = this.light().setPosition(p.x, p.y);
    const rings = 22; // many faint ones, so their edges don't show
    for (let i = 1; i <= rings; i++) g.fillStyle(color, 0.026).fillCircle(0, 0, radius * (i / rings) ** 1.4);
    this.move((time, night) => g.setAlpha(strength(time, night)).setVisible(night > 0.02));
  }

  light(): Graphics {
    const g = this.scene.add.graphics().setDepth(GLOW_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.objects.push(g);
    this.glows.push(g);
    this.live.push(g);
    return g;
  }

  // `moved`: what it changes, if anything is drawn (not, say, a puff of smoke).
  move(mover: Mover, ...moved: Phaser.GameObjects.GameObject[]): void {
    this.movers.push(mover);
    this.live.push(...moved);
  }

  // Poles and planks round it while it's built, for the tall ones.
  scaffolding(half: number, top: number): void {
    const back = this.scene.add.graphics().setDepth(this.depth - 0.05).setVisible(false);
    const front = this.scene.add.graphics().setDepth(this.depth + 0.9).setVisible(false);
    this.objects.push(back, front);
    this.scaffold = { back, front, half, top, shown: -1 };
  }

  // ---------- for the scene ----------

  setBusy(on: boolean): void {
    this.busy = on;
  }

  update(time: number, night: number): void {
    if (!this.built) return; // a half-built mill doesn't turn
    for (const move of this.movers) move(time, night);
  }

  // The ground first, then piece by piece, each dropping in with a puff of dust.
  build(progress: number): boolean {
    const p = Math.min(1, Math.max(0, progress));
    if (this.started && this.built && p >= 1) return true; // leave it to its moving parts
    if (!this.started) this.schedule(p);
    for (const g of this.floors) g.setAlpha(Math.min(1, p / PAVED_BY));
    for (const part of this.parts) {
      const k = Math.min(1, Math.max(0, (p - part.from) / (part.to - part.from)));
      part.g.setVisible(k > 0).setAlpha(Math.min(1, k * 2.5));
      part.g.y = part.home - DROP * (1 - k * k); // speeding up as it falls
      if (k < 1 || part.landed) continue;
      part.landed = true;
      for (const u of [-0.5, 0, 0.5]) {
        const at = this.at(u, 0.5 - Math.abs(u), part.z);
        puff(this.scene, at.x, at.y, this.depth + 0.95, 0xcdbb9a);
      }
    }
    this.climb(p);
    this.built = p >= 1;
    if (!this.built) for (const g of this.glows) g.setVisible(false);
    return this.built;
  }

  // Share the build out between the parts. Those already up when we start
  // watching (the town was redrawn halfway) don't raise dust again.
  private schedule(p: number): void {
    this.started = true;
    const each = (1 - PAVED_BY) / this.parts.length;
    this.parts.forEach((part, i) => {
      part.home = part.g.y;
      part.from = PAVED_BY + i * each;
      part.to = part.from + Math.min(each, 0.06);
      part.landed = p >= part.to;
    });
  }

  private climb(p: number): void {
    const s = this.scaffold;
    if (!s) return;
    const up = p > PAVED_BY * 0.5 && p < 0.97;
    for (const g of [s.back, s.front]) g.setVisible(up).setAlpha(Math.min(1, (0.97 - p) / 0.07));
    const height = Math.round(Math.min(1, p / 0.8) * s.top + 8);
    if (!up || height === s.shown) return;
    s.shown = height;
    const h = s.half;
    const left = this.at(-h, h), right = this.at(h, -h), back = this.at(-h, -h), front = this.at(h, h);
    const draw = (g: Graphics, poles: P2[], sides: [P2, P2][]) => {
      g.clear().lineStyle(1.5, 0x7a5a32);
      for (const q of poles) g.lineBetween(q.x, q.y, q.x, q.y - height);
      g.lineStyle(1.5, 0xc49a5c);
      for (let z = 11; z <= height; z += 11) for (const [a, b] of sides) g.lineBetween(a.x, a.y - z, b.x, b.y - z);
    };
    draw(s.back, [back], [[back, left], [back, right]]);
    draw(s.front, [left, front, right], [[left, front], [front, right]]);
  }

  // ---------- solids ----------

  // An upright solid with `sides` sides, `r0` tiles wide (from its middle) at
  // height z0 and `r1` at z1. 4 sides make a box or pyramid with its sides along
  // the tiles; 12 or more make a round thing, drawn without edges.
  prism(g: Graphics, sides: number, u: number, v: number, r0: number, z0: number, r1: number, z1: number, color: number): void {
    const square = sides === 4;
    const ring = (r: number, z: number) => Array.from({ length: sides }, (_, i) => {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      const reach = square ? r * Math.SQRT2 : r; // a box's corners are further out than its sides
      return { x: u + Math.cos(a) * reach, y: v + Math.sin(a) * reach, z };
    });
    this.solid(g, between(ring(r0, z0), ring(r1, z1), color), sides < 12 ? 0.65 : 1);
  }

  // A box from (u0, v0) to (u1, v1).
  box(g: Graphics, u0: number, v0: number, u1: number, v1: number, z0: number, z1: number, color: number): void {
    const ring = (z: number) => [{ x: u0, y: v0, z }, { x: u1, y: v0, z }, { x: u1, y: v1, z }, { x: u0, y: v1, z }];
    this.solid(g, between(ring(z0), ring(z1), color));
  }

  // The top half of a ball, squashed or stretched to `height` pixels.
  dome(g: Graphics, u: number, v: number, r: number, z: number, height: number, color: number): void {
    const rings = 5;
    for (let i = 0; i < rings; i++) {
      const a = (i / rings) * (Math.PI / 2), b = ((i + 1) / rings) * (Math.PI / 2);
      this.prism(g, 16, u, v, r * Math.cos(a), z + height * Math.sin(a), Math.max(0.01, r * Math.cos(b)), z + height * Math.sin(b), color);
    }
  }

  // Draw the faces of a convex solid that point towards you, each lit by which
  // way it points: lit from the same side as the roofs in buildings.ts, but a
  // little softer, as these are mostly upright sides, which that light leaves dim.
  // `edge`: how dark its outline is, next to the face (1: none).
  solid(g: Graphics, faces: Face[], edge = 0.65): void {
    const centre = average(faces.flatMap((f) => f.points));
    for (const face of faces) {
      let n = normal(face.points);
      const middle = average(face.points);
      const outwards = n.x * (middle.x - centre.x) + n.y * (middle.y - centre.y) + n.z * (middle.z - centre.z);
      if (outwards < 0) n = { x: -n.x, y: -n.y, z: -n.z };
      if (n.x + n.y + n.z <= 1e-6) continue; // faces away
      const fill = shade(face.color, 0.96 + 0.28 * (n.x * LIGHT.x + n.y * LIGHT.y + n.z * LIGHT.z));
      const points = face.points.map((p) => this.at(p.x, p.y, p.z));
      g.fillStyle(fill).fillPoints(points, true);
      // Round things: lines in the face's own colour, to hide the seams.
      g.lineStyle(edge < 1 ? 1 : 0.6, shade(fill, edge)).strokePoints(points, true);
    }
  }

  // A flat many-sided disc lying at height z.
  disc(g: Graphics, u: number, v: number, r: number, z: number, color: number, alpha = 1): void {
    g.fillStyle(color, alpha).fillPoints(this.circle(u, v, r, z), true);
  }

  circle(u: number, v: number, r: number, z: number): P2[] {
    return Array.from({ length: 24 }, (_, i) => this.at(u + Math.cos((i / 12) * Math.PI) * r, v + Math.sin((i / 12) * Math.PI) * r, z));
  }

  // A flat shape on a solid's side: a door, a window, a sign.
  patch(g: Graphics, color: number, points: [number, number, number][]): void {
    const on = points.map(([u, v, z]) => this.at(u, v, z));
    g.fillStyle(color).fillPoints(on, true);
    g.lineStyle(1, shade(color, 0.6)).strokePoints(on, true);
  }

  // A wooden beam or pole.
  beam(g: Graphics, a: [number, number, number], b: [number, number, number], width = 2, color = WOOD): void {
    const p = this.at(...a), q = this.at(...b);
    g.lineStyle(width + 1.2, shade(color, 0.6)).lineBetween(p.x, p.y, q.x, q.y);
    g.lineStyle(width, color).lineBetween(p.x, p.y, q.x, q.y);
  }

  // Paving over most of the plot, with joints between the slabs.
  paving(color: number): void {
    const g = this.floor();
    const r = this.half - 0.08;
    g.fillStyle(shade(color, 0.9)).fillPoints([this.at(-r, -r), this.at(r, -r), this.at(r, r), this.at(-r, r)], true);
    g.lineStyle(1, shade(color, 0.72), 0.8).strokePoints([this.at(-r, -r), this.at(r, -r), this.at(r, r), this.at(-r, r)], true);
    g.lineStyle(1, shade(color, 0.78), 0.6);
    for (let k = -r + 0.71; k < r - 0.3; k += 0.71) {
      const a = this.at(k, -r), b = this.at(k, r), c = this.at(-r, k), d = this.at(r, k);
      g.lineBetween(a.x, a.y, b.x, b.y).lineBetween(c.x, c.y, d.x, d.y);
    }
  }

  // Trodden earth: an uneven patch.
  earth(color = 0xb39a6c, r = this.half - 0.2): void {
    const g = this.floor();
    const edge = (k: number) => Array.from({ length: 18 }, (_, i) => {
      const a = (i / 9) * Math.PI;
      const reach = r * k * (0.9 + 0.18 * noise(i, this.seed, 3));
      return this.at(Math.cos(a) * reach, Math.sin(a) * reach);
    });
    g.fillStyle(color, 0.45).fillPoints(edge(1.08), true);
    g.fillStyle(color, 0.8).fillPoints(edge(0.95), true);
  }
}

const DRAW: Record<Exclude<StructureKind, ModernStructureKind>, (s: Sketch, biome: Biome) => void> = {
  statue: drawStatue,
  fountain: drawFountain,
  obelisk: drawObelisk,
  windmill: drawWindmill,
  lighthouse: drawLighthouse,
  pavilion: drawPavilion,
  watchtower: drawWatchtower,
  mine: drawMine,
  stoneCircle: drawStoneCircle,
  camp: drawCamp,
  well: drawWell,
  shrine: drawShrine,
  beehives: drawBeehives,
  greenhouse: drawGreenhouse,
  smithy: drawSmithy,
  castle: drawCastle,
  colossus: drawColossus,
  amphitheatre: drawAmphitheatre,
  pyramid: drawPyramid,
  greatTree: drawGreatTree,
  docks: drawDocks,
};

// ---------- the ten ----------

function drawStatue(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  s.paving(stone);
  s.prism(s.part(), 4, 0, 0, 1, 0, 1, 4, stone);
  const plinth = s.part(4);
  s.prism(plinth, 4, 0, 0, 0.62, 4, 0.55, 16, shade(stone, 0.95));
  s.patch(plinth, GOLD, [[-0.28, 0.6, 8], [0.28, 0.6, 8], [0.28, 0.58, 12], [-0.28, 0.58, 12]]); // its plaque
  s.prism(plinth, 4, 0, 0, 0.68, 16, 0.68, 19, stone);
  const g = s.part(19);
  const p = s.at(0.05, 0.05, 19);
  // The figure twice: once a little fatter and dark, for an outline.
  drawBuilder(g, p.x, p.y, 1.8, 0x54351c);
  drawBuilder(g, p.x, p.y, 0, 0xc98a45);
}

// A worker in a hard hat, hammer raised, feet at (x, y).
function drawBuilder(g: Graphics, x: number, y: number, fatter: number, color: number): void {
  const dark = fatter ? color : shade(color, 0.78);
  const light = fatter ? color : shade(color, 1.25);
  const limb = (width: number, c: number, points: number[]) => {
    g.lineStyle(width + fatter, c);
    for (let i = 0; i + 3 < points.length; i += 2) g.lineBetween(x + points[i]!, y + points[i + 1]!, x + points[i + 2]!, y + points[i + 3]!);
    g.fillStyle(c);
    for (let i = 0; i < points.length; i += 2) g.fillCircle(x + points[i]!, y + points[i + 1]!, (width + fatter) / 2); // round joints
  };
  limb(3.4, color, [-2, -10, -3.5, -1]); // legs, apart
  limb(3.4, dark, [2, -10, 3.5, -1]);
  limb(2.6, light, [-4, -17, -7.5, -13, -3.5, -10.5]); // hand on hip
  limb(5, color, [-1.8, -16, -1.2, -11]); //             body, lit on the left
  limb(5, dark, [1.8, -16, 1.2, -11]);
  limb(2.6, color, [4, -17, 8, -20.5, 8, -25]); //       arm up
  limb(1.6, dark, [6.5, -21, 9.5, -32]); //              hammer
  limb(4.4, light, [6.8, -32.5, 12.2, -31]);
  g.fillStyle(color).fillCircle(x, y - 21.5, 3 + fatter / 2);
  g.fillStyle(light).fillCircle(x, y - 23.2, 3.2 + fatter / 2); // hard hat
  limb(1.2, light, [-4.2, -22.5, 4.2, -22.5]);
}

function drawFountain(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  s.paving(stone);
  const basin = s.part();
  s.prism(basin, 8, 0, 0, 1.36, 0, 1.36, 3, shade(stone, 0.9));
  s.prism(basin, 8, 0, 0, 1.22, 3, 1.28, 9, stone);
  s.disc(basin, 0, 0, 1.08, 9, shade(stone, 0.6)); // the inside wall
  s.disc(basin, 0.03, 0.03, 1.02, 7.5, shade(WATER, 0.85));
  s.disc(basin, 0.03, 0.03, 0.8, 7.5, WATER);
  const ripples = s.part(9);
  const bowl = s.part(9);
  s.prism(bowl, 12, 0, 0, 0.26, 7, 0.16, 20, stone);
  s.prism(bowl, 12, 0, 0, 0.2, 18, 0.58, 24, stone);
  s.disc(bowl, 0, 0, 0.48, 24, WATER);
  s.prism(bowl, 12, 0, 0, 0.12, 23, 0.07, 31, shade(stone, 1.05));
  const water = s.part(24);

  const draw: Mover = (time) => {
    const t = time / 1000;
    ripples.clear();
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.5 + i / 3) % 1;
      ripples.lineStyle(1, 0xe8f8ff, 0.8 * (1 - k)).strokePoints(s.circle(0.03, 0.03, 0.6 + 0.38 * k, 7.5), true);
    }
    water.clear();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const u = Math.cos(a), v = Math.sin(a);
      // Thin streams from the bowl's lip to the basin, those on this side of it...
      if (u + v > -0.4) {
        const lip = s.at(u * 0.56, v * 0.56, 24), mid = s.at(u * 0.68, v * 0.68, 19), foot = s.at(u * 0.74, v * 0.74, 8);
        water.lineStyle(1.3, 0xbfe8f7, 0.75).lineBetween(lip.x, lip.y, mid.x, mid.y).lineBetween(mid.x, mid.y, foot.x, foot.y);
        water.fillStyle(0xffffff, 0.8).fillCircle(foot.x, foot.y, 1.1 + 0.5 * Math.sin(t * 9 + i * 2)); // splash
      }
      // ...and drops thrown up from the top, falling into the bowl.
      for (const late of [0, 0.5]) {
        const k = (t * 1.1 + i * 0.37 + late) % 1;
        const drop = s.at(u * 0.4 * k, v * 0.4 * k, 31 + 34 * k - 41 * k * k);
        water.fillStyle(i % 2 ? 0xffffff : 0xa8dff3, 0.95).fillCircle(drop.x, drop.y, 1.1);
      }
    }
  };
  draw(0, 0);
  s.move(draw, water);
}

function drawObelisk(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  s.paving(stone);
  const steps = s.part();
  s.prism(steps, 4, 0, 0, 1.15, 0, 1.15, 3, shade(stone, 0.92));
  s.prism(steps, 4, 0, 0, 0.85, 3, 0.85, 6, shade(stone, 0.96));
  s.prism(steps, 4, 0, 0, 0.56, 6, 0.56, 11, stone);
  const half = (z: number) => 0.36 - ((z - 11) / 33) * 0.13; // it narrows as it goes up
  for (const [z0, z1] of [[11, 22], [22, 33], [33, 44]] as const) {
    const g = s.part(z0);
    s.prism(g, 4, 0, 0, half(z0), z0, half(z1), z1, stone);
    // Carved signs down both sides we can see.
    for (const z of [z0 + 3, z0 + 7.5]) {
      const mark = Math.floor(noise(z0, Math.floor(z), s.seed) * 3);
      const h = half(z);
      for (const side of [0, 1]) {
        const on = (along: number, up: number) => (side ? s.at(h, -along * h, z + up) : s.at(along * h, h, z + up));
        const line = (a: P2, b: P2) => g.lineBetween(a.x, a.y, b.x, b.y);
        g.lineStyle(1.1, shade(stone, side ? 0.45 : 0.55));
        if (mark === 0) line(on(-0.5, 0), on(0.5, 0)), line(on(0, 0), on(0, 3));
        else if (mark === 1) line(on(-0.5, 0), on(0, 3)), line(on(0, 3), on(0.5, 0));
        else line(on(-0.5, 0), on(0.5, 0)), line(on(-0.5, 2.5), on(0.5, 2.5));
      }
    }
  }
  s.prism(s.part(44), 4, 0, 0, half(44) + 0.02, 44, 0.005, 53, GOLD);
  s.scaffolding(0.95, 48);
}

function drawWindmill(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  s.earth();
  s.prism(s.part(), 8, 0, -0.15, 1.02, 0, 0.94, 9, shade(stone, 0.9));
  const radius = (z: number) => 0.86 - ((z - 9) / 39) * 0.34;
  const v = -0.15; // set back a little, to leave room for the sails
  for (const [z0, z1] of [[9, 22], [22, 35], [35, 48]] as const) {
    const g = s.part(z0);
    s.prism(g, 8, 0, v, radius(z0), z0, radius(z1), z1, PLASTER);
    // Windows on the side the sails don't cover.
    const face = radius((z0 + z1) / 2) * 0.93;
    if (z0 !== 22) s.patch(g, 0x5a4632, [[face, v + 0.12, z0 + 3], [face, v - 0.12, z0 + 3], [face - 0.03, v - 0.12, z0 + 9], [face - 0.03, v + 0.12, z0 + 9]]);
    if (z0 === 9) {
      const front = v + 0.83;
      s.patch(g, WOOD, [[-0.2, front + 0.06, 1], [0.2, front + 0.06, 1], [0.2, front - 0.06, 14], [0, front - 0.08, 17], [-0.2, front - 0.06, 14]]);
    }
  }
  const cap = s.part(48);
  s.prism(cap, 8, 0, v, 0.64, 48, 0.6, 51, shade(WOOD, 0.9));
  s.prism(cap, 8, 0, v, 0.62, 51, 0.36, 60, 0xa8503a);
  s.prism(cap, 8, 0, v, 0.36, 60, 0.02, 65, 0xa8503a);

  // The sails turn in the plane facing down-left, round a hub out in front.
  const hub = { u: 0, v: v + 0.85, z: 50 };
  const sails = s.part(50);
  const draw: Mover = (time) => {
    sails.clear();
    s.beam(sails, [0, v + 0.5, hub.z], [hub.u, hub.v, hub.z], 3);
    for (let i = 0; i < 4; i++) {
      const a = (time / 1000) * MILL_SPEED + (i * Math.PI) / 2 + 0.5;
      const at = (along: number, across: number) => s.at(
        hub.u + Math.cos(a) * along - Math.sin(a) * across, hub.v,
        hub.z + (Math.sin(a) * along + Math.cos(a) * across) * PIXELS_PER_TILE_UP,
      );
      const tip = at(1.5, 0), root = at(0, 0);
      const cloth = [at(0.32, 0.03), at(1.46, 0.03), at(1.46, 0.36), at(0.32, 0.3)];
      sails.fillStyle(0xfaf3e2, 0.95).fillPoints(cloth, true);
      sails.lineStyle(0.8, 0x9a7a52).strokePoints(cloth, true);
      for (const k of [0.6, 0.89, 1.18]) {
        const p = at(k, 0.03), q = at(k, 0.34);
        sails.lineBetween(p.x, p.y, q.x, q.y);
      }
      sails.lineStyle(2, 0x6b4a2a).lineBetween(root.x, root.y, tip.x, tip.y);
    }
    const p = s.at(hub.u, hub.v, hub.z);
    sails.fillStyle(0x4d3520).fillCircle(p.x, p.y, 2.8).fillStyle(GOLD).fillCircle(p.x - 0.4, p.y - 0.4, 1.4);
  };
  draw(0, 0);
  s.move(draw, sails);
  s.scaffolding(1.1, 52);
}

function drawLighthouse(s: Sketch, biome: Biome): void {
  const rock = shade(STONE[biome], 0.8);
  s.earth(shade(rock, 0.95), 1.35);
  const base = s.part();
  boulder(s, base, -0.75, -0.6, 0.5, 8, rock, 1);
  boulder(s, base, 0.75, -0.7, 0.45, 7, rock, 2);
  s.prism(base, 8, 0, 0, 1.05, 0, 0.9, 7, rock);
  const front = s.part();
  boulder(s, front, 1, 0.35, 0.36, 8, rock, 3);
  boulder(s, front, -0.95, 0.65, 0.34, 6, rock, 4);
  boulder(s, front, 0.65, 1, 0.26, 4, rock, 5);

  const radius = (z: number) => 0.66 - ((z - 7) / 45) * 0.24;
  for (let i = 0; i < 5; i++) {
    const z0 = 7 + i * 9, z1 = z0 + 9;
    const g = s.part(z0);
    s.prism(g, 16, 0, 0, radius(z0), z0, radius(z1), z1, i % 2 ? 0xd2453a : 0xfaf6ee);
    if (i === 0) s.patch(g, 0x6b4a2a, [[-0.15, 0.65, 7], [0.15, 0.65, 7], [0.15, 0.62, 14.5], [0, 0.61, 16.5], [-0.15, 0.62, 14.5]]);
    if (i === 2 || i === 4) s.patch(g, 0x3c4a5a, [[0.07, radius(z0), z0 + 2.5], [0.25, radius(z0) - 0.08, z0 + 2.5], [0.25, radius(z0) - 0.1, z0 + 7], [0.07, radius(z0) - 0.02, z0 + 7]]);
  }
  const top = s.part(52);
  s.prism(top, 16, 0, 0, 0.5, 51, 0.6, 54, 0x3a4250); // the gallery
  s.prism(top, 8, 0, 0, 0.34, 54, 0.34, 64, 0xffe49a); // lantern room
  const railing = (z: number) => s.circle(0, 0, 0.57, z);
  top.lineStyle(0.8, 0x2d333d).strokePoints(railing(58), true);
  for (const p of railing(54).filter((_, i) => i % 3 === 0)) top.lineBetween(p.x, p.y, p.x, p.y - 4);
  const roof = s.part(64);
  s.dome(roof, 0, 0, 0.45, 64, 9, 0xd2453a);
  s.beam(roof, [0, 0, 73], [0, 0, 77], 1, 0x3a4250);

  const lamp = s.at(0, 0, 59);
  const beam = s.light();
  s.move((time, night) => {
    beam.setVisible(night > 0.02);
    if (!beam.visible) return;
    beam.clear();
    const a = (time / 1000) * BEAM_SPEED;
    for (const turn of [0, Math.PI]) { // one each way, like a real lamp
      // Narrow beams inside wider ones: bright down the middle, soft at the edges.
      for (const spread of [0.05, 0.1, 0.15, 0.2]) {
        const p = s.at(Math.cos(a + turn - spread) * BEAM_TILES, Math.sin(a + turn - spread) * BEAM_TILES, 46);
        const q = s.at(Math.cos(a + turn + spread) * BEAM_TILES, Math.sin(a + turn + spread) * BEAM_TILES, 46);
        beam.fillGradientStyle(0xfff0b8, 0xfff0b8, 0xfff0b8, 0xfff0b8, 0.2 * night, 0, 0, 0);
        beam.fillTriangle(lamp.x, lamp.y, p.x, p.y, q.x, q.y);
      }
    }
  });
  s.glow(0, 0, 59, 0xfff0b8, 20, (_, night) => night);
  s.scaffolding(0.95, 62);
}

function drawPavilion(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  const domed = DOMED.includes(biome);
  s.paving(stone);
  const base = s.part();
  s.box(base, -0.4, 1, 0.4, 1.42, 0, 2.5, stone); // the step up, on the path's side
  if (domed) s.prism(base, 8, 0, 0, 1.28, 0, 1.28, 5, stone);
  else s.prism(base, 4, 0, 0, 1.18, 0, 1.18, 5, stone);

  const spots: [number, number][] = domed
    ? Array.from({ length: 8 }, (_, i) => [Math.cos(((i + 0.5) / 4) * Math.PI) * 1.05, Math.sin(((i + 0.5) / 4) * Math.PI) * 1.05])
    : [[-1, -1], [0, -1], [-1, 0], [1, -1], [-1, 1], [1, 0], [0, 1], [1, 1]];
  spots.sort((a, b) => a[0] + a[1] - b[0] - b[1]); // back to front
  const columns = [s.part(5), s.part(5)];
  spots.forEach(([u, v], i) => {
    const g = columns[i < 4 ? 0 : 1]!;
    if (domed) {
      s.prism(g, 12, u, v, 0.1, 5, 0.085, 23, PLASTER);
      s.prism(g, 4, u, v, 0.13, 22, 0.13, 24, PLASTER);
    } else {
      s.prism(g, 12, u * 0.95, v * 0.95, 0.075, 5, 0.075, 22, 0xc0392b);
    }
  });

  if (domed) {
    const ring = s.part(24);
    s.prism(ring, 8, 0, 0, 1.22, 24, 1.26, 28, PLASTER);
    const roof = s.part(28);
    s.prism(roof, 16, 0, 0, 1.02, 28, 1.02, 30, GOLD);
    s.dome(roof, 0, 0, 1, 30, 17, 0x3f9c96);
    s.prism(roof, 12, 0, 0, 0.06, 46, 0.01, 53, GOLD);
  } else {
    const tiles = biome === 'boreal' ? 0x4a6a86 : biome === 'tropics' ? 0x2f8f7f : 0x3f7d6e;
    pagodaRoof(s, s.part(22), 1.5, 0.62, 22, 31, tiles);
    const upper = s.part(31);
    s.prism(upper, 4, 0, 0, 0.5, 30, 0.5, 35, 0xc0392b);
    pagodaRoof(s, upper, 0.88, 0.02, 35, 47, tiles);
    s.prism(upper, 12, 0, 0, 0.05, 46, 0.05, 49, GOLD);
    const p = s.at(0, 0, 50);
    upper.fillStyle(GOLD).fillCircle(p.x, p.y, 2);
  }
  s.glow(0.5, 0.5, 10, LAMP, 30, (_, night) => night * 0.8); // lanterns, under the roof
}

// A square roof, steeper towards the top, whose eaves turn up at the corners.
function pagodaRoof(s: Sketch, g: Graphics, r0: number, r1: number, z0: number, z1: number, color: number): void {
  const waist = r1 + (r0 - r1) * 0.45, zw = z0 + (z1 - z0) * 0.35;
  s.prism(g, 4, 0, 0, r0, z0, r0, z0 + 1.5, GOLD);
  s.prism(g, 4, 0, 0, r0, z0 + 1.5, waist, zw + 1.5, color);
  s.prism(g, 4, 0, 0, waist, zw + 1.5, r1, z1, shade(color, 0.96));
  for (const [u, v] of [[-1, 1], [1, -1], [1, 1]] as const) {
    s.beam(g, [u * waist, v * waist, zw + 1.5], [u * r0, v * r0, z0 + 1.5], 1.4, shade(color, 1.2));
    s.beam(g, [u * r0, v * r0, z0 + 1.5], [u * (r0 + 0.1), v * (r0 + 0.1), z0 + 6], 1.4, GOLD);
  }
}

function drawWatchtower(s: Sketch, biome: Biome): void {
  s.earth();
  const foot = 0.95, head = 0.62, floorZ = 30;
  const leg = (u: number, v: number, z: number): [number, number, number] => {
    const r = foot + (head - foot) * (z / floorZ);
    return [u * r, v * r, z];
  };
  const back = s.part();
  for (const [u, v] of [[-1, -1], [-1, 1], [1, -1]] as const) s.prism(back, 4, u * foot, v * foot, 0.14, 0, 0.14, 2, STONE[biome]);
  for (const [a, b] of [[[-1, -1], [-1, 1]], [[-1, -1], [1, -1]]] as const) {
    s.beam(back, leg(a[0], a[1], 4), leg(b[0], b[1], 26), 1.2, shade(WOOD, 0.8));
  }
  s.beam(back, leg(-1, -1, 0), leg(-1, -1, floorZ), 2.6, shade(WOOD, 0.85));
  const front = s.part();
  for (const [a, b] of [[[-1, 1], [1, 1]], [[1, 1], [1, -1]]] as const) {
    s.beam(front, leg(a[0], a[1], 4), leg(b[0], b[1], 26), 1.4);
    s.beam(front, leg(a[0], a[1], 26), leg(b[0], b[1], 4), 1.4);
    s.beam(front, leg(a[0], a[1], 15), leg(b[0], b[1], 15), 1.4, WOOD_LIGHT);
  }
  s.prism(front, 4, foot, foot, 0.14, 0, 0.14, 2, STONE[biome]);
  for (const [u, v] of [[-1, 1], [1, -1], [1, 1]] as const) s.beam(front, leg(u, v, 1), leg(u, v, floorZ), 2.8);

  const deck = s.part(floorZ);
  s.prism(deck, 4, 0, 0, 0.84, floorZ, 0.84, floorZ + 2.5, WOOD_LIGHT);
  const r = 0.76, z = floorZ + 2.5;
  s.beam(deck, [-r, -r, z], [-r, -r, z + 16], 2);
  s.beam(deck, [-r, -r, z + 6], [r, -r, z + 6], 1.2, WOOD_LIGHT);
  s.beam(deck, [-r, -r, z + 6], [-r, r, z + 6], 1.2, WOOD_LIGHT);
  for (const side of [0, 1]) { // a plank wall, waist high, on the two sides we see
    const on = (k: number, up: number): [number, number, number] => (side ? [r, k * r, z + up] : [k * r, r, z + up]);
    s.patch(deck, shade(WOOD_LIGHT, side ? 0.75 : 0.95), [on(-1, 0), on(1, 0), on(1, 7), on(-1, 7)]);
    for (const k of [-0.5, 0, 0.5]) {
      const p = s.at(...on(k, 0)), q = s.at(...on(k, 7));
      deck.lineStyle(0.8, shade(WOOD, 0.75)).lineBetween(p.x, p.y, q.x, q.y);
    }
  }
  for (const [u, v] of [[-1, 1], [1, -1], [1, 1]] as const) s.beam(deck, [u * r, v * r, z], [u * r, v * r, z + 16], 2);
  // A ladder up the front.
  for (const u of [-0.16, 0.16]) s.beam(deck, [u, 1.25, 0], [u, 0.86, z], 1, WOOD_LIGHT);
  for (let k = 0.08; k < 1; k += 0.11) s.beam(deck, [-0.16, 1.25 - 0.39 * k, z * k], [0.16, 1.25 - 0.39 * k, z * k], 0.8, WOOD_LIGHT);

  const roof = s.part(z + 16);
  s.prism(roof, 4, 0, 0, 0.98, z + 15, 0.02, z + 28, 0x9c4f2e);
  s.beam(roof, [0, 0, z + 27], [0, 0, z + 41], 1, 0x4d3520);

  const flag = s.part(z + 40);
  const draw: Mover = (time) => {
    const wave = (k: number) => Math.sin(time / 260 - k * 4) * 1.6 * k;
    const top: P2[] = [], bottom: P2[] = [];
    for (let k = 0; k <= 1.001; k += 0.25) {
      top.push(s.at(0, 0, z + 41).add({ x: k * 13, y: wave(k) }));
      bottom.unshift(s.at(0, 0, z + 34).add({ x: k * 13, y: wave(k) }));
    }
    flag.clear().fillStyle(0xe0533d).fillPoints([...top, ...bottom], true);
    flag.lineStyle(0.8, 0x8e2f22).strokePoints([...top, ...bottom], true);
  };
  draw(0, 0);
  s.move(draw, flag);
  s.glow(0, 0, z + 9, LAMP, 18, (_, night) => night);
  s.scaffolding(1.15, 46);
}

function drawMine(s: Sketch, biome: Biome): void {
  const rock = shade(STONE[biome], 0.72);
  s.earth(0x9c8258);
  const back = s.part();
  boulder(s, back, -0.55, -0.75, 0.75, 25, rock, 1);
  boulder(s, back, 0.6, -0.8, 0.7, 20, shade(rock, 0.95), 2);
  const mound = s.part();
  boulder(s, mound, 0.05, -0.35, 1, 33, rock, 3);
  boulder(s, mound, -1, -0.05, 0.44, 15, shade(rock, 1.06), 4);
  boulder(s, mound, 0.98, -0.05, 0.46, 13, rock, 5);

  // The way in: a dark hole in a timber frame, standing out from the rock.
  const gate = s.part();
  const v = 0.62, half = 0.46, high = 19;
  s.box(gate, -half - 0.1, -0.1, half + 0.1, v - 0.02, 0, high + 1, shade(rock, 0.9));
  s.patch(gate, 0x1d1712, [[-half, v, 0], [half, v, 0], [half, v, high], [-half, v, high]]);
  s.box(gate, -half - 0.08, v - 0.06, -half + 0.08, v + 0.08, 0, high, WOOD_LIGHT);
  s.box(gate, half - 0.08, v - 0.06, half + 0.08, v + 0.08, 0, high, WOOD_LIGHT);
  s.box(gate, -half - 0.22, v - 0.08, half + 0.22, v + 0.12, high, high + 4, WOOD_LIGHT);
  const lantern = s.at(half + 0.02, v + 0.16, 13);
  gate.fillStyle(0x3a2a1a).fillRect(lantern.x - 2, lantern.y - 3, 4, 6).fillStyle(LAMP).fillRect(lantern.x - 1.2, lantern.y - 2, 2.4, 4);
  // Crossed picks over the door.
  const sign = s.at(0, v + 0.12, high + 5);
  gate.lineStyle(1.3, 0x5a3d22).lineBetween(sign.x - 5, sign.y + 1, sign.x + 4, sign.y - 8).lineBetween(sign.x + 5, sign.y + 3, sign.x - 4, sign.y - 10);
  gate.lineStyle(2, 0xd4dbe2).lineBetween(sign.x + 1.5, sign.y - 9.5, sign.x + 6.5, sign.y - 5).lineBetween(sign.x - 6.5, sign.y - 8, sign.x - 1.5, sign.y - 11);

  const rails = s.floor();
  for (let k = v; k < 1.5; k += 0.17) {
    const a = s.at(-0.3, k), b = s.at(0.3, k);
    rails.lineStyle(2, 0x6b4a2a).lineBetween(a.x, a.y, b.x, b.y);
  }
  for (const u of [-0.19, 0.19]) {
    const a = s.at(u, v), b = s.at(u, 1.5);
    rails.lineStyle(1.2, 0x59616b).lineBetween(a.x, a.y, b.x, b.y);
  }

  const cart = s.part();
  const here = 1.12; // drawn here, then moved along the rails
  for (const c of [here - 0.17, here + 0.17]) {
    const p = s.at(0.2, c, 1.5);
    cart.fillStyle(0x2b2f36).fillCircle(p.x, p.y, 2);
  }
  s.box(cart, -0.24, here - 0.28, 0.24, here + 0.28, 2, 9, 0x6d7683);
  const ore = [GOLD, 0x6fd0e0, GOLD, 0xd9dde2, GOLD];
  ore.forEach((color, i) => {
    const p = s.at(-0.13 + 0.13 * (i % 3), here - 0.15 + 0.11 * i * 0.7, 9.5 + (i % 2));
    cart.fillStyle(shade(color, 0.7)).fillCircle(p.x, p.y, 2.4).fillStyle(color).fillCircle(p.x - 0.4, p.y - 0.5, 1.7);
  });
  const step = iso(0, 1);
  s.move((time) => {
    // Waits outside, rolls up to the door, waits, rolls out again.
    const k = Math.min(1, Math.max(0, 0.5 + Math.sin(time / 2600) * 1.4));
    const along = 0.08 - 0.3 * (k * k * (3 - 2 * k));
    cart.setPosition(step.x * along, step.y * along);
  }, cart);

  const spoil = s.part(); // a heap of dug-out rock with some gold in it
  boulder(s, spoil, 0.95, 0.95, 0.3, 7, shade(rock, 1.1), 6);
  boulder(s, spoil, -0.95, 0.95, 0.24, 5, shade(rock, 1.1), 7);
  for (const [u, w, z] of [[0.95, 1.05, 6], [1.1, 0.95, 5], [-0.92, 1.05, 4]] as const) {
    const p = s.at(u, w, z);
    spoil.fillStyle(GOLD).fillCircle(p.x, p.y, 1.3);
  }
  s.glow(half + 0.02, v + 0.16, 13, LAMP, 20, (time, night) => night * (0.9 + 0.1 * Math.sin(time / 170)));
}

function drawStoneCircle(s: Sketch, biome: Biome): void {
  const stone = shade(STONE[biome], 0.88);
  s.earth();
  const altar = () => {
    const g = s.part();
    s.prism(g, 8, 0, 0, 0.4, 0, 0.36, 5, shade(stone, 1.05));
    s.disc(g, 0, 0, 0.2, 5, shade(stone, 0.75));
  };
  // Eight stones in a ring, back to front; pairs at the back carry lintels.
  const COUNT = 8, RING = 1.14;
  const stones = Array.from({ length: COUNT }, (_, i) => {
    const a = ((i + 0.5) / COUNT) * Math.PI * 2;
    return { u: Math.cos(a) * RING, v: Math.sin(a) * RING, i };
  }).sort((a, b) => a.u + a.v - b.u - b.v);
  const runes = s.light();
  stones.forEach(({ u, v, i }, n) => {
    if (n === 4) altar();
    const pair = n < 4; // those at the back are tall and level
    const high = pair ? 25 : 11 + Math.floor(noise(i, s.seed, 5) * 7);
    const g = s.part();
    const thick = 0.17 + 0.04 * noise(i, s.seed, 6);
    s.prism(g, 4, u, v, thick + 0.03, 0, thick - 0.02, high, shade(stone, 0.94 + 0.12 * noise(i, s.seed, 7)));
    const moss = s.at(u + 0.05, v + thick, 2);
    g.fillStyle(0x6f8a45, 0.8).fillEllipse(moss.x, moss.y, 5, 3);
    const p = s.at(u, v + thick, high * 0.6);
    runes.lineStyle(1.4, 0x7fe9ff, 1).lineBetween(p.x, p.y - 3, p.x, p.y + 3).lineBetween(p.x, p.y - 2, p.x + 2.5, p.y - 0.5 + (i % 3));
    runes.fillStyle(0x4fc8ff, 0.15).fillCircle(p.x, p.y, 5).fillCircle(p.x, p.y, 8);
  });
  const lintels = s.part(25);
  const tops = stones.slice(0, 4).sort((a, b) => a.u - a.v - b.u + b.v); // left to right
  for (const [a, b] of [[tops[0]!, tops[1]!], [tops[2]!, tops[3]!]] as const) slab(s, lintels, a, b, 25, 30, shade(stone, 1.04));
  s.move((time, night) => runes.setVisible(night > 0.02).setAlpha(night * (0.65 + 0.35 * Math.sin(time / 900))));
}

// A flat stone lying across from a to b.
function slab(s: Sketch, g: Graphics, a: { u: number; v: number }, b: { u: number; v: number }, z0: number, z1: number, color: number): void {
  const length = Math.hypot(b.u - a.u, b.v - a.v);
  const du = (b.u - a.u) / length, dv = (b.v - a.v) / length;
  const over = 0.2, half = 0.19;
  const ring = (z: number) => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([end, side]) => {
    const from = end < 0 ? a : b;
    return { x: from.u + du * over * end - dv * half * side, y: from.v + dv * over * end + du * half * side, z };
  });
  s.solid(g, between(ring(z0), ring(z1), color));
}

function drawCamp(s: Sketch): void {
  s.earth();
  tent(s, s.part(), -0.8, -0.6, 0xe07a3f);
  tent(s, s.part(), 0.66, -0.85, 0x3d8f9c);
  // A log to sit on, each side of the fire.
  const seats = s.part();
  const fire = { u: 0.1, v: 0.72 };
  for (const [a, b] of [[[-0.85, 0.5], [-0.65, 1.15]], [[0.75, 0.2], [1.1, 0.8]]] as const) {
    s.beam(seats, [a[0], a[1], 2.5], [b[0], b[1], 2.5], 4.5, WOOD);
    const end = s.at(b[0], b[1], 2.5);
    seats.fillStyle(0xd9b27c).fillCircle(end.x, end.y, 2.3).lineStyle(0.7, 0x8f6238).strokeCircle(end.x, end.y, 1.1);
  }
  const hearth = s.part();
  s.disc(hearth, fire.u, fire.v, 0.3, 0, 0x3b332c);
  for (let i = 0; i < 9; i++) { // a ring of stones
    const a = (i / 9) * Math.PI * 2;
    const p = s.at(fire.u + Math.cos(a) * 0.32, fire.v + Math.sin(a) * 0.32, 1);
    hearth.fillStyle(0x77726a).fillCircle(p.x, p.y, 2).fillStyle(0xa39d92).fillCircle(p.x - 0.4, p.y - 0.6, 1.3);
  }
  s.beam(hearth, [fire.u - 0.2, fire.v, 1], [fire.u + 0.15, fire.v, 5], 1.8, 0x6b4a2a);
  s.beam(hearth, [fire.u, fire.v - 0.2, 1], [fire.u, fire.v + 0.15, 5], 1.8, 0x6b4a2a);

  const flame = s.part();
  const p = s.at(fire.u, fire.v, 2);
  const draw: Mover = (time) => {
    flame.clear();
    for (const [color, size, speed] of [[0xe8542a, 1, 130], [0xff9a2e, 0.72, 100], [0xffe27a, 0.42, 80]] as const) {
      const lean = Math.sin(time / speed) * 1.6 * size;
      const high = (13 + Math.sin(time / (speed * 0.7) + size * 5) * 2) * size;
      const w = 4.6 * size;
      const shape = [[-w, -2 * size], [-w * 0.75, -high * 0.45], [lean, -high], [w * 0.75, -high * 0.4], [w, -2 * size], [0, 1]] as const;
      flame.fillStyle(color).fillPoints(shape.map(([x, y]) => new Phaser.Math.Vector2(p.x + x, p.y + y)), true);
    }
  };
  draw(0, 0);
  s.move(draw, flame);
  let nextSmoke = 0;
  s.move((time) => {
    if (time < nextSmoke) return;
    nextSmoke = time + SMOKE_EVERY_MS;
    puff(s.scene, p.x, p.y - 14, s.depth + 0.9, 0xd8d8d8, 22, 2200, 0.5);
  });
  s.glow(fire.u, fire.v, 4, 0xff9a3c, 44, (time, night) => night * (0.85 + 0.1 * Math.sin(time / 110) + 0.05 * Math.sin(time / 47)));
}

// A ridge tent, open at the front (down-left), striped.
function tent(s: Sketch, g: Graphics, u: number, v: number, color: number): void {
  const half = 0.56, deep = 0.62, high = 22;
  const A = { x: u - half, y: v - deep, z: 0 }, B = { x: u + half, y: v - deep, z: 0 };
  const C = { x: u + half, y: v + deep, z: 0 }, D = { x: u - half, y: v + deep, z: 0 };
  const back = { x: u, y: v - deep, z: high }, front = { x: u, y: v + deep, z: high };
  s.solid(g, [
    { points: [A, B, back], color }, { points: [D, C, front], color: shade(color, 1.1) },
    { points: [B, C, front, back], color }, { points: [A, D, front, back], color }, { points: [A, B, C, D], color },
  ]);
  for (const k of [-0.55, 0.1]) { // pale stripes down the side
    s.patch(g, shade(0xf6ead0, 0.82), [[u + half, v + k * deep, 0], [u + half, v + (k + 0.32) * deep, 0], [u, v + (k + 0.32) * deep, high], [u, v + k * deep, high]]);
  }
  const w = v + deep;
  s.patch(g, 0x3a2a20, [[u - 0.26, w, 0], [u + 0.26, w, 0], [u, w, high * 0.82]]);
  s.patch(g, 0xf6ead0, [[u - 0.26, w, 0], [u - 0.36, w + 0.12, 0], [u, w, high * 0.82]]); // flaps tied back
  s.patch(g, 0xf6ead0, [[u + 0.26, w, 0], [u + 0.36, w + 0.12, 0], [u, w, high * 0.82]]);
  s.beam(g, [u, v + deep, high], [u, v + deep + 0.02, high + 3], 1);
}


// ---------- small ones ----------

function drawWell(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  s.paving(stone);
  const ring = s.part();
  s.prism(ring, 12, 0, 0, 0.5, 0, 0.5, 8, shade(stone, 0.92));
  s.disc(ring, 0, 0, 0.38, 8, 0x2f4a5a);
  s.disc(ring, 0, 0, 0.3, 6, shade(WATER, 0.6));
  const frame = s.part(8);
  s.beam(frame, [-0.45, 0, 8], [-0.45, 0, 24], 2);
  s.beam(frame, [0.45, 0, 8], [0.45, 0, 24], 2);
  s.beam(frame, [-0.45, 0, 20], [0.45, 0, 20], 1.6, 0x6b4a2a);
  s.box(frame, -0.08, -0.08, 0.08, 0.08, 11, 15, 0x7a5a3a); // the bucket
  s.prism(s.part(24), 4, 0, 0, 0.62, 24, 0.01, 33, 0x9c4f2e);
}

function drawShrine(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  s.earth();
  const base = s.part();
  s.box(base, -0.45, -0.4, 0.45, 0.4, 0, 4, shade(stone, 0.9));
  s.box(base, -0.32, -0.28, 0.32, 0.22, 4, 20, stone);
  s.patch(base, 0x3a3430, [[-0.16, 0.22, 7], [0.16, 0.22, 7], [0.16, 0.22, 16], [-0.16, 0.22, 16]]); // the niche
  s.prism(s.part(20), 4, 0, -0.03, 0.42, 20, 0.01, 30, shade(stone, 0.7));
  const candle = s.part(7);
  const p = s.at(0, 0.24, 8);
  candle.fillStyle(0xfff4d6).fillRect(p.x - 0.8, p.y - 3, 1.6, 3);
  candle.fillStyle(0xffc44d).fillCircle(p.x, p.y - 4.2, 1.1);
  s.glow(0, 0.3, 10, LAMP, 14, (time, night) => night * (0.8 + 0.2 * Math.sin(time / 150)));
}

function drawBeehives(s: Sketch): void {
  s.earth(0x9aa860);
  const hives = [[-0.45, -0.35], [0.42, -0.4], [0, 0.4]] as const;
  for (const [u, v] of hives) {
    const g = s.part();
    for (const [du, dv] of [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]] as const) s.beam(g, [u + du, v + dv, 0], [u + du, v + dv, 5], 1.2);
    s.box(g, u - 0.24, v - 0.24, u + 0.24, v + 0.24, 5, 10, 0xe8c46a);
    s.box(g, u - 0.24, v - 0.24, u + 0.24, v + 0.24, 10, 15, 0xdcb257);
    s.box(g, u - 0.3, v - 0.3, u + 0.3, v + 0.3, 15, 17, 0x8a6a48);
  }
  const bees = s.part(10);
  s.move((time) => {
    bees.clear().fillStyle(0x2a2210);
    for (let i = 0; i < 6; i++) {
      const [u, v] = hives[i % 3]!;
      const a = time / 400 + i * 2.1;
      const p = s.at(u + Math.cos(a) * 0.45, v + Math.sin(a * 1.3) * 0.45, 14 + 4 * Math.sin(a * 2));
      bees.fillCircle(p.x, p.y, 0.9);
    }
  }, bees);
}

// ---------- more middling ones ----------

function drawGreenhouse(s: Sketch, biome: Biome): void {
  s.paving(STONE[biome]);
  const glass = 0xbfe3e8, frame = 0xf4f1ea;
  const g = s.part();
  s.box(g, -1.2, -0.8, 1.2, 0.8, 0, 3, shade(STONE[biome], 0.85)); // a low wall
  s.box(g, -1.2, -0.8, 1.2, 0.8, 3, 16, glass);
  const ridge = 26;
  const A = { x: -1.2, y: -0.8, z: 16 }, B = { x: 1.2, y: -0.8, z: 16 }, C = { x: 1.2, y: 0.8, z: 16 }, D = { x: -1.2, y: 0.8, z: 16 };
  const r1 = { x: -1.2, y: 0, z: ridge }, r2 = { x: 1.2, y: 0, z: ridge };
  s.solid(g, [
    { points: [A, B, r2, r1], color: glass }, { points: [D, C, r2, r1], color: shade(glass, 1.05) },
    { points: [A, D, r1], color: glass }, { points: [B, C, r2], color: glass }, { points: [A, B, C, D], color: glass },
  ], 0.85);
  // Plants pressed against the glass, and the white frame.
  for (const [u, z, r] of [[-0.8, 7, 3.5], [-0.2, 9, 4.5], [0.5, 6, 3], [0.95, 8, 3.5]] as const) {
    const p = s.at(u, 0.8, z);
    g.fillStyle(0x5f9a48, 0.85).fillCircle(p.x, p.y, r);
  }
  for (let u = -1.2; u <= 1.21; u += 0.6) {
    s.beam(g, [u, 0.8, 3], [u, 0.8, 16], 0.8, frame);
    s.beam(g, [u, 0.8, 16], [u, 0, ridge], 0.8, frame);
  }
  for (let v = -0.8; v <= 0.81; v += 0.8) s.beam(g, [1.2, v, 3], [1.2, v, 16], 0.8, frame);
  s.beam(g, [-1.2, 0.8, 16], [1.2, 0.8, 16], 0.8, frame);
  s.beam(g, [-1.2, 0, ridge], [1.2, 0, ridge], 0.8, frame);
}

function drawSmithy(s: Sketch, biome: Biome): void {
  const stone = shade(STONE[biome], 0.82);
  s.earth(0x8a7a62);
  const back = s.part();
  s.box(back, -1.1, -1.0, -0.1, -0.3, 0, 12, stone); // the forge
  s.box(back, -0.8, -0.95, -0.4, -0.6, 12, 40, shade(stone, 0.9)); // its chimney
  s.patch(back, 0x2a1e18, [[-0.85, -0.3, 2], [-0.35, -0.3, 2], [-0.35, -0.3, 8], [-0.85, -0.3, 8]]);
  const coals = s.part(2);
  s.patch(coals, 0xff7a2a, [[-0.8, -0.3, 2.5], [-0.4, -0.3, 2.5], [-0.42, -0.3, 5], [-0.78, -0.3, 5]]);
  const shed = s.part();
  for (const [u, v] of [[0.2, -1.0], [1.15, -1.0], [0.2, 0.9], [1.15, 0.9]] as const) s.beam(shed, [u, v, 0], [u, v, 24], 2.2);
  const A = { x: 0.05, y: -1.15, z: 26 }, B = { x: 1.3, y: -1.15, z: 26 }, C = { x: 1.3, y: 1.05, z: 18 }, D = { x: 0.05, y: 1.05, z: 18 };
  s.solid(shed, [{ points: [A, B, C, D], color: 0x6f5a48 }, { points: [A, B, C, D].map((p) => ({ ...p, z: p.z - 1.5 })), color: 0x5a4a3a }]);
  const anvil = s.part();
  s.box(anvil, 0.5, -0.1, 0.75, 0.15, 0, 5, 0x6b4a2a);
  s.box(anvil, 0.4, -0.14, 0.9, 0.2, 5, 8, 0x4a4e55);
  s.glow(-0.6, -0.2, 6, 0xff8a3c, 26, (time, night) => 0.25 + night * 0.7 + 0.08 * Math.sin(time / 90));
  const top = s.at(-0.6, -0.78, 42);
  let nextSmoke = 0;
  s.move((time) => {
    if (time < nextSmoke) return;
    nextSmoke = time + SMOKE_EVERY_MS * 1.4;
    puff(s.scene, top.x, top.y, s.depth + 0.9, 0x9a9a9a, 20, 2400, 0.55);
  });
  s.scaffolding(1.2, 40);
}

// ---------- the docks ----------

const CONTAINER_COLORS = [0xb5452f, 0x2f5d8a, 0x4f7f3a, 0xd09a2e, 0x7a7f86, 0x8a3b5c];
const IRON = 0x3d4148;
const CRANE_REACH = 2.1; // tiles, from the crane's middle to the tip of its jib

// The harbour's frontage blocks (client/harbour.ts) are docks too: three kinds,
// by where they stand.
function drawDocks(s: Sketch, biome: Biome): void {
  DRAW_DOCK[s.structure.dock ?? 'warehouse'](s, biome);
}

const DRAW_DOCK: Record<DockKind, (s: Sketch, biome: Biome) => void> = {
  warehouse: drawWarehouseYard, containers: drawContainerYard, shed: drawTransitShed, timber: drawTimberYard, tanks: drawTankYard,
};

// A timber yard: sawn planks stacked on sleepers, piles of logs, a saw shed, and a
// wooden derrick that swings.
function drawTimberYard(s: Sketch, biome: Biome): void {
  s.paving(shade(STONE[biome], 0.84));
  const shed = s.part();
  for (const [u, v] of [[-1.85, -1.85], [-0.35, -1.85], [-1.85, -0.9], [-0.35, -0.9]] as const) s.beam(shed, [u, v, 0], [u, v, 12], 2, WOOD);
  const eave = (u: number, v: number) => ({ x: u, y: v, z: 12 }), ridge = (u: number) => ({ x: u, y: -1.37, z: 19 });
  s.solid(shed, [
    { points: [eave(-1.95, -1.95), eave(-0.25, -1.95), ridge(-0.25), ridge(-1.95)], color: 0x6f7d6a },
    { points: [eave(-1.95, -0.8), eave(-0.25, -0.8), ridge(-0.25), ridge(-1.95)], color: 0x6f7d6a },
    { points: [eave(-0.25, -1.95), eave(-0.25, -0.8), ridge(-0.25)], color: WOOD_LIGHT },
    { points: [eave(-1.95, -1.95), eave(-1.95, -0.8), ridge(-1.95)], color: WOOD_LIGHT },
  ]);
  // Planks, in stacks of their own colour and height.
  const planks = s.part();
  for (const [u, v] of [[0.1, -1.8], [1.05, -1.8], [0.1, -0.95], [1.05, -0.95]] as const) {
    const layers = 2 + Math.floor(noise(u * 10, v * 10, s.seed) * 4), color = [0xd9ad6c, 0xc99355, 0xe0bd85][Math.floor(noise(u * 10, v * 10, s.seed + 1) * 3)]!;
    for (let k = 0; k < layers; k++) s.box(planks, u, v, u + 0.8, v + 0.62, k * 3.6, k * 3.6 + 3, shade(color, 0.94 + (k % 2) * 0.1));
  }
  // Logs, in a pyramid, their sawn ends towards you.
  const logs = s.part();
  for (const at of [-1.7, 0.35]) {
    for (let row = 0; row < 3; row++) for (let n = 0; n < 4 - row; n++) {
      const v = 0.15 + n * 0.3 + row * 0.15, z = row * 4.6;
      s.box(logs, at, v, at + 1.4, v + 0.27, z, z + 4.6, 0x7a5232);
      const end = s.at(at + 1.4, v + 0.135, z + 2.4);
      logs.fillStyle(0xe0bd85).fillEllipse(end.x, end.y, 4, 4.4).lineStyle(0.6, 0xa9793f).strokeEllipse(end.x, end.y, 2, 2.2);
    }
  }
  const derrick = s.part();
  const swing = (a: number) => {
    derrick.clear();
    s.beam(derrick, [-0.1, 1.6, 0], [-0.1, 1.6, 32], 2.2, WOOD);
    const tip: [number, number, number] = [-0.1 + Math.cos(a) * 1.4, 1.6 + Math.sin(a) * 1.4, 25];
    s.beam(derrick, [-0.1, 1.6, 6], tip, 1.5, WOOD);
    s.beam(derrick, [-0.1, 1.6, 32], tip, 0.6, 0x222222);
    const drop = s.busy ? 15 : 7;
    s.beam(derrick, tip, [tip[0], tip[1], tip[2] - drop], 0.6, 0x222222);
    if (s.busy) s.box(derrick, tip[0] - 0.35, tip[1] - 0.12, tip[0] + 0.35, tip[1] + 0.12, tip[2] - drop - 4, tip[2] - drop, 0xd9ad6c);
  };
  turnLazily(s, derrick, swing, -0.6);
  s.scaffolding(1.95, 24);
}

// A tank yard: round iron tanks with ladders and pipes down to the quay, and a pump house.
function drawTankYard(s: Sketch, biome: Biome): void {
  s.paving(shade(STONE[biome], 0.8));
  const paint = [0xd8d4c8, 0xb5452f, 0x5f7f8f, 0x8a9a6a][Math.floor(noise(1, 2, s.seed) * 4)]!;
  for (const [u, v, r, high] of [[-0.95, -0.95, 0.88, 24], [0.98, -1.05, 0.78, 18], [-1.1, 0.95, 0.66, 14]] as const) {
    const tank = s.part();
    s.prism(tank, 20, u, v, r, 0, r, high, paint);
    for (const z of [high * 0.33, high * 0.66]) tank.lineStyle(0.8, shade(paint, 0.7), 0.8).strokePoints(s.circle(u, v, r, z).filter((_, i) => i < 7 || i > 21), false);
    s.prism(tank, 20, u, v, r, high, 0.1, high + 4, shade(paint, 0.92));
    const a = Math.PI * 0.2, x = u + Math.cos(a) * r, y = v + Math.sin(a) * r; // a ladder up the side you see
    for (const d of [-0.07, 0.07]) s.beam(tank, [x - d, y + d, 0], [x - d, y + d, high], 0.5, IRON);
    for (let z = 3; z < high; z += 3) s.beam(tank, [x - 0.07, y + 0.07, z], [x + 0.07, y - 0.07, z], 0.4, IRON);
  }
  const pumps = s.part();
  s.box(pumps, 0.5, 0.3, 1.4, 1.0, 0, 10, 0xa4553a);
  s.box(pumps, 0.42, 0.22, 1.48, 1.08, 10, 12, 0x4f5a66);
  s.patch(pumps, 0x5a3a22, [[0.8, 1.0, 0], [1.1, 1.0, 0], [1.1, 1.0, 7], [0.8, 1.0, 7]]);
  for (const v of [1.35, 1.6]) s.beam(pumps, [-1.8, v, 2.5], [1.85, v, 2.5], 1.6, 0x8a8f94);
  for (const u of [-0.2, 1.0]) s.beam(pumps, [u, 1.35, 2.5], [u, 1.85, 2.5], 1.6, 0x8a8f94);
  s.move((time) => {
    if (!s.busy || Math.floor(time / SMOKE_EVERY_MS) === Math.floor((time - 17) / SMOKE_EVERY_MS)) return; // the pumps run while a ship is in
    const top = s.at(1.2, 0.5, 14);
    puff(s.scene, top.x, top.y, s.depth + 0.9, 0xd8d8d8, 12, 1500, 0.5);
  });
  s.scaffolding(1.95, 26);
}

// A crane that sweeps slowly while it waits, and swings while a ship unloads.
function turnLazily(s: Sketch, crane: Graphics, draw: (angle: number) => void, start: number): void {
  let angle = start, last = 0;
  draw(angle);
  s.move((time) => {
    const dt = Math.min(0.1, (time - last) / 1000);
    last = time;
    angle += dt * (s.busy ? 0.8 : 0.1) * Math.cos(time / (s.busy ? 1000 : 4500));
    draw(angle);
  }, crane);
}

// A brick warehouse, cargo stacked beside it, and a steam crane at the front.
function drawWarehouseYard(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  s.paving(shade(stone, 0.9));

  // A brick warehouse at the back, with a slate roof.
  const shed = s.part();
  const brick = 0xa4553a, slate = 0x4f5a66;
  s.box(shed, -1.9, -1.9, 0.1, -0.55, 0, 16, brick);
  const eave = (u: number, v: number) => ({ x: u, y: v, z: 16 });
  const ridge = (u: number) => ({ x: u, y: -1.22, z: 24 });
  s.solid(shed, [
    { points: [eave(-1.98, -1.98), eave(0.18, -1.98), ridge(0.18), ridge(-1.98)], color: slate },
    { points: [eave(-1.98, -0.47), eave(0.18, -0.47), ridge(0.18), ridge(-1.98)], color: slate },
    { points: [eave(0.18, -1.98), eave(0.18, -0.47), ridge(0.18)], color: brick },
    { points: [eave(-1.98, -1.98), eave(-1.98, -0.47), ridge(-1.98)], color: brick },
    { points: [eave(-1.98, -1.98), eave(0.18, -1.98), eave(0.18, -0.47), eave(-1.98, -0.47)], color: slate },
  ]);
  s.patch(shed, 0x5a3a22, [[-1.35, -0.55, 0], [-0.65, -0.55, 0], [-0.65, -0.55, 11], [-1.35, -0.55, 11]]); // the big door
  s.patch(shed, 0x2f3a46, [[0.1, -1.45, 7], [0.1, -0.95, 7], [0.1, -0.95, 12], [0.1, -1.45, 12]]); // a window at the end

  // Stacks of painted cargo containers, back to front, bottom to top.
  const stacks = s.part();
  for (const v of [-1.85, -1.35, -0.85]) {
    for (const [u0, u1] of [[0.35, 1.05], [1.15, 1.85]] as const) {
      const high = 1 + Math.floor(noise(u0 * 10, v * 10, s.seed) * 3);
      for (let k = 0; k < high; k++) {
        const color = CONTAINER_COLORS[Math.floor(noise(u0 * 10 + k, v * 10, s.seed + 1) * CONTAINER_COLORS.length)]!;
        s.box(stacks, u0, v, u1, v + 0.42, k * 7, k * 7 + 6.6, color);
        s.patch(stacks, shade(color, 0.7), [[u1, v + 0.05, k * 7 + 1], [u1, v + 0.37, k * 7 + 1], [u1, v + 0.37, k * 7 + 5.6], [u1, v + 0.05, k * 7 + 5.6]]);
      }
    }
  }

  // Barrels and crates on the quay, and bollards along its edge.
  const quay = s.part();
  for (const [u, v] of [[0.55, 0.3], [0.85, 0.45], [0.7, 0.75]] as const) s.prism(quay, 12, u, v, 0.14, 0, 0.14, 6, 0x7a5232);
  s.box(quay, 1.25, 0.2, 1.75, 0.65, 0, 5, WOOD_LIGHT);
  s.box(quay, 1.35, 0.3, 1.65, 0.55, 5, 9, WOOD);
  for (const u of [-1.6, -0.2, 1.2]) s.prism(quay, 12, u, 1.82, 0.08, 0, 0.06, 4, IRON);

  // The steam crane: an iron base, and a cab with its boiler and jib that turns.
  const base = s.part();
  const cu = -1.0, cv = 0.85;
  s.box(base, cu - 0.4, cv - 0.4, cu + 0.4, cv + 0.4, 0, 4, IRON);
  const crane = s.part(4);
  let angle = 0;
  const drawCrane = (a: number) => {
    crane.clear();
    const along = { x: Math.cos(a), y: Math.sin(a) }, across = { x: -along.y, y: along.x };
    const corner = (da: number, db: number, z: number) => ({ x: cu + along.x * da + across.x * db, y: cv + along.y * da + across.y * db, z });
    // A box turned with the crane: from a0 to a1 along the jib, b either side of it.
    const block = (a0: number, a1: number, b: number, z0: number, z1: number, color: number) => {
      const ring = (z: number) => [corner(a0, -b, z), corner(a1, -b, z), corner(a1, b, z), corner(a0, b, z)];
      s.solid(crane, between(ring(z0), ring(z1), color));
    };
    block(-0.35, 0.25, 0.3, 4, 15, 0x8a3a2e); // the cab
    block(-0.32, -0.08, 0.14, 15, 24, IRON); //   the boiler's chimney
    const tip = corner(CRANE_REACH, 0, 30);
    for (const db of [-0.12, 0.12]) s.beam(crane, [cu + across.x * db, cv + across.y * db, 13], [tip.x, tip.y, tip.z], 1.4, 0x5a5f66);
    for (let k = 0.2; k < 1; k += 0.2) {
      const p = corner(CRANE_REACH * k, -0.12 * (1 - k), 13 + 17 * k), q = corner(CRANE_REACH * k, 0.12 * (1 - k), 13 + 17 * k);
      s.beam(crane, [p.x, p.y, p.z], [q.x, q.y, q.z], 0.7, 0x5a5f66);
    }
    const drop = s.busy ? 14 : 8;
    s.beam(crane, [tip.x, tip.y, tip.z], [tip.x, tip.y, tip.z - drop], 0.6, 0x222222);
    if (s.busy) s.box(crane, tip.x - 0.15, tip.y - 0.15, tip.x + 0.15, tip.y + 0.15, tip.z - drop - 5, tip.z - drop, CONTAINER_COLORS[1]!);
  };
  drawCrane(angle);
  let nextSmoke = 0, last = 0;
  s.move((time) => {
    const dt = Math.min(0.1, (time - last) / 1000);
    last = time;
    // Lazy sweeps while it waits; quick swings from ship to stack while a ship unloads.
    angle += dt * (s.busy ? 0.9 : 0.15) * Math.cos(time / (s.busy ? 900 : 4000));
    drawCrane(angle);
    if (!s.busy || time < nextSmoke) return;
    nextSmoke = time + SMOKE_EVERY_MS;
    const top = s.at(cu - Math.cos(angle) * 0.2, cv - Math.sin(angle) * 0.2, 26);
    puff(s.scene, top.x, top.y, s.depth + 0.9, 0x8f8f8f, 18, 2000, 0.5);
  }, crane);

  // A lamp on the quay's corner.
  const lamp = s.part();
  s.beam(lamp, [1.8, 1.75, 0], [1.8, 1.75, 20], 1.4, IRON);
  s.box(lamp, 1.72, 1.67, 1.88, 1.83, 20, 24, 0xffe49a);
  s.glow(1.8, 1.75, 22, LAMP, 24, (_, night) => night);
  s.scaffolding(1.9, 26);
}

// A container yard: rows of stacked containers, and a gantry crane on legs
// whose trolley runs along it, quick while a ship unloads.
function drawContainerYard(s: Sketch, biome: Biome): void {
  s.paving(shade(STONE[biome], 0.86));
  const stacks = s.part();
  for (const v of [-1.7, -1.05, -0.4, 0.25]) {
    for (const [u0, u1] of [[-1.85, -1.05], [-0.95, -0.15], [-0.05, 0.75], [0.85, 1.65]] as const) {
      const high = 1 + Math.floor(noise(u0 * 7, v * 7, s.seed + 3) * 4);
      for (let k = 0; k < high; k++) {
        const color = CONTAINER_COLORS[Math.floor(noise(u0 * 7 + k, v * 7, s.seed + 4) * CONTAINER_COLORS.length)]!;
        s.box(stacks, u0, v, u1, v + 0.5, k * 7, k * 7 + 6.6, color);
        s.patch(stacks, shade(color, 0.72), [[u1, v + 0.06, k * 7 + 1], [u1, v + 0.44, k * 7 + 1], [u1, v + 0.44, k * 7 + 5.6], [u1, v + 0.06, k * 7 + 5.6]]);
      }
    }
  }
  // The gantry: two pairs of legs across the yard, a girder over them.
  const gantry = s.part();
  const legs = [[-1.9, -1.9], [-1.9, 1.3], [1.85, -1.9], [1.85, 1.3]] as const;
  for (const [u, v] of legs) s.box(gantry, u - 0.07, v - 0.07, u + 0.07, v + 0.07, 0, 38, 0xd9a33a);
  s.box(gantry, -1.97, -1.97, -1.83, 1.37, 36, 40, 0xd9a33a);
  s.box(gantry, 1.78, -1.97, 1.92, 1.37, 36, 40, 0xd9a33a);
  const trolley = s.part(36);
  let at = 0, last = 0;
  const drawTrolley = (v: number) => {
    trolley.clear();
    s.box(trolley, -1.97, v - 0.18, 1.92, v + 0.18, 40, 43, 0xc28a2a); // the bridge girder
    s.box(trolley, -0.25, v - 0.22, 0.25, v + 0.22, 43, 48, 0x8a3a2e); //  the cab
    const drop = s.busy ? 18 : 6;
    s.beam(trolley, [0, v, 40], [0, v, 40 - drop], 0.7, 0x222222);
    if (s.busy) s.box(trolley, -0.35, v - 0.2, 0.35, v + 0.2, 40 - drop - 6, 40 - drop, CONTAINER_COLORS[(Math.floor(at) % 5) + 1]!);
  };
  drawTrolley(-0.3);
  s.move((time) => {
    const dt = Math.min(0.1, (time - last) / 1000);
    last = time;
    at += dt * (s.busy ? 0.5 : 0.08);
    drawTrolley(-0.3 + Math.sin(at * Math.PI) * 1.3);
  }, trolley);
  s.scaffolding(1.95, 42);
}

// A long transit shed with loading doors, sacks and barrels at its front, and a
// little hand crane on the edge.
function drawTransitShed(s: Sketch, biome: Biome): void {
  s.paving(shade(STONE[biome], 0.92));
  const shed = s.part();
  const wall = 0xd8c9a8, roof = 0x7a8590;
  s.box(shed, -1.9, -1.9, 1.9, 0.2, 0, 13, wall);
  // A saw-tooth roof: three ridges along it.
  for (const u0 of [-1.95, -0.65, 0.65]) {
    const a = { x: u0, y: -1.95, z: 13 }, b = { x: u0 + 1.3, y: -1.95, z: 13 }, c = { x: u0 + 1.3, y: 0.25, z: 13 }, d = { x: u0, y: 0.25, z: 13 };
    const ta = { x: u0 + 1.3, y: -1.95, z: 21 }, tb = { x: u0 + 1.3, y: 0.25, z: 21 };
    s.solid(shed, [
      { points: [a, d, tb, ta], color: roof },
      { points: [b, c, tb, ta], color: 0xbfd4e0 }, // the glazed side
      { points: [a, b, ta], color: wall }, { points: [d, c, tb], color: wall },
      { points: [a, b, c, d], color: roof },
    ]);
  }
  for (const u of [-1.5, -0.3, 0.9]) s.patch(shed, 0x5a4636, [[u, 0.2, 0], [u + 0.7, 0.2, 0], [u + 0.7, 0.2, 9], [u, 0.2, 9]]);
  const goods = s.part();
  for (const [u, v] of [[-1.3, 0.75], [-1.05, 0.95], [0.2, 0.7], [1.3, 0.9]] as const) s.prism(goods, 12, u, v, 0.15, 0, 0.15, 6, 0x7a5232);
  s.box(goods, -0.4, 0.6, 0.05, 1.1, 0, 4, 0xc8a36a);
  s.box(goods, -0.35, 0.65, 0, 1.05, 4, 7, 0xb8925a);
  for (const u of [-1.7, 0, 1.7]) s.prism(goods, 12, u, 1.85, 0.08, 0, 0.06, 4, IRON);
  const crane = s.part(4);
  let angle = 1, last = 0;
  const drawCrane = (a: number) => {
    crane.clear();
    s.prism(crane, 12, 1.4, 1.4, 0.18, 0, 0.14, 16, IRON);
    const tip = { x: 1.4 + Math.cos(a) * 1.3, y: 1.4 + Math.sin(a) * 1.3 };
    s.beam(crane, [1.4, 1.4, 12], [tip.x, tip.y, 22], 1.2, 0x5a5f66);
    s.beam(crane, [1.4, 1.4, 17], [tip.x, tip.y, 22], 0.8, 0x5a5f66);
    s.beam(crane, [tip.x, tip.y, 22], [tip.x, tip.y, s.busy ? 6 : 14], 0.6, 0x222222);
    if (s.busy) s.box(crane, tip.x - 0.12, tip.y - 0.12, tip.x + 0.12, tip.y + 0.12, 2, 6, 0xc8a36a);
  };
  drawCrane(angle);
  s.move((time) => {
    const dt = Math.min(0.1, (time - last) / 1000);
    last = time;
    angle += dt * (s.busy ? 0.8 : 0.1) * Math.cos(time / (s.busy ? 1100 : 5000));
    drawCrane(angle);
  }, crane);
  s.scaffolding(1.95, 22);
}

// ---------- landmarks ----------

function drawCastle(s: Sketch, biome: Biome): void {
  const stone = shade(STONE[biome], 0.9);
  const roof = biome === 'desert' ? 0xc4693a : 0x3d5a80;
  s.earth(0x9c8a6a);
  const r = 2.1, t = 0.28, wall = 22;
  const merlons = (g: Graphics, u0: number, v0: number, u1: number, v1: number) => {
    const n = Math.round(Math.hypot(u1 - u0, v1 - v0) / 0.42);
    for (let i = 0; i < n; i += 2) {
      const a = i / n, b = (i + 1) / n;
      s.box(g, u0 + (u1 - u0) * a - t / 2, v0 + (v1 - v0) * a - t / 2, u0 + (u1 - u0) * b + t / 2, v0 + (v1 - v0) * b + t / 2, wall, wall + 5, stone);
    }
  };
  const tower = (u: number, v: number) => {
    const g = s.part();
    s.prism(g, 12, u, v, 0.55, 0, 0.5, wall + 14, shade(stone, 0.95));
    s.prism(g, 12, u, v, 0.6, wall + 14, 0.01, wall + 34, roof);
  };
  // Back first: the far tower, the back walls, the keep, then the near ones.
  tower(-r, -r);
  const back = s.part();
  s.box(back, -r, -r - t / 2, r, -r + t / 2, 0, wall, stone);
  s.box(back, -r - t / 2, -r, -r + t / 2, r, 0, wall, stone);
  merlons(back, -r, -r, r, -r);
  merlons(back, -r, -r, -r, r);
  tower(r, -r);
  tower(-r, r);
  const keep = s.part();
  s.box(keep, -0.75, -0.75, 0.75, 0.75, 0, 44, stone);
  for (const [u, v] of [[-0.75, -0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, 0.75]] as const) s.box(keep, u - 0.12, v - 0.12, u + 0.12, v + 0.12, 44, 50, stone);
  s.patch(keep, 0x2f2a28, [[0.75, -0.15, 26], [0.75, 0.15, 26], [0.75, 0.15, 34], [0.75, -0.15, 34]]);
  s.beam(keep, [0, 0, 44], [0, 0, 66], 1.2, 0x3a2a1a);
  const flag = s.part(44);
  s.move((time) => {
    const p = s.at(0, 0, 66);
    const wave = Math.sin(time / 240) * 1.5;
    flag.clear().fillStyle(0xe0533d).fillTriangle(p.x, p.y, p.x + 14, p.y + 3 + wave, p.x, p.y + 7);
  }, flag);
  const front = s.part();
  s.box(front, r - t / 2, -r, r + t / 2, r, 0, wall, shade(stone, 1.02));
  s.box(front, -r, r - t / 2, r, r + t / 2, 0, wall, shade(stone, 1.02));
  merlons(front, r, -r, r, r);
  merlons(front, -r, r, r, r);
  s.patch(front, 0x3a2a1a, [[-0.35, r + t / 2, 0], [0.35, r + t / 2, 0], [0.35, r + t / 2, 13], [0, r + t / 2, 16], [-0.35, r + t / 2, 13]]); // the gate
  tower(r, r);
  s.scaffolding(2.4, 60);
}

function drawColossus(s: Sketch, biome: Biome): void {
  const stone = shade(STONE[biome], 0.85);
  const bronze = 0x5e9a86; // weathered green
  s.earth(shade(stone, 0.9));
  const base = s.part();
  s.prism(base, 4, 0, 0, 1.7, 0, 1.5, 10, stone);
  s.prism(base, 4, 0, 0, 1.1, 10, 1.0, 22, shade(stone, 1.05));
  const body = s.part(22);
  s.prism(body, 10, -0.25, 0.05, 0.26, 22, 0.24, 52, bronze); // legs
  s.prism(body, 10, 0.25, -0.05, 0.26, 22, 0.24, 52, shade(bronze, 0.9));
  s.prism(body, 12, 0, 0, 0.78, 46, 0.58, 90, bronze); // robe
  s.prism(body, 12, 0, 0, 0.66, 90, 0.5, 98, shade(bronze, 1.05)); // shoulders
  s.prism(body, 12, 0, 0, 0.16, 98, 0.16, 103, shade(bronze, 1.05)); // neck
  s.prism(body, 12, 0, 0, 0.36, 102, 0.36, 112, shade(bronze, 1.08)); // head
  s.dome(body, 0, 0, 0.36, 112, 12, shade(bronze, 1.08));
  for (let i = 0; i < 5; i++) { // a crown of rays, round the back of the head
    const a = (i / 4) * Math.PI + Math.PI * 0.75;
    s.beam(body, [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 121], [Math.cos(a) * 0.5, Math.sin(a) * 0.5, 129], 1, shade(bronze, 1.15));
  }
  s.beam(body, [0.55, 0.15, 94], [0.62, 0.3, 138], 6, bronze); // the raised arm
  s.prism(body, 8, 0.62, 0.3, 0.12, 136, 0.2, 146, GOLD); // the torch
  const flame = s.part(146);
  const p = s.at(0.62, 0.3, 146);
  s.move((time) => {
    flame.clear();
    for (const [color, size, speed] of [[0xe8542a, 1, 140], [0xffb43a, 0.65, 95]] as const) {
      const lean = Math.sin(time / speed) * 1.5 * size, high = (12 + Math.sin(time / (speed * 0.7)) * 2) * size, w = 4 * size;
      flame.fillStyle(color).fillTriangle(p.x - w, p.y, p.x + w, p.y, p.x + lean, p.y - high);
    }
  }, flame);
  s.glow(0.62, 0.3, 150, 0xffb45a, 60, (time, night) => night * (0.85 + 0.1 * Math.sin(time / 120)));
  s.scaffolding(1.8, 140);
}

function drawAmphitheatre(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  s.paving(shade(stone, 0.95));
  const g = s.part();
  s.prism(g, 24, 0, 0, 2.35, 0, 2.3, 16, shade(stone, 0.92)); // the outer wall
  for (let i = 0; i < 10; i++) { // arches round the side we see
    const a = (i / 10) * (Math.PI * 0.9) - Math.PI * 0.2;
    const u = Math.cos(a) * 2.33, v = Math.sin(a) * 2.33;
    s.patch(g, shade(stone, 0.55), [[u, v, 2], [u + 0.12 * Math.sin(a), v - 0.12 * Math.cos(a), 2], [u + 0.12 * Math.sin(a), v - 0.12 * Math.cos(a), 9], [u, v, 9]]);
  }
  // Tiers of seats going down to the stage, each a ring a little lower and smaller.
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const r = 2.2 - i * 0.24, z = 16 - i * 2.4;
    s.disc(g, 0, 0, r, z, shade(stone, i % 2 ? 0.86 : 0.96));
  }
  s.disc(g, 0, 0.1, 2.2 - tiers * 0.24, 16 - tiers * 2.4, 0xd9c08a); // the sandy stage
}

function drawPyramid(s: Sketch, biome: Biome): void {
  const stone = STONE[biome];
  s.earth(shade(stone, 0.95));
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const r0 = 2.25 - i * 0.3, z0 = i * 11;
    s.prism(s.part(z0), 4, 0, 0, r0, z0, r0 - 0.12, z0 + 11, shade(stone, i % 2 ? 0.94 : 1));
  }
  s.prism(s.part(steps * 11), 4, 0, 0, 2.25 - steps * 0.3, steps * 11, 0.01, steps * 11 + 14, GOLD);
  const door = s.part();
  s.patch(door, 0x3a2a1a, [[-0.18, 2.13, 0], [0.18, 2.13, 0], [0.18, 2.1, 9], [-0.18, 2.1, 9]]);
  s.scaffolding(2.3, 90);
}

function drawGreatTree(s: Sketch, biome: Biome): void {
  const leaf = biome === 'autumn' ? 0xc0702e : biome === 'blossom' ? 0xe8a0b8 : biome === 'boreal' ? 0x3f6a50 : 0x4f8a3a;
  s.earth(0x7a6a48);
  const trunk = s.part();
  for (let i = 0; i < 6; i++) { // roots spreading out
    const a = (i / 6) * Math.PI * 2 + 0.3;
    s.beam(trunk, [Math.cos(a) * 0.35, Math.sin(a) * 0.35, 6], [Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0], 4, 0x5e4630);
  }
  s.prism(trunk, 10, 0, 0, 0.6, 0, 0.36, 90, 0x6b5038);
  s.beam(trunk, [0, 0, 62], [-1.1, -0.5, 100], 6, 0x6b5038);
  s.beam(trunk, [0, 0, 70], [1.1, 0.25, 108], 6, 0x6b5038);
  // Clouds of leaves, the far ones first and darker.
  const clumps = [[-1.1, -1.1, 96, 1.4], [1.0, -0.9, 104, 1.3], [-1.2, 0.5, 100, 1.3], [0, -0.2, 122, 1.7], [1.1, 0.7, 106, 1.3], [0.1, 1.0, 92, 1.3]] as const;
  for (const [u, v, z, r] of clumps) {
    const g = s.part(z);
    const k = 0.85 + 0.1 * ((u + v + 2) / 4);
    s.dome(g, u, v, r, z - 8, 26 * r, shade(leaf, k));
    s.disc(g, u, v, r, z - 8, shade(leaf, k * 0.8));
  }
  for (const [u, v, z] of [[-0.7, 1.2, 80], [1.2, 1.1, 88], [-1.6, 0.2, 86]] as const) {
    const lamp = s.part(z);
    const p = s.at(u, v, z);
    lamp.lineStyle(0.8, 0x3a2a1a).lineBetween(p.x, p.y - 6, p.x, p.y);
    lamp.fillStyle(0xffd27a).fillCircle(p.x, p.y + 1, 1.8);
    s.glow(u, v, z - 1, LAMP, 16, (time, night) => night * (0.75 + 0.2 * Math.sin(time / 300 + u * 5)));
  }
}

// ---------- geometry ----------

const LIGHT = unit({ x: -0.6, y: -0.3, z: 0.75 }); // as in buildings.ts
const Z_PER_TILE = 16; //                             also

// An uneven rock: a lumpy ring, a smaller one above it, and a flattish top.
function boulder(s: Sketch, g: Graphics, u: number, v: number, r: number, high: number, color: number, salt: number): void {
  const SIDES = 7;
  const reach = Array.from({ length: SIDES }, (_, i) => r * (0.85 + 0.3 * noise(i, s.seed + salt, 9)));
  const lean = { x: (noise(1, s.seed + salt, 10) - 0.5) * r * 0.3, y: (noise(2, s.seed + salt, 10) - 0.5) * r * 0.3 };
  const ring = (k: number, z: number, shift: number) => reach.map((d, i) => {
    const a = (i / SIDES) * Math.PI * 2;
    return { x: u + lean.x * shift + Math.cos(a) * d * k, y: v + lean.y * shift + Math.sin(a) * d * k, z };
  });
  s.solid(g, between(ring(1, 0, 0), ring(0.82, high * 0.55, 0.5), color), 0.82);
  s.solid(g, between(ring(0.82, high * 0.55, 0.5), ring(0.4, high, 1), color), 0.82);
}

// The faces of a solid between a bottom ring and a top ring of as many corners.
function between(bottom: P3[], top: P3[], color: number): Face[] {
  const faces: Face[] = [{ points: bottom, color }, { points: top, color }];
  for (let i = 0; i < bottom.length; i++) {
    const j = (i + 1) % bottom.length;
    faces.push({ points: [bottom[i]!, bottom[j]!, top[j]!, top[i]!], color });
  }
  return faces;
}

// A face's direction (unit length), with height in tiles (Newell's method).
function normal(points: P3[]): P3 {
  const n = { x: 0, y: 0, z: 0 };
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    const az = a.z / Z_PER_TILE, bz = b.z / Z_PER_TILE;
    n.x += (a.y - b.y) * (az + bz);
    n.y += (az - bz) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  });
  return unit(n);
}

function average(points: P3[]): P3 {
  const sum = { x: 0, y: 0, z: 0 };
  for (const p of points) {
    sum.x += p.x / points.length;
    sum.y += p.y / points.length;
    sum.z += p.z / Z_PER_TILE / points.length;
  }
  return sum;
}

function unit(a: P3): P3 {
  const length = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / length, y: a.y / length, z: a.z / length };
}
