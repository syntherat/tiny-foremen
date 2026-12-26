// Every light in the 3D city: lamps on their posts, the pools under them, the beams of the cars, signals. Each is a square,
// drawn in one go with all the others and added to what is under it, as in the pictures (client/city/night.ts).
import * as THREE from 'three';
import { TILE_W } from '../iso.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { night } from '../city/lightNow.ts';

export const PX = TILE_W * CELL / Math.SQRT2; // the city's pixels a cell
const SIZE = 16; //  numbers a light
// GLOW: round, facing you; DOT: the same with a hard edge, not see-through; SOFT: like GLOW, but fuller; POOL: flat on the
// ground; BEAM: flat too, from its place ahead
// PUFF: like GLOW, but a cloud that hides what is behind it; day: how much
// SHAFT: from one place to another through the air, wider and fainter as it goes
export const GLOW = 0, DOT = 1, SOFT = 2, POOL = 3, BEAM = 4, PUFF = 5, SHAFT = 6;
export type Way = { x: number; y: number }; // on the plan

export class Lights {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private list = new Float32Array(256 * SIZE);
  private n = 0;
  constructor() {
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), SHINES);
    this.mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.mesh.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
  clear(): void { this.n = 0; }
  // x, y, z: in cells, y up. wide: across, in cells (a beam: how far it reaches; high: how wide it gets). day, dark: how bright
  // it is by day, and how much more at night. faces: only seen from that side; for a beam, where it shines.
  add(kind: number, x: number, y: number, z: number, wide: number, colour: number, day: number, dark: number, faces?: Way, high = wide): void {
    if ((this.n + 1) * SIZE > this.list.length) { const more = new Float32Array(this.list.length * 2); more.set(this.list); this.list = more; }
    this.list.set([x, y, z, kind, (colour >> 16) / 255, (colour >> 8 & 255) / 255, (colour & 255) / 255, day, wide, high, dark, 0, faces?.x ?? 0, faces?.y ?? 0, 0, 0], this.n++ * SIZE);
  }
  // to: how far it goes from there, in cells.
  shaft(x: number, y: number, z: number, to: readonly [number, number, number], wide: number, colour: number, day: number, dark: number): void {
    this.add(SHAFT, x, y, z, wide, colour, day, dark); this.list.set(to, (this.n - 1) * SIZE + 12);
  }
  // To the graphics card.
  done(): void {
    const g = this.mesh.geometry;
    let all = (g.getAttribute('a') as THREE.InterleavedBufferAttribute | undefined)?.data;
    if (all?.array !== this.list) {
      all = new THREE.InstancedInterleavedBuffer(this.list, SIZE); all.setUsage(THREE.DynamicDrawUsage);
      ['a', 'b', 'c', 'd'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(all!, 4, i * 4)));
    }
    all.clearUpdateRanges(); all.addUpdateRange(0, this.n * SIZE); all.needsUpdate = true;
    g.instanceCount = this.n; this.mesh.visible = this.n > 0;
  }
}

const SHINES = new THREE.ShaderMaterial({
  uniforms: { glow: night.glow }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, // see-through 0: added; 1: painted over
  vertexShader: `uniform float glow; attribute vec4 a; attribute vec4 b; attribute vec4 c; attribute vec4 d; varying vec2 v; varying vec3 h; varying float kind; varying float solid;
void main() {
  v = position.xy; kind = a.w; float bright = b.w + c.z * glow; h = b.rgb * bright; solid = bright;
  vec4 p;
  if (kind > 5.5) {
    p = modelViewMatrix * vec4(a.xyz, 1.0); vec3 on = (modelViewMatrix * vec4(d.xyz, 0.0)).xyz; float t = v.y * 0.5 + 0.5;
    p.xyz += on * t; p.xy += normalize(vec2(-on.y, on.x) + 1e-5) * v.x * c.x * 0.5;
  } else if (kind > 2.5 && kind < 4.5) {
    vec2 on = kind > 3.5 ? d.xy : vec2(1.0, 0.0), side = vec2(-on.y, on.x), at = kind > 3.5 ? on * (v.x * 0.5 + 0.5) * c.x + side * v.y * c.y * 0.5 : v * c.xy * 0.5;
    p = modelViewMatrix * vec4(a.x + at.x, a.y, a.z + at.y, 1.0); p.z += 0.02;
  } else {
    p = modelViewMatrix * vec4(a.xyz, 1.0); p.xy += v * c.xy * 0.5; p.z += 0.12;
    if (dot(d.xy, d.xy) > 0.0 && (modelViewMatrix * vec4(d.x, 0.0, d.y, 0.0)).z < 0.06) bright = 0.0;
  }
  gl_Position = bright > 0.02 ? projectionMatrix * p : vec4(0.0, 0.0, 2.0, 1.0);
}`,
  fragmentShader: `varying vec2 v; varying vec3 h; varying float kind; varying float solid;
void main() {
  float r = length(v), k;
  if (kind > 5.5) { float t = v.y * 0.5 + 0.5; gl_FragColor = vec4(h * max(0.0, 1.0 - abs(v.x) * 32.0 / (3.0 + 27.0 * t)) * pow(1.0 - t, 0.8), 0.0); return; }
  if (kind > 4.5) { k = r < 0.18 ? mix(1.0, 0.6, r / 0.18) : r < 0.5 ? mix(0.6, 0.2, (r - 0.18) / 0.32) : mix(0.2, 0.0, min(1.0, (r - 0.5) / 0.5)); gl_FragColor = vec4(h, solid) * k; return; }
  if (kind > 3.5) { vec2 p = vec2(v.x, v.y); float far = length(p), near = length((v - vec2(-0.6, 0.0)) * vec2(0.62, 1.0)); k = max(0.0, 1.0 - far) * (0.25 + 0.75 * max(0.0, 1.0 - near)); k *= 1.5; }
  else if (kind > 2.5 || kind < 0.5) k = r < 0.18 ? mix(1.0, 0.6, r / 0.18) : r < 0.5 ? mix(0.6, 0.2, (r - 0.18) / 0.32) : mix(0.2, 0.0, min(1.0, (r - 0.5) / 0.5));
  else if (kind > 1.5) k = r < 0.35 ? mix(1.0, 0.8, r / 0.35) : r < 0.7 ? mix(0.8, 0.22, (r - 0.35) / 0.35) : mix(0.22, 0.0, min(1.0, (r - 0.7) / 0.3));
  else { if (r > 1.0) discard; gl_FragColor = vec4(h, 1.0); return; }
  gl_FragColor = vec4(h * k, 0.0);
}`,
});
