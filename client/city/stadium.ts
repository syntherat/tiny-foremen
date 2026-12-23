// The lights of a stadium while a match or a concert is on after dark (docs/events.md): a glow at every lamp, and
// their light on the grass; and whoever is inside (audience.ts), by day too. Which stadiums, and where their lamps are: shared/city/crowds.ts.
import * as Phaser from 'phaser';
import { ahead, LAMPS, type Draw } from '../../shared/city/crowds.ts';
import { BOWLS, grassOf, seatsOf, seenAt } from '../../shared/city/stands.ts';
import type { CityView, ViewSite } from '../../shared/city/view.ts';
import type { Light } from '../../shared/daylight.ts';
import { iso, TILE_W } from '../iso.ts';
import { Inside, type Screen3, type Standing3 } from './audience.ts';
import { softDot } from './night.ts';
import type { Picture } from './pictures.ts';
import type { Side } from './side.ts';
import type { Puffed } from './smoke.ts';

const WHITE = 0xf4f8ff, GRASS = 0xdcffd0, SOON = 4; // seconds till they are all on, or off
const LAWN = 4; // the light on the grass is this many times coarser than the stadium's picture
const HALO = 46, CORE = 15; // pixels
const AHEAD = [0.55, 0.2], SINK = [9, 3]; // cells in front of a lamp, and pixels under it, where its glow is: seen from behind, and from before
type Lit = { site: Pick<ViewSite, 'id' | 'rect' | 'design'>; on: number; lamps: Phaser.GameObjects.Image[]; pool: Phaser.GameObjects.Image };

export class Stadiums {
  private readonly scene: Phaser.Scene;
  private view: CityView;
  private readonly lit = new Map<string, Lit>();
  private readonly inside = new Map<string, Inside>();
  private side?: Side;

  constructor(scene: Phaser.Scene, view: CityView) { this.scene = scene; this.view = view; }

  setCity(view: CityView): void {
    this.view = view;
    for (const [id, l] of this.lit) if (!view.sites.some(s => s.id === id && s.design === l.site.design)) this.drop(id, l);
    for (const id of this.inside.keys()) if (!view.sites.some(s => s.id === id)) this.leave(id);
  }
  // Onto the side in view: a side takes what is on it when it goes.
  onto(side: Side): void {
    if (side === this.side) return;
    this.side = side;
    side.take([...[...this.lit.values()].flatMap(l => [l.pool, ...l.lamps]), ...[...this.inside.values()].flatMap(i => i.objects)]);
  }

  update(dt: number, side: Side, camera: Phaser.Cameras.Scene2D.Camera, { glow }: Light, draws: readonly Draw[], now: Date): void {
    this.onto(side);
    for (const d of draws) {
      const design = this.view.sites.find(s => s.id === d.site)?.design;
      if (!design || !BOWLS[design]) continue;
      const had = this.inside.get(d.site), inside = had?.design === design ? had : new Inside(this.scene, d.site, design);
      if (had !== inside) { had?.destroy(); this.inside.set(d.site, inside); }
      // By the second, also between two looks at who comes.
      const minute = (now.getTime() - d.starts) / 6e4;
      inside.update(side, camera, { ...d.show, minute });
    }
    for (const id of this.inside.keys()) if (!draws.some(d => d.site === id)) this.leave(id);
    for (const { site: id } of draws) if (!this.lit.has(id)) { const site = this.view.sites.find(s => s.id === id); if (site && LAMPS[site.design]) this.light(site, side); }
    for (const [id, l] of this.lit) {
      const on = draws.some(d => d.site === id), { at, pitch } = LAMPS[l.site.design]!, lamp = LAMPS[l.site.design]!;
      l.on = Math.max(0, Math.min(1, l.on + (on ? dt : -dt) / SOON));
      if (!on && !l.on) { this.drop(id, l); continue; }
      const shine = l.on * glow, middle = shine > 0.01 ? side.structures.topOf(id, [0, pitch.up, 0]) : undefined;
      at.forEach((spot, i) => {
        const p = middle && side.structures.topOf(id, spot), halo = l.lamps[i * 2]!, core = l.lamps[i * 2 + 1]!, to = p && side.structures.topOf(id, ahead(lamp, spot, 1));
        if (!p || !to) { halo.setVisible(false); core.setVisible(false); return; }
        // Lamps are bright only for who they point at. From behind there is just their glow, out over the pitch.
        const dx = to.x - p.x, dy = (to.y - p.y) * 2, at = dy / Math.hypot(dx, dy), seen = Math.max(0, Math.min(1, at * 3)), { size } = p, far = AHEAD[0]! + (AHEAD[1]! - AHEAD[0]!) * seen, sink = SINK[0]! + (SINK[1]! - SINK[0]!) * seen, depth = side.structures.before(id, p.x + dx * far, HALO * size / 2 + 2) + 0.36;
        halo.setVisible(true).setPosition(p.x + dx * far, p.y + dy / 2 * far + sink * size).setDisplaySize(HALO * size, HALO * size).setAlpha(shine * (0.24 + 0.26 * seen) * p.alpha).setDepth(depth);
        core.setVisible(seen > 0).setPosition(p.x, p.y).setDisplaySize(CORE * size, CORE * size).setAlpha(shine * seen * p.alpha).setDepth(depth);
      });
      // Their light on the grass: only where the grass can be seen.
      const p = middle && side.structures.pictureOf(id);
      l.pool.setVisible(!!p);
      if (p) l.pool.setTexture(this.lawn(p.name, l.site.design, p)).setPosition(p.left, p.top).setScale(LAWN / p.sharp).setAlpha(shine * 0.85 * p.alpha).setDepth(side.structures.before(id, middle.x, (pitch.w + pitch.d) * 12) + 0.0005);
    }
  }

