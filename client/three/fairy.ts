// Strings of coloured lights along the edges of the roofs, and curtains of them down the walls, at Christmas, and in gold and
// silver at New Year (docs/christmas.md). Where a building's roofs end is found once, from its own shape seen from above; every
// bulb is one point, and all buildings of a kind are drawn in one go. What hangs on which goes by its place, as in the pictures
// (client/city/fairyLights.ts).
import * as THREE from 'three';
import { edgesOf } from '../../shared/city/stands.ts';
import { COMES, type Decor } from '../../shared/city/season.ts';
import { COLOURS, GROUNDS, NONE } from '../city/fairyLights.ts';
import { night } from '../city/lightNow.ts';
import { UP_PX } from '../city/turn.ts';


const FINE = 0.0185; //                 cells: how finely a roof is looked at from above
const APART = 4, LEAST = 38; //         of those: from bulb to bulb, and the shortest edge that has any
const LOW = 0.3, STEP = 0.2; //         cells: a roof is at least so high, and so much higher than what is beside it
const DROP = 5 / UP_PX, TALL = 50 / UP_PX, CURTAIN = 44 / UP_PX, ICICLE = 12 / UP_PX, FREE = 4 / UP_PX; // as in the pictures: from bulb to bulb down a string, the wall of a tall building, how far curtains reach, and icicles; and the room left below
const FEWER = 5, NEAR = 12, AFAR = 26; // from afar one in so many, bigger; the city's pixels
const HALFWAY = 0.5; //                 zoomed out past this it is afar

type Edge = { x: number; y: number; z: number; out: [number, number]; room: number; n: number };

// Where the roofs of a shape end, in lines, and how far down it is there.
export function edgesFrom(g: THREE.BufferGeometry): Edge[] {
  g.computeBoundingBox(); const { min, max } = g.boundingBox!, W = Math.ceil((max.x - min.x) / FINE) + 7, H = Math.ceil((max.z - min.z) / FINE) + 7, x0 = min.x - 3 * FINE, z0 = min.z - 3 * FINE;
  const high = new Float32Array(W * H), at = g.getAttribute('position').array, index = g.index?.array, many = index?.length ?? at.length / 3;
  for (let i = 0; i < many; i += 3) {
    const a = (index ? index[i]! : i) * 3, b = (index ? index[i + 1]! : i + 1) * 3, c = (index ? index[i + 2]! : i + 2) * 3;
    const ax = (at[a]! - x0) / FINE, az = (at[a + 2]! - z0) / FINE, bx = (at[b]! - x0) / FINE, bz = (at[b + 2]! - z0) / FINE, cx = (at[c]! - x0) / FINE, cz = (at[c + 2]! - z0) / FINE, ay = at[a + 1]!, by = at[b + 1]!, cy = at[c + 1]!, all = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(all) < 0.05 || Math.max(ay, by, cy) < LOW) continue; // upright, or too low to matter
    for (let z = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.5)), to = Math.min(H - 1, Math.floor(Math.max(az, bz, cz) + 0.5)); z <= to; z++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), end = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) + 0.5)); x <= end; x++) {
      const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / all, v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / all;
      if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
      const y = ay + (by - ay) * u + (cy - ay) * v; if (y > high[z * W + x]!) high[z * W + x] = y;
    }
  }
  const edge = new Uint8Array(W * H), ways = [1, -1, W, -W], steps = [...ways, W + 1, W - 1, -W + 1, -W - 1], out: Edge[] = [];
  for (let z = 2; z < H - 2; z++) for (let x = 2; x < W - 2; x++) { const i = z * W + x, h = high[i]!; if (h >= LOW && ways.some(d => high[i + d]! < h - STEP)) edge[i] = 1; }
  let n = 0;
  for (let i = 0; i < edge.length; i++) {
    if (edge[i] !== 1) continue;
    const line: number[] = [];
    for (let k: number | undefined = i; k !== undefined;) { edge[k] = 2; line.push(k); const from: number = k; k = steps.map(d => from + d).find(q => edge[q] === 1); }
    if (line.length < LEAST) continue;
    for (let k = 0; k < line.length - APART / 2; k += APART) {
      const q = line[k]!, h = high[q]!, [d, low] = ways.map(d => [d, high[q + d * 2]!] as const).reduce((a, b) => b[1] < a[1] ? b : a), side: [number, number] = Math.abs(d) === 1 ? [d, 0] : [0, Math.sign(d)];
      out.push({ x: x0 + q % W * FINE, y: h, z: z0 + Math.floor(q / W) * FINE, out: side, room: h - low, n: n++ });
    }
  }
  return out;
}
// The same for a stadium whose seats lie in the open: along the edge of its roof.
function rimOf(model: string): Edge[] {
  const out: Edge[] = [], apart = APART * FINE; let n = 0;
  for (const rim of edgesOf(model)) for (let i = 1, left = 0; i < rim.length; i++) {
    const a = rim[i - 1]!, b = rim[i]!, long = Math.hypot(b.x - a.x, b.z - a.z), way = Math.sign((b.z - a.z) * (a.x + b.x) - (b.x - a.x) * (a.z + b.z)) || 1, side: [number, number] = [(b.z - a.z) / (long || 1) * way, -(b.x - a.x) / (long || 1) * way];
    for (; left < long; left += apart) { const t = left / long, up = a.up + (b.up - a.up) * t; out.push({ x: a.x + (b.x - a.x) * t, y: up, z: a.z + (b.z - a.z) * t, out: side, room: up * 0.62, n: n++ }); }
    left -= long;
  }
  return out;
}

