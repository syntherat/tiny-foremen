// Isometric projection: tile coordinates <-> screen (world) pixels.
//
// A tile is drawn as a diamond twice as wide as it is tall:
//
//              top = iso(x, y)
//                 /\
//   iso(x, y+1)  /  \  iso(x+1, y)
//                \  /
//                 \/
//            iso(x+1, y+1)
//
// Moving +1 in tile x goes down-right on screen; +1 in tile y goes down-left.
// Tiles further down the screen (bigger x + y) are nearer to the viewer, so
// they must be drawn later. We call x + y the tile's "depth".

export const TILE_W = 32; // diamond width in pixels
export const TILE_H = 16; // diamond height in pixels

export function iso(tx: number, ty: number): { x: number; y: number } {
  return { x: (tx - ty) * (TILE_W / 2), y: (tx + ty) * (TILE_H / 2) };
}

// The inverse: which tile is under this screen point (fractional).
export function tileAt(px: number, py: number): { x: number; y: number } {
  const a = px / (TILE_W / 2); // = tx - ty
  const b = py / (TILE_H / 2); // = tx + ty
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

export function depthOf(tx: number, ty: number): number {
  return tx + ty;
}

// Make a colour darker (<1) or lighter (>1), e.g. for the sides of a roof.
export function shade(color: number, factor: number): number {
  const part = (shift: number) => Math.min(255, Math.round(((color >> shift) & 0xff) * factor)) << shift;
  return part(16) | part(8) | part(0);
}

// Mix a colour with white: amount 0 = the colour, 1 = white. For tints.
export function lighten(color: number, amount: number): number {
  const mix = (shift: number) => Math.round(((color >> shift) & 0xff) * (1 - amount) + 255 * amount) << shift;
  return mix(16) | mix(8) | mix(0);
}

type Graphics = { fillStyle(c: number): unknown; fillPoints(p: { x: number; y: number }[], close: boolean): unknown };

// Flat diamond-shaped area covering tiles x0..x1, y0..y1 (x1/y1 exclusive).
export function drawFlat(g: Graphics, x0: number, y0: number, x1: number, y1: number, color: number): void {
  g.fillStyle(color);
  g.fillPoints([iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)], true);
}

type Point = { x: number; y: number };

// What a box standing on tiles `r`, `height` pixels tall, covers on screen:
// a six-sided outline (its top diamond raised, joined to the base's near
// corners). Tighter than a bounding rectangle, which also takes in the empty
// corners left and right of the box.
export function boxOutline(r: { x: number; y: number; w: number; h: number }, height: number): Point[] {
  const up = (p: Point): Point => ({ x: p.x, y: p.y - height });
  const top = iso(r.x, r.y), right = iso(r.x + r.w, r.y), bottom = iso(r.x + r.w, r.y + r.h), left = iso(r.x, r.y + r.h);
  return [up(top), up(right), right, bottom, left, up(left)];
}

// Is the point inside the (convex or not) polygon? Counts edge crossings.
export function insidePolygon(p: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// Work puffs stay a readable size on screen as you zoom out: grown by
// 1 / zoom, but never smaller than drawn (zoomed in) nor huge (far out).
export function puffScale(zoom: number): number {
  return Math.min(3, Math.max(1, 1 / zoom));
}
