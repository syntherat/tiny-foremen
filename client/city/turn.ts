// The city in three dimensions, what every view of it needs (docs/city-3d.md): its models put in their places, the light, the
// camera, trees, bridges and the sea. client/three/city.ts makes the city of the page out of it.
import * as THREE from 'three';
import { HYDRANT_PICTURES } from '../../shared/city/hydrants.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { sideways } from '../../shared/city/flyover.ts';
import { carriedLook } from '../../shared/city/scenery.ts';
import type { Triangles } from '../../scripts/render/roadBridgeModels.ts';
import { deckAt, roadBridgeLamps, roadBridgeTowers, TOWER, WIDE as DECK } from '../../shared/city/roadBridges.ts';
import { DOCK_LOOKS } from '../../shared/modernLooks.ts';
import { layOutPlot, type Base } from '../../shared/plotLayout.ts';
import type { Dir } from '../../shared/masterPlan.ts';
import { light } from '../../scripts/render/build.ts';
import { isPane } from '../../scripts/render/windows.ts';
import { TILE_W } from '../iso.ts';
import { night, treeSnow, white } from './lightNow.ts';
import { breathe } from './merged.ts';
import { PALETTES } from '../palette.ts';
import { tilesOf, isCarried, standingOf, type World } from './side.ts';

const PX = TILE_W * CELL / Math.SQRT2; // screen pixels a road unit, at zoom 1
export const UP_PX = PX * Math.cos(Math.PI / 6); // and a unit of height
const UP = Math.PI / 6, ROUND = Math.PI / 4;
const VIEW = new THREE.Vector3(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND));

export type Placed = { model: string; x: number; z: number; y?: number; turn: number; size?: number; id?: string }; // road units; id: whose it is, a building's or 'street:' and its cell

