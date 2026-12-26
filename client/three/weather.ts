// The weather over the 3D city (docs/weather.md): the shadows of clouds, mist, rain, falling snow and lightning, over the
// whole picture. What it is doing is worked out in client/city/overhead.ts. Every drop and flake has a place of its own, and
// the graphics card moves it: nothing is worked out here for each.
import * as THREE from 'three';
import { mixColor, type Light } from '../../shared/daylight.ts';
import { noise } from '../../shared/noise.ts';
import { DROPS, FEW, FLAKES, FULL, Overhead, PATCH, patches, stepsOf } from '../city/overhead.ts';
import { through } from '../city/night.ts';
import { TILE_W } from '../iso.ts';

const MOST = Math.ceil(DROPS * 1.8), ROUND = 1024; // drops at once; what they have fallen starts again from 0 there, and none of them jumps
const GROUND = TILE_W * Math.SQRT1_2; // the city's pixels a tile, along the ground
type Step = (dx: number, dy: number) => { x: number; y: number };
const rgb = (c: number) => new THREE.Vector3((c >> 16) / 255, (c >> 8 & 255) / 255, (c & 255) / 255);

export class Weather extends Overhead {
  readonly group = new THREE.Group();
  private readonly air: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly drops: Bits; private readonly rings: Bits; private readonly flakes: Bits;
  private fallen = { drops: [0, 0], flakes: [0, 0] } as Record<'drops' | 'flakes', [number, number]>; // how far down and over, in screens

  constructor() {
    super();
    const g = new THREE.BufferGeometry(), dark = patches('20,32,56', 0.5, 0.68).data, pale = patches('255,255,255', 0.2, 0.9).data, both = new Uint8Array(PATCH * PATCH * 2);
    for (let i = 0; i < PATCH * PATCH; i++) { both[i * 2] = dark[i * 4 + 3]!; both[i * 2 + 1] = pale[i * 4 + 3]!; }
    const map = new THREE.DataTexture(both, PATCH, PATCH, THREE.RGFormat); map.unpackAlignment = 1; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.air = new THREE.Mesh(g, AIR); AIR.uniforms.map!.value = map;
    this.drops = bits(MOST, RAIN); this.rings = bits(Math.ceil(MOST / 9), RINGS); this.flakes = bits(FLAKES, SNOW);
    [this.air, this.drops, this.rings, this.flakes].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 100 + i; m.visible = false; this.group.add(m); });
  }

  // step: tiles for a step on the screen. centre: the tile in the middle.
  update(dt: number, wide: number, high: number, zoom: number, centre: { x: number; y: number }, step: Step, light: Light): void {
    const { now, thick } = this, dark = this.shadow(light), flash = this.flash(dt);
    if (!now) return;
    const u = AIR.uniforms, layers = u.layers!.value as THREE.Vector4[]; let n = 0;
    this.air.visible = dark > 0.005 || thick > 0.01 || flash > 0;
    if (this.air.visible) {
      const across = step(wide / 2, 0), down = step(0, high / 2);
      u.across!.value.set(across.x, across.y); u.down!.value.set(down.x, down.y); u.centre!.value.set(centre.x, centre.y);
      for (const [scale, alpha, along] of [[7, dark, this.blown], [5, thick * 0.42, this.blown * 0.8], [9, thick * 0.42, this.blown * -0.5 + 777]] as const) for (const { size, shows } of stepsOf(wide / zoom, scale)) { const by = GROUND / size / PATCH; layers[n++]!.set(by, -along / 16 * by % 1, 0, alpha * shows); }
      u.veil!.value.copy(rgb(through(0xdde4ea, light.tint))); u.mist!.value.copy(rgb(through(0xe6ebef, light.tint))); u.thick!.value = thick * 0.32; u.flash!.value = flash;
    }
    const { fall, snow, wind } = now, room = Math.min(1.8, wide * high / FULL), calm = FEW.matches ? 0.4 : 1, screen = [wide, high] as const;
    const on = (mesh: Bits, count: number, values: Record<string, unknown>) => {
      mesh.visible = count > 0; mesh.geometry.instanceCount = count; if (!count) return;
      for (const [k, v] of Object.entries(values)) { const to = mesh.material.uniforms[k]!; if (to.value?.set && Array.isArray(v)) to.value.set(...v); else to.value = v; }
    };
    const drops = snow ? 0 : Math.round(fall * DROPS * room * calm);
    if (drops) {
      const down = 1050, over = 90 + 420 * wind, long = 15 + 15 * fall, l = Math.hypot(down, over), gone = this.fallen.drops;
      gone[0] = (gone[0] + down * dt / high) % ROUND; gone[1] = (gone[1] + over * dt / wide) % ROUND;
      on(this.drops, Math.min(MOST, drops), { screen, gone, streak: [over / l * long, down / l * long], colour: rgb(through(0xe2ecf6, mixColor(light.tint, 0xffffff, 0.35))), alpha: 0.3 + 0.2 * fall });
    } else this.drops.visible = false;
    // Where drops land, close up.
    on(this.rings, zoom > 0.7 ? Math.floor(drops / 9) : 0, { screen, age: this.age * 2.4 % 997, zoom, colour: rgb(through(0xe4eef7, light.tint)) });
    const flakes = snow ? Math.min(FLAKES, Math.round(fall * FLAKES * room * calm)) : 0;
    if (flakes) {
      const gone = this.fallen.flakes; gone[0] = (gone[0] + (55 + 130 * wind) * dt / high) % ROUND; gone[1] = (gone[1] + (18 + 420 * wind * wind) * dt / wide) % ROUND;
      on(this.flakes, flakes, { screen, gone, age: this.age * 1.3 % (Math.PI * 2), colour: rgb(mixColor(light.tint, 0xffffff, 0.45)) });
    } else this.flakes.visible = false;
  }
}

