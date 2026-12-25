// What moves on a large building site (docs/building-works.md): the machines, the hoist's cage and the builders.
// Who is where is worked out from the clock (shared/city/siteWork.ts); here it is put on the screen, between the
// picture of the site and what stands before them in it (bigSite.ts).
import type * as Phaser from 'phaser';
import { stepAt } from '../../shared/city/bigWorks.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Slice } from '../../shared/city/slices.ts';
import { alongFence, allOver, builderAt, cage, digging, pouring, SWINGS, type Machine, type Place } from '../../shared/city/siteWork.ts';
import { BOWLS } from '../../shared/city/stands.ts';
import type { Rect } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import { iso, TILE_W } from '../iso.ts';
import { shade } from './night.ts';
import type { Jobs, Sheet } from './siteShot.ts';
import { CrewMember } from './townspeople.ts';

export const UP = TILE_W * CELL / Math.SQRT2 * Math.cos(Math.PI / 6); // pixels up for a cell of height
const SHARP = 2, PUMP_ARM = 0.075 * 1.15, SMALL = 0.85; // SMALL: next to an agent, as the other crews
const TOP = { mid: 0.01, over: 0.02, fence: 0.03 }; // above the site's own slices: whoever moves, what is before them, and whoever stands before that

type Builder = { root: Phaser.GameObjects.Container; member: CrewMember; dir: number };
type Gang = { places: Place[]; of: number; up: number; seen: boolean; top: number }; // seen: the places are as the site is seen, not as its model has it

export class SiteLife {
  readonly sheet: { key: string; frames: Sheet['frames'] };
  private readonly scene: Phaser.Scene; private readonly rect: Rect; private readonly turn: number; private readonly design: string; private readonly luck: number;
  private readonly slices: Slice[];
  private readonly parts = new Map<string, Phaser.GameObjects.Image>();
  private readonly builders: Builder[] = [];
  private used = new Set<string>();

  private readonly id: string;

  constructor(scene: Phaser.Scene, id: string, sheet: SiteLife['sheet'], design: string, turn: number, rect: Rect, slices: Slice[], luck: number) {
    this.scene = scene; this.id = id; this.sheet = sheet; this.design = design; this.turn = turn; this.rect = rect; this.slices = slices; this.luck = luck;
  }
  get objects(): Phaser.GameObjects.GameObject[] { return [...this.parts.values(), ...this.builders.map(b => b.root)]; }

  // As the site is seen from this side: x to the lower right, z to the lower left.
  private seen({ x, z }: Place): Place { const a = this.turn * Math.PI / 2, s = Math.round(Math.sin(a)), c = Math.round(Math.cos(a)); return { x: x * c + z * s, z: z * c - x * s }; }
  // Where a place is on the screen, and how deep: as deep as the slices it touches, `half` its width in pixels.
  private spot(q: Place, up: number, half: number, top: number): { x: number; y: number; depth: number } {
    const { rect: r } = this, X = r.x + r.w / 2 + q.x * CELL, Y = r.y + r.h / 2 + q.z * CELL, p = iso(X, Y), across = X - Y, wide = half / (TILE_W / 2);
    let depth = -Infinity;
    for (const s of this.slices) if (s.from < across + wide && s.to > across - wide) depth = Math.max(depth, s.depth);
    return { x: p.x, y: p.y - up * UP, depth: (depth === -Infinity ? r.x + r.w + r.y + r.h - 1 : depth) + top + (X + Y - r.x - r.y) * 1e-4 };
  }

  // down: the old building is still being taken down, and how far that is. seconds: since the site began. add: puts what is new on this side's layer.
  update(p: number, seconds: number, jobs: Jobs, tint: number, add: (o: Phaser.GameObjects.GameObject[]) => void, down?: number): void {
    const { rect: r, turn, design, luck } = this, side = turn % 2, a = r.w / CELL, b = r.h / CELL, [w, d] = side ? [b, a] : [a, b], step = down === undefined ? stepAt(p) : 'down', bowl = BOWLS[design];
    this.used = new Set();
    let machines: Machine[] = [], floor = 0.012;
    if (step === 'digging' || (down ?? 0) > 0.95) machines = digging(w, d, seconds, luck);
    else if (step === 'footing') machines = bowl ? digging(w, d, seconds, luck, { rolls: true }) : jobs.base ? pouring(w, d, jobs.base, seconds) : [];
    else if (step === 'frame' && bowl) { floor = bowl.pitch.up + 0.04; machines = digging(bowl.pitch.w, bowl.pitch.d, seconds, luck, { rolls: true, most: 1 }); }
    for (const [i, m] of machines.entries()) this.machine(i, m, floor, tint, add);
    if (jobs.hoist && step === 'frame') this.part('cage', 'cage:0', jobs.hoist, Math.max(0, jobs.hoist.high - 0.25) * cage(seconds), tint, add);
    this.crew(this.gangs(step, w, d, jobs), seconds, tint, add);
    for (const [key, image] of this.parts) if (!this.used.has(key)) image.setVisible(false);
  }

