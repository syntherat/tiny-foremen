// Pictures that stand in the 3D city and always face you: everybody on foot, umbrellas, crates. All of one sheet are drawn
// in one go, those further away first, and each stands upright where its feet are, so walls and trees hide what they should.
import * as THREE from 'three';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Point } from '../../shared/town.ts';
import { night } from '../city/lightNow.ts';
import { PX } from './lights.ts';

const SIZE = 16; // numbers a card
export type Cut = readonly [x: number, y: number, wide: number, high: number, left: number, top: number, ...more: number[]]; // on the sheet; and where its corner is from the feet
export type Look = { alpha?: number; lit?: number; flat?: boolean; lean?: number }; // lit: how much brighter than the night round it; flat: it lies on the ground; lean: turned that far about its feet, clockwise

export class Cards {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private list = new Float32Array(32 * SIZE); private sorted = new Float32Array(32 * SIZE);
  private far: number[] = []; private n = 0;
  private cos = 1; private sin = 0;

  readonly sheet: HTMLImageElement | HTMLCanvasElement;
  constructor(sheet: HTMLImageElement | HTMLCanvasElement) {
    this.sheet = sheet;
    const map = new THREE.Texture(sheet); map.flipY = false; map.premultiplyAlpha = true; map.anisotropy = 4; map.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry(), look = LOOK.clone(); look.uniforms = { map: { value: map }, size: { value: new THREE.Vector2(sheet.width, sheet.height) }, tint: night.tint };
    // Three rows: the top, the feet, and what of the picture is before them.
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 2, 0, 1, 2, 0], 3)); g.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5]);
    this.mesh = new THREE.Mesh(g, look); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false;
  }

  repaint(): void { this.mesh.material.uniforms.map!.value.needsUpdate = true; } // its canvas has changed
  // angle: how far the city is turned.
  begin(angle: number): void { this.n = 0; this.cos = Math.cos(angle); this.sin = Math.sin(angle); }
  // at: in tiles. up: the city's pixels over the ground. scale: of the city's pixels to the sheet's.
  put(at: Point, up: number, [x, y, w, h, left, top]: Cut, scale: number, { alpha = 1, lit = 0, flat = false, lean = 0 }: Look = {}): void {
    if ((this.n + 1) * SIZE > this.list.length) { const more = new Float32Array(this.list.length * 2); more.set(this.list); this.list = more; this.sorted = new Float32Array(more.length); }
    const k = scale / PX;
    this.list.set([at.x / CELL, up / PX / RISE, at.y / CELL, alpha, x, y, w, h, left * k, -top * k, w * k, h * k, lit, flat ? 1 : 0, lean, 0], this.n * SIZE);
    this.far[this.n++] = at.x * (this.cos - this.sin) + at.y * (this.cos + this.sin) + up * 1e-4;
  }
  // inOrder: they came in order, those further away first.
  done(inOrder = false): void {
    const { n, mesh: { geometry: g }, far, list, sorted } = this;
    if (inOrder) sorted.set(list.subarray(0, n * SIZE)); else Array.from({ length: n }, (_, i) => i).sort((a, b) => far[a]! - far[b]!).forEach((i, to) => { for (let k = 0; k < SIZE; k++) sorted[to * SIZE + k] = list[i * SIZE + k]!; });
    let all = (g.getAttribute('a') as THREE.InterleavedBufferAttribute | undefined)?.data;
    if (all?.array !== sorted) { all = new THREE.InstancedInterleavedBuffer(sorted, SIZE); all.setUsage(THREE.DynamicDrawUsage); ['a', 'b', 'c', 'd'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(all!, 4, i * 4))); }
    all.clearUpdateRanges(); all.addUpdateRange(0, n * SIZE); all.needsUpdate = true;
    g.instanceCount = n; this.mesh.visible = n > 0;
  }
}

const RISE = Math.cos(Math.PI / 6); // how tall a height looks from here
const LOOK = new THREE.ShaderMaterial({
  transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  // Above its feet it goes straight up, below them it lies on the ground towards you: so it is as deep in the city as what it shows.
  vertexShader: `uniform vec2 size; attribute vec4 a; attribute vec4 b; attribute vec4 c; attribute vec4 d; varying vec2 v; varying float there; varying float lit;
void main() {
  there = a.w; lit = d.x;
  float feet = clamp(c.y / c.w, 0.0, 1.0), down = position.y < 0.5 ? 0.0 : position.y < 1.5 ? feet : 1.0, y = c.y - down * c.w;
  v = (b.xy + vec2(position.x, down) * b.zw) / size;
  vec4 p = modelViewMatrix * vec4(a.xyz, 1.0);
  vec2 off = vec2(c.x + position.x * c.z, y);
  if (d.z != 0.0) { float co = cos(d.z), si = sin(d.z); off = vec2(off.x * co + off.y * si, off.y * co - off.x * si); y = off.y; }
  p.xy += off; p.z += (y > 0.0 && d.y < 0.5 ? y * 0.577 : -y * 1.732) + 0.03;
  gl_Position = projectionMatrix * p;
}`,
  fragmentShader: `uniform sampler2D map; uniform vec3 tint; varying vec2 v; varying float there; varying float lit;
void main() { vec4 c = texture2D(map, v) * there; if (c.a < 0.06) discard; gl_FragColor = vec4(c.rgb * mix(tint, vec3(1.0), lit), c.a); }`,
});
