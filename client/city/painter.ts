// Paints one side of a city, in place of Phaser's own way for a layer (docs/city-view.md, "Speed"). The picture is the
// same, with far less work: what lies outside the window is left out, only what moved is put in order again, and lights
// no longer break up what goes to the graphics card in one go.
import * as Phaser from 'phaser';
import { inOrder, type Deep } from './inOrder.ts';

const EDGE = 4; //  pixels round the window that are painted too
const GLOWS = 3; // a tint mode Phaser has no use for: its colour is added to what is behind it
const ALL = 15; //  visible, with a size, an opacity and a picture
const { ADD, NORMAL, SKIP_CHECK } = Phaser.BlendModes;

type Context = { camera: Phaser.Cameras.Scene2D.Camera; blendMode: number; getClone(): Context; setBlendMode(mode: number): void; use(): void; release(): void };
type Painted = Phaser.GameObjects.Image & Deep & { renderWebGLStep(renderer: unknown, o: unknown, context: Context, parent?: unknown, step?: number, list?: unknown[], at?: number): void };
type Quads = { batchQuad(context: Context, texture: unknown, quad: Float32Array, uv: Phaser.Textures.Frame, tints: Uint32Array, how: object): void; programManager: { getAddition(name: string): unknown; addAddition(a: object): void } };
type Drawn = Phaser.GameObjects.Graphics & { commandBuffer: number[]; reach?: { long: number; last: number; box: Box | undefined } | undefined };
type Box = { x0: number; y0: number; x1: number; y1: number };
type Step = (renderer: Phaser.Renderer.WebGL.WebGLRenderer, layer: Phaser.GameObjects.Layer, context: Context, parent?: unknown) => void;

const quadsOf = (renderer: Phaser.Renderer.WebGL.WebGLRenderer): Quads => renderer.renderNodes.getNode('BatchHandlerQuad') as unknown as Quads;

// Adding a colour is laying it over what is there with no opacity of its own, so both can go in one batch.
export function lightsTogether(renderer: Phaser.Renderer.WebGL.WebGLRenderer): void {
  const node = quadsOf(renderer);
  if (node.programManager.getAddition('Glows')) return;
  node.programManager.addAddition({ name: 'Glows', additions: { fragmentProcess: `if (abs(outTintEffect.a - ${GLOWS}.0) < 0.5) { fragColor = vec4(fragColor.rgb * outTint.bgr, 0.0); }` } });
}

// Where a drawn shape lies, seen from its own middle. Undefined: it has something in it that this doesn't know.
export function reachOf(commands: readonly number[]): Box | undefined {
  const b: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  let wide = 1;
  const to = (x: number, y: number, r = 0) => { b.x0 = Math.min(b.x0, x - r); b.y0 = Math.min(b.y0, y - r); b.x1 = Math.max(b.x1, x + r); b.y1 = Math.max(b.y1, y + r); };
  for (let i = 0; i < commands.length; i++) {
    const at = (n: number) => commands[i + n]!;
    switch (commands[i]) {
      case 0: to(at(1), at(2), Math.abs(at(3))); i += 7; break; //                                 arc
      case 1: case 2: case 8: case 9: break; //                                                    begin, close, fill and stroke a path
      case 3: to(at(1), at(2)); to(at(1) + at(3), at(2) + at(4)); i += 4; break; //                a rectangle
      case 4: case 5: to(at(1), at(2)); i += 2; break; //                                          line to, move to
      case 6: wide = Math.max(wide, at(1)); i += 3; break; //                                      line style
      case 7: i += 2; break; //                                                                    fill style
      case 10: case 11: to(at(1), at(2)); to(at(3), at(4)); to(at(5), at(6)); i += 6; break; //    triangles
      default: return undefined;
    }
  }
  const more = wide * 4; // a sharp corner of a line reaches past its points
  return { x0: b.x0 - more, y0: b.y0 - more, x1: b.x1 + more, y1: b.y1 + more };
}

