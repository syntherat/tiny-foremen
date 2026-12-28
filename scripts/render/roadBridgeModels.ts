// Road bridges between islands (docs/sea.md): seven kinds, in tiles, along +x from 0, the
// water at y 0. The deck climbs from the street on one shore and comes down to the street on the other, high enough
// in the middle for boats. Lanes are where the cities' cars drive (LANE, shared/city/lanes.ts).
import * as THREE from 'three';
import { materialOf } from './carModels.ts';
import { deckAt, LEAF, roadBridgeLamps, TOWER, type RoadBridgeKind } from '../../shared/city/roadBridges.ts';

export type RoadBridge = { kind: RoadBridgeKind; long: number; wet: [number, number]; body?: [number, number]; rise: number; paint: number; climb?: number; open?: number; bars?: number; red?: boolean; part?: { from: number; to: number; moves: boolean }; car?: (k: number) => THREE.Group; cars?: number }; // climb: tiles it takes to its full height, from either end

const ASPHALT = 0x737170, LINE = 0xf1efe4, PATH = 0xd0cece, KERB = 0x9a9894, CONCRETE = 0xd2cfc6, PALE = 0xe9e6dd, FOOT = 0xb9b5aa, CABLE = 0xf3f3ee;
const ROAD = 0.95, EDGE = 1.42, THICK = 0.3, LANE = 0.45; // from the middle: where the road ends, and the deck; the deck's edge; where cars drive
export const STREET = 0.03; // how high the streets' road lies: the bridge's own starts level with it, so no edge shows where they meet
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
type V = [number, number, number]; // along, up, beside

