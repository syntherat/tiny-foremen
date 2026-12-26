// What there is to see of a small emergency in the 3D city (shared/city/emergencies.ts says what happens): the people, a
// litter bin that burns, the hose and its water, steam from a bonnet. The vehicles come with the traffic. As in the pictures
// (client/city/emergency.ts) nothing is kept: every picture is worked out from the clock.
import * as THREE from 'three';
import { figures, seen, spotOf, work, type Emergency, type Figure } from '../../shared/city/emergencies.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Pose } from '../../shared/city/traffic.ts';
import { noise } from '../../shared/noise.ts';
import type { Point } from '../../shared/town.ts';
import { through } from '../city/night.ts';
import { UP_PX } from '../city/turn.ts';
import { GLOW, PUFF, PX, SOFT, type Lights } from './lights.ts';
import { Shape, SOLID } from './solids.ts';

const HANDS = 10, BIN = 7; //     the city's pixels up: where the hose is held, and the rim of the bin
const HOSE = 0xb23a2c, WATER = 0xcfeaf7, THICK = 0.011, PARTS = 12, ROUND = 14; // THICK: half the hose, in cells

// A green litter bin, with its ribs and a dark mouth.
function binOf(): THREE.BufferGeometry {
  const s = new Shape(), foot = 0.047, rim = 0.06, high = 0.13;
  const ring = (r: number, y: number) => Array.from({ length: ROUND + 1 }, (_, i): [number, number, number] => { const a = i / ROUND * Math.PI * 2; return [Math.sin(a) * r, y, Math.cos(a) * r]; });
  const wall = (low: ReturnType<typeof ring>, top: ReturnType<typeof ring>, hue: (i: number) => number) => { for (let i = 0; i < ROUND; i++) s.quad(low[i]!, low[i + 1]!, top[i + 1]!, top[i]!, hue(i)); };
  wall(ring(foot, 0), ring(rim, high), i => i % 2 ? 0x3b7552 : 0x347049);
  wall(ring(rim, high), ring(rim * 0.8, high + 0.008), () => 0x5b9b72);
  wall(ring(rim * 0.8, high + 0.008), ring(0.001, high - 0.004), () => 0x1c211f);
  return s.geometry();
}

