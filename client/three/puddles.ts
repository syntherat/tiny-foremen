// The puddles on wet streets, on the same streets and as big as in the pictures (client/city/side.ts).
import * as THREE from 'three';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { noise } from '../../shared/noise.ts';
import { night } from '../city/lightNow.ts';
import { PX } from './lights.ts';
import { wet } from './solids.ts';

const SHARE = 0.3; // of the streets
export function puddlesOf({ streets }: Scenery): THREE.Mesh {
  const at: number[] = [], uv: number[] = [];
  for (const s of streets) {
    if (s.upgrade?.kind || noise(s.cx, s.cy, 611) >= SHARE) continue;
    const x = s.cx + 0.5 + (noise(s.cx, s.cy, 612) - 0.5) * 1.3 / CELL, z = s.cy + 0.5 + (noise(s.cx, s.cy, 613) - 0.5) * 1.3 / CELL, r = (16 + 14 * noise(s.cx, s.cy, 614)) / PX / 2, flip = noise(s.cx, s.cy, 615) < 0.5 ? -1 : 1;
    for (const [u, v] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]] as const) { at.push(x + (u + v) * r * Math.SQRT1_2, 0.024, z + (v - u) * r * Math.SQRT1_2); uv.push(u * flip * 48 + 48, v * 24 + 24); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { wet, tint: night.tint }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float wet; uniform vec3 tint; varying vec2 v;
float inside(vec4 e, float g) { vec2 p = (v - e.xy) / (e.zw + vec2(g, g * 0.5)); return step(dot(p, p), 1.0); }
float pool(float g) { return max(max(inside(vec4(40.0, 25.0, 27.0, 11.0), g), inside(vec4(62.0, 20.0, 20.0, 9.0), g)), max(inside(vec4(24.0, 19.0, 13.0, 6.0), g), inside(vec4(66.0, 33.0, 12.0, 5.0), g))); }
void main() { float edge = pool(0.0), middle = pool(-3.5); if (edge < 0.5) discard; vec4 c = vec4(0.275, 0.345, 0.424, 0.55); if (middle > 0.5) c = vec4(mix(c.rgb, vec3(0.69, 0.788, 0.863), 0.73), 0.82); gl_FragColor = vec4(c.rgb * tint, c.a * wet); }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 1;
  return mesh;
}