  private gangs(step: string, w: number, d: number, jobs: Jobs): Gang[] {
    const { design } = this, a = this.rect.w / CELL, b = this.rect.h / CELL, bowl = BOWLS[design], fence = (of: number): Gang => ({ places: alongFence(a, b), of, up: 0.012, seen: true, top: TOP.mid });
    if (step === 'footing' && jobs.base) return [{ places: allOver({ x0: jobs.base.x0 + 0.1, z0: jobs.base.z0 + 0.1, x1: jobs.base.x1 - 0.1, z1: jobs.base.z1 - 0.1 }), of: 4, up: 0.06, seen: false, top: TOP.mid }, fence(2)];
    if (step === 'frame' && bowl) {
      const { w: pw, d: pd, up } = bowl.pitch, z = pd / 2 - 0.25, end = (from: number, to: number): Gang => ({ places: allOver({ x0: from, z0: -z, x1: to, z1: z }), of: 3, up: up + 0.04, seen: false, top: TOP.mid });
      return [end(-pw / 2 + 0.15, -0.85), end(0.95, pw / 2 - 0.15), { ...fence(6), top: TOP.fence }];
    }
    if (step === 'down' && jobs.deck?.spots.length) return [{ places: jobs.deck.spots, of: Math.min(4, jobs.deck.spots.length), up: jobs.deck.up, seen: true, top: TOP.fence }, fence(4)];
    if (step === 'frame' && jobs.deck?.spots.length) return [{ places: jobs.deck.spots, of: Math.min(4, jobs.deck.spots.length), up: jobs.deck.up, seen: false, top: TOP.fence }, fence(3)];
    return [fence(Math.min(8, Math.round((w + d) * 0.6)))];
  }

  private machine(i: number, m: Machine, floor: number, tint: number, add: (o: Phaser.GameObjects.GameObject[]) => void): void {
    const quarter = (way: number) => ((Math.round(way / (Math.PI / 2)) % 4) + 4) % 4, swing = (way: number) => ((Math.round(way / (Math.PI * 2) * SWINGS) % SWINGS) + SWINGS) % SWINGS, at = this.seen(m), key = `${i}:${m.kind}`;
    if (m.kind === 'excavator') {
      this.part(key, `tracks:${quarter(m.way)}`, at, floor, tint, add);
      this.part(key + ':top', `${m.show === 'full' || m.show === 'empty' ? m.show : 'down'}:${swing(m.arm!)}`, at, floor, tint, add, 2e-5);
    } else if (m.kind === 'pump') {
      this.part(key, `pump:${quarter(m.way)}`, at, floor, tint, add);
      this.part(key + ':top', `arm:${swing(m.arm!) & ~1}`, this.seen({ x: m.x + Math.sin(m.way) * PUMP_ARM, z: m.z + Math.cos(m.way) * PUMP_ARM }), floor, tint, add, 5e-3);
    } else this.part(key, `${m.kind === 'tipper' ? `tipper-${m.show}` : m.kind}:${quarter(m.way)}`, at, floor, tint, add);
  }

  private part(key: string, frame: string, at: Place, up: number, tint: number, add: (o: Phaser.GameObjects.GameObject[]) => void, over = 0): void {
    const f = this.sheet.frames[frame];
    if (!f) return;
    let image = this.parts.get(key);
    if (!image) { this.parts.set(key, image = this.scene.add.image(0, 0, this.sheet.key, frame).setScale(1 / SHARP)); add([image]); }
    const [, , w, h, midX, midY] = f, s = this.spot(at, up, 24, TOP.mid);
    if (image.frame.name !== frame) image.setFrame(frame, true, false);
    image.setOrigin(midX / w, midY / h).setPosition(s.x, s.y).setDepth(s.depth + over).setVisible(true);
    shade(image, tint);
    this.used.add(key);
  }

  private crew(gangs: Gang[], seconds: number, tint: number, add: (o: Phaser.GameObjects.GameObject[]) => void): void {
    let n = 0;
    for (const [g, { places, of, up, seen, top }] of gangs.entries()) for (let i = 0; places.length && i < of; i++, n++) {
      let b = this.builders[n];
      if (!b) {
        const member = new CrewMember(this.scene, n, this.id), root = this.scene.add.container(0, 0, [member.sprite]).setScale(SMALL);
        this.builders.push(b = { root, member, dir: 3 });
        add([root]);
      }
      const now = builderAt(places, i, of, seconds, (this.luck + g * 0.31) % 1), at = seen ? now : this.seen(now), s = this.spot(at, up, 5, top), way = now.walks && (seen ? now.walks : this.seen(now.walks));
      if (way) b.dir = facingOf(way.x, way.z, b.dir); else if (now.does !== 'stand' && b.dir !== 3 && b.dir !== 5) b.dir = b.dir < 4 ? 3 : 5; // at work we see their faces
      b.root.setPosition(s.x, s.y).setDepth(s.depth).setVisible(true);
      b.member.show(way ? 'walk' : now.does === 'dig' ? 'tend' : now.does === 'hammer' ? 'hammer' : 'stand', b.dir, i * 0.37);
      shade(b.root, tint);
    }
    for (; n < this.builders.length; n++) this.builders[n]!.root.setVisible(false);
  }

  show(on: boolean): void { if (!on) for (const o of [...this.parts.values(), ...this.builders.map(b => b.root)]) o.setVisible(false); }
  destroy(): void { for (const o of this.objects) o.destroy(); this.parts.clear(); this.builders.length = 0; }
}