export function roadBridge({ kind, long, wet, body = wet, rise, paint, car, cars = 6, climb = Math.min(long * 0.46, rise / 0.075), open = 0, bars = open > 0 ? 1 : 0, red = bars > 0, part }: RoadBridge): THREE.Group { // open: how far an opening bridge's two leaves are up, 0 to 1; bars: how far its barriers are down; red: its lights; part: only this stretch, and only what moves there or what doesn't
  const g = new THREE.Group(), parts = new Map<number, number[]>();
  const top = (s: number) => deckAt({ long, rise, climb }, s);
  // The two leaves of an opening bridge: what lies on one turns up with it, about its foot.
  const middle = (body[0] + body[1]) / 2, lifts = (s: number) => kind === 'opening' && Math.abs(s - middle) < LEAF;
  let arms = false; // it draws the barriers now
  const skips = (s: number) => !!part && (s < part.from - 1.5 || s > part.to + 1.5 || (arms || lifts(s)) !== part.moves);
  const lift = ([s, y, z]: V): V => {
    if (!open || !lifts(s)) return [s, y, z];
    const e = s < middle ? 1 : -1, foot = middle - e * LEAF, h = top(foot), a = open * 1.2, u = (s - foot) * e, v = y - h;
    return [foot + e * (u * Math.cos(a) - v * Math.sin(a)), h + u * Math.sin(a) + v * Math.cos(a), z];
  };
  const quad = (a: V, b: V, c: V, d: V, color: number) => { const m = [(a[0] + c[0]) / 2, 0, 0] as V; if (skips(m[0])) return; if (open && lifts(m[0])) { const e = m[0] < middle ? -1e-6 : 1e-6; [a, b, c, d] = [a, b, c, d].map(([s, y, z]) => lift([Math.abs(s - middle) >= LEAF ? middle + Math.sign(s - middle) * (LEAF - 1e-6) : Math.abs(s - middle) < 1e-6 ? middle + e : s, y, z])) as [V, V, V, V]; } let list = parts.get(color); if (!list) parts.set(color, (list = [])); for (const p of [a, b, c, a, c, d]) list.push(...p); };
  const bar = (a: V, b: V, r: number, color: number, r2 = r): void => {
    // A long cable in lengths, so each can go with the piece of the bridge it hangs over.
    const n = Math.ceil(Math.abs(b[0] - a[0]) / 3);
    if (n > 1) { const at = (k: number): V => [0, 1, 2].map(i => a[i]! + (b[i]! - a[i]!) * k / n) as V; for (let k = 0; k < n; k++) bar(at(k), at(k + 1), r, color, r2); return; }
    if (skips((a[0] + b[0]) / 2)) return;
    const p = new THREE.Vector3(...lift(a)), q = new THREE.Vector3(...lift(b)), m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, p.distanceTo(q), r > 0.06 ? 10 : 5), materialOf(color));
    m.position.copy(p).add(q).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize()); g.add(m);
  };
  // A square beam between two places, upright sides.
  const beam = (a: V, b: V, wide: number, high: number, color: number) => {
    if (skips((a[0] + b[0]) / 2)) return;
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), m = new THREE.Mesh(new THREE.BoxGeometry(wide, high, p.distanceTo(q)), materialOf(color));
    m.position.copy(p).add(q).multiplyScalar(0.5); m.lookAt(q); g.add(m);
  };
  const block = (s: number, w: number, d: number, low: number, high: number, color: number, z = 0, lean = 1) => { if (skips(s)) return; const q = new THREE.CylinderGeometry(Math.SQRT1_2 * lean, Math.SQRT1_2, high - low, 4).rotateY(Math.PI / 4).toNonIndexed(), m = new THREE.Mesh(q, materialOf(color)); q.computeVertexNormals(); m.scale.set(w, 1, d); m.position.set(s, (low + high) / 2, z); g.add(m); };

  // ---------- the deck ----------
  const steel = kind === 'arch' || kind === 'truss', skin = steel ? shade(paint, 0.92) : CONCRETE;
  // A deep girder is deepest over its piers.
  const m0 = body[0], m1 = body[1], over = m1 - m0, spans = kind === 'beam' ? Math.max(2, Math.round(over / 6.5)) : kind === 'girder' ? Math.max(3, 2 * Math.round(over / 24) + 1) : 0;
  const deep = (s: number) => kind === 'girder' && s > m0 && s < m1 ? THICK + 0.95 * Math.abs(Math.cos((s - m0) / (over / spans) * Math.PI)) ** 3 * Math.min(1, top(s) / 1.6) : THICK;
  const each = 0.5;
  const cuts = [...Array.from({ length: Math.ceil(long / each - 1e-6) }, (_, i) => i * each), long, ...kind === 'opening' ? [middle - LEAF, middle, middle + LEAF] : []].sort((p, q) => p - q).filter((s, i, all) => !i || s - all[i - 1]! > 1e-6); // a leaf ends right at its foot
  for (const [i, s] of cuts.slice(0, -1).entries()) {
    const t = cuts[i + 1]!, a = top(s), b = top(t), strip = (z0: number, z1: number, up: number, color: number, low = 0) => { const p = Math.max(a, low) + up, q = Math.max(b, low) + up; quad([s, p, z0], [s, p, z1], [t, q, z1], [t, q, z0], color); };
    strip(-ROAD, ROAD, 0, ASPHALT, STREET);
    for (const e of [-1, 1]) {
      strip(e * ROAD, e * EDGE, 0.07, PATH); strip(e * (ROAD - 0.03), e * (ROAD + 0.05), 0.072, KERB); strip(e * (ROAD - 0.13), e * (ROAD - 0.09), 0.006, LINE, STREET);
      quad([s, a + 0.07, e * EDGE], [t, b + 0.07, e * EDGE], [t, Math.max(0, b - deep(t)), e * EDGE], [s, Math.max(0, a - deep(s)), e * EDGE], skin);
      if (a < 0.2) continue; // level with the street: nothing to fall from
      quad([s, a + 0.34, e * EDGE], [t, b + 0.34, e * EDGE], [t, b + 0.3, e * EDGE], [s, a + 0.3, e * EDGE], steel ? paint : PALE); // the rail
      bar([s, a, e * EDGE], [s, a + 0.33, e * EDGE], 0.018, steel ? paint : PALE);
    }
    if (Math.floor(s / 1) % 2 === 0) strip(-0.025, 0.025, 0.006, LINE, STREET);
    quad([s, Math.max(0, a - deep(s)), -EDGE], [t, Math.max(0, b - deep(t)), -EDGE], [t, Math.max(0, b - deep(t)), EDGE], [s, Math.max(0, a - deep(s)), EDGE], shade(CONCRETE, 0.6));
  }
  for (const s of roadBridgeLamps({ long, kind, body })) for (const e of [-1, 1]) { const y = top(s) + 0.07; bar([s, y, e * 1.3], [s, y + 1.5, e * 1.3], 0.03, 0x6b7280); bar([s, y + 1.5, e * 1.3], [s, y + 1.56, e * 0.78], 0.024, 0x6b7280); block(s, 0.09, 0.26, y + 1.5, y + 1.56, 0xfff2c0, e * 0.72); }
  // The ways up on land: a bank between stone walls while it's low, then columns.
  const LOW = 1.1;
  for (const [a, b] of [[0, m0], [m1, long]] as const) for (let s = a; s < b; s += 1) { const t = Math.min(b, s + 1); if (Math.min(top(s), top(t)) < LOW) for (const e of [-1, 1]) quad([s, top(s) - 0.05, e * (EDGE + 0.04)], [t, top(t) - 0.05, e * (EDGE + 0.04)], [t, 0, e * (EDGE + 0.04)], [s, 0, e * (EDGE + 0.04)], FOOT); }
  for (const [a, b] of [[0, m0], [m1, long]] as const) for (let s = a + 3; s < b - 2; s += 6) if (top(s) >= LOW + 0.1) { for (const z of [-0.7, 0.7]) bar([s, 0, z], [s, top(s) - THICK, z], 0.2, CONCRETE); block(s, 0.5, 2.5, top(s) - THICK - 0.2, top(s) - THICK, CONCRETE); }
  for (const s of wet) if (top(s) < LOW + 0.6 && top(s) > 0.35) block(s, 1.1, EDGE * 2 + 0.5, 0, top(s) - 0.12, shade(FOOT, 1.05));

  const pier = (s: number, w = 0.7, wide = 2.2) => { block(s, w + 0.8, wide + 0.9, -0.05, 0.22, FOOT); block(s, w, wide, 0.2, top(s) - deep(s), CONCRETE, 0, 0.86); };
  const evenly = (a: number, b: number, n: number) => Array.from({ length: Math.max(0, n - 1) }, (_, i) => a + (b - a) * (i + 1) / n);

  if (kind === 'beam') for (const s of evenly(m0, m1, spans)) { block(s, 1.2, 3, -0.05, 0.2, FOOT); for (const z of [-0.75, 0.75]) bar([s, 0.2, z], [s, top(s) - THICK - 0.16, z], 0.2, CONCRETE); block(s, 0.5, 2.6, top(s) - THICK - 0.22, top(s) - THICK, CONCRETE); }
  if (kind === 'girder') for (const s of evenly(m0, m1, spans)) pier(s, 0.8, 1.9);

  if (kind === 'opening') { // two leaves on painted girders, each turning up at its own pair of stone towers; the rest on piers
    const STONE = 0xcfc8b8, LOW_STONE = 0xb7af9e, ROOF = shade(paint, 0.9), GLASSY = 0x6fa3bd, TALL = 4.6, a = middle - LEAF, b = middle + LEAF;
    for (const [from, to] of [[m0, a - 3], [b + 3, m1]] as const) for (const s of evenly(from, to, Math.max(1, Math.round((to - from) / 9)))) pier(s, 0.8, 1.9);
    for (const [foot, e] of [[a, 1], [b, -1]] as const) {
      const s = foot - e * TOWER.back, y = top(s), wide = EDGE + 0.95;
      block(s, 4.4, wide * 2 + 2.2, -0.05, 0.45, FOOT); block(s, 2.9, wide * 2 + 1.3, 0.4, y - 0.12, STONE); block(s, 3.1, wide * 2 + 1.5, y - 0.42, y - 0.24, LOW_STONE);
      for (const z of [-wide, wide]) {
        const w = 1.5;
        block(s, w, w, y - 0.12, y + TALL, STONE, z); // the tower, its corners, bands, windows and roof
        for (const h of [0.12, TALL * 0.5, TALL - 0.1]) block(s, w + 0.2, w + 0.2, y + h, y + h + 0.16, LOW_STONE, z);
        for (const [h, high] of [[0.75, 1.1], [TALL * 0.5 + 0.55, 1.15]] as const) for (const o of [-0.3, 0.3]) {
          for (const side of [-1, 1]) { block(s + o, 0.3, 0.04, y + h, y + h + high, GLASSY, z + side * (w / 2 + 0.01)); block(s + side * (w / 2 + 0.01), 0.04, 0.3, y + h, y + h + high, GLASSY, z + o); }
        }
        if (skips(s)) continue;
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 1.22, 1.5, 4).rotateY(Math.PI / 4).toNonIndexed(), materialOf(ROOF)); roof.geometry.computeVertexNormals(); roof.position.set(s, y + TALL + 0.8, z); g.add(roof);
        bar([s, y + TALL + 1.45, z], [s, y + TALL + 2, z], 0.03, LOW_STONE);
      }
      // The leaf's girders, deep at its foot, with ribs between them.
      const n = 6, x = (i: number) => foot + e * (0.05 + (LEAF - 0.1) * i / n), under = (i: number) => top(x(i)) - 0.36 - 0.75 * (1 - i / n) ** 1.4;
      for (let i = 0; i < n; i++) for (const z of [-1.12, 0, 1.12]) for (const o of [-0.09, 0.09]) quad([x(i), top(x(i)) - THICK, z + o], [x(i + 1), top(x(i + 1)) - THICK, z + o], [x(i + 1), under(i + 1), z + o], [x(i), under(i), z + o], paint);
      for (let i = 0; i < n; i++) for (const z of [-1.12, 0, 1.12]) quad([x(i), under(i), z - 0.14], [x(i + 1), under(i + 1), z - 0.14], [x(i + 1), under(i + 1), z + 0.14], [x(i), under(i), z + 0.14], shade(paint, 0.8));
      for (let i = 1; i <= n; i++) bar([x(i) - e * 0.02, top(x(i)) - 0.42, -1.2], [x(i) - e * 0.02, top(x(i)) - 0.42, 1.2], 0.07, shade(paint, 0.85));
      // A barrier for each side of the road, and a red light, in front of the towers.
      const stop = foot - e * 3.6, h = top(stop) + 0.07; arms = true;
      for (const z of [-1.18, 1.18]) {
        block(stop, 0.22, 0.22, h, h + 0.42, 0x6b7280, z); const angle = 1.457 * (1 - bars), far = 1.057 + 0.043 * bars, tip: V = [stop, h + 0.4 + Math.sin(angle) * far, z - Math.sign(z) * Math.cos(angle) * far];
        for (let k = 0; k < 5; k++) { const at = (t: number): V => [stop, h + 0.4 + (tip[1] - h - 0.4) * t, z + (tip[2] - z) * t]; bar(at(k / 5), at((k + 1) / 5), 0.045, k % 2 ? 0xc8372d : 0xf3efe6); }
        block(stop - e * 0.3, 0.16, 0.2, h + 0.75, h + 1.2, 0x3f434a, z); bar([stop - e * 0.3, h, z], [stop - e * 0.3, h + 0.8, z], 0.035, 0x6b7280); block(stop - e * 0.4, 0.05, 0.13, red ? h + 1 : h + 0.8, red ? h + 1.13 : h + 0.93, red ? 0xff4a3a : 0x4cd07c, z);
      }
      arms = false;
    }
  }
  if (kind === 'arch') { // steel ribs over the deck, leaning together, the deck hung from crossed rods
    const n = Math.max(1, Math.round(over / 34)), w = over / n;
    for (const s of evenly(m0, m1, n)) pier(s, 1.4, 2.8);
    for (let k = 0; k < n; k++) {
      const a = m0 + w * k + 0.7, b = a + w - 1.4, high = Math.min(7.5, (b - a) * 0.2), p = 26, x = (i: number) => a + (b - a) * i / p, up = (i: number) => high * (1 - (2 * i / p - 1) ** 2), rib = (i: number, e: number): V => [x(i), top(x(i)) + 0.05 + up(i), e * (EDGE + 0.08 - 0.75 * up(i) / high)];
      for (const e of [-1, 1]) {
        for (let i = 0; i < p; i++) beam(rib(i, e), rib(i + 1, e), 0.24, 0.34, paint);
        for (let i = 2; i < p - 1; i++) for (const q of [-2.2, 2.2]) { const foot = Math.min(p - 0.6, Math.max(0.6, i + q)); bar([x(foot), top(x(foot)) + 0.05, e * EDGE], rib(i, e), 0.016, CABLE); }
      }
      for (let i = 5; i <= p - 5; i += 2) beam(rib(i, -1), rib(i, 1), 0.14, 0.16, paint);
    }
  }
  if (kind === 'truss') { // a steel cantilever: tallest over its two piers, one long span between them
    const a = m0 + 0.6, b = m1 - 0.6, t0 = a + (b - a) * 0.25, t1 = b - (b - a) * 0.25, p = 2 * Math.round((b - a) / 5), x = (i: number) => a + (b - a) * i / p;
    pier(t0, 1.5, 3); pier(t1, 1.5, 3);
    const high = (s: number) => 1.5 + 3.1 * Math.max(0, 1 - Math.abs(s - t0) / ((b - a) * 0.25)) ** 1.35 + 3.1 * Math.max(0, 1 - Math.abs(s - t1) / ((b - a) * 0.25)) ** 1.35, up = (i: number): number => top(x(i)) + (i === 0 || i === p ? 0.05 : high(x(i)));
    for (const e of [-1, 1]) for (let i = 0; i < p; i++) {
      const z = e * (EDGE + 0.1), lo = (k: number): V => [x(k), top(x(k)) + 0.02, z], hi = (k: number): V => [x(k), up(k), z];
      beam(lo(i), lo(i + 1), 0.16, 0.2, paint); beam(hi(i), hi(i + 1), 0.18, 0.2, paint);
      if (i) beam(lo(i), hi(i), 0.12, 0.12, paint);
      if (i && i < p - 1) i % 2 ? beam(lo(i), hi(i + 1), 0.09, 0.09, shade(paint, 0.85)) : beam(hi(i), lo(i + 1), 0.09, 0.09, shade(paint, 0.85));
    }
    for (let i = 1; i < p; i++) { beam([x(i), up(i), -EDGE - 0.1], [x(i), up(i), EDGE + 0.1], 0.1, 0.12, paint); if (i < p - 1) for (const e of [-1, 1]) beam([x(i), up(i), e * EDGE], [x(i + 1), up(i + 1), -e * EDGE], 0.05, 0.05, shade(paint, 0.85)); }
  }
  if (kind === 'stayed') { // two slim towers, each drawn to a point, the cables as two fans
    for (const f of [0.26, 0.74]) {
      const s = m0 + over * f, y = top(s), tall = Math.min(15, Math.max(8, over * 0.19)), reach = over * 0.245, foot = EDGE + 0.5;
      block(s, 2.6, foot * 2 + 1.4, -0.05, 0.4, FOOT);
      for (const e of [-1, 1]) { beam([s, 0.3, e * (foot - 0.35)], [s, y - 0.2, e * foot], 0.62, 0.5, PALE); beam([s, y - 0.2, e * foot], [s, y + tall * 0.62, e * 0.16], 0.56, 0.44, PALE); }
      beam([s, y - 0.55, -foot], [s, y - 0.55, foot], 0.5, 0.5, PALE); block(s, 0.62, 0.72, y + tall * 0.6, y + tall, PALE, 0, 0.8); block(s, 0.5, 0.58, y + tall, y + tall + 0.35, paint, 0, 0.9);
      const n = Math.round(reach / 1.7);
      for (const way of [-1, 1]) for (let k = 1; k <= n; k++) for (const e of [-1, 1]) { const at = s + way * (1.2 + (reach - 1.2) * k / n); bar([s, y + tall * (0.63 + 0.35 * k / n), e * 0.2], [at, top(at) + 0.1, e * (EDGE - 0.04)], 0.022, CABLE); }
    }
  }
  if (kind === 'suspension') {
    const t0 = m0 + over * 0.2, t1 = m1 - over * 0.2, tall = Math.min(13, over * 0.15), y = (s: number) => top(s) + 0.1, z = EDGE + 0.12;
    const cable = (s: number) => { const mid = (t0 + t1) / 2, h = (t1 - t0) / 2, head = top(t0) + tall; if (s >= t0 && s <= t1) return y(mid) + 0.55 + (head - y(mid) - 0.55) * ((s - mid) / h) ** 2; const f = s < t0 ? (s - m0 + 1) / (t0 - m0 + 1) : (m1 + 1 - s) / (m1 + 1 - t1); return y(s < t0 ? m0 : m1) + 0.2 + (head - y(m0) - 0.2) * f ** 1.35; };
    for (const s of [t0, t1]) {
      block(s, 2.4, z * 2 + 1.5, -0.05, 0.4, FOOT);
      for (const e of [-1, 1]) { beam([s, 0.3, e * (z + 0.3)], [s, top(s) + tall + 0.15, e * z], 0.5, 0.62, paint); block(s, 0.7, 0.6, top(s) + tall + 0.1, top(s) + tall + 0.45, shade(paint, 0.85), e * z); }
      for (const f of [-0.06, 0.36, 0.68, 0.95]) beam([s, top(s) + tall * f, -z], [s, top(s) + tall * f, z], 0.34, f < 0 ? 0.4 : 0.55, paint);
    }
    const n = Math.round((m1 - m0 + 2) / 1.2), x = (i: number) => m0 - 1 + (m1 - m0 + 2) * i / n;
    for (const e of [-1, 1]) for (let i = 0; i < n; i++) { bar([x(i), cable(x(i)), e * z], [x(i + 1), cable(x(i + 1)), e * z], 0.07, shade(paint, 0.9)); if (i && cable(x(i)) - y(x(i)) > 0.5 && Math.abs(x(i) - t0) > 0.6 && Math.abs(x(i) - t1) > 0.6) bar([x(i), y(x(i)), e * z], [x(i), cable(x(i)), e * z], 0.016, CABLE); }
    for (const s of [m0 - 1, m1 + 1]) for (const e of [-1, 1]) block(s, 1.6, 0.9, 0, top(s) + 0.45, CONCRETE, e * (z + 0.1), 0.8);
  }

  for (const [color, at] of parts) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); q.computeVertexNormals(); g.add(new THREE.Mesh(q, [ASPHALT, PATH, LINE, KERB].includes(color) ? new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }) : materialOf(color))); }
  if (car) for (let k = 0; k < cars; k++) { const s = long * (0.1 + 0.8 * (k + 0.37 * (k % 3)) / cars), way = k % 2 ? 1 : -1, c = car(k); c.scale.setScalar(3); c.position.set(s, top(s) + 0.01, way * LANE); c.rotation.set(0, way * Math.PI / 2, 0); g.add(tilt(c, Math.atan2(top(s + 0.6) - top(s - 0.6), 1.2))); }
  return g;
}
// Leaning with the road's slope.
function tilt(o: THREE.Object3D, by: number): THREE.Object3D { o.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), by)); return o; }

