// The fine look of the land: one small picture that repeats, drawn once on the graphics card, and what the land's material
// does with it. Looking it up costs next to nothing, and from afar its smaller copies even out, so nothing flickers.
//   red: blades of grass; green: how the light falls on small bumps; blue: slow patches; alpha: ripples on water
import * as THREE from 'three';

const NOISE = `float dice(vec2 p, float n) { p = mod(p, n); return fract(sin(dot(p, vec2(12.99, 78.23)) + n * 1.7) * 43758.5); }
float soft(vec2 p, float n) { vec2 i = floor(p), t = fract(p); t = t * t * t * (t * (t * 6.0 - 15.0) + 10.0); return mix(mix(dice(i, n), dice(i + vec2(1.0, 0.0), n), t.x), mix(dice(i + vec2(0.0, 1.0), n), dice(i + 1.0, n), t.x), t.y); }
float many(vec2 v, float n) { return soft(v * n, n) * 0.5 + soft(v * n * 2.0, n * 2.0) * 0.27 + soft(v * n * 4.0, n * 4.0) * 0.15 + soft(v * n * 8.0, n * 8.0) * 0.08; }`;
export const grain = { value: null as THREE.Texture | null };
export function drawGrain(renderer: THREE.WebGLRenderer): void {
  if (grain.value) return;
  const to = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  const page = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 v; ${NOISE}
void main() {
  float blades = 0.5; // short strokes, light and dark, each its own way
  for (int k = 0; k < 2; k++) { float n = k == 0 ? 40.0 : 56.0; vec2 p = v * n, i = floor(p); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
    vec2 c = i + vec2(x, y); float a = dice(c, n) * 3.1416, s = dice(c + 11.0, n); vec2 d = p - c - vec2(dice(c + 3.0, n), dice(c + 7.0, n)), w = vec2(cos(a), sin(a)); float along = dot(d, w), off = abs(dot(d, vec2(-w.y, w.x)));
    blades += (s < 0.5 ? -0.3 : 0.34) * (1.0 - smoothstep(0.04, 0.13, off)) * (1.0 - smoothstep(0.35, 0.75, abs(along))) * 0.8; } }
  vec2 e = vec2(1.0 / 256.0, 0.0); float h = many(v, 9.0), bumps = 0.5 + (h - many(v + e.xy + e.yx, 9.0)) * 3.2;
  float wave = abs(soft(v * 18.0 + 3.0 * soft(v * 9.0, 9.0), 18.0) * 2.0 - 1.0) * 0.6 + abs(soft(v * 36.0 + 2.0 * soft(v * 18.0, 18.0), 36.0) * 2.0 - 1.0) * 0.4;
  gl_FragColor = vec4(blades, bumps, many(v, 5.0), 1.0 - wave);
}` }));
  page.frustumCulled = false; const scene = new THREE.Scene().add(page), was = renderer.autoClear; renderer.autoClear = true;
  renderer.setRenderTarget(to); renderer.render(scene, new THREE.Camera()); renderer.setRenderTarget(null); renderer.autoClear = was;
  page.geometry.dispose(); page.material.dispose(); grain.value = to.texture;
}

// on: where, in cells. deep: how deep snow gets there, 0 to 1; lies: how much has fallen.
export const LAND_LOOK = `uniform sampler2D grain; uniform float lies; uniform vec2 whole;
vec3 grassy(vec3 c, vec2 on) {
  float most = max(c.r, max(c.g, c.b)), least = min(c.r, min(c.g, c.b)), blue = smoothstep(0.02, 0.12, c.b - c.r), live = smoothstep(0.12, 0.26, most - least) * (1.0 - blue), green = smoothstep(-0.02, 0.06, c.g - c.r);
  vec4 near = texture2D(grain, on * 0.31), mid = texture2D(grain, on.yx * 0.083 + 0.3); float wide = texture2D(grain, on * 0.0171).b * 0.6 + mid.b * 0.4;
  vec3 g = c * mix(vec3(0.86, 0.94, 0.92), vec3(1.15, 1.07, 0.92), smoothstep(0.3, 0.7, wide)) * (1.0 + (near.r - 0.5) * 0.42 * green + (near.g - 0.5) * 0.3 + (mid.g - 0.5) * 0.34);
  c = mix(c, g, live);
  if (blue > 0.0) { // water: soft ripples, and a glint on some of them
    vec2 rim = min(on, whole - on); float open = blue * smoothstep(0.3, 4.0, min(rim.x, rim.y)), calm = texture2D(grain, on * 0.023 + 0.6).b; float w = texture2D(grain, on * vec2(0.17, 0.12)).a * 0.55 + texture2D(grain, on.yx * vec2(0.31, 0.23) + 0.4).a * 0.45;
    c = mix(c, c * (0.9 + 0.2 * w) + vec3(0.1, 0.13, 0.14) * smoothstep(0.8, 0.95, w) * smoothstep(0.35, 0.65, calm), open);
  }
  return c;
}
vec3 snowed(vec3 c, vec2 on, float deep) {
  if (lies <= 0.0 || deep <= 0.02) return c;
  vec4 near = texture2D(grain, on * 0.23), mid = texture2D(grain, on * 0.061 + 0.7); float line = mix(0.78, 0.02, lies), d = deep + (mid.b - 0.5) * 0.22 + (near.b - 0.5) * 0.12;
  float there = smoothstep(line, line + 0.035, d) * smoothstep(0.02, 0.1, deep), thick = smoothstep(line, line + 0.3, d);
  vec3 snow = mix(vec3(0.78, 0.85, 0.95), vec3(0.985, 0.99, 1.0), clamp(0.35 + 0.45 * thick + (mid.g - 0.5) * 1.5 + (near.g - 0.5) * 0.7, 0.0, 1.0));
  c *= 1.0 - 0.2 * smoothstep(line - 0.09, line, d); // wet at its edge
  return mix(c, snow, there * 0.97);
}`;
