// The live quarter turn (approved 2026-12-21): while Q or E turns the city, what's in view is
// drawn from the same 3D models its pictures were made from, at the same angle and in the same
// light, so it visibly turns. Then the pictures of the next side take over.
import * as THREE from 'three';
import type * as Phaser from 'phaser';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CELL } from '../../shared/city/planGrid.ts';
import { built as bridgeParts, type Spot } from './seaBridge.ts';
import { banks, country, HIGH, sideways, SOLID, spread, STONE, wideOf } from '../../shared/city/flyover.ts';
import { carriedLook } from '../../shared/city/scenery.ts';
import { LAMP_UP, signalPiece, type Signal } from '../../shared/city/signals.ts';
import { GLASS } from '../../scripts/render/carModels.ts';
import { ship } from '../../scripts/render/shipModels.ts';
import type { ShipKind } from '../../shared/city/ships.ts';
import type { Triangles } from '../../scripts/render/roadBridgeModels.ts';
import { deckAt, roadBridgeLamps, roadBridgeTowers, TOWER, WIDE as DECK } from '../../shared/city/roadBridges.ts';
import { TURN_OF, Turn } from '../../shared/city/turned.ts';
import { deckTiles } from '../../shared/modernBridges.ts';
import { DOCK_LOOKS } from '../../shared/modernLooks.ts';
import { layOutPlot, type Base } from '../../shared/plotLayout.ts';
import { PLAIN } from './sheets.ts';
import type { Dir } from '../../shared/masterPlan.ts';
import '../../scripts/render/scale.ts'; // registers the made models, as the picture maker does
import '../../scripts/render/districts.ts';
import '../../scripts/render/cityBuildings.ts';
import '../../scripts/render/stationModels.ts';
import '../../scripts/render/signalModels.ts';
import '../../scripts/render/starterModels.ts';
import '../../scripts/render/towerModels.ts';
import '../../scripts/render/oldStationModels.ts';
import '../../scripts/render/airportModels.ts';
import { isAirPicture } from '../../shared/city/airportWorks.ts';
import { light, place } from '../../scripts/render/build.ts';
import { isPane } from '../../scripts/render/windows.ts';
import { cityModels } from '../../scripts/render/cityModels.ts';
import type { Kit, Piece } from '../../scripts/render/scene.ts';
import { iso, tileAt, TILE_W } from '../iso.ts';
import { SIGNAL_GLOW, SOFT, through } from './night.ts';
import { MADE } from '../../scripts/render/made.ts';
import type { Screen3, Stage3, Standing3 } from './audience.ts';
import type { Puffed } from './smoke.ts';
import { PALETTES } from '../palette.ts';
import type { Light } from '../../shared/daylight.ts';
import { tilesOf, isCarried, standingOf, type Decks, type World } from './side.ts';

const PX = TILE_W * CELL / Math.SQRT2; // screen pixels a road unit, at zoom 1
export const UP_PX = PX * Math.cos(Math.PI / 6); // and a unit of height
const UP = Math.PI / 6, ROUND = Math.PI / 4;
const VIEW = new THREE.Vector3(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND));
const SLOW = typeof location === 'undefined' ? 1 : Number(new URLSearchParams(location.search).get('slow')) || 1; // ?slow=10, for review
const MS = 200 * SLOW;

export type Placed = { model: string; x: number; z: number; y?: number; turn: number; size?: number }; // road units
export type Floor = { canvas: HTMLCanvasElement; x: number; y: number; size: number }; // a painted square: where it lies, in one side's pixels
// The lower edge of a card comes towards you, or the ground would cut off what is drawn below its foot: a car's wheels.
const inFront = (shader: { vertexShader: string }) => { shader.vertexShader = shader.vertexShader.replace('mvPosition.xy += rotatedPosition;', 'mvPosition.xy += rotatedPosition; mvPosition.z += max(0.0, -rotatedPosition.y) * 1.8;'); };
// Between two headings the nearer picture is fitted to the real one: its length, width and height go where a box's
// would, as near as a flat picture can (least squares). A plain turn of the picture would tilt its walls.
const WIDE = 0.45, HIGH_PX = 16; // half its width in tiles, and its height
function fitOf(from: number, to: number, long: number): [number, number, number, number] {
  const box = (a: number) => { const on = iso(Math.sin(a), Math.cos(a)), side = iso(Math.cos(a), -Math.sin(a)); return [[on.x * long / 2, -on.y * long / 2], [side.x * WIDE, -side.y * WIDE], [0, HIGH_PX]]; };
  const s = box(from), t = box(to), sum = (a: number[][], i: number, j: number) => a.reduce((n, v, q) => n + v[i]! * s[q]![j]!, 0);
  const xx = sum(s, 0, 0), xy = sum(s, 0, 1), yy = sum(s, 1, 1), d = xx * yy - xy * xy, row = (i: number): [number, number] => { const a = sum(t, i, 0), b = sum(t, i, 1); return [(a * yy - b * xy) / d, (b * xx - a * xy) / d]; };
  return [...row(0), ...row(1)];
}
type Run = { from: number; way: 1 | -1; zoom: number; centre: { x: number; y: number }; by: Turn; ground: Floor[]; width: number; height: number; aside: number; light: Light; puffs: Puffed[]; standing: Standing3[]; stages: Stage3[]; screens: Screen3[]; ships: Ship3[]; snow: number; treeSnow?: HTMLCanvasElement | undefined; cards: Card[]; hidden: Set<string>; signals: Signal[]; bars: Bar[]; decks: Decks }; // aside: pixels from the middle of the picture to `centre`. hidden: x,z of buildings still going up. signals: as they shine now
export type Ship3 = { kind: ShipKind; paint: number; at: { x: number; y: number }; way: { x: number; y: number } };
const WATER = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)]; // of a hull only what is over it
// People, cars and trains, as the pictures they are. heads: something that heads a way, with a picture for each
// of so many headings all round (0 is +y, a quarter is +x); it shows the one for how it is seen now. lit: windows that shine.
export type Shot = { frame: Phaser.Textures.Frame; originX: number; originY: number };
export type Heads = { way: { x: number; y: number }; of: number; long: number; leans?: boolean; shot: (k: number) => Shot }; // long: in tiles. leans: at rest it is turned to its exact heading
// The arm of a level crossing: from its post over the road, in tiles; high: where it turns, in cells; angle: up from lying flat.
export type Bar = { at: { x: number; y: number }; over: { x: number; y: number }; long: number; behind: number; high: number; angle: number; stripes: number };
export type Card = Shot & { at: { x: number; y: number }; up: number; scale: number; heads?: Heads; lit?: boolean; glow?: Glow };
export type Glow = { colour: number; alpha: number; faces?: { x: number; y: number } }; // a light, added to what is under it. faces: only seen from that side