// Lay it along a line on the ground (x and z, in tiles) in place of straight along x: its ends may bend, to meet
// the streets squarely. long: how long it was made, where that isn't quite the line's own length: it reaches both ends all the same.
export function laidAlong(bridge: THREE.Group, line: { x: number; y: number }[], long?: number): THREE.Group {
  const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
  if (long) { const k = long / at.at(-1)!; for (let i = 0; i < at.length; i++) at[i]! *= k; }
  const out = new THREE.Group(), p = new THREE.Vector3(), way = (i: number) => { const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, d = Math.hypot(b.x - a.x, b.y - a.y); return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }; };
  bridge.updateMatrixWorld(true);
  bridge.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld), pos = g.attributes.position!;
    for (let k = 0; k < pos.count; k++) {
      p.fromBufferAttribute(pos, k);
      let i = 0; while (i < line.length - 2 && at[i + 1]! < p.x) i++;
      const t = (p.x - at[i]!) / (at[i + 1]! - at[i]!), a = line[i]!, b = line[i + 1]!, u = way(i), v = way(i + 1), c = Math.min(1, Math.max(0, t)), dx = u.x + (v.x - u.x) * c, dy = u.y + (v.y - u.y) * c;
      pos.setXYZ(k, a.x + (b.x - a.x) * t - dy * p.z, p.y, a.y + (b.y - a.y) * t + dx * p.z);
    }
    g.computeVertexNormals(); out.add(new THREE.Mesh(g, m.material));
  });
  return out;
}