export function dim(material: THREE.Material, glass?: boolean): THREE.Material { // glass: known already, not told by its colour
  const m = material as THREE.MeshStandardMaterial, textured = !!m.map;
  // What counts as a pane: upright ones, and clear glass at any angle. Another skin may have roofs as blue as glass.
  const panes = glass !== undefined ? glass ? 'clear' : 'none' : material instanceof THREE.MeshBasicMaterial || material.vertexColors ? 'none' : textured ? m.userData.kitMap ? 'none' : 'kit' : m.transparent && m.opacity < 0.9 ? 'clear' : m.color && isPane(m.color.getHex()) ? 'upright' : 'none';
  const pane = { none: '0.0', clear: '1.0', upright: 'step(abs(normalize(standing).y), 0.5)', kit: 'step(0.157, plain.b - plain.r) * step(0.059, plain.g - plain.r) * step(plain.g, plain.b)' }[panes];
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { nightTint: night.tint, nightGlow: night.glow, white });
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 standing; varying vec3 room; varying vec3 inCity;\nvoid main() { standing = normal; room = position; vec4 whole = vec4(position, 1.0);\n#ifdef USE_INSTANCING\nwhole = instanceMatrix * whole;\n#endif\ninCity = whole.xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 nightTint; uniform float nightGlow; uniform float white; varying vec3 standing; varying vec3 room; varying vec3 inCity;\nfloat grain(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }\nfloat drifts(vec2 p) { vec2 i = floor(p), t = fract(p); t = t * t * (3.0 - 2.0 * t); return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), t.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + 1.0), t.x), t.y); }\nvoid main() {')
      .replace('#include <map_fragment>', '#include <map_fragment>\nvec3 plain = pow(max(diffuseColor.rgb, 0.0), vec3(1.0 / 2.2));')
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        ${material instanceof THREE.MeshBasicMaterial ? '' : `if (white > 0.0) { // on whatever faces up, in patches; less on the streets
          float up = abs(normalize(cross(dFdx(inCity), dFdy(inCity))).y), deep = drifts(inCity.xz * 5.0) * 0.7 + drifts(inCity.xz * 13.0) * 0.3, line = mix(0.95, ${material.vertexColors ? '0.24' : '0.42'}, white); bool street = inCity.y < 0.04;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.95, 0.97, 0.985), step(0.5, up) * smoothstep(line - (street ? 0.12 : 0.05), line + (street ? 0.2 : 0.05), deep) * (street ? 0.42 : 0.95));
        }`}
        float someone = step(fract(sin(dot(floor(room * vec3(4.0, 2.7, 4.0)), vec3(12.99, 78.23, 37.72))) * 43758.5), 0.6);
        gl_FragColor.rgb = mix(gl_FragColor.rgb * nightTint, vec3(1.0, 0.85, 0.55), 0.85 * someone * ${pane} * nightGlow);`);
  };
  material.customProgramCacheKey = () => 'night ' + panes + (material instanceof THREE.MeshBasicMaterial ? '' : material.vertexColors ? ' white hill' : ' white');
  return material;
}

// Which models a city needs: the page fetches these.
export function modelsOf(world: Pick<World, 'view' | 'scenery'>, baseOf: (key: string) => Base): Placed[] {
  const { view, scenery } = world, out: Placed[] = [], add = (model: string, x: number, y: number, turn: number, more: Partial<Placed> = {}) => out.push({ model, x: x / CELL, z: y / CELL, turn, ...more });
  for (const s of standingOf(world)) add(s.design, s.rect.x + s.rect.w / 2, s.rect.y + s.rect.h / 2, s.turn, { id: s.id.split('#')[0]! });
  const over = new Set(scenery.flyovers.flatMap(f => f.cells));
  for (const s of scenery.streets) {
    if (over.has(s.cy * view.cols + s.cx)) continue;
    const x = s.cx * CELL + 1.5, y = s.cy * CELL + 1.5, kind = s.upgrade?.kind, { id, turn } = s.piece, own = { id: 'street:' + (s.cy * view.cols + s.cx) };
    if (kind === 'arm') continue;
    if (kind === 'divided') for (const side of [-CELL / 2, CELL / 2]) add(id, x + side * (turn % 2), y + side * (1 - turn % 2), turn, own);
    else add(id, x, y, turn, own);
    if (kind === 'flyover') add('roads-road-straight', x, y, 1 - turn % 2, { y: 0.5, ...own });
    for (const p of s.props) add(p.id, p.x, p.y, p.turn, p.id === HYDRANT_PICTURES[0] ? { id: 'hydrant:' + own.id.slice(7) } : own);
  }
  const looks = [
    ...view.sites.filter(isCarried).map(s => ({ id: s.id, look: carriedLook(s), rect: tilesOf(s.rect), front: s.front })),
    ...(scenery.harbour ? scenery.harbour.frontage.map(({ dock, ...rect }) => {
      const { out: o } = scenery.harbour!;
      return { id: 'harbour', look: DOCK_LOOKS[dock], rect, front: (o.x > 0 ? 'E' : o.x < 0 ? 'W' : o.y > 0 ? 'S' : 'N') as Dir };
    }) : []),
  ];
  for (const { id, look, rect, front } of looks) if (look) for (const s of layOutPlot(look, rect, front, baseOf)) add(s.id, s.at.x, s.at.y, s.turn, { size: s.scale, id });
  for (const l of scenery.landings) add(l.id, l.x, l.y, l.turn);
  return out;
}

// The street lamps, and those of the bridges over the sea, in cells: their heads, and the pools of light under them.
export function lampsOf(scenery: World['scenery']): { x: number; y: number; z: number; pool: boolean }[] {
  const out: ReturnType<typeof lampsOf> = [], add = (x: number, y: number, z: number, pool = false) => { out.push({ x, y, z, pool }); };
  for (const { props } of scenery.streets) for (const p of props) {
    if (!p.id.startsWith('roads-light')) continue;
    const a = p.turn * Math.PI / 2, x = p.x / CELL + Math.sin(a) * 0.14, z = p.y / CELL + Math.cos(a) * 0.14;
    add(x, (p.id === 'roads-light-curved' ? 38 : 34) / UP_PX, z); add(x, 0.02, z, true);
  }
  for (const b of scenery.roadBridges) {
    const at = (s: number) => { const i = Math.round(s / (b.long / (b.line.length - 1))); return { p: b.line[i]!, d: sideways(b.line, i) }; };
    for (const s of roadBridgeLamps(b)) {
      const { p, d } = at(s), h = deckAt(b, s) / CELL;
      for (const e of [-0.8, 0.8]) add((p.x + d.x * e) / CELL, h + 0.5, (p.y + d.y * e) / CELL);
      add(p.x / CELL, h + 0.02, p.y / CELL, true);
    }
    for (const { s, side } of roadBridgeTowers(b)) { const { p, d } = at(s); for (const h of TOWER.windows) add((p.x + d.x * side) / CELL, (deckAt(b, s) + h) / CELL, (p.y + d.y * side) / CELL); }
  }
  return out;
}

export type Slot = { model: string; mesh: THREE.InstancedMesh; at: Float32Array; matrices: Float32Array; ids?: (string | undefined)[] }; // ids: whose each is
// What stands in the 3D city, on one stage: client/three/city.ts adds the land, what moves and how it is drawn.
export abstract class Town3 {
  readonly canvas: HTMLCanvasElement;
  ready = false;
  protected readonly renderer: THREE.WebGLRenderer;
  protected readonly scene = new THREE.Scene();
  protected readonly town = new THREE.Group();
  protected readonly baseOf: (key: string) => Base;
  protected slots: Slot[] = [];

  constructor(parent: HTMLElement, baseOf: (key: string) => Base) {
    this.baseOf = baseOf;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.localClippingEnabled = true; // for the ships
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.renderer.domElement;
    Object.assign(this.canvas.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', display: 'none' });
    parent.appendChild(this.canvas);
    light(this.scene);
    this.scene.add(this.town);
  }

  // Build it all once, a little at a time.
  async prepare(world: World, atlas: HTMLCanvasElement): Promise<void> {
    if (this.ready) return;
    this.scene.background = new THREE.Color(PALETTES[world.terrain.biome].sea);
    await this.stand(world);
    this.sea = new THREE.Color(PALETTES[world.terrain.biome].sea);
    this.town.add(this.flat(world), this.trees(world, atlas));
    this.renderer.setSize(64, 64, false);
    this.camera(1, 64, 64, { x: 0, y: 0 }, 0);
    await this.renderer.compileAsync(this.scene, this.view);
    // Everything to the graphics card, a few models at a time.
    const all = this.slots.map(s => s.mesh);
    for (const m of all) m.visible = false;
    for (let i = 0; i <= all.length; i += 8) {
      const some = all.slice(i, i + 8);
      for (const m of some) m.visible = true;
      this.renderer.render(this.scene, this.view);
      for (const m of some) m.visible = false;
      await breathe();
    }
    for (const m of all) m.visible = true;
    this.ready = true;
  }

  // The city grew: its new models. The land and its trees stay as they were.
  async renew(world: World): Promise<void> { if (this.ready) await this.stand(world); }

  protected abstract models(world: World): Promise<Slot[]>;
  protected abstract flat(world: World): THREE.Object3D; // what is drawn by hand
  // Every model where it stands, in place of those there were.
  protected async stand(world: World): Promise<void> {
    const slots = await this.models(world), gone = this.slots;
    for (const { mesh } of gone) this.town.remove(mesh);
    this.slots = slots;
    for (const { mesh } of slots) this.town.add(mesh);
    const were = this.spans ?? [], spans = await roadBridges(world, this.leaves, this.bridges), stay = new Set(spans);
    for (const m of were) if (!stay.has(m)) { this.town.remove(m); m.geometry.dispose(); }
    this.spans = spans;
    if (this.spans.length) this.town.add(...this.spans); // with none three.js reports an error
    for (const { mesh } of gone) { mesh.dispose(); await breathe(); } // hundreds, and each takes three.js a while
  }

  protected spans?: THREE.Mesh[];
  protected readonly leaves: Leaves = new Map();
  private readonly bridges: Bridges = new Map();
  // Trees are pictures: cards that always face you, standing where they grow.
  protected trees({ plants: { wilds, frames } }: World, atlas: HTMLCanvasElement): THREE.Object3D {
    const n = wilds.length / 6, at = new Float32Array(n * 3), size = new Float32Array(n * 4), cut = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const k = i * 6, f = wilds[k + 3]! * 6, sx = wilds[k + 4]!, sy = wilds[k + 5]!;
      at.set([(wilds[k]! + 0.5) / CELL, wilds[k + 2]! / UP_PX, (wilds[k + 1]! + 0.5) / CELL], i * 3);
      size.set([-frames[f + 4]! * sx, frames[f + 5]! * sy, frames[f + 2]! * sx, -frames[f + 3]! * sy].map(v => v / PX), i * 4);
      cut.set([frames[f]! / atlas.width, frames[f + 1]! / atlas.height, frames[f + 2]! / atlas.width, frames[f + 3]! / atlas.height], i * 4);
    }
    return this.upright(at, size, cut, atlas, white);
  }
  protected upright(at: Float32Array, size: Float32Array, cut: Float32Array, atlas: CanvasImageSource, white: { value: number }): THREE.Mesh {
    const n = at.length / 3, g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 3));
    g.setAttribute('size', new THREE.InstancedBufferAttribute(size, 4));
    g.setAttribute('cut', new THREE.InstancedBufferAttribute(cut, 4));
    g.instanceCount = n;
    const map = new THREE.CanvasTexture(atlas as HTMLCanvasElement);
    map.flipY = false;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, tint: night.tint, snow: treeSnow, white }, side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 at; attribute vec4 size; attribute vec4 cut; varying vec2 v; void main() { v = cut.xy + position.xy * cut.zw; vec4 p = modelViewMatrix * vec4(at, 1.0); p.xy += size.xy + position.xy * size.zw; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform sampler2D map; uniform sampler2D snow; uniform float white; uniform vec3 tint; varying vec2 v; void main() { vec4 c = texture2D(map, v); if (c.a < 0.5) discard; if (white > 0.0) { vec4 s = texture2D(snow, v); c.rgb = mix(c.rgb, s.rgb, s.a * white); } gl_FragColor = vec4(c.rgb * tint, 1.0); }',
    }));
    mesh.frustumCulled = false;
    return mesh;
  }

  // A bridge that opens, as far as it is now.
  protected open(key: string, now?: { open: number; bars: number; red: boolean }): void { this.leaves.get(key)?.(now); }
  protected sea = new THREE.Color();

  protected readonly view = new THREE.OrthographicCamera();
  protected camera(zoom: number, w: number, h: number, centre: { x: number; y: number }, angle: number): void {
    const unit = PX * zoom, cam = this.view;
    cam.left = -w / 2 / unit; cam.right = w / 2 / unit; cam.top = h / 2 / unit; cam.bottom = -h / 2 / unit; cam.near = 1; cam.far = 2000;
    cam.updateProjectionMatrix();
    this.town.rotation.y = angle;
    const x = centre.x / CELL, z = centre.y / CELL;
    const target = new THREE.Vector3(x * Math.cos(angle) + z * Math.sin(angle), 0, -x * Math.sin(angle) + z * Math.cos(angle));
    cam.position.copy(VIEW).multiplyScalar(800).add(target);
    cam.lookAt(target);
  }
}

// The railway's bridges over the sea (seaBridge.ts). What
// is under the deck goes down past the water's surface, which is flat here: it's painted first, over
// the water whatever its height, and the deck and all above it as usual.
// The road bridges over the sea.
export type Leaves = Map<string, (l?: { open: number; bars: number; red: boolean }) => void>; // draws what moves of a bridge that opens as it is now
export type Bridges = Map<string, { meshes: THREE.Mesh[]; leaf?: ReturnType<Leaves['get']> }>; // those that stand, by all there is to know of each
export async function roadBridges({ scenery }: World, leaves: Leaves, had: Bridges = new Map()): Promise<THREE.Mesh[]> {
  const were = new Map(had); leaves.clear(); had.clear();
  if (!scenery.roadBridges.length) return [];
  const { triangles } = await import('../../scripts/render/roadBridgeModels.ts');
  const make = (b: World['scenery']['roadBridges'][number]): THREE.Mesh[] => {
    // The snow on its deck: as much as lies when the turn starts.
    const edge = b.line.flatMap((p, i) => { const d = sideways(b.line, i), up = (deckAt(b, b.long * i / (b.line.length - 1)) + 0.12) / CELL; return [-DECK, DECK].flatMap(o => [(p.x + d.x * o) / CELL, up, (p.y + d.y * o) / CELL]); });
    const cover = new THREE.BufferGeometry(), snow = new THREE.Mesh(cover, dim(new THREE.MeshBasicMaterial({ color: '#f7fafd', side: THREE.DoubleSide, transparent: true, depthWrite: false })));
    cover.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3)); cover.setIndex(b.line.slice(1).flatMap((_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2]));
    snow.name = 'snow'; snow.userData.bridge = b.key; snow.frustumCulled = false; snow.visible = false;
    const of = { kind: b.kind, long: b.long, wet: b.wet, body: b.body, rise: b.rise, climb: b.climb, paint: b.paint }, whole = { from: 0, to: b.long };
    const shapes = (t: Triangles) => [0, 1].map(plain => {
      const n = t.flat.length, own = Array.from({ length: n }, (_, i) => i).filter(i => t.flat[i] === plain), at = new Float32Array(own.length * 9), normal = new Float32Array(own.length * 9), hue = new Float32Array(own.length * 9), g = new THREE.BufferGeometry();
      own.forEach((i, k) => { for (let j = 0; j < 9; j++) { at[k * 9 + j] = t.at[i * 9 + j]! / CELL; normal[k * 9 + j] = t.normal[i * 9 + j]!; hue[k * 9 + j] = t.hue[i * 3 + j % 3]!; } });
      g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.BufferAttribute(hue, 3));
      return g;
    });
    const meshes = (t: Triangles) => shapes(t).map((g, plain) => {
      const mesh = new THREE.Mesh(g, dim(plain ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.12, side: THREE.DoubleSide })));
      mesh.frustumCulled = false; mesh.userData.bridge = b.key;
      return mesh;
    });
    if (b.kind !== 'opening') return [snow, ...meshes(triangles(of, b.line))];
    const moving = (l: { open: number; bars: number; red: boolean }) => triangles({ ...of, ...l, part: { ...whole, moves: true } }, b.line), shut = { open: 0, bars: 0, red: false }, own = meshes(moving(shut)); for (const m of own) m.name = 'moves'; let was = JSON.stringify(shut);
    leaves.set(b.key, (l = shut) => { const now = JSON.stringify(l); if (now === was) return; was = now; shapes(moving(l)).forEach((g, i) => { own[i]!.geometry.dispose(); own[i]!.geometry = g; }); });
    return [snow, ...meshes(triangles({ ...of, part: { ...whole, moves: false } }, b.line)), ...own];
  };
  const out: THREE.Mesh[] = [];
  for (const b of scenery.roadBridges) {
    const key = JSON.stringify(b), old = were.get(key);
    if (old) { // it stands as it did, all of it: works on it may be over
      had.set(key, old); if (old.leaf) leaves.set(b.key, old.leaf);
      for (const m of old.meshes) { m.geometry.setDrawRange(0, Infinity); m.visible = m.name !== 'snow'; }
      out.push(...old.meshes); continue;
    }
    const meshes = make(b); had.set(key, { meshes, leaf: leaves.get(b.key) }); out.push(...meshes);
    await breathe(); // each takes a while
  }
  return out;
}
