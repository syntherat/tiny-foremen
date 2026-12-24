// The airport's lamps by night (docs/airport.md), as shared/city/airportLights.ts has them. Those on the ground hang in one
// container, or a thousand more things would be put in order every frame; the few high ones stand among the buildings.
import type * as Phaser from 'phaser';
import type { ViewAirport } from '../../shared/city/airportSite.ts';
import { placedAt } from '../../shared/city/airportSite.ts';
import { lightsOf, type Glow } from '../../shared/city/airportLights.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Turn } from '../../shared/city/turned.ts';
import { iso, TILE_W } from '../iso.ts';
import { lampGlow, softDot } from './night.ts';

const HUE: Record<Glow, number> = { white: 0xfff0cc, warm: 0xffc873, yellow: 0xffd23c, red: 0xff4030, green: 0x38f08a, blue: 0x5a90ff, amber: 0xffa21f };
export const UNIT = CELL * TILE_W / Math.SQRT2, HIGH = CELL * TILE_W * Math.sqrt(3 / 8); // pixels a cell's side is long across the screen, and a cell's height
const GROW = 2.3, POOL = 0.42; // a lamp's glow against its size, and how bright the light it throws on the ground is

export function airportLamps(scene: Phaser.Scene, site: ViewAirport, by: Turn, flat: number): { ground: Phaser.GameObjects.Container; high: Phaser.GameObjects.Image[] } | undefined {
  const { ground: level, raw } = site.now ?? {};
  if (!level || raw !== undefined) return undefined;
  const at = placedAt(site), low: Phaser.GameObjects.Image[] = [], high: Phaser.GameObjects.Image[] = [], dot = softDot(scene), pool = lampGlow(scene);
  for (const e of lightsOf(at.airport, level).lamps) {
    const p = by.point(at.tile(e)), q = iso(p.x, p.y), up = (e.up ?? 0) * HIGH;
    const make = (key: string, w: number, h: number, alpha: number, y = 0) => scene.make.image({ x: q.x, y: q.y - y, key }, false).setDisplaySize(w, h).setTint(HUE[e.glow]).setAlpha(alpha).setBlendMode('ADD').setData('light', 1);
    if (e.pool) low.push(make(pool, e.pool * 2 * UNIT, e.pool * UNIT, POOL).setTint(0xffe2b0));
    if (!e.size) continue;
    const wide = e.size * GROW * UNIT;
    if (up > HIGH * 0.2) high.push(scene.add.existing(make(dot, wide, wide, 0, up)).setDepth(p.x + p.y + 0.6)); else low.push(make(dot, wide, wide, 1, 2));
  }
  return { ground: scene.add.container(0, 0, low).setDepth(flat + 0.94).setData('light', 1), high };
}