// The bridge along its line as bare triangles, for the page: its pictures piece by piece (client/city/modelShot.ts) and
// the live turn (client/city/turn.ts). along, up, beside: where each lies on the bridge before it is bent, up from the deck.
export type Triangles = { at: Float32Array; normal: Float32Array; hue: Float32Array; flat: Uint8Array; along: Float32Array; up: Float32Array; beside: Float32Array };
export function triangles(of: RoadBridge, line: { x: number; y: number }[]): Triangles {
  const straight = roadBridge(of), bent = laidAlong(straight, line, of.long), at: number[] = [], normal: number[] = [], hue: number[] = [], flat: number[] = [], along: number[] = [], up: number[] = [], beside: number[] = [];
  const own: THREE.Mesh[] = []; straight.traverse(o => { if ((o as THREE.Mesh).isMesh) own.push(o as THREE.Mesh); });
  const p = new THREE.Vector3(), climb = of.climb ?? Math.min(of.long * 0.46, of.rise / 0.075);
  own.forEach((m, n) => {
    const g = (bent.children[n] as THREE.Mesh).geometry, was = m.geometry.attributes.position!, pos = g.attributes.position!, nor = g.attributes.normal!, index = g.index, count = index?.count ?? pos.count;
    const { color } = m.material as THREE.MeshStandardMaterial, plain = (m.material as THREE.Material).type === 'MeshBasicMaterial' ? 1 : 0;
    // A bar or a beam goes as a whole; the deck a strip at a time.
    const mid = (from: number, to: number) => { const c = new THREE.Vector3(); for (let k = from; k < to; k++) c.add(p.fromBufferAttribute(was, index ? index.getX(k) : k).applyMatrix4(m.matrixWorld)); return c.divideScalar(to - from); };
    const whole = m.geometry.type === 'BufferGeometry' ? undefined : mid(0, count);
    for (let k = 0; k < count; k += 3) {
      const c = whole ?? mid(k, k + 3);
      along.push(c.x); up.push(c.y - deckAt({ long: of.long, rise: of.rise, climb }, c.x)); beside.push(c.z); flat.push(plain); hue.push(color.r, color.g, color.b);
      for (let j = 0; j < 3; j++) { const i = index ? index.getX(k + j) : k + j; at.push(pos.getX(i), pos.getY(i), pos.getZ(i)); normal.push(nor.getX(i), nor.getY(i), nor.getZ(i)); }
    }
    g.dispose(); m.geometry.dispose();
  });
  return { at: Float32Array.from(at), normal: Float32Array.from(normal), hue: Float32Array.from(hue), flat: Uint8Array.from(flat), along: Float32Array.from(along), up: Float32Array.from(up), beside: Float32Array.from(beside) };
}
