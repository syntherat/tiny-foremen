// The picture all plants of a city come from: every look of client/nature.ts, each a shape of client/greenery.ts, drawn once
// on the graphics card as the city sees it, from the same height. A second picture says where snow lies on them.
import * as THREE from 'three';
import { grow, type Growing, type Grown } from '../greenery.ts';

export type Frame = { x: number; y: number; w: number; h: number; baseX: number; baseY: number }; // in the picture; base: where it stands, in the frame
export type Sheet = { map: THREE.Texture; snow: THREE.Texture; width: number; height: number; frames: Map<string, Frame> };
export type Sort = { name: string; high: number; growing: Growing; frosted?: boolean }; // high: points in the picture; frosted: always white on top

const WIDE = 2048, GAP = 8, LOW = 0.5, UP = Math.sqrt(3) / 2; // LOW, UP: how the city is looked down on

// Both pictures, one after the other. The city's colours are the screen's already.
const look = (what: string) => new THREE.ShaderMaterial({
  side: THREE.DoubleSide, toneMapped: false,
  vertexShader: 'attribute vec3 colour; attribute vec3 white; varying vec3 c; varying vec3 w; void main() { c = colour; w = white; gl_Position = vec4(position, 1.0); }',
  fragmentShader: `varying vec3 c; varying vec3 w; void main() { ${what} }`,
});
const COLOUR = 'vec3 snow = mix(vec3(0.66, 0.76, 0.9), vec3(0.97, 0.985, 1.0), w.y); gl_FragColor = vec4(mix(c, snow, w.z * smoothstep(0.5, 0.72, w.x)), 1.0);';
const SNOW = 'gl_FragColor = vec4(smoothstep(0.56, 0.74, w.x), smoothstep(0.2, 0.42, w.x), w.y, 1.0);'; // a little of it; a lot; how light it is there

export function sheetOf(renderer: THREE.WebGLRenderer, sorts: Sort[]): Sheet {
  // How large each is, seen from here.
  const all = sorts.map(({ name, high, growing, frosted }) => {
    const grown = grow(growing), { at } = grown; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < at.length; i += 3) { const y = at[i + 1]! * UP - at[i + 2]! * LOW; x0 = Math.min(x0, at[i]!); x1 = Math.max(x1, at[i]!); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const by = high / (y1 - y0); return { name, grown, frosted, by, x0, y1, w: Math.ceil((x1 - x0) * by) + 2, h: Math.ceil(high) + 2 };
  }).sort((a, b) => b.h - a.h);
  // In rows, tallest first.
  const frames = new Map<string, Frame>(); let x = GAP, y = GAP, row = 0, corners = 0;
  for (const s of all) {
    if (x + s.w + GAP > WIDE) { x = GAP; y += row + GAP; row = 0; }
    frames.set(s.name, { x, y, w: s.w, h: s.h, baseX: 1 - s.x0 * s.by, baseY: 1 + s.y1 * s.by });
    x += s.w + GAP; row = Math.max(row, s.h); corners += s.grown.at.length;
  }
  const height = 2 ** Math.ceil(Math.log2(y + row + GAP)), position = new Float32Array(corners), colour = new Float32Array(corners), white = new Float32Array(corners); let n = 0;
  for (const { name, grown: { at, colour: c, white: w }, by, frosted } of all) {
    const f = frames.get(name)!, left = f.x + f.baseX, foot = f.y + f.baseY;
    for (let i = 0; i < at.length; i += 3, n += 3) {
      position[n] = (left + at[i]! * by) / WIDE * 2 - 1; position[n + 1] = (foot - (at[i + 1]! * UP - at[i + 2]! * LOW) * by) / height * 2 - 1; position[n + 2] = -(at[i + 2]! * UP + at[i + 1]! * LOW) / 3;
      for (let k = 0; k < 3; k++) colour[n + k] = c[i + k]!;
      white[n] = w[i / 3 * 2]!; white[n + 1] = w[i / 3 * 2 + 1]!; white[n + 2] = frosted ? 1 : 0;
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('colour', new THREE.BufferAttribute(colour, 3)); g.setAttribute('white', new THREE.BufferAttribute(white, 3));
  // Drawn with smooth edges, then copied to a picture that has smaller copies for looking from afar.
  const eye = new THREE.Camera(), scene = new THREE.Scene(), mesh = new THREE.Mesh(g), page = new THREE.Scene(), was = { colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear };
  const sharp = new THREE.WebGLRenderTarget(WIDE, height, { samples: 4, generateMipmaps: false }), paper = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { from: { value: sharp.texture } }, depthTest: false, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D from; varying vec2 v; void main() { gl_FragColor = texture2D(from, v); }' }));
  mesh.frustumCulled = paper.frustumCulled = false; scene.add(mesh); page.add(paper); renderer.setClearColor(0, 0); renderer.autoClear = true;
  const [map, snow] = [COLOUR, SNOW].map(what => {
    const to = new THREE.WebGLRenderTarget(WIDE, height, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    mesh.material = look(what); renderer.setRenderTarget(sharp); renderer.render(scene, eye); renderer.setRenderTarget(to); renderer.render(page, eye); mesh.material.dispose();
    return to.texture;
  }) as [THREE.Texture, THREE.Texture];
  renderer.setRenderTarget(null); renderer.setClearColor(was.colour, was.alpha); renderer.autoClear = was.auto;
  sharp.dispose(); g.dispose(); paper.geometry.dispose(); paper.material.dispose();
  return { map, snow, width: WIDE, height, frames };
}
