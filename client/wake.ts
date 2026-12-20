// The water a ship stirs up as it goes (harbour ships, client/ships.ts, and ships at sea,
// client/vessel.ts), drawn flat on the water under it, every frame. As a real wake looks from above:
//
//   propeller wash    a band of churned, paler water behind the stern, with white foam boiling in it,
//                     streaming away from the ship and spreading and thinning out behind
//   diverging waves   the arms of the V (the Kelvin wake, about 20 degrees either side): not lines
//                     but rows of short curved crests, each set at a slant like feathers, longer and
//                     fainter the further back
//   transverse waves  shallow arcs across the track between the arms, behind the stern
//   bow wave          a white curl peeling off either side of the bow and bending back
//
// All of it grows with `pace` (0: lying still, nothing; 1: full speed: long, bright, waves further apart).

import type * as Phaser from 'phaser';
import type { Point } from '../shared/town.ts';

const FOAM = 0xffffff;
const CHURN = 0xcfeaf3; //   the paler, stirred-up water of the wash
const KELVIN = 0.34; //       radians either side of the track (19.5 degrees)
const FEATHER = 0.6; //       radians a crest is turned outward from its arm

// `at(along, across)`: where a point is on screen, from the ship's middle, in tiles along its
// heading (+ ahead) and across it (+ to its right). `length`: the ship's, in tiles. `t`: seconds,
// for the churning. `alpha`: the ship's own (it fades in and out at the edge of the sea).
export function drawWake(
  g: Phaser.GameObjects.Graphics, at: (along: number, across: number) => Point, length: number, pace: number, t: number, alpha = 1,
): void {
  if (pace < 0.05) return;
  const back = length / 2, beam = Math.min(0.6, length * 0.12);
  const fade = pace * alpha;
  const wave = 0.45 + 0.55 * pace; // tiles between crests: further apart the faster it goes
  const reach = 1.6 + 4.4 * pace; //  tiles the wake runs back from the stern
  const curve = (points: Point[], width: number, color: number, a: number) => {
    if (a <= 0.01) return;
    g.lineStyle(width, color, a).beginPath().moveTo(points[0]!.x, points[0]!.y);
    for (const p of points.slice(1)) g.lineTo(p.x, p.y);
    g.strokePath();
  };

  // The wash's churned band: paler water, widening behind; three soft layers, edges rippling, so it
  // has no hard edge.
  const steps = 12;
  for (const [layer, width] of [[0, 1], [1, 0.72], [2, 0.45]] as const) {
    const band: Point[] = [];
    const edge = (i: number, side: number) => {
      const s = i / steps, ripple = 1 + 0.12 * Math.sin(t * 2.2 + i * 1.9 + side * 1.3 + layer);
      return at(-back - reach * 0.75 * s, side * beam * (0.4 + 1.1 * s) * width * ripple);
    };
    for (let i = 0; i <= steps; i++) band.push(edge(i, 1));
    for (let i = steps; i >= 0; i--) band.push(edge(i, -1));
    g.fillStyle(CHURN, 0.09 * fade).fillPoints(band as Phaser.Math.Vector2[], true); // it reads only x and y
  }

  // Transverse waves: shallow arcs across the track, bowed back, between the arms.
  for (let d = wave; d < reach; d += wave) {
    const half = beam * 0.5 + Math.tan(KELVIN) * d * 0.85;
    const arc: Point[] = [];
    for (let k = -1; k <= 1.001; k += 0.25) arc.push(at(-back - d - 0.18 * d * (1 - k * k) * 0.3, k * half));
    curve(arc, 0.9, FOAM, 0.1 * (1 - d / reach) * fade);
  }

  // Diverging waves: short crests along each arm, slanting outward and back, like feathers; unevenly
  // spaced and sized, in two loose rows (the arm is a band, not a line).
  for (const side of [-1, 1]) {
    let d = wave * 0.4;
    for (let n = 0; d < reach; n++) {
      const seed = n * 12.9898 + side * 78.233;
      const share = d / reach;
      const row = frac(Math.sin(seed) * 43758.5) < 0.5 ? 0 : 1;
      const base = { a: -back - d, b: side * (beam * 0.5 + Math.tan(KELVIN) * d + row * (0.12 + 0.15 * share)) };
      const len = (0.25 + 0.55 * share) * (0.6 + 0.8 * frac(Math.sin(seed * 1.7) * 9631.3)); // tiles
      const dir = { a: -Math.cos(FEATHER), b: side * Math.sin(FEATHER) };
      const wobble = Math.sin(t * 2.4 + n * 1.3) * 0.04;
      const crest: Point[] = [];
      for (let k = 0; k <= 4; k++) {
        const s = (k / 4 - 0.4) * len, bow = Math.sin((k / 4) * Math.PI) * 0.1 * len; // a slight curl
        crest.push(at(base.a + dir.a * s - side * bow * 0.3 + wobble, base.b + dir.b * s + side * bow));
      }
      const bright = 0.55 + 0.45 * frac(Math.sin(seed * 2.3) * 2413.7);
      curve(crest, 1.6 - share * 0.8, FOAM, (0.5 - 0.42 * share) * bright * fade);
      d += wave * (0.35 + 0.5 * frac(Math.sin(seed * 3.1) * 7351.1));
    }
  }

  // The propeller wash: foam boiling out of the stern and streaming away. Each patch is born at the
  // stern at its own moment, drifts back and spreads, swelling and thinning as it goes; dense and
  // bright at the stern, scattered and faint behind.
  const patches = 46, life = 1.6 + 1.4 * pace; // seconds a patch lasts
  for (let i = 0; i < patches; i++) {
    const seed = i * 7.31;
    const d = frac(t / life + frac(Math.sin(seed) * 43758.5)); // 0 at the stern, 1 when it's gone
    const side = frac(Math.sin(seed * 1.9) * 9631.3) * 2 - 1;
    const spread = beam * (0.25 + 1.2 * Math.sqrt(d));
    const across = side * spread + Math.sin(t * 2.7 + seed) * spread * 0.15;
    const c = at(-back + 0.15 - reach * 0.8 * d, across);
    const size = 0.6 + 0.9 * frac(Math.sin(seed * 2.9) * 2413.7);
    const r = (1.2 + 3.6 * d) * size * (0.6 + 0.4 * pace);
    g.fillStyle(FOAM, (1 - d) ** 1.8 * 0.5 * fade).fillEllipse(c.x, c.y, r * 2, r);
  }
  // Right at the stern the water is white with it.
  for (const k of [-1, 0, 1]) {
    const c = at(-back + 0.05, k * beam * 0.3);
    g.fillStyle(FOAM, 0.45 * fade).fillEllipse(c.x, c.y, 5 + 2 * pace, 2.5 + pace);
  }

  // The bow wave: a white curl peeling off each side of the bow and bending back.
  for (const side of [-1, 1]) {
    const curl: Point[] = [];
    for (let k = 0; k <= 5; k++) {
      const s = k / 5;
      curl.push(at(back - 0.05 - s * (0.8 + 0.5 * pace), side * (beam * 0.35 + s * s * (0.35 + 0.3 * pace))));
    }
    curve(curl, 1.8, FOAM, 0.55 * fade);
  }
  g.fillStyle(FOAM, 0.4 * fade).fillCircle(at(back - 0.02, 0).x, at(back - 0.02, 0).y, 1.6);
}

const frac = (n: number) => n - Math.floor(n);