// Night in 3D, as the pictures have it (night.ts): the finished colour darkened, glass lit, over it.
export const white = { value: 0 }, treeSnow = { value: new THREE.Texture() }; // how much snow lies, and what lies on the trees
export const night = { tint: { value: new THREE.Color(1, 1, 1) }, glow: { value: 0 }, zoom: { value: 1 } };
export function dim(material: THREE.Material, glass?: boolean): THREE.Material { // glass: known already, not told by its colour
  const m = material as THREE.MeshStandardMaterial, textured = !!m.map;
  // The same panes as in the pictures: upright ones, and clear glass at any angle. Another skin may have roofs as blue as glass.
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

const placeOf = (p: { x: number; y: number }) => p.x.toFixed(1) + ',' + p.y.toFixed(1);
const ofAirport = (id: string): Piece[] => { const [model, tilt] = id.split('~'); return [{ kit: 'made', model: model!, turn: Number(tilt ?? 0) / 90 }]; };
const piecesOf = (id: string): Piece[] => isAirPicture(id) ? ofAirport(id) : cityModels[id] ?? [{ kit: id.slice(0, id.indexOf('-')) as Kit, model: id.slice(id.indexOf('-') + 1) }];

// Which models a city needs: the page fetches these.
export function modelsOf(world: Pick<World, 'view' | 'scenery'>, baseOf: (key: string) => Base): Placed[] {
  const { view, scenery } = world, out: Placed[] = [], add = (model: string, x: number, y: number, turn: number, more: Partial<Placed> = {}) => out.push({ model, x: x / CELL, z: y / CELL, turn, ...more });
  for (const s of standingOf(world)) add(s.design, s.rect.x + s.rect.w / 2, s.rect.y + s.rect.h / 2, s.turn);
  const over = new Set(scenery.flyovers.flatMap(f => f.cells));
  for (const s of scenery.streets) {
    if (over.has(s.cy * view.cols + s.cx)) continue;
    const x = s.cx * CELL + 1.5, y = s.cy * CELL + 1.5, kind = s.upgrade?.kind, { id, turn } = s.piece;
    if (kind === 'arm') continue;
    if (kind === 'divided') for (const side of [-CELL / 2, CELL / 2]) add(id, x + side * (turn % 2), y + side * (1 - turn % 2), turn);
    else add(id, x, y, turn);
    if (kind === 'flyover') add('roads-road-straight', x, y, 1 - turn % 2, { y: 0.5 });
    for (const p of s.props) add(p.id, p.x, p.y, p.turn);
  }
  const looks = [
    ...view.sites.filter(isCarried).map(s => ({ look: carriedLook(s), rect: tilesOf(s.rect), front: s.front })),
    ...(scenery.harbour ? scenery.harbour.frontage.map(({ dock, ...rect }) => {
      const { out: o } = scenery.harbour!;
      return { look: DOCK_LOOKS[dock], rect, front: (o.x > 0 ? 'E' : o.x < 0 ? 'W' : o.y > 0 ? 'S' : 'N') as Dir };
    }) : []),
  ];
  for (const { look, rect, front } of looks) if (look) for (const s of layOutPlot(look, rect, front, baseOf)) add(s.id, s.at.x, s.at.y, s.turn, { size: s.scale });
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

export class LiveTurn {
  readonly canvas: HTMLCanvasElement;
  ready = false;
  frames = 0; // drawn in the last turn, and how long it took: for the checks
  took = 0;
  protected readonly renderer: THREE.WebGLRenderer; // these: for the city in 3D too (client/three)
  protected readonly scene = new THREE.Scene();
  protected readonly city = new THREE.Group();
  protected readonly baseOf: (key: string) => Base;
  protected slots: { model: string; mesh: THREE.InstancedMesh; at: Float32Array; matrices: Float32Array }[] = [];

  constructor(parent: HTMLElement, baseOf: (key: string) => Base) {
    this.baseOf = baseOf;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.localClippingEnabled = true; // for the ships
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.renderer.domElement;
    Object.assign(this.canvas.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', display: 'none' });
    parent.appendChild(this.canvas);
    light(this.scene);
    this.scene.add(this.city);
  }

  // Build it all once, a little at a time, so the first turn starts at once.
  async prepare(world: World, atlas: HTMLCanvasElement): Promise<void> {
    if (this.ready) return;
    this.land0 = world.view;
    this.scene.background = new THREE.Color(PALETTES[world.terrain.biome].sea);
    await this.stand(world);
    this.sea = new THREE.Color(PALETTES[world.terrain.biome].sea);
    this.city.add(this.hills(world), this.flat(world), this.trees(world, atlas), this.lamps(world));
    this.renderer.setSize(64, 64, false);
    this.camera(1, 64, 64, { x: 0, y: 0 }, 0, 0);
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

  // The city grew: its new models, while the old ones still turn. The land and its trees stay as they were.
  async renew(world: World): Promise<void> { if (this.ready) await this.stand(world); }

  protected rails(world: World): THREE.Mesh[] { return seaBridges(world); }
  // Every model where it stands, in place of those there were.
  protected async stand(world: World): Promise<void> {
    const slots = await this.models(world), gone = this.slots;
    for (const { mesh } of gone) this.city.remove(mesh);
    this.slots = slots;
    for (const { mesh } of slots) this.city.add(mesh);
    if (this.over) { this.city.remove(this.over); this.over.geometry.dispose(); }
    this.city.add(this.over = this.flyovers(world));
    if (this.spans) { for (const m of this.spans) { this.city.remove(m); m.geometry.dispose(); } }
    this.spans = [...this.rails(world), ...await roadBridges(world, this.leaves)];
    this.city.add(...this.spans);
    for (const { mesh } of gone) { mesh.dispose(); await breathe(); } // hundreds, and each takes three.js a while
  }
  protected async models(world: World): Promise<typeof this.slots> {
    const slots: typeof this.slots = [];
    const groups = new Map<string, Placed[]>();
    for (const p of modelsOf(world, this.baseOf)) { const list = groups.get(p.model); if (list) list.push(p); else groups.set(p.model, [p]); }
    const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), y = new THREE.Vector3(0, 1, 0);
    for (const [model, list] of groups) {
      const meshes = await merged(model);
      for (const { geometry, material } of meshes) {
        const mesh = new THREE.InstancedMesh(geometry, material, list.length), at = new Float32Array(list.length * 2);
        list.forEach((p, i) => {
          matrix.compose(new THREE.Vector3(p.x, p.y ?? 0, p.z), turn.setFromAxisAngle(y, p.turn * Math.PI / 2), new THREE.Vector3().setScalar(p.size ?? 1));
          mesh.setMatrixAt(i, matrix);
          at.set([p.x, p.z], i * 2);
        });
        mesh.frustumCulled = false;
        slots.push({ model, mesh, at, matrices: Float32Array.from(mesh.instanceMatrix.array) });
      }
      await new Promise(r => setTimeout(r));
    }
    return slots;
  }

  protected spans?: THREE.Mesh[];
  protected readonly leaves: Leaves = new Map();
  // Roads over the railway, in the shape and colours of their pictures (flyover.ts).
  private over?: THREE.Mesh;
  protected flyovers({ scenery }: World): THREE.Mesh {
    const at: number[] = [], colours: number[] = [], c = new THREE.Color(), UPP = 0.5 * HIGH;
    const quad = (p: number[][], colour: number) => { c.set(colour); for (const i of [0, 1, 2, 0, 2, 3]) { const [x, y, z] = p[i]!; at.push(x! / CELL, z! * UPP, y! / CELL); colours.push(c.r, c.g, c.b); } };
    for (const f of scenery.flyovers) {
      const { line, piers } = f, half = wideOf(f) / 2, rural = country(f), [up, down] = banks(f);
      const spot = (i: number, off: number, z: number) => { const s = sideways(line, i); return [line[i]!.x + s.x * off, line[i]!.y + s.y * off, z]; };
      // A country bridge: earth and stone, then boards on beams, with a railing.
      if (rural) for (let i = 0; i + 1 < line.length; i++) {
        const z = line[i]!.z, y = line[i + 1]!.z, solid = i < up || i >= down, stone = solid && i >= up - STONE && i < down + STONE;
        const strip = (from: number, to: number, over: number, colour: number) => quad([spot(i, from, z + over), spot(i, to, z + over), spot(i + 1, to, y + over), spot(i + 1, from, y + over)], colour);
        if (solid) { strip(-half, half, 0, 0x8f7b52); strip(-1.05, 1.05, 0.005, 0x9a8566); strip(-0.9, 0.9, 0.01, 0xbcae92); for (const r of [-0.39, 0.39]) strip(r - 0.075, r + 0.075, 0.015, 0xa69779); }
        else strip(-half, half, 0, [0xa27a50, 0x91693f, 0xb08a5e, 0x997148][(i * 7 + (i >> 2)) % 4]!);
        for (const w of [-1, 1]) {
          quad([spot(i, w * half, z), spot(i + 1, w * half, y), spot(i + 1, w * (half + (solid ? spread(f, i + 1) : 0)), solid ? 0 : y - 0.17), spot(i, w * (half + (solid ? spread(f, i) : 0)), solid ? 0 : z - 0.17)], stone ? 0xa09a8c : solid ? 0x8f7b52 : 0x74563a);
          if (z > 0.14 && y > 0.14) for (const r of [0.12, 0.24]) quad([spot(i, w * 1.08, z + r), spot(i + 1, w * 1.08, y + r), spot(i + 1, w * 1.08, y + r - 0.05), spot(i, w * 1.08, z + r - 0.05)], 0xb08a5e);
        }
        if (i === up || i === down) { const h = line[i]!.z; quad([spot(i, -half, h), spot(i, half, h), spot(i, half, 0), spot(i, -half, 0)], 0x7d776c); }
      }
      else for (let i = 0; i + 1 < line.length; i++) {
        const z = line[i]!.z, y = line[i + 1]!.z, low = (h: number) => z < SOLID ? 0 : h - 0.24;
        quad([spot(i, -half, z), spot(i, half, z), spot(i + 1, half, y), spot(i + 1, -half, y)], 0xc2c6e4);
        quad([spot(i, -half + 0.36, z + 0.01), spot(i, half - 0.36, z + 0.01), spot(i + 1, half - 0.36, y + 0.01), spot(i + 1, -half + 0.36, y + 0.01)], 0x6a6c7b);
        if (i % 8 < 4) quad([spot(i, -0.04, z + 0.03), spot(i, 0.04, z + 0.03), spot(i + 1, 0.04, y + 0.03), spot(i + 1, -0.04, y + 0.03)], 0xd5d8ea);
        for (const w of [-half, half]) { quad([spot(i, w, z), spot(i + 1, w, y), spot(i + 1, w, low(y)), spot(i, w, low(z))], 0x7b7f97); const wall = 0.17; quad([spot(i, w, z + wall * Math.min(1, z * 5)), spot(i + 1, w, y + wall * Math.min(1, y * 5)), spot(i + 1, w, y), spot(i, w, z)], 0xb6bada); }
      }
      for (const i of piers) for (let k = 0; k < 8; k++) { const p = line[i]!, a = k / 8 * Math.PI * 2, b = (k + 1) / 8 * Math.PI * 2, r = rural ? 0.18 : 0.32, d = (t: number, z: number) => [p.x + Math.cos(t) * r, p.y + Math.sin(t) * r, z]; quad([d(a, 0), d(b, 0), d(b, p.z - 0.2), d(a, p.z - 0.2)], rural ? 0x74563a : 0x8a8ea6); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, dim(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    mesh.frustumCulled = false;
    return mesh;
  }

  protected hills({ terrain }: World): THREE.Object3D {
    const at: number[] = [], colours: number[] = [], palette = PALETTES[terrain.biome], grass = new THREE.Color(palette.grass), rock = new THREE.Color(palette.rock), c = new THREE.Color();
    for (let y = 0; y < terrain.height; y++) for (let x = 0; x < terrain.width; x++) {
      if (!terrain.isHill(x, y)) continue;
      const p = [[x, y], [x, y + 1], [x + 1, y + 1], [x + 1, y]].map(([a, b]) => [a! / CELL, terrain.heightAt(a!, b!) / UP_PX, b! / CELL]);
      const steep = Math.max(...p.map(q => q[1]!)) - Math.min(...p.map(q => q[1]!));
      c.copy(grass).lerp(rock, Math.min(0.8, steep * 1.2));
      for (const i of [0, 1, 2, 0, 2, 3]) { at.push(...p[i]!); colours.push(c.r, c.g, c.b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, dim(new THREE.MeshLambertMaterial({ vertexColors: true })));
    mesh.frustumCulled = false;
    return mesh;
  }

  // What the town's code draws by hand: quays, piers, the big bridges and the depot's yard, as plain slabs.
  protected flat({ view, scenery }: World): THREE.Object3D {
    const group = new THREE.Group(), slabs: { x: number; y: number; w: number; h: number; up: number; colour: number }[] = [];
    for (const b of scenery.bridges) for (const p of deckTiles(b)) slabs.push({ x: p.x - 1, y: p.y - 1, w: 3, h: 3, up: 0.05, colour: 0x7b7f86 });
    const h = scenery.harbour;
    if (h) for (const p of [...h.pier, ...h.quay]) slabs.push({ x: p.x, y: p.y, w: 1, h: 1, up: 0.03, colour: 0xb9b2a2 });
    for (const s of view.sites) if (s.use === 'depot') slabs.push({ ...tilesOf(s.rect), up: 0.02, colour: 0xb4b1a8 });
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dim(new THREE.MeshLambertMaterial()), Math.max(1, slabs.length)), m = new THREE.Matrix4();
    slabs.forEach((s, i) => {
      m.makeScale(s.w / CELL, s.up, s.h / CELL).setPosition((s.x + s.w / 2) / CELL, s.up / 2, (s.y + s.h / 2) / CELL);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, new THREE.Color(s.colour));
    });
    mesh.count = slabs.length;
    mesh.frustumCulled = false;
    group.add(mesh);
    return group;
  }

  // Trees stay the pictures they are: cards that always face you, standing where they grow.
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
  // Whoever is inside a stadium, by the thousand: the same way.
  private crowd({ image, name, cards }: Standing3): THREE.Object3D {
    const n = cards.length, at = new Float32Array(n * 3), size = new Float32Array(n * 4), cut = new Float32Array(n * 4);
    cards.forEach((c, i) => {
      const [x, y, w, h, left, top] = c.cut as [number, number, number, number, number, number];
      at.set([c.at.x / CELL, c.up / UP_PX, c.at.y / CELL], i * 3);
      size.set([left * c.scale / PX, -top * c.scale / PX, w * c.scale / PX, -h * c.scale / PX], i * 4);
      cut.set([x / image.width, y / image.height, w / image.width, h / image.height], i * 4);
    });
    return this.upright(at, size, cut, image, { value: 0 }, name); // the floodlights are on: never dark, and in front of the step behind them
  }
  private readonly maps = new Map<string, THREE.Texture>();
  protected upright(at: Float32Array, size: Float32Array, cut: Float32Array, atlas: CanvasImageSource, white: { value: number }, name?: string): THREE.Mesh {
    const n = at.length / 3, g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 3));
    g.setAttribute('size', new THREE.InstancedBufferAttribute(size, 4));
    g.setAttribute('cut', new THREE.InstancedBufferAttribute(cut, 4));
    g.instanceCount = n;
    const map = (name && this.maps.get(name)) || new THREE.CanvasTexture(atlas as HTMLCanvasElement);
    map.flipY = false;
    if (name) this.maps.set(name, map);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, tint: name ? { value: new THREE.Color(1, 1, 1) } : night.tint, near: { value: name ? 0.15 : 0 }, snow: treeSnow, white }, side: THREE.DoubleSide,
      vertexShader: 'uniform float near; attribute vec3 at; attribute vec4 size; attribute vec4 cut; varying vec2 v; void main() { v = cut.xy + position.xy * cut.zw; vec4 p = modelViewMatrix * vec4(at, 1.0); p.xy += size.xy + position.xy * size.zw; p.z += near; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform sampler2D map; uniform sampler2D snow; uniform float white; uniform vec3 tint; varying vec2 v; void main() { vec4 c = texture2D(map, v); if (c.a < 0.5) discard; if (white > 0.0) { vec4 s = texture2D(snow, v); c.rgb = mix(c.rgb, s.rgb, s.a * white); } gl_FragColor = vec4(c.rgb * tint, 1.0); }',
    }));
    mesh.frustumCulled = false;
    return mesh;
  }

  // The street lamps' light: round each head, and flat on the road under it.
  protected lamps({ scenery }: World): THREE.Object3D {
    const at: number[] = [], flat: number[] = [], hue: number[] = [], to: number[] = []; // to: which way it shines, if only one
    for (const l of lampsOf(scenery)) { at.push(l.x, l.y, l.z); flat.push(l.pool ? 1 : 0); hue.push(1, 0.84, 0.52); to.push(0, 0); }
    for (const s of scenery.signals) {
      const c = new THREE.Color().setHex(SIGNAL_GLOW[s.light], THREE.LinearSRGBColorSpace);
      at.push(s.x / CELL, LAMP_UP[s.light], s.y / CELL); flat.push(-1); hue.push(c.r, c.g, c.b); to.push(s.facing.x, s.facing.y);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('lies', new THREE.Float32BufferAttribute(flat, 1)); // 0 a street lamp's head, 1 its pool, -1 a signal
    g.setAttribute('hue', new THREE.Float32BufferAttribute(hue, 3));
    g.setAttribute('to', new THREE.Float32BufferAttribute(to, 2));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { glow: night.glow, zoom: night.zoom }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float lies; attribute vec3 hue; attribute vec2 to; uniform float zoom; varying float f; varying vec3 h; void main() { f = max(lies, 0.0); h = lies < 0.0 && (modelViewMatrix * vec4(to.x, 0.0, to.y, 0.0)).z < 0.06 ? vec3(0.0) : hue; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = (lies < 0.0 ? 20.0 : mix(26.0, 92.0, lies)) * zoom; }',
      fragmentShader: 'uniform float glow; varying float f; varying vec3 h; void main() { vec2 p = (gl_PointCoord - 0.5) * 2.0; p.y *= 1.0 + f; float a = max(0.0, 1.0 - length(p)); gl_FragColor = vec4(h * a * a * glow * mix(0.95, 0.42, f), 1.0); }',
    }));
    points.frustumCulled = false;
    points.renderOrder = 10;
    this.glows = { g, first: at.length / 3 - scenery.signals.length, at: scenery.signals.map(placeOf) };
    return points;
  }
  // The signals' lamps among those points, as they shine now.
  private glows?: { g: THREE.BufferGeometry; first: number; at: string[] };
  private shine(signals: Signal[]): void {
    const { g, first, at } = this.glows!, now = new Map(signals.map(s => [placeOf(s), s.light])), place = g.getAttribute('position'), hue = g.getAttribute('hue'), c = new THREE.Color();
    at.forEach((key, i) => { const light = now.get(key); if (!light) return; c.setHex(SIGNAL_GLOW[light], THREE.LinearSRGBColorSpace); place.setY(first + i, LAMP_UP[light]); hue.setXYZ(first + i, c.r, c.g, c.b); });
    place.needsUpdate = hue.needsUpdate = true;
  }
  protected sea = new THREE.Color();

  protected readonly view = new THREE.OrthographicCamera();
  protected camera(zoom: number, w: number, h: number, centre: { x: number; y: number }, angle: number, aside: number): void {
    const unit = PX * zoom, cam = this.view;
    cam.left = (-w / 2 - aside) / unit; cam.right = (w / 2 - aside) / unit; cam.top = h / 2 / unit; cam.bottom = -h / 2 / unit; cam.near = 1; cam.far = 2000;
    cam.updateProjectionMatrix();
    this.city.rotation.y = angle;
    const x = centre.x / CELL, z = centre.y / CELL;
    const target = new THREE.Vector3(x * Math.cos(angle) + z * Math.sin(angle), 0, -x * Math.sin(angle) + z * Math.cos(angle));
    cam.position.copy(VIEW).multiplyScalar(800).add(target);
    cam.lookAt(target);
  }

  // Somebody, or a boat, facing you all the way round.
  private readonly cards: THREE.Sprite[] = [];
  private card({ at, up, frame, scale, originX, originY }: Card, tint: number): THREE.Sprite {
    const { cutX, cutY, cutWidth: w, cutHeight: h } = frame, canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d', PLAIN)!.drawImage(frame.source.image as CanvasImageSource, cutX, cutY, w, h, 0, 0, w, h);
    const map = new THREE.CanvasTexture(canvas), sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: tint, alphaTest: 0.4 }));
    map.colorSpace = THREE.SRGBColorSpace;
    sprite.material.onBeforeCompile = inFront;
    sprite.center.set(originX, 1 - originY);
    sprite.scale.set(w * scale / PX, h * scale / PX, 1);
    sprite.position.set(at.x / CELL, up / UP_PX + 0.03, at.y / CELL);
    this.cards.push(sprite);
    return sprite;
  }

  // Smoke: soft dots that keep their place over the chimney on the screen, whichever way it turns.
  private dot?: THREE.CanvasTexture;
  private puffed?: THREE.Group;
  private smoke(puffs: Puffed[]): THREE.Group {
    const all = new THREE.Group();
    if (!this.dot) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), c = canvas.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [at, alpha] of SOFT) g.addColorStop(at, `rgba(255,255,255,${alpha})`);
      c.fillStyle = g; c.fillRect(0, 0, 64, 64);
      this.dot = new THREE.CanvasTexture(canvas);
    }
    for (const p of puffs) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color: p.colour, opacity: p.alpha, depthWrite: false }));
      s.center.set(0.5 - p.dx / p.size, 0.5 + p.dy / p.size);
      s.scale.set(p.size / PX, p.size / PX, 1);
      s.position.set(p.at.x / CELL, p.up / UP_PX, p.at.y / CELL);
      s.userData.faces = p.faces;
      all.add(s);
    }
    return this.puffed = all;
  }

  // The stage of a concert, and what stands behind the crowd.
  // The ships, as they are at this moment: each kind in each paint is made once, with one mesh for each of its materials.
  private readonly hulls = new Map<string, THREE.Group>();
  private hullOf({ kind, paint }: Pick<Ship3, 'kind' | 'paint'>): THREE.Group {
    const id = `${kind}:${paint}`, had = this.hulls.get(id); if (had) return had;
    const model = ship(kind, paint), hull = new THREE.Group(), by = new Map<string, { material: THREE.Material; at: number[]; normal: number[] }>();
    model.updateMatrixWorld(true);
    model.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const material = [m.material].flat()[0] as THREE.MeshStandardMaterial, { type, side, opacity, roughness, metalness } = material, key = [type, material.color?.getHex(), material.emissive?.getHex(), side, opacity, roughness, metalness].join();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld), part = by.get(key) ?? { material, at: [], normal: [] }; by.set(key, part);
      if (!g.attributes.normal) g.computeVertexNormals();
      for (const v of g.attributes.position!.array) part.at.push(v);
      for (const v of g.attributes.normal!.array) part.normal.push(v);
      g.dispose();
    });
    for (const { material, at, normal } of by.values()) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      dim(material, (material as THREE.MeshStandardMaterial).color?.getHex() === GLASS).clippingPlanes = WATER; hull.add(new THREE.Mesh(g, material));
    }
    this.hulls.set(id, hull);
    return hull;
  }
  private afloat(ships: Ship3[]): THREE.Group {
    const all = new THREE.Group();
    for (const s of ships) { const g = this.hullOf(s).clone(); g.position.set(s.at.x / CELL, 0, s.at.y / CELL); g.rotation.y = Math.atan2(s.way.x, s.way.y); all.add(g); }
    return all;
  }
  // Every one of the city's to the card beforehand, a kind at a time: made during a turn they would hold it up.
  async float(kinds: Pick<Ship3, 'kind' | 'paint'>[]): Promise<void> {
    const spot = new THREE.WebGLRenderTarget(4, 4);
    for (const k of kinds) {
      if (this.hulls.has(`${k.kind}:${k.paint}`)) continue;
      await breathe(); while (this.turning) await breathe();
      const hull = this.hullOf(k), scene = new THREE.Scene(); light(scene); scene.add(hull);
      await this.renderer.compileAsync(hull, this.view, this.scene);
      if (this.turning) continue;
      const camera = new THREE.OrthographicCamera(-9, 9, 9, -9, 0.1, 100); camera.position.set(0, 30, 0); camera.lookAt(0, 0, 0);
      this.renderer.setRenderTarget(spot); this.renderer.render(scene, camera); this.renderer.setRenderTarget(null);
      hull.removeFromParent();
    }
    spot.dispose();
  }

  private stage({ x, z, turn, up, layout }: Stage3): THREE.Group {
    const g = new THREE.Group(), add = (model: string, at: { x: number; z: number }, turns: number, size = 1) => { const m = MADE[model]!(); m.position.set(at.x, up, at.z); m.rotation.y = turns * Math.PI / 2; m.scale.setScalar(size); g.add(m); };
    const { place, things, over } = layout;
    if (place) add('concert-stage', place, place.turn, place.size);
    for (const s of things) add(s.model, s, s.turn, s.size);
    if (over) add(over, { x: 0, z: 0 }, 0);
    g.position.set(x, 0, z); g.rotation.y = turn * Math.PI / 2;
    return g;
  }

  // A stadium's big screen, as it is at this moment, or the light on its grass.
  private screen({ canvas, corners, shine }: Screen3): THREE.Mesh {
    const g = new THREE.BufferGeometry(), map = canvas && new THREE.CanvasTexture(canvas);
    g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(c => [c.at.x / CELL, c.up / UP_PX, c.at.y / CELL]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); g.setIndex([0, 2, 1, 0, 3, 2]);
    if (!map) return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xdcffd0, transparent: true, opacity: shine ?? 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map }));
  }

  // The railway on the streets, over the roads' models.
  private decks({ decks: { canvas, cuts }, by }: Run): THREE.Mesh | undefined {
    if (!canvas || !cuts.length) return undefined;
    const at: number[] = [], uv: number[] = [], index: number[] = [];
    cuts.forEach(({ x, y, w, h, at: [X, Y, W, H] }, i) => {
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) { const p = by.back(tileAt(x + w * a, y + h * b)); at.push(p.x / CELL, 0.026, p.y / CELL); uv.push((X + W * a) / canvas.width, (Y + H * b) / canvas.height); }
      index.push(...[0, 1, 2, 0, 2, 3].map(k => i * 4 + k));
    });
    const g = new THREE.BufferGeometry(), map = new THREE.CanvasTexture(canvas);
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
    map.flipY = false; map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(g, dim(new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, transparent: true, depthWrite: false })));
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    return mesh;
  }
  // The arms of the level crossings, as they are now.
  private arms(bars: Bar[], tint: number): THREE.Group {
    const all = new THREE.Group();
    for (const { at, over, long, behind, high, angle, stripes } of bars) {
      const arm = new THREE.Group(), piece = (from: number, to: number, wide: number, colour: number) => {
        const g = new THREE.BoxGeometry((to - from) / CELL, wide, wide).translate((from + to) / 2 / CELL, 0, 0), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: through(colour, tint) }));
        arm.add(m);
      };
      piece(-behind, 0, 0.032, 0x2b3038);
      for (let i = 0; i < stripes; i++) piece(long * i / stripes, long * (i + 1) / stripes, 0.024, i % 2 ? 0xfaf6ec : 0xd4322c);
      arm.rotation.order = 'YZX';
      arm.rotation.set(0, Math.atan2(-over.y, over.x), angle);
      arm.position.set(at.x / CELL, high, at.y / CELL);
      all.add(arm);
    }
    return all;
  }

  // What heads a way: its pictures are all on one sheet, which goes to the graphics card once for all of them.
  private readonly heading: { sprite: THREE.Sprite; card: Card; heads?: Heads; shown: number; fit: THREE.Vector4 }[] = [];
  private readonly sheets = new Map<unknown, THREE.Texture>();
  private sheetOf(image: unknown): THREE.Texture {
    let sheet = this.sheets.get(image);
    if (!sheet) { this.sheets.set(image, sheet = new THREE.Texture(image as HTMLImageElement)); sheet.colorSpace = THREE.SRGBColorSpace; sheet.needsUpdate = true; this.renderer.initTexture(sheet); }
    return sheet;
  }
  // The sheets of these to the card beforehand, so the first turn needn't wait for them.
  async warm(cards: Card[]): Promise<void> {
    for (const image of new Set(cards.filter(c => c.heads || c.glow).map(c => c.frame.source.image))) { this.sheetOf(image); await breathe(); }
  }
  private headed(card: Card, tint: number, glow: number): THREE.Sprite {
    const { heads, glow: light } = card, sheet = this.sheetOf(card.frame.source.image), { version } = sheet.source;
    const map = sheet.clone(), sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, ...(light ? { color: light.colour, opacity: light.alpha, depthWrite: false, blending: THREE.AdditiveBlending } : card.lit ? { opacity: glow, alphaTest: 0.02, depthWrite: false } : { color: tint, alphaTest: 0.4 }) }));
    sheet.source.version = version; // copying it marks the picture as new, and all of it would go to the card again
    const fit = new THREE.Vector4(1, 0, 0, 1);
    sprite.material.onBeforeCompile = shader => {
      shader.uniforms.fit = { value: fit };
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform vec4 fit;\nvoid main() {').replace('mvPosition.xy += rotatedPosition;', 'rotatedPosition = vec2(dot(fit.xy, rotatedPosition), dot(fit.zw, rotatedPosition));\nmvPosition.xy += rotatedPosition;');
      inFront(shader);
    };
    sprite.position.set(card.at.x / CELL, card.up / UP_PX + 0.03, card.at.y / CELL);
    if (card.lit || light) sprite.renderOrder = light ? 2 : 1;
    this.heading.push({ sprite, card, heads, shown: -1, fit });
    this.cards.push(sprite);
    return sprite;
  }
  // The picture for the way each one heads as the city stands now, fitted to it. `along`: how far the turn is. At both
  // ends they are as the still city shows them.
  private head(angle: number, along: number): void {
    const ramp = Math.max(0, Math.min(1, along / 0.25, (1 - along) / 0.25)), much = ramp * ramp * (3 - 2 * ramp), cos = Math.cos(angle), sin = Math.sin(angle);
    for (const s of this.puffed?.children ?? []) { const f = s.userData.faces as { x: number; y: number } | undefined; if (f) s.visible = f.x * (cos - sin) + f.y * (sin + cos) > 0; }
    for (const h of this.heading) {
      const faces = h.card.glow?.faces;
      if (faces) h.sprite.visible = faces.x * (cos - sin) + faces.y * (sin + cos) > -0.1;
      const { way, of, long, leans, shot } = h.heads ?? { way: { x: 0, y: 1 }, of: 1, long: 1, leans: false, shot: () => h.card }, x = way.x * cos + way.y * sin, y = way.y * cos - way.x * sin, step = Math.PI * 2 / of, k = ((Math.round(Math.atan2(x, y) / step) % of) + of) % of, { material } = h.sprite;
      if (k !== h.shown) {
        h.shown = k;
        const { frame: { cutX, cutY, cutWidth: w, cutHeight: high, source: { width: W, height: H } }, originX, originY } = shot(k);
        material.map!.repeat.set(w / W, high / H); material.map!.offset.set(cutX / W, 1 - (cutY + high) / H);
        h.sprite.center.set(originX, 1 - originY);
        h.sprite.scale.set(w * h.card.scale / PX, high * h.card.scale / PX, 1);
      }
      if (!h.heads) continue;
      const on = (a: number, b: number) => { const p = iso(a, b); return Math.atan2(p.y, p.x); }, rest = leans ? on(Math.sin(k * step), Math.cos(k * step)) - on(x, y) : 0;
      const still = [Math.cos(rest), -Math.sin(rest), Math.sin(rest), Math.cos(rest)];
      h.fit.fromArray(fitOf(k * step, Math.atan2(x, y), long).map((v, i) => still[i]! + (v - still[i]!) * much));
    }
  }

  // `arrived`: the next side is drawn underneath.
  // A bridge that opens, as it is when the turn starts.
  open(key: string, now?: { open: number; bars: number; red: boolean }): void { this.leaves.get(key)?.(now); }
  private turning = false;
  async run(r: Run, arrived: Promise<void>): Promise<void> {
    this.turning = true;
    const { tint, glow } = r.light;
    night.tint.value.setRGB((tint >> 16) / 255, (tint >> 8 & 255) / 255, (tint & 255) / 255, THREE.LinearSRGBColorSpace);
    night.glow.value = glow;
    night.zoom.value = r.zoom;
    white.value = r.snow;
    for (const m of this.spans ?? []) if (m.name === 'snow') { m.visible = r.snow > 0; (m.material as THREE.Material).opacity = 0.75 * r.snow; }
    if (r.snow && r.treeSnow && treeSnow.value.image !== r.treeSnow) { treeSnow.value.dispose(); treeSnow.value = new THREE.CanvasTexture(r.treeSnow); treeSnow.value.flipY = false; treeSnow.value.colorSpace = THREE.SRGBColorSpace; }
    (this.scene.background as THREE.Color).setHex(through(this.sea.getHex(), tint));
    const land = this.land(r), decks = this.decks(r);
    for (const s of r.standing) if (s.cards.length) land.add(this.crowd(s));
    for (const s of r.stages) land.add(this.stage(s));
    for (const s of r.screens) land.add(this.screen(s));
    if (decks) land.add(decks); // it goes when the land goes
    const arms = this.arms(r.bars, tint), smoke = this.smoke(r.puffs), ships = this.afloat(r.ships.filter(s => Math.hypot(s.at.x - r.centre.x, s.at.y - r.centre.y) / CELL < Math.hypot(r.width + Math.abs(r.aside) * 2, r.height * 2) / (PX * r.zoom) / 2 + 12));
    // Only what can come into view in this turn; what flies, from further off.
    const reach = Math.hypot(r.width + Math.abs(r.aside) * 2, r.height * 2) / (PX * r.zoom) / 2 + 6, cx = r.centre.x / CELL, cz = r.centre.y / CELL;
    const cards = r.cards.filter(c => Math.hypot(c.at.x / CELL - cx, c.at.y / CELL - cz) < reach + 6 + c.up / UP_PX * 2);
    this.city.add(land, arms, smoke, ships, ...cards.map(c => c.heads || c.glow ? this.headed(c, tint, glow) : this.card(c, tint)));
    // Each signal stands there in both its lights: the other one is left out.
    const dark = new Set(r.signals.map(s => signalPiece({ facing: s.facing, light: s.light === 'red' ? 'green' : 'red' }).id + placeOf(s)));
    this.shine(r.signals);
    for (const { model, mesh, at, matrices } of this.slots) {
      const to = mesh.instanceMatrix.array as Float32Array;
      let n = 0;
      for (let i = 0; i < at.length / 2; i++) if (Math.hypot(at[i * 2]! - cx, at[i * 2 + 1]! - cz) < reach && !r.hidden.has(at[i * 2]!.toFixed(2) + ',' + at[i * 2 + 1]!.toFixed(2)) && !(dark.size && dark.has(model + placeOf({ x: at[i * 2]! * CELL, y: at[i * 2 + 1]! * CELL })))) to.set(matrices.subarray(i * 16, i * 16 + 16), n++ * 16);
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.renderer.setSize(r.width, r.height);
    const from = r.from * Math.PI / 2, sweep = r.way * Math.PI / 2;
    const frame = (k: number) => {
      // Soft at both ends but already moving: 40% steady speed, 60% a sine ease.
      const e = 0.4 * k + 0.6 * (1 - Math.cos(Math.PI * k)) / 2;
      this.camera(r.zoom, r.width, r.height, r.centre, from + sweep * e, r.aside);
      this.head(from + sweep * e, k);
      this.renderer.render(this.scene, this.view);
    };
    frame(0);
    this.canvas.style.display = 'block';
    this.frames = 0;
    // By the screen's own clock, from the first frame it shows: every step is as long as the frame it is seen for.
    const began = performance.now();
    let start = 0;
    await new Promise<void>(done => {
      const tick = (now: number) => {
        start ||= now - 1000 / 60;
        const k = Math.min(1, (now - start) / MS);
        frame(k);
        this.frames++;
        if (k < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    this.took = performance.now() - began; this.turning = false;
    await arrived;
    this.canvas.style.display = 'none';
    this.city.remove(land, arms, smoke, ships, ...this.cards);
    for (const s of smoke.children) spent((s as THREE.Sprite).material);
    arms.traverse(o => { const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>; if (mesh.isMesh) { mesh.geometry.dispose(); spent(mesh.material); } });
    this.heading.length = 0;
    // The sheets stay on the graphics card for the next turn, but for those nothing here used.
    const used = new Set<unknown>(r.cards.map(c => c.frame.source.image));
    for (const [image, s] of this.sheets) if (!used.has(image)) { s.dispose(); this.sheets.delete(image); }
    for (const { material } of this.cards.splice(0)) { material.map!.dispose(); spent(material); }
    land.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) { mesh.geometry.dispose(); const m = mesh.material as THREE.MeshBasicMaterial; m.map?.dispose(); spent(m); }
    });
  }

  // The whole land's bare ground, kept: under the sharper squares of the side being left.
  async lay(floor: Floor[]): Promise<void> {
    const group = this.floor = this.land({ ground: floor, by: new Turn(0, this.land0.width, this.land0.height) }, -2000);
    // To the graphics card now, not during a turn, and one after the other.
    for (const o of group.children) { const { map } = (o as THREE.Mesh).material as THREE.MeshBasicMaterial; if (map) this.renderer.initTexture(map); await breathe(); }
    while (this.turning) await breathe();
    this.city.add(group);
  }
  private floor?: THREE.Group;
  // One of its pictures was painted anew: to the graphics card now, not during a turn.
  relay(canvas: HTMLCanvasElement): void {
    this.floor?.traverse(o => { const { map } = ((o as THREE.Mesh).material ?? {}) as THREE.MeshBasicMaterial; if (map?.image === canvas) { map.needsUpdate = true; this.renderer.initTexture(map); } });
  }
  private land0 = { width: 0, height: 0 };

  // The land's painted squares, laid back down on the ground where they belong.
  private land({ ground, by }: Pick<Run, 'ground' | 'by'>, order = -1000): THREE.Group {
    const group = new THREE.Group();
    [...ground].sort((a, b) => b.size - a.size).forEach(({ canvas, x, y, size }, i) => {
      const corner = (px: number, py: number) => { const p = by.back(tileAt(px, py)); return [p.x / CELL, -0.02, p.y / CELL]; };
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...corner(x, y), ...corner(x + size, y), ...corner(x + size, y + size), ...corner(x, y + size)], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const map = new THREE.CanvasTexture(canvas);
      map.flipY = false; map.colorSpace = THREE.SRGBColorSpace;
      const mesh = new THREE.Mesh(g, dim(new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, depthWrite: false, depthTest: false })));
      mesh.renderOrder = order + i;
      mesh.frustumCulled = false;
      group.add(mesh);
    });
    return group;
  }
}