function outside(o: Painted, v: Phaser.Geom.Rectangle, edge: number): boolean {
  if (o.scrollFactorX !== 1 || o.scrollFactorY !== 1) return false;
  let left: number, right: number, up: number, down: number;
  if (o.type === 'Image' || o.type === 'Sprite') {
    const ox = o.displayOriginX, oy = o.displayOriginY, sx = Math.abs(o.scaleX), sy = Math.abs(o.scaleY);
    left = right = Math.max(Math.abs(ox), Math.abs(o.width - ox)) * sx; // turned over or not
    up = down = Math.max(Math.abs(oy), Math.abs(o.height - oy)) * sy;
    if (o.rotation) left = right = up = down = left + up;
  } else if (o.type === 'Graphics') {
    const g = o as unknown as Drawn, c = g.commandBuffer, long = c.length;
    if (!long) return true;
    if (g.rotation || g.scaleX < 0 || g.scaleY < 0) return false;
    // It is written anew, never changed in place, but for its colours (night.ts): the same length may hold other places.
    let r = g.reach;
    const last = long > 9 ? sum(c) : 0;
    if (!r || r.long !== long || r.last !== last) r = g.reach = { long, last, box: reachOf(c) };
    if (!r.box) return false;
    left = -r.box.x0 * g.scaleX; right = r.box.x1 * g.scaleX; up = -r.box.y0 * g.scaleY; down = r.box.y1 * g.scaleY;
  } else return false;
  return o.x + right < v.x - edge || o.x - left > v.x + v.width + edge || o.y + down < v.y - edge || o.y - up > v.y + v.height + edge;
}
// All its places together. Colours count too: new ones only make it look again.
function sum(c: readonly number[]): number { let n = 0; for (let i = 0; i < c.length; i++) n = n * 1.0000001 + c[i]!; return n; }

// A plain picture, upright and whole, goes straight into the batch. Phaser asks three helpers and two matrices about each
// one, which is most of the work with ten thousand of them. The sums are Phaser's, rounding and all, so it lands on the same pixels.
const quad = new Float32Array(8), tints = new Uint32Array(8), HOW = { multiTexturing: true, lighting: null, smoothPixelArt: false };
type Plain = Painted & { _alphaTL: number; _alphaTR: number; _alphaBL: number; _alphaBR: number; _rotation: number; isCropped: boolean; lighting: boolean };
const isPlain = (o: Plain): boolean => o.type === 'Image' && !o._rotation && !o.isCropped && !o.flipX && !o.flipY && !o.lighting && o.scrollFactorX === 1 && o.scrollFactorY === 1;
const inked = (rgb: number, alpha: number) => (((alpha * 255 | 0) & 255) << 24 | rgb) >>> 0;
function straight(o: Plain, quads: Quads, context: Context, view: Float32Array, mode: number): void {
  const { frame } = o, sx = Math.fround(o.scaleX), sy = Math.fround(o.scaleY);
  const a = Math.fround(sx * view[0]!), d = Math.fround(sy * view[3]!), e = Math.fround(Math.fround(o.x) * view[0]! + view[4]!), f = Math.fround(Math.fround(o.y) * view[3]! + view[5]!);
  const x = frame.x - o.displayOriginX, y = frame.y - o.displayOriginY;
  quad[0] = quad[2] = x * a + e; quad[4] = quad[6] = (x + frame.cutWidth) * a + e;
  quad[1] = quad[7] = y * d + f; quad[3] = quad[5] = (y + frame.cutHeight) * d + f;
  tints[0] = inked(o.tintTopLeft, o._alphaTL); tints[1] = inked(o.tintBottomLeft, o._alphaBL); tints[2] = inked(o.tintTopRight, o._alphaTR); tints[3] = inked(o.tintBottomRight, o._alphaBR);
  tints[4] = tints[5] = tints[6] = tints[7] = mode << 24;
  quads.batchQuad(context, frame.source.glTexture, quad, frame, tints, HOW);
}

// Everything on a layer, in two lots. What never moves (`still`: buildings, streets, trees, snow, lamps) is kept in order
// with its edges beside it in plain rows of numbers, so what lies outside the window isn't even looked at. The rest is
// put in order for each picture. Nothing leans on the order of the layer's own list any more.
type Placed = Painted & { place: number; seq: number };
type Rows = { list: Placed[]; seq: Float64Array; depth: Float64Array; x0: Float32Array; y0: Float32Array; x1: Float32Array; y1: Float32Array };
const rows = (n: number): Rows => ({ list: [], seq: new Float64Array(n), depth: new Float64Array(n), x0: new Float32Array(n), y0: new Float32Array(n), x1: new Float32Array(n), y1: new Float32Array(n) });
const LOOK = 600; // of the still ones looked at in each picture, to see that they are