export class Trouble3 {
  readonly group = new THREE.Group();
  private readonly bin = new THREE.Mesh(binOf(), SOLID);
  private readonly hose: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  people: Figure[] = []; // for people.ts to draw
  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((PARTS + 1) * 6), 3));
    g.setIndex(Array.from({ length: PARTS }, (_, i) => [0, 1, 2, 2, 1, 3].map(k => i * 2 + k)).flat());
    this.hose = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: HOSE, transparent: true, side: THREE.DoubleSide }));
    for (const m of [this.bin, this.hose]) { m.frustumCulled = false; m.visible = false; this.group.add(m); }
  }

  // broken: how the car stands that broke down. right: a step to the right on the screen, on the plan in cells, so long as one of the city's pixels.
  update(e: Emergency | undefined, clock: number, near: (p: Point) => boolean, broken: Pose | undefined, lights: Lights, right: THREE.Vector3, tint: number, glow: number): void {
    this.people = []; this.bin.visible = this.hose.visible = false;
    if (!e || !near(spotOf(e))) return;
    const whole = seen(e, clock), { done, busy } = work(e, clock), at = spotOf(e), spot = new THREE.Vector3(at.x / CELL, 0, at.y / CELL);
    this.people = figures(e, clock);
    // A light or a cloud, so many of the city's pixels to the right of a place, and up.
    const dot = (kind: number, from: THREE.Vector3, over: number, up: number, wide: number, high: number, colour: number, day: number, dark = 0) => { lights.add(kind, from.x + right.x * over, from.y + up / UP_PX, from.z + right.z * over, wide / PX, colour, day, dark, undefined, high / PX); };
    // Little clouds that rise, grow and thin out.
    const puffs = (from: THREE.Vector3, up: number, many: number, pace: number, rise: number, alpha: number, colour: number) => {
      if (alpha < 0.02) return;
      for (let i = 0; i < many; i++) { const turn = clock * pace + i / many, t = turn % 1, luck = noise(i, Math.floor(turn), 78); dot(PUFF, from, (luck - 0.5) * 5 + t * t * rise * 0.3, up + t * rise, rise * (0.13 + 0.38 * t), rise * (0.12 + 0.34 * t), through(colour, tint), alpha * Math.min(1, t * 6) * (1 - t)); }
    };
    if (e.kind === 'fire') {
      const burns = Math.min(1, (clock - e.began) / 3) * (1 - done) * (e.stage === 'over' ? whole : 1), smoke = Math.max(burns, done > 0 ? 0.55 * whole : 0);
      this.bin.position.copy(spot); this.bin.scale.setScalar(Math.max(0.01, whole)); this.bin.visible = whole > 0.02;
      puffs(spot, BIN + 6 * burns, 9, 0.34, 64, smoke * 0.62, done > 0.3 ? 0xd9dcde : 0x5d5f63);
      this.fire(burns, clock, (...a) => dot(a[0], spot, ...a.slice(1) as [number, number, number, number, number, number, number]), glow);
      const crew = this.people.find(f => f.sheet === 'porters'); if (crew) this.water(e, crew, spot, right, busy, clock, dot);
    }
    if (broken && e.stage !== 'over' && done < 0.7) puffs(new THREE.Vector3((broken.at.x + broken.way.x * 0.42) / CELL, 0, (broken.at.y + broken.way.y * 0.42) / CELL), 6, 6, 0.55, 26, 0.6 * whole, 0xf3f5f6);
  }

  private fire(burns: number, clock: number, dot: (kind: number, over: number, up: number, wide: number, high: number, colour: number, day: number, dark: number) => void, glow: number): void {
    if (burns < 0.02) return;
    const size = 34 + 5 * Math.sin(clock * 11) + glow * 60; dot(GLOW, 0, BIN - 2, size, size * 0.62, 0xff8a30, burns * 0.18, burns * 0.4);
    for (let i = 0; i < 7; i++) {
      const t = (clock * (1.1 + 0.25 * noise(i, 1, 77)) + i / 7) % 1, k = Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.12)) * (0.45 + 0.55 * burns), x = (noise(i, 2, 77) - 0.5) * 6 + Math.sin(clock * 7 + i) * 0.9, alpha = Math.min(1, burns * 1.4) * (1 - t * 0.5);
      const up = BIN - 1 + t * 19 * (0.4 + 0.6 * burns), wide = 12 * k * (1 - t * 0.55), high = 17 * k * (1 - t * 0.3), hue = t < 0.3 ? 0xffe27a : t < 0.62 ? 0xff9a2a : 0xe8481f;
      dot(PUFF, x * (1 - t * 0.6), up, wide, high, hue, alpha, 0); dot(SOFT, x * (1 - t * 0.6), up, wide * 0.8, high * 0.8, hue, alpha * 0.5, 0);
    }
  }

  // The hose from the engine to whoever holds it, and the water from there onto the fire.
  private water(e: Emergency, crew: Figure, fire: THREE.Vector3, right: THREE.Vector3, busy: boolean, clock: number, dot: (kind: number, from: THREE.Vector3, over: number, up: number, wide: number, high: number, colour: number, day: number) => void): void {
    const { mid, way, to } = e, { hose } = this, p = hose.geometry.getAttribute('position') as THREE.BufferAttribute;
    const reel = new THREE.Vector3((mid.x - way.x * 0.75 + to.x * 1.02) / CELL, 5 / UP_PX, (mid.y - way.y * 0.75 + to.y * 1.02) / CELL), hands = new THREE.Vector3(crew.at.x / CELL, HANDS / UP_PX, crew.at.y / CELL);
    // Down from the reel, over the ground, and up into the hands: always as wide as it is thick.
    const at = (t: number) => new THREE.Vector3(reel.x + (hands.x - reel.x) * t, 0.012 + reel.y * (1 - t) ** 6 + hands.y * Math.max(0, (t - 0.7) / 0.3) ** 2, reel.z + (hands.z - reel.z) * t);
    const eye = new THREE.Vector3(-right.z, 0, right.x).normalize().multiplyScalar(-Math.SQRT2).setY(1).normalize(), side = new THREE.Vector3();
    for (let i = 0; i <= PARTS; i++) { const q = at(i / PARTS); side.copy(at(Math.min(1, (i + 0.5) / PARTS))).sub(at(Math.max(0, (i - 0.5) / PARTS))).cross(eye).setLength(THICK); p.setXYZ(i * 2, q.x + side.x, q.y + side.y, q.z + side.z); p.setXYZ(i * 2 + 1, q.x - side.x, q.y - side.y, q.z - side.z); }
    p.needsUpdate = true; hose.material.opacity = crew.seen; hose.material.color.setHex(HOSE); hose.visible = true;
    if (!busy) return;
    for (let i = 0; i < 26; i++) {
      const turn = clock * 2.6 + i / 26, t = turn % 1, spread = (noise(i, Math.floor(turn), 79) - 0.5) * 5 * t;
      dot(PUFF, new THREE.Vector3(hands.x + (fire.x - hands.x) * t, 0, hands.z + (fire.z - hands.z) * t), 0, HANDS + (BIN - HANDS) * t + Math.sin(t * Math.PI) * 7 - spread, 4.5 + 2.4 * t, 4 + 1.6 * t, WATER, 0.95);
    }
  }
}
