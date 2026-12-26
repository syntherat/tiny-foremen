// The smoke over the chimneys of the 3D city, as in the pictures (client/city/smoke.ts): only over what is in view.
import * as THREE from 'three';
import { smoking, STACKS, type Stack } from '../../shared/city/chimneys.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Light } from '../../shared/daylight.ts';
import { noise } from '../../shared/noise.ts';
import { EVERY, FROM, GREY, LIFE, shapeOf, WHITE, type Puff } from '../city/smoke.ts';
import { through } from '../city/night.ts';
import { UP_PX } from '../city/turn.ts';
import { FEW } from '../city/overhead.ts';
import { PUFF, PX, type Lights } from './lights.ts';
import type { Stands } from './stands.ts';

type Chimney = { site: string; seed: number; stack: Stack; top: readonly [number, number, number]; puffs: Puff[]; next: number; seen: boolean };

export class Smoke3 {
  private chimneys: Chimney[] = [];
  private readonly worked = new Map<string, number>(); // when an agent last worked there
  private clock = 0;
  private readonly at = new THREE.Vector3();

  setCity(view: CityView): void {
    const old = new Map(this.chimneys.map(c => [c.site + c.top, c]));
    this.chimneys = view.sites.flatMap(({ id, design, rect: r }) => STACKS[design]?.at.map(top => old.get(id + top) ?? { site: id, seed: r.x * 1000 + r.y, stack: STACKS[design]!, top, puffs: [], next: 0, seen: false }) ?? []);
  }

  // right: a step to the right on the screen, on the plan in cells, so long as one of the city's pixels. clock: seconds of the day.
  update(dt: number, lights: Lights, stands: Stands, light: Light, wind: number, busy: ReadonlyMap<string, unknown>, clock: number, x: number, y: number, reach: number, zoom: number, right: THREE.Vector3, closed: (id: string) => boolean): void {
    this.clock += dt;
    for (const id of busy.keys()) this.worked.set(id, this.clock);
    const pace = FEW.matches ? 0.3 : 1, { at } = this;
    for (const c of this.chimneys) {
      const thing = zoom > FROM ? stands.of(c.site)[0] : undefined;
      if (thing) at.set(c.top[0], c.top[1], c.top[2]).applyMatrix4(thing.at);
      if (!thing || Math.hypot(at.x * CELL - x, at.z * CELL - y) > reach + 12 || closed(c.site)) { c.seen = false; c.puffs.length = 0; continue; }
      const now = smoking(c.stack, c.seed, this.clock - (this.worked.get(c.site) ?? -Infinity), clock), add = (age: number, thick: number) => { c.puffs.push({ age, thick, way: Math.random() * 2 - 1 }); };
      // Come into view: it has smoked for a while.
      if (!c.seen) { c.seen = true; if (now) for (let a = LIFE - EVERY; a > 0; a -= EVERY) add(a, now); c.next = EVERY * noise(c.seed, 2, 642); }
      c.next -= dt * pace;
      if (c.next <= 0) { c.next = EVERY * (0.8 + Math.random() * 0.4); if (now) add(0, now); }
      const colour = through(c.stack.steam ? WHITE : GREY, light.tint);
      c.puffs = c.puffs.filter(p => {
        p.age += dt * pace;
        if (p.age >= LIFE) return false;
        const { x: over, y: up, size, alpha } = shapeOf(p, c.stack.big, wind);
        lights.add(PUFF, at.x + right.x * over, at.y - up / UP_PX, at.z + right.z * over, size / PX, colour, alpha, 0);
        return true;
      });
    }
  }
}