let count = 0; // of all that was ever put on a layer: of two at the same depth the later one lies on top
const edges = new Float64Array(4);
// Where it lies on the map. False: that isn't known.
function edgesOf(o: Painted): boolean {
  if (o.scrollFactorX !== 1 || o.scrollFactorY !== 1 || o.rotation) return false;
  if (o.type === 'Image') {
    const ox = o.displayOriginX, oy = o.displayOriginY, sx = Math.abs(o.scaleX), sy = Math.abs(o.scaleY);
    const wide = Math.max(Math.abs(ox), Math.abs(o.width - ox)) * sx, high = Math.max(Math.abs(oy), Math.abs(o.height - oy)) * sy; // turned over or not
    edges[0] = o.x - wide; edges[1] = o.y - high; edges[2] = o.x + wide; edges[3] = o.y + high;
    return true;
  }
  if (o.type !== 'Blitter' || o.scaleX !== undefined) return false;
  const bobs = (o as unknown as { children: { list: { x: number; y: number; frame: { width: number; height: number } }[] } }).children.list;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of bobs) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.frame.width); y1 = Math.max(y1, b.y + b.frame.height); }
  edges[0] = o.x + x0; edges[1] = o.y + y0; edges[2] = o.x + x1; edges[3] = o.y + y1;
  return bobs.length > 0;
}

export class Painter {
  private readonly layer: Phaser.GameObjects.Layer;
  private readonly quads: Quads;
  private still = rows(1024);
  private spare = rows(1024);
  private fresh: Placed[] = []; // still ones that came since the last picture
  private left = false; //        some have gone since then
  private moving: Placed[] = [];
  private looked = 0;

  constructor(layer: Phaser.GameObjects.Layer, renderer: Phaser.Renderer.WebGL.WebGLRenderer) {
    this.layer = layer; this.quads = quadsOf(renderer);
    lightsTogether(renderer);
    // Taking one away asked Phaser to search the whole list twice, and to move up all that came after it.
    const l = layer as unknown as { list: Placed[]; add(o: Placed | Placed[]): unknown; remove(o: Placed, quietly?: boolean): unknown; exists(o: Placed): boolean; addCallback(o: Placed): void; removeCallback(o: Placed): void; _renderSteps: Step[]; renderWebGL: Step };
    l.add = o => { for (const one of Array.isArray(o) ? o : [o]) this.put(one, false); return l; };
    l.exists = o => l.list[o.place] === o;
    l.remove = (o, quietly) => {
      if (l.list[o.place] !== o) return o;
      const last = l.list.pop()!;
      if (last !== o) { l.list[o.place] = last; last.place = o.place; }
      this.lose(o);
      o.place = -1;
      if (!quietly) l.removeCallback(o);
      return o;
    };
    const at = l._renderSteps.indexOf(l.renderWebGL);
    l._renderSteps[at] = (renderer, _, context, parent) => this.paint(renderer, context, parent);
  }

  // Onto this layer. still: it stays where it is for as long as it lives.
  put(o: Phaser.GameObjects.GameObject, still: boolean): void {
    const one = o as Placed, l = this.layer as unknown as { list: Placed[]; addCallback(o: Placed): void };
    if (l.list[one.place] === one) return;
    l.addCallback(one); // off its old layer
    one.place = l.list.push(one) - 1;
    one.seq = ++count;
    if (still && (one.type === 'Image' || one.type === 'Blitter')) this.fresh.push(one); else this.moving.push(one);
  }
  private lose(o: Placed): void {
    o.seq = -1;
    const at = this.moving.indexOf(o);
    if (at >= 0) this.moving.splice(at, 1); else this.left = true;
  }

  // The still ones in order again, with those that came and without those that went.
  private settle(): void {
    if (!this.fresh.length && !this.left) return;
    const fresh = this.fresh.filter(o => { if (o.seq < 0) return false; if (edgesOf(o)) return true; this.moving.push(o); return false; }).sort((a, b) => a._depth - b._depth || a.seq - b.seq);
    const from = this.still, n = from.list.length, room = n + fresh.length;
    if (this.spare.seq.length < room) this.spare = rows(Math.ceil(room * 1.4));
    const to = this.spare;
    let k = 0, f = 0;
    const add = (o: Placed) => { edgesOf(o); to.list[k] = o; to.seq[k] = o.seq; to.depth[k] = o._depth; to.x0[k] = edges[0]!; to.y0[k] = edges[1]!; to.x1[k] = edges[2]!; to.y1[k] = edges[3]!; k++; };
    for (let i = 0; i < n; i++) {
      const o = from.list[i]!, seq = from.seq[i]!, depth = from.depth[i]!;
      if (this.left && o.seq !== seq) continue;
      while (f < fresh.length && (fresh[f]!._depth < depth || (fresh[f]!._depth === depth && fresh[f]!.seq < seq))) add(fresh[f++]!);
      to.list[k] = o; to.seq[k] = seq; to.depth[k] = depth; to.x0[k] = from.x0[i]!; to.y0[k] = from.y0[i]!; to.x1[k] = from.x1[i]!; to.y1[k] = from.y1[i]!; k++;
    }
    while (f < fresh.length) add(fresh[f++]!);
    to.list.length = k;
    from.list.length = 0;
    this.still = to; this.spare = from; this.fresh = []; this.left = false;
  }

