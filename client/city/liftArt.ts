// A bridge that opens, while it does (shared/city/lifts.ts, docs/sea.md): the stretch round its leaves, with its barriers and
// lights, is drawn anew from the 3D model for every moment of it, off the page's own thread, and stands in for that stretch's
// ordinary pictures. Shut, there is nothing of it: the ordinary pictures are back.
import type * as Phaser from 'phaser';
import type { Lift, Lifts } from '../../shared/city/lifts.ts';
import { swung } from '../../shared/city/lifts.ts';
import type { RoadBridge } from '../../shared/city/roadBridges.ts';
import { liftPics } from './models.ts';
import type { Piece } from './roadSpans.ts';
import { addPixels } from './sheets.ts';
import type { Side } from './side.ts';

type Was = { piece: Piece; deck: number; front: number; images: Phaser.GameObjects.Image[] };
type Art = { side: Side; bridge: RoadBridge; pieces: Was[]; from: number; to: number; middle: number; line: { x: number; y: number }[]; near: number; layers: Map<string, Phaser.GameObjects.Image>; asked: string; busy: boolean; shown: boolean };
const REACH = 11.4; // tiles from the bridge's middle to past its barriers
export const stateOf = (l: Lift) => ({ open: swung(l.up), bars: Math.round(l.bars * 40) / 40, red: l.warns });

export class LiftArt {
  private readonly scene: Phaser.Scene;
  private readonly arts = new Map<string, Art>();
  private count = 0;
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  update(lifts: Lifts, side: Side, tint: number, seen: (x: number, y: number) => boolean): void {
    for (const [key, a] of this.arts) { const l = lifts.all.find(l => l.bridge.key === key); if (a.side !== side || !l || !(l.up || l.bars || l.warns) || l.bridge !== a.bridge) this.drop(key); }
    for (const l of lifts.all) {
      if (!(l.up || l.bars || l.warns)) continue;
      const a = this.arts.get(l.bridge.key) ?? this.begin(l, side); if (!a) continue;
      // Between its halves there is room for a ship in the picture's depth, once nobody is on it any more.
      const open = l.up > 0;
      for (const { piece, deck, front } of a.pieces) {
        const first = (piece.from + piece.to) / 2 / (l.bridge.line.length - 1) * l.bridge.long < l.middle, p = side.by.point(l.bridge.line[piece.from]!), q = side.by.point(l.bridge.line[piece.to]!), far = first === (p.x + p.y < q.x + q.y), m = this.depthOf(a);
        const sorts = Math.abs(p.x + p.y - q.x - q.y) > 0.5; // straight across the picture neither half is before the other
        piece.deck = open && sorts ? far ? Math.min(deck, m - 0.4) : Math.max(deck, m + 0.1) : deck;
        piece.front = open && sorts ? far ? Math.min(front, m - 0.1) : Math.max(front, m + 0.2) : front;
        if (open) piece.middle = m; else delete piece.middle;
      }
      for (const [id, o] of a.layers) { o.setTint(tint); this.place(a, id, o); }
      const state = stateOf(l), want = JSON.stringify(state), at = side.roadAt(l.bridge, l.middle);
      if (a.busy || a.asked === want || a.shown && !seen(at.x, at.y)) continue;
      a.busy = true; a.asked = want;
      const { kind, long, wet, body, rise, climb, paint } = l.bridge;
      void liftPics({ of: { kind, long, wet, body, rise, climb, paint }, line: a.line, near: a.near, from: a.from, to: a.to, middle: a.middle, ...state }).then(async pics => {
        const ready = await Promise.all(pics.map(async p => { const card = await createImageBitmap(p.picture, { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' }); p.picture.close(); return { ...p, card }; }));
        a.busy = false;
        if (this.arts.get(l.bridge.key) !== a) { for (const r of ready) r.card.close(); return; }
        const now = new Set<string>();
        for (const { half, front, left, top, card } of ready) {
          const id = half + (front ? ' front' : ' deck'), key = `lift ${++this.count}`, had = a.layers.get(id), old = had?.texture.key; now.add(id);
          addPixels(this.scene, key, card, true); card.close();
          const o = had ?? this.scene.add.image(0, 0, key); o.setTexture(key).setOrigin(0).setScale(0.5).setPosition(left, top).setVisible(true);
          if (!had) { a.layers.set(id, o); a.side.take([o]); o.setTint(tint); }
          this.place(a, id, o);
          if (old) this.scene.textures.remove(old);
        }
        for (const [id, o] of a.layers) if (!now.has(id)) o.setVisible(false);
        if (!a.shown) { a.shown = true; for (const { images } of a.pieces) for (const i of images) i.setVisible(false); }
      }, () => { a.busy = false; });
    }
  }
  private depthOf(a: Art): number { const p = a.side.by.point(a.bridge.line[Math.round(a.middle / a.bridge.long * (a.bridge.line.length - 1))]!); return p.x + p.y; }
  private place(a: Art, id: string, o: Phaser.GameObjects.Image): void {
    const half = id.startsWith('0') ? a.pieces.filter(w => this.first(a, w.piece)) : a.pieces.filter(w => !this.first(a, w.piece)), front = id.endsWith('front');
    o.setDepth(front ? Math.max(...half.map(w => w.piece.front)) : Math.min(...half.map(w => w.piece.deck)));
  }
  private first(a: Art, p: Piece): boolean { return (p.from + p.to) / 2 / (a.bridge.line.length - 1) * a.bridge.long < a.middle; }

  private begin(l: Lift, side: Side): Art | undefined {
    const all = side.piecesOf(l.bridge); if (!all) return undefined;
    const n = all.length, each = l.bridge.long / n, mine = all.filter((_, k) => (k + 1) * each > l.middle - REACH && k * each < l.middle + REACH), k = all.indexOf(mine[0]!), line = l.bridge.line.map(p => side.by.point(p)), mid = line.length >> 1;
    const a: Art = { side, bridge: l.bridge, pieces: mine.map(piece => ({ piece, deck: piece.deck, front: piece.front, images: piece.images.slice(0, piece.models) })), from: k * each, to: (k + mine.length) * each, middle: l.middle, line, near: line[mid + 1]!.x - line[mid]!.x - (line[mid + 1]!.y - line[mid]!.y) >= 0 ? 1 : -1, layers: new Map(), asked: '', busy: false, shown: false };
    this.arts.set(l.bridge.key, a);
    return a;
  }
  private drop(key: string): void {
    const a = this.arts.get(key)!; this.arts.delete(key);
    for (const { piece, deck, front, images } of a.pieces) { piece.deck = deck; piece.front = front; delete piece.middle; for (const i of images) if (i.scene) i.setVisible(true); }
    for (const o of a.layers.values()) { const t = o.texture.key; o.destroy(); this.scene.textures.remove(t); }
  }
}