  // One picture for each side of a stadium: every spot of its pitch that can be seen, bright.
  private lawn(name: string, design: string, { info }: { info: Picture }): string {
    const key = 'lawn-' + name, { textures } = this.scene;
    if (textures.exists(key)) return key;
    const t = textures.createCanvas(key, Math.ceil(info.width / LAWN), Math.ceil(info.height / LAWN))!, c = t.context, turn = Number(name.slice(name.lastIndexOf('-') + 1)), seats = seatsOf(design).length, r = 13 * 2 / LAWN;
    grassOf(design).forEach(({ x, up, z }, i) => {
      if (!info.seen || !seenAt(info.seen, seats + i)) return;
      for (let n = turn; n > 0; n--) [x, z] = [z, -x];
      const by = iso(x * 3, z * 3), px = (info.originX + by.x * 2) / LAWN, py = (info.originY + (by.y - up * 3 * TILE_W * Math.sqrt(3 / 8)) * 2) / LAWN, g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.setTransform(1, 0, 0, 0.5, px, py); c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2);
    });
    t.refresh();
    return key;
  }

  private light(site: Lit['site'], side: Side): void {
    const make = (tint: number) => this.scene.add.image(0, 0, softDot(this.scene)).setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setData('light', 1).setVisible(false);
    const l: Lit = { site, on: 0, pool: make(GRASS).setOrigin(0), lamps: LAMPS[site.design]!.at.flatMap(() => [make(WHITE), make(WHITE)]) };
    this.lit.set(site.id, l);
    side.take([l.pool, ...l.lamps]);
  }
  private drop(id: string, l: Lit): void { for (const o of [l.pool, ...l.lamps]) o.destroy(); this.lit.delete(id); }

  private leave(id: string): void { this.inside.get(id)?.destroy(); this.inside.delete(id); }

  // Who is inside, and the big screens, for the live turn.
  standing(side: Side): Standing3[] { return [...this.inside.values()].flatMap(i => i.standing(side)); }
  screens(side: Side, { glow }: Light): Screen3[] { return [...this.inside].flatMap(([id, i]) => [i.screen(side) ?? [], i.lawn(side, glow * (this.lit.get(id)?.on ?? 0) * 0.17) ?? []].flat()); }
  // The lamps as they shine now, for the live turn.
  cards({ glow }: Light, side: Side): Puffed[] {
    return [...this.lit.values()].flatMap(l => LAMPS[l.site.design]!.at.flatMap(spot => {
      const p = glow * l.on > 0.01 ? side.structures.topOf(l.site.id, spot) : undefined, to = p && side.structures.topOf(l.site.id, ahead(LAMPS[l.site.design]!, spot, 0.3));
      if (!p || !to) return [];
      const at = side.by.back(p.tile), on = side.by.back(to.tile);
      return [{ at, up: p.up, dx: 0, dy: 0, size: CORE * 1.4 * p.size, alpha: glow * l.on, colour: WHITE, faces: { x: on.x - at.x, y: on.y - at.y } }];
    }));
  }
}