  // Should a still one have moved after all, it joins the others. Every one is looked at about once a second.
  private check(): void {
    const { list, depth, x0, y0, x1, y1 } = this.still, n = list.length;
    for (let k = Math.min(LOOK, n); k > 0; k--) {
      const i = this.looked = (this.looked + 1) % n, o = list[i]!;
      if (edgesOf(o) && o._depth === depth[i] && Math.fround(edges[0]!) === x0[i] && Math.fround(edges[1]!) === y0[i] && Math.fround(edges[2]!) === x1[i] && Math.fround(edges[3]!) === y1[i]) continue;
      o.seq = ++count; this.left = true;
      this.moving.push(o);
    }
  }

  private paint(renderer: Phaser.Renderer.WebGL.WebGLRenderer, context: Context, parent?: unknown): void {
    const { layer, quads } = this, { camera } = context, view = camera.worldView, edge = EDGE / camera.zoom, whole = layer.alpha === 1, plain = !parent;
    if (!layer.list.length) return;
    this.check();
    this.settle();
    const { moving } = this, { list, seq, depth, x0, y0, x1, y1 } = this.still, n = list.length, m = moving.length;
    inOrder(moving);
    const matrix = (camera as unknown as { getViewMatrix(whole: boolean): { matrix: Float32Array } }).getViewMatrix(!(context as unknown as { useCanvas: boolean }).useCanvas).matrix;
    const level = plain && whole && matrix[1] === 0 && matrix[2] === 0; // nothing is slanted: pictures can go straight in

    // One for each way of blending there is in the picture, used again and again.
    let now = context;
    const ways: Context[] = [context], blend = (mode: number) => {
      if (now.blendMode === mode) return;
      let way = ways.find(w => w.blendMode === mode);
      if (!way) { way = context.getClone(); way.setBlendMode(mode); ways.push(way); }
      now = way;
      now.use();
    };
    blend(NORMAL);
    const one = (o: Placed) => {
      if (o.cameraFilter && o.cameraFilter & camera.id) return;
      const mode = o.blendMode as number, glows = mode === ADD && o.type === 'Image' && o.tintMode === 0;
      if (level && isPlain(o as unknown as Plain) && (glows || ((mode === NORMAL || mode === SKIP_CHECK) && o.tintMode === 0))) {
        if (mode !== SKIP_CHECK) blend(NORMAL);
        straight(o as unknown as Plain, quads, now, matrix, glows ? GLOWS : 0);
        return;
      }
      if (glows) { o.tintMode = GLOWS as Phaser.TintModes; blend(NORMAL); } else if (mode !== SKIP_CHECK) blend(mode);
      if (whole) o.renderWebGLStep(renderer, o, now);
      else {
        const { alphaTopLeft: a, alphaTopRight: b, alphaBottomLeft: c, alphaBottomRight: d, alpha } = o, k = layer.alpha;
        if (a === undefined) o.setAlpha(alpha * k); else o.setAlpha(a * k, b * k, c * k, d * k);
        o.renderWebGLStep(renderer, o, now);
        if (a === undefined) o.setAlpha(alpha); else o.setAlpha(a, b, c, d);
      }
      if (glows) o.tintMode = 0 as Phaser.TintModes;
    };

    const left = view.x - edge, top = view.y - edge, right = view.x + view.width + edge, bottom = view.y + view.height + edge;
    let j = 0;
    const others = (till: number, before: number) => { // the moving ones that lie under this depth
      for (; j < m; j++) {
        const o = moving[j]!;
        if (o._depth > till || (o._depth === till && o.seq > before)) return;
        if (o.renderFlags === ALL && !(plain && outside(o, view, edge))) one(o);
      }
    };
    for (let i = 0; i < n; i++) {
      if (plain && (x1[i]! < left || x0[i]! > right || y1[i]! < top || y0[i]! > bottom)) continue;
      const o = list[i]!;
      if (o.renderFlags !== ALL) continue;
      if (j < m) others(depth[i]!, seq[i]!);
      one(o);
    }
    others(Infinity, Infinity);
    for (const w of ways) if (w !== context) w.release();
  }
}

// This layer is painted that way from now on. Undefined: the page draws without the graphics card.
export function paintsFast(layer: Phaser.GameObjects.Layer): Painter | undefined {
  const { renderer } = layer.scene.game;
  return renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer ? new Painter(layer, renderer) : undefined;
}