type Bits = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
// own: where on the screen it began (0 to 1), how fast it is, how big it is.
function bits(n: number, look: THREE.ShaderMaterial): Bits {
  const g = new THREE.InstancedBufferGeometry(), own = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) own.set([noise(i, 1, 623), noise(i, 2, 623), Math.round((0.8 + noise(i, 3, 623) * 0.4) * ROUND) / ROUND, noise(i, 4, 623) ** 2], i * 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('own', new THREE.InstancedBufferAttribute(own, 4)); g.instanceCount = 0;
  return new THREE.Mesh(g, look);
}

const over = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const AIR = new THREE.ShaderMaterial({
  ...over, uniforms: { map: { value: null }, across: { value: new THREE.Vector2() }, down: { value: new THREE.Vector2() }, centre: { value: new THREE.Vector2() }, layers: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, veil: { value: new THREE.Vector3() }, mist: { value: new THREE.Vector3() }, thick: { value: 0 }, flash: { value: 0 } },
  vertexShader: 'uniform vec2 across; uniform vec2 down; uniform vec2 centre; varying vec2 at; void main() { at = centre + across * position.x - down * position.y; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D map; uniform vec4 layers[6]; uniform vec3 veil; uniform vec3 mist; uniform float thick; uniform float flash; varying vec2 at;
vec4 all = vec4(0.0);
void lay(vec3 colour, float alpha) { all = vec4(colour * alpha + all.rgb * (1.0 - alpha), alpha + all.a * (1.0 - alpha)); }
float patchy(vec4 l, int which) { if (l.w < 0.005) return 0.0; vec2 c = texture2D(map, at * l.x + vec2(l.y, 0.0)).rg; return (which == 0 ? c.r : c.g) * l.w; }
void main() {
  lay(vec3(0.078, 0.125, 0.22), patchy(layers[0], 0)); lay(vec3(0.078, 0.125, 0.22), patchy(layers[1], 0));
  lay(veil, thick);
  for (int i = 2; i < 6; i++) lay(mist, patchy(layers[i], 1));
  gl_FragColor = vec4(all.rgb + vec3(0.875, 0.91, 1.0) * flash, all.a);
}`,
});
const HASH = 'float some(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }\nattribute vec4 own; uniform vec2 screen; varying vec2 v; vec4 put(vec2 at) { return vec4(at.x / screen.x * 2.0 - 1.0, 1.0 - at.y / screen.y * 2.0, 0.0, 1.0); }\n';
const RAIN = new THREE.ShaderMaterial({
  ...over, uniforms: { screen: { value: new THREE.Vector2() }, gone: { value: new THREE.Vector2() }, streak: { value: new THREE.Vector2() }, colour: { value: null }, alpha: { value: 0 } },
  vertexShader: `${HASH}uniform vec2 gone; uniform vec2 streak;
void main() {
  v = position.xy; float down = own.y + gone.x * own.z;
  vec2 at = vec2(fract(some(vec2(own.x, floor(down))) + own.x + gone.y * own.z), fract(down)) * screen, side = normalize(vec2(streak.y, -streak.x)) * 1.25;
  gl_Position = put(at - streak * (v.y * 0.5 + 0.5) + side * v.x);
}`,
  fragmentShader: 'uniform vec3 colour; uniform float alpha; varying vec2 v; void main() { float a = alpha * min(1.0, (1.0 - abs(v.x)) * 1.7); gl_FragColor = vec4(colour * a, a); }',
});
const RINGS = new THREE.ShaderMaterial({
  ...over, uniforms: { screen: { value: new THREE.Vector2() }, age: { value: 0 }, zoom: { value: 1 }, colour: { value: null } },
  vertexShader: `${HASH}uniform float age; uniform float zoom; varying float wide;
void main() {
  float t = age + own.x; wide = (1.0 + fract(t) * 3.5) * zoom; v = position.xy * (wide + 2.0);
  gl_Position = put(vec2(some(vec2(own.y, floor(t))), some(vec2(floor(t), own.x))) * screen + v * vec2(1.0, 0.5));
}`,
  fragmentShader: 'uniform vec3 colour; uniform float zoom; varying vec2 v; varying float wide; void main() { float a = 0.5 * clamp(0.5 + 0.45 * zoom - abs(length(v) - wide), 0.0, 1.0); if (a <= 0.0) discard; gl_FragColor = vec4(colour * a, a); }',
});
const SNOW = new THREE.ShaderMaterial({
  ...over, uniforms: { screen: { value: new THREE.Vector2() }, gone: { value: new THREE.Vector2() }, age: { value: 0 }, colour: { value: null } },
  vertexShader: `${HASH}uniform vec2 gone; uniform float age;
void main() {
  v = position.xy; float down = own.y + gone.x * (floor((0.5 + own.w) * own.z * 1024.0) / 1024.0);
  vec2 at = vec2(fract(some(vec2(own.x, floor(down))) + own.x + gone.y * own.z - cos(age + own.x * 7.0) * 12.3 / screen.x), fract(down)) * (screen + 24.0) - 12.0;
  gl_Position = put(at + v * (2.25 + 3.5 * own.w));
}`,
  fragmentShader: `uniform vec3 colour; varying vec2 v;
void main() { float r = length(v), k = r < 0.18 ? mix(1.0, 0.6, r / 0.18) : r < 0.5 ? mix(0.6, 0.2, (r - 0.18) / 0.32) : mix(0.2, 0.0, min(1.0, (r - 0.5) / 0.5)); gl_FragColor = vec4(colour * k, k); }`,
});
