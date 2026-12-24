// The new cities seen from another side. Q and E turn the view by quarters; everything is drawn by
// the same code whatever the side, from positions turned here first (docs/city-view.md).
//
// One turn moves S to E, E to N, N to W and W to S, as the pictures are rendered
// (scripts/render/page.ts) and as street pieces turn (shared/modernRoads.ts). Places are in tiles.
import type { Dir } from '../masterPlan.ts';
import { Terrain, type Isle, type World } from '../terrain.ts';
import type { Point, Rect } from '../town.ts';

const ROUND: Dir[] = ['S', 'E', 'N', 'W'];
export const TURN_OF: Record<Dir, number> = { S: 0, E: 1, N: 2, W: 3 };

export class Turn {
  readonly turn: number; //   quarter turns, 0 to 3
  readonly width: number; //  the land's size as the plan has it, in tiles
  readonly height: number;

  constructor(turn: number, width: number, height: number) {
    this.turn = turn; this.width = width; this.height = height;
  }

  // The turned land's size.
  get size() { return this.turn % 2 ? { width: this.height, height: this.width } : { width: this.width, height: this.height }; }

  // A place (fractions welcome) as seen from this side, and back.
  point({ x, y }: Point): Point {
    const { width: w, height: h } = this;
    return [{ x, y }, { x: y, y: w - x }, { x: w - x, y: h - y }, { x: h - y, y: x }][this.turn]!;
  }
  back({ x, y }: Point): Point {
    const { width: w, height: h } = this;
    return [{ x, y }, { x: w - y, y: x }, { x: w - x, y: h - y }, { x: y, y: h - x }][this.turn]!;
  }

  // The tile (or the rectangle of tiles) that covers the same land.
  tile(p: Point): Point {
    const q = this.point({ x: p.x + 0.5, y: p.y + 0.5 });
    return { x: Math.floor(q.x), y: Math.floor(q.y) };
  }
  rect(r: Rect): Rect {
    const a = this.point(r), b = this.point({ x: r.x + r.w, y: r.y + r.h });
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  }
  step({ x, y }: Point): Point { return [{ x, y }, { x: y, y: -x }, { x: -x, y: -y }, { x: -y, y: x }][this.turn]!; }
  dir(d: Dir): Dir { return ROUND[(ROUND.indexOf(d) + this.turn) % 4]!; }
  picture(turn: number): number { return (turn + this.turn) % 4; }
}

// The same land, turned: the painters of the land and the hills take it as they would any other.
export class TurnedTerrain extends Terrain {
  private readonly from: Terrain;
  private readonly by: Turn;

  constructor(from: Terrain, by: Turn) {
    const centre = (isle: Isle): Isle => { const p = by.point({ x: isle.cx, y: isle.cy }); return { ...isle, cx: p.x, cy: p.y, ...(isle.wider ? { wider: { ...isle.wider, ...by.rect(isle.wider), round: { ...isle.wider.round, ...by.point(isle.wider.round) }, keep: isle.wider.keep.map(([x, y, r]) => { const q = by.point({ x, y }); return [q.x, q.y, r]; }), map: { w: by.size.width, h: by.size.height } } } : {}) }; };
    const { isles, ...home } = from.world, { width, height } = by.size;
    const world: World = { ...home, ...centre(home), ...(isles ? { isles: isles.map(centre) } : {}) };
    super(world, width, height, true);
    this.from = from;
    this.by = by;
    for (let y = 0, i = 0; y <= height; y++) for (let x = 0; x <= width; x++, i++) {
      const p = by.back({ x, y });
      this.wet[i] = from.waterAt(p.x, p.y);
      this.up[i] = from.heightAt(p.x, p.y);
    }
  }

  override isSea(x: number, y: number): boolean {
    const p = this.by.back({ x: x + 0.5, y: y + 0.5 });
    return this.from.isSea(Math.floor(p.x), Math.floor(p.y));
  }
  override forestAt(x: number, y: number): number {
    const p = this.by.back({ x, y });
    return this.from.forestAt(p.x, p.y);
  }
  override home(x: number, y: number): Point {
    const p = this.by.back({ x, y });
    return this.from.home(p.x, p.y);
  }
}