// A material a turn is done with. One of each kind stays, without its picture: when the last goes, three.js throws its shader
// away too, and the next turn would wait for it to be made again.
const kinds = new Set<string>();
function spent(material: THREE.Material): void {
  const m = material as THREE.MeshBasicMaterial, kind = [m.type, m.customProgramCacheKey(), !!m.map, m.transparent, m.alphaTest, m.vertexColors, m.side].join();
  if (kinds.has(kind)) { m.dispose(); return; }
  kinds.add(kind);
  if (m.map) m.map = null;
}

// Between two pieces of a long job: the page gets its turn when this one has had a few milliseconds.
let since = 0;
export async function breathe(): Promise<void> {
  if (performance.now() - since < 5) return;
  await new Promise(done => setTimeout(done));
  since = performance.now();
}

// A model as few meshes as it has materials.
const built = new Map<string, Promise<{ geometry: THREE.BufferGeometry; material: THREE.Material }[]>>();
const shared = new Map<string, THREE.Material>();
export const forget = (id: string): void => { built.delete(id); }; // for who has made something else of it
export function merged(id: string) {
  let got = built.get(id);
  if (!got) built.set(id, got = (async () => {
    const group = new THREE.Group(), parts = new Map<string, { material: THREE.Material; list: THREE.BufferGeometry[] }>();
    for (const piece of piecesOf(id)) { await place(piece, group as unknown as THREE.Scene); await breathe(); }
    group.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    group.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    for (const mesh of meshes) {
      const whole = mesh.geometry, many = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      many.forEach((material, n) => {
        const m = material as THREE.MeshStandardMaterial;
        const key = [m.type, m.color?.getHex(), m.map?.uuid, m.flatShading, m.side, m.transparent, m.opacity, m.emissive?.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.vertexColors].join();
        let g = whole.index ? whole.toNonIndexed() : whole.clone();
        if (many.length > 1) {
          const spans = whole.groups.filter(s => s.materialIndex === n), keep = new THREE.BufferGeometry();
          for (const name of Object.keys(g.attributes)) {
            const a = g.getAttribute(name);
            keep.setAttribute(name, new THREE.Float32BufferAttribute(spans.flatMap(s => Array.from(a.array.slice(s.start * a.itemSize, (s.start + s.count) * a.itemSize))), a.itemSize));
          }
          g = keep;
        }
        if (!g.getAttribute('position')?.count) return;
        const clean = new THREE.BufferGeometry(), count = g.getAttribute('position').count;
        if (!g.getAttribute('normal')) g.computeVertexNormals();
        for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ...(m.vertexColors ? [['color', 3] as const] : [])] as const) {
          const a = g.getAttribute(name), out = new Float32Array(count * size);
          if (a) for (let i = 0; i < count; i++) for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c);
          clean.setAttribute(name, new THREE.BufferAttribute(out, size));
        }
        clean.applyMatrix4(mesh.matrixWorld);
        let part = parts.get(key);
        if (!part) { let mat = shared.get(key); if (!mat) shared.set(key, mat = dim(m) as THREE.MeshStandardMaterial); parts.set(key, part = { material: mat, list: [] }); }
        part.list.push(clean);
      });
      await breathe();
    }
    return [...parts.values()].map(({ material, list }) => ({ material, geometry: mergeGeometries(list)! }));
  })());
  return got;
}