// All the bulbs a building of this kind may have; which of them it has, it knows by its luck.
function strung(edges: Edge[], grounds: boolean): THREE.InstancedBufferGeometry {
  const at: number[] = [], bulb: number[] = [], tall = edges.some(e => e.y > TALL && e.room > TALL / 2), all: { p: [number, number, number]; b: [number, number, number, number]; few: boolean }[] = [], kind = grounds ? 2 : tall ? 1 : 0;
  for (const { x, y, z, out: [ox, oz], room, n } of edges) {
    all.push({ p: [x, y, z], b: [n, 0, room, kind], few: n % FEWER === 0 });
    const high = kind > 0 && y > TALL / 2; if (high && n % 2 && n % 3) continue;
    const most = Math.min(room - FREE, high ? Math.min(y * 0.5, CURTAIN) : Math.min(y * 0.4, ICICLE));
    for (let k = 1; k * DROP <= most; k++) all.push({ p: [x + ox * 0.02, y - k * DROP, z + oz * 0.02], b: [n, k, room, kind], few: (n + k) % FEWER === 0 });
  }
  all.sort((a, b) => Number(b.few) - Number(a.few)); // those seen from afar first
  for (const { p, b } of all) { at.push(...p); bulb.push(...b); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('bulb', new THREE.Float32BufferAttribute(bulb, 4));
  g.userData = { all: all.length, few: all.filter(b => b.few).length };
  return g;
}

const BULBS = new THREE.ShaderMaterial({
  uniforms: { zoom: night.zoom, afar: { value: 0 }, now: { value: 0 }, up: { value: 1 }, heart: { value: new THREE.Vector3(0, 0, 1) }, colours: { value: COLOURS.christmas.map(() => new THREE.Vector3(1, 1, 1)) } },
  transparent: true, depthWrite: false,
  vertexShader: `uniform float zoom, afar, now, up; uniform vec3 heart; uniform vec3 colours[7]; attribute mat4 instanceMatrix; attribute vec4 bulb; varying vec3 hue; varying float solid;
float lot(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
void main() {
  vec4 at = instanceMatrix * vec4(position, 1.0); vec2 home = floor(instanceMatrix[3].xz * 2.0 + 0.5); float n = bulb.x, k = bulb.y;
  bool tall = bulb.w > 0.5; float mine = lot(home), luck = bulb.w > 1.5 ? mine * 0.3 : mine, share = tall ? 0.6 : 0.3, of = luck / share, wall = position.y + k * ${DROP.toFixed(4)};
  bool here = luck < (tall ? 0.92 : 0.75), waves = fract(of * 10.0) < 0.6, high = tall && wall > ${(TALL / 2).toFixed(4)};
  float hue_ = mod(afar > 0.5 ? floor(n / ${FEWER}.0) : n, 5.0);
  if (k > 0.5) {
    float cut = floor(mod(floor(n / 3.0), 5.0) + 0.5), some = cut < 0.5 ? 1.0 : cut < 1.5 ? 0.45 : cut < 2.5 ? 0.75 : cut < 3.5 ? 0.3 : 0.9;
    float down = high ? min(wall * 0.5, ${CURTAIN.toFixed(4)}) * (waves ? 0.35 + 0.65 * abs(cos(n * 0.21)) : some) : min(wall * 0.4, ${ICICLE.toFixed(4)} * (mod(n, 2.0) > 0.5 ? 1.0 : 0.5));
    here = here && of < 1.0 && !(high && mod(n, waves ? 2.0 : 3.0) > 0.5) && k * ${DROP.toFixed(4)} <= min(down, bulb.z - ${FREE.toFixed(4)});
    hue_ = of < 0.45 ? 5.0 : of < 0.75 ? 6.0 : mod(n + k, 5.0);
  }
  float turn = (0.72 * min(1.0, distance(instanceMatrix[3].xz, heart.xy) / heart.z) + 0.28 * lot(home + 7.0)) * ${(1 - 5 / COMES).toFixed(5)};
  solid = (up < 1.0 ? smoothstep(0.0, 1.0, (up - turn) * ${(COMES / 5).toFixed(1)}) : 1.0) * (0.82 + 0.18 * sin(now + mine * 900.0));
  hue = colours[int(hue_ + 0.5)];
  vec4 p = modelViewMatrix * at; p.z += 0.06;
  gl_Position = here && solid > 0.01 ? projectionMatrix * p : vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = (afar > 0.5 ? ${AFAR}.0 : ${NEAR}.0) * zoom;
}`,
  fragmentShader: `varying vec3 hue; varying float solid;
void main() { float r = length(gl_PointCoord * 2.0 - 1.0); if (r > 1.0) discard; gl_FragColor = vec4(hue, solid * (r < 0.2 ? 1.0 : r < 0.32 ? mix(1.0, 0.42, (r - 0.2) / 0.12) : r < 0.6 ? mix(0.42, 0.12, (r - 0.32) / 0.28) : mix(0.12, 0.0, (r - 0.6) / 0.4))); }`,
});

// slot: buildings of one kind, as they stand (city.ts).
type Kind = { model: string; mesh: THREE.InstancedMesh; ids?: readonly (string | undefined)[] | undefined };
export class Fairy3 {
  readonly group = new THREE.Group();
  private readonly strings = new Map<string, THREE.Points | undefined>();
  private sites = new Set<string>();
  setCity(sites: Iterable<string>, heart: { x: number; y: number; reach: number }, cell: number): void { this.sites = new Set(sites); BULBS.uniforms.heart!.value.set(heart.x / cell, heart.y / cell, heart.reach / cell); }

  // shape: of one kind, as fine as it gets. One kind is looked at in a picture, so none of them is late.
  update(slots: readonly Kind[], shape: (model: string) => THREE.BufferGeometry | undefined, decor: Decor | undefined, zoom: number, now: number): void {
    this.group.visible = !!decor; if (!decor) return;
    const u = BULBS.uniforms, afar = zoom < HALFWAY; let looked = false;
    u.up!.value = decor.up; u.now!.value = now / 620 % (Math.PI * 2); u.afar!.value = afar ? 1 : 0;
    COLOURS[decor.feast].forEach((c, i) => { const [r, g, b] = c.split(',').map(Number) as [number, number, number]; u.colours!.value[i].set(r / 255, g / 255, b / 255); });
    for (const p of this.strings.values()) if (p) p.visible = false;
    for (const { model, mesh, ids } of slots) {
      if (!mesh.count || !mesh.visible) continue;
      let p = this.strings.get(model);
      if (!p) {
        if (this.strings.has(model) || looked) continue;
        const g = !NONE.test(model) && ids?.some(id => id && this.sites.has(id)) ? shape(model) : undefined; looked = !!g;
        const rims = g ? rimOf(model) : [], edges = rims.length ? rims : g ? edgesFrom(g) : [];
        this.strings.set(model, p = edges.length ? new THREE.Points(strung(edges, GROUNDS.test(model)), BULBS) : undefined);
        if (!p) continue;
        p.frustumCulled = false; p.renderOrder = 9; this.group.add(p);
      }
      const g = p.geometry as THREE.InstancedBufferGeometry; if (g.getAttribute('instanceMatrix') !== mesh.instanceMatrix) g.setAttribute('instanceMatrix', mesh.instanceMatrix);
      g.instanceCount = mesh.count; g.setDrawRange(0, afar ? g.userData.few : g.userData.all); p.visible = true;
    }
  }
}
