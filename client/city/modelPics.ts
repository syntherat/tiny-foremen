// Pictures of 3D models from every way they can head (models.ts), for what moves: planes and ships. Each is made when
// it is first needed, and the ones nobody has needed for longest go first.
import type * as Phaser from 'phaser';
import { frameOf } from './models.ts';

const TIPS = 0.05; // one more picture for so much nose up
export type Pic = { key: string; originX: number; originY: number; used: number; head: number; bytes: number }; // head: the way it is seen, in radians
type Look = 'shade' | 'glow' | undefined;

export class ModelPics {
  private readonly pics = new Map<string, Pic | 'coming'>();
  private readonly scene: Phaser.Scene;
  private readonly name: string;
  private readonly most: number; // so many are kept
  private readonly round: number; // pictures all round
  private readonly room: number; // bytes they may take
  private bytes = 0;
  private frame = 0;
  private gone = false;
  constructor(scene: Phaser.Scene, name: string, most: number, round = 64, room = Infinity) { this.round = round; this.room = room; this.scene = scene; this.name = name; this.most = most; }

  // The picture of this model seen this way: the one there is, and meanwhile the nearest there is.
  of(model: string, head: number, tip = 0, look?: Look): Pic | undefined {
    const HEADINGS = this.round, n = ((Math.round(head / (2 * Math.PI) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS, up = Math.round(tip / TIPS), id = (k: number) => [model, k, up, look ?? ''].join('|'), key = id(n), got = this.pics.get(key);
    if (got && got !== 'coming') { got.used = this.frame; return got; }
    if (!got) {
      this.pics.set(key, 'coming');
      void frameOf({ model, heading: n / HEADINGS * 2 * Math.PI, up: up * TIPS, ...(look ? { [look]: true } : {}) }).then(({ canvas, originX, originY }) => {
        if (this.gone) return;
        const texture = this.name + '|' + key; if (!this.scene.textures.exists(texture)) this.scene.textures.addCanvas(texture, canvas);
        this.pics.set(key, { key: texture, originX: originX / canvas.width, originY: originY / canvas.height, used: this.frame, head: n / HEADINGS * 2 * Math.PI, bytes: canvas.width * canvas.height * 4 }); this.bytes += canvas.width * canvas.height * 4;
      }, () => { this.pics.delete(key); });
    }
    if (look) return undefined;
    for (let k = 1; k <= HEADINGS / 8; k++) for (const s of [-k, k]) { const o = this.pics.get(id((n + s + HEADINGS) % HEADINGS)); if (o && o !== 'coming') { o.used = this.frame; return o; } }
    return undefined;
  }

  // Once a frame. shown: the textures on screen now.
  tidy(shown: () => string[]): void {
    if (++this.frame % 60 || this.pics.size <= this.most && this.bytes <= this.room) return;
    const old = [...this.pics].filter((e): e is [string, Pic] => e[1] !== 'coming' && e[1].used < this.frame - 120).sort((a, b) => a[1].used - b[1].used), used = new Set(shown());
    for (const [key, p] of old) { if (this.pics.size <= this.most && this.bytes <= this.room) return; if (!used.has(p.key)) { this.pics.delete(key); this.bytes -= p.bytes; this.scene.textures.remove(p.key); } }
  }
  destroy(): void { this.gone = true; for (const p of this.pics.values()) if (p !== 'coming') this.scene.textures.remove(p.key); this.pics.clear(); }
}