// The railway's bridges over the sea, the same bars and faces as their pictures (seaBridge.ts). What
// is under the deck goes down past the water's surface, which is flat here: it's painted first, over
// the water whatever its height, and the deck and all above it as usual.
// The road bridges over the sea: the models their pictures are made from.
export type Leaves = Map<string, (l?: { open: number; bars: number; red: boolean }) => void>; // draws what moves of a bridge that opens as it is now
export async function roadBridges({ scenery }: World, leaves: Leaves): Promise<THREE.Mesh[]> {
  leaves.clear();
  if (!scenery.roadBridges.length) return [];
  const { triangles } = await import('../../scripts/render/roadBridgeModels.ts');
  return scenery.roadBridges.flatMap(b => {
    // The snow on its deck: as much as lies when the turn starts.
    const edge = b.line.flatMap((p, i) => { const d = sideways(b.line, i), up = (deckAt(b, b.long * i / (b.line.length - 1)) + 0.12) / CELL; return [-DECK, DECK].flatMap(o => [(p.x + d.x * o) / CELL, up, (p.y + d.y * o) / CELL]); });
    const cover = new THREE.BufferGeometry(), snow = new THREE.Mesh(cover, dim(new THREE.MeshBasicMaterial({ color: '#f7fafd', side: THREE.DoubleSide, transparent: true, depthWrite: false })));
    cover.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3)); cover.setIndex(b.line.slice(1).flatMap((_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2]));
    snow.name = 'snow'; snow.frustumCulled = false; snow.visible = false;
    const of = { kind: b.kind, long: b.long, wet: b.wet, body: b.body, rise: b.rise, climb: b.climb, paint: b.paint }, whole = { from: 0, to: b.long };
    const shapes = (t: Triangles) => [0, 1].map(plain => {
      const n = t.flat.length, own = Array.from({ length: n }, (_, i) => i).filter(i => t.flat[i] === plain), at = new Float32Array(own.length * 9), normal = new Float32Array(own.length * 9), hue = new Float32Array(own.length * 9), g = new THREE.BufferGeometry();
      own.forEach((i, k) => { for (let j = 0; j < 9; j++) { at[k * 9 + j] = t.at[i * 9 + j]! / CELL; normal[k * 9 + j] = t.normal[i * 9 + j]!; hue[k * 9 + j] = t.hue[i * 3 + j % 3]!; } });
      g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.BufferAttribute(hue, 3));
      return g;
    });
    const meshes = (t: Triangles) => shapes(t).map((g, plain) => {
      const mesh = new THREE.Mesh(g, dim(plain ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.12, side: THREE.DoubleSide })));
      mesh.frustumCulled = false;
      return mesh;
    });
    if (b.kind !== 'opening') return [snow, ...meshes(triangles(of, b.line))];
    const moving = (l: { open: number; bars: number; red: boolean }) => triangles({ ...of, ...l, part: { ...whole, moves: true } }, b.line), shut = { open: 0, bars: 0, red: false }, own = meshes(moving(shut)); for (const m of own) m.name = 'moves'; let was = JSON.stringify(shut);
    leaves.set(b.key, (l = shut) => { const now = JSON.stringify(l); if (now === was) return; was = now; shapes(moving(l)).forEach((g, i) => { own[i]!.geometry.dispose(); own[i]!.geometry = g; }); });
    return [snow, ...meshes(triangles({ ...of, part: { ...whole, moves: false } }, b.line)), ...own];
  });
}
export function seaBridges({ scenery }: World): THREE.Mesh[] {
  const parts = [0, 1].map(() => ({ at: [] as number[], colours: [] as number[] })), c = new THREE.Color();
  const quad = (into: number, dots: Spot[], colour: number) => { c.set(colour); const { at, colours } = parts[into]!; for (const i of dots.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) { const [x, y, z] = dots[i]!; at.push(x / CELL, z / CELL, y / CELL); colours.push(c.r, c.g, c.b); } };
  for (const b of scenery.seaBridges) {
    const { bars, faces } = bridgeParts(b);
    for (const f of faces) quad(f.layer ? 1 : 0, f.dots, f.colour);
    for (const { a, b: z, wide, colour, layer } of bars) {
      // A bar as a long box: two ways across it.
      const d = new THREE.Vector3(z[0] - a[0], z[1] - a[1], z[2] - a[2]).normalize(), u = new THREE.Vector3().crossVectors(d, Math.abs(d.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)).normalize().multiplyScalar(wide / 2), v = new THREE.Vector3().crossVectors(d, u).normalize().multiplyScalar(wide / 2);
      const on = (p: Spot, k: number): Spot => { const s = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k % 4]!; return [p[0] + u.x * s[0]! + v.x * s[1]!, p[1] + u.y * s[0]! + v.y * s[1]!, p[2] + u.z * s[0]! + v.z * s[1]!]; };
      for (let k = 0; k < 4; k++) quad(layer ? 1 : 0, [on(a, k), on(a, k + 1), on(z, k + 1), on(z, k)], colour);
    }
  }
  return parts.map(({ at, colours }, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, dim(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, depthTest: !!i, transparent: !i })));
    mesh.renderOrder = i ? 0 : -1;
    mesh.frustumCulled = false;
    return mesh;
  });
}
