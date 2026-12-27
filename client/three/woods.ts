// The wild plants of the city: cards that always face you, all of them in one go, with the shade at their feet and the shadow
// each one throws. Their picture is made by plantSheet.ts.
import * as THREE from 'three';
import { TILE_W } from '../iso.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { noise } from '../../shared/noise.ts';
import { night, white } from '../city/lightNow.ts';
import type { World } from '../city/side.ts';
import { UP_PX } from '../city/turn.ts';
import type { Sheet } from './plantSheet.ts';

const PX = TILE_W * CELL / Math.SQRT2; // the city's pixels in a cell
const CARD = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0];
const GONE = ' if (white > 0.0 && white >= own.x) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);'; // under the snow

// small ones vanish under the snow (own.x); own.y: its luck, so they turn white one after the other and no two have quite the same colour.
export function woodsOf({ plants: { wilds, frames, small } }: World, { map, snow, width, height }: Sheet): THREE.Mesh {
  const n = wilds.length / 6, at = new Float32Array(n * 3), size = new Float32Array(n * 4), cut = new Float32Array(n * 4), own = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const k = i * 6, f = wilds[k + 3]! * 6, sx = wilds[k + 4]!, sy = wilds[k + 5]!, x = Math.round(wilds[k]! * 23), y = Math.round(wilds[k + 1]! * 23);
    at.set([(wilds[k]! + 0.5) / CELL, wilds[k + 2]! / UP_PX, (wilds[k + 1]! + 0.5) / CELL], i * 3);
    size.set([-frames[f + 4]! * sx, frames[f + 5]! * sy, frames[f + 2]! * sx, -frames[f + 3]! * sy].map(v => v / PX), i * 4);
    cut.set([frames[f]! / width, frames[f + 1]! / height, frames[f + 2]! / width, frames[f + 3]! / height], i * 4);
    own[i * 2] = small[wilds[k + 3]!] ? 0.15 + noise(x, y, 710) * 0.7 : 9; own[i * 2 + 1] = noise(x, y, 712);
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(CARD, 3)); g.instanceCount = n;
  for (const [name, list, many] of [['at', at, 3], ['size', size, 4], ['cut', cut, 4], ['own', own, 2]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(list, many));
  const woods = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, snow: { value: snow }, tint: night.tint, white }, side: THREE.DoubleSide, alphaToCoverage: true,
    vertexShader: `uniform float white; attribute vec3 at; attribute vec4 size; attribute vec4 cut; attribute vec2 own; varying vec2 v; varying float luck;
void main() { luck = own.y; v = cut.xy + position.xy * cut.zw; vec4 p = modelViewMatrix * vec4(at, 1.0); p.xy += size.xy + position.xy * size.zw; gl_Position = projectionMatrix * p;${GONE} }`,
    fragmentShader: `uniform sampler2D map; uniform sampler2D snow; uniform float white; uniform vec3 tint; varying vec2 v; varying float luck;
void main() {
  vec4 c = texture2D(map, v); if (c.a < 0.08) discard; c.rgb /= c.a;
  float leaf = smoothstep(0.02, 0.14, c.g - max(c.r, c.b)); c.rgb *= mix(vec3(1.0), mix(vec3(0.86, 0.95, 0.95), vec3(1.12, 1.05, 0.9), luck), leaf);
  if (white > 0.0) { vec3 s = texture2D(snow, v).rgb / c.a; vec2 on = s.rg * smoothstep(vec2(0.0), vec2(0.12), vec2(white) - vec2(0.05 + luck * 0.35, 0.4 + luck * 0.4)); c.rgb = mix(c.rgb, mix(vec3(0.66, 0.76, 0.9), vec3(0.97, 0.985, 1.0), s.b), max(on.r, on.g)); }
  gl_FragColor = vec4(c.rgb * tint, c.a);
}`,
  }));
  woods.frustumCulled = false; woods.castShadow = true;
  // Its shadow: the same card, turned to the sun. That stands higher than you do, so it sees the plant a little shorter.
  woods.customDepthMaterial = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, white }, side: THREE.DoubleSide,
    vertexShader: `uniform float white; attribute vec3 at; attribute vec4 size; attribute vec4 cut; attribute vec2 own; varying vec2 v;
void main() { v = cut.xy + position.xy * cut.zw; vec4 p = modelViewMatrix * vec4(at, 1.0); p.xy += (size.xy + position.xy * size.zw) * vec2(1.0, 0.8); gl_Position = projectionMatrix * p; if (own.x < 9.0 && size.y < 0.12) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);${GONE} }`,
    fragmentShader: '#include <packing>\nuniform sampler2D map; varying vec2 v; void main() { if (texture2D(map, v).a < 0.45) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }',
  });
  // The shade at its foot, on the grass.
  const h = new THREE.InstancedBufferGeometry(); for (const name of ['position', 'at', 'size', 'own']) h.setAttribute(name, g.getAttribute(name)); h.instanceCount = n;
  const shade = new THREE.Mesh(h, new THREE.ShaderMaterial({
    uniforms: { white }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform float white; attribute vec3 at; attribute vec4 size; attribute vec2 own; varying vec2 v; void main() { v = position.xy * 2.0 - 1.0; float w = abs(size.z) * 0.4; vec4 p = modelMatrix * vec4(at, 1.0); p.xz += v * w; p.y += 0.012; gl_Position = projectionMatrix * viewMatrix * p;${GONE} }`,
    fragmentShader: 'varying vec2 v; void main() { float r = length(v); gl_FragColor = vec4(0.05, 0.09, 0.05, 0.3 * (1.0 - smoothstep(0.1, 1.0, r))); }',
  }));
  shade.frustumCulled = false; shade.renderOrder = -900; woods.add(shade);
  return woods;
}
