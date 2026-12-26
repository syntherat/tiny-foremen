// The traffic of the 3D test: the city's own (shared/city/traffic.ts), with the 3D models its pictures were made from.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MADE } from '../../scripts/render/made.ts';
import { whenOf } from '../../shared/city/day.ts';
import { HIGH } from '../../shared/city/flyover.ts';
import { Lanes } from '../../shared/city/lanes.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { lookOf } from '../../shared/city/siteTrucks.ts';
import { Traffic } from '../../shared/city/traffic.ts';
import type { CityView } from '../../shared/city/view.ts';
import { drawnAt, rowId, vehicleModel, type Paint, type VehicleSheet } from '../../shared/vehicles.ts';
import { night } from '../city/turn.ts';

const MANY = 64; // of one kind and colour at first
type Kind = { mesh: THREE.InstancedMesh; size: number; n: number };

export class Cars {
  readonly group = new THREE.Group();
  readonly traffic: Traffic;
  private readonly sheet: VehicleSheet;
  private readonly kinds = new Map<string, Kind>();
  private readonly paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.12 });

  constructor(view: CityView, scenery: Scenery, sheet: VehicleSheet, now: Date, share: number) {
    this.sheet = sheet;
    this.traffic = new Traffic(view, scenery, new Lanes(view, scenery), share, (kind, paint) => sheet[rowId(kind, paint)]!.long, view.world.seed, whenOf(now));
    this.paint.onBeforeCompile = shader => {
      shader.uniforms.nightTint = night.tint;
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 nightTint;\nvoid main() {').replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\ngl_FragColor.rgb *= nightTint;');
    };
  }

  // Everybody moves; those in view (a circle, in tiles) are drawn.
  update(dt: number, x: number, y: number, reach: number): void {
    this.traffic.unseen = p => Math.hypot(p.x - x, p.y - y) > reach + 6;
    this.traffic.update(dt);
    for (const k of this.kinds.values()) k.n = 0;
    const m = new THREE.Matrix4(), turn = new THREE.Quaternion(), way = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), size = new THREE.Vector3();
    for (const car of this.traffic.cars) {
      if (car.away > 0 || car.gone) continue;
      const pose = this.traffic.pose(car);
      if (Math.hypot(pose.at.x - x, pose.at.y - y) > reach) continue;
      const k = this.kindOf(lookOf(car), car.paint);
      if (k.n >= k.mesh.instanceMatrix.count) this.more(k);
      way.set(-Math.atan(pose.climb * 0.5 * HIGH * CELL / CELL), Math.atan2(pose.way.x, pose.way.y), 0);
      m.compose(at.set(pose.at.x / CELL, 0.02 + pose.z * 0.5 * HIGH, pose.at.y / CELL), turn.setFromEuler(way), size.setScalar(k.size));
      k.mesh.setMatrixAt(k.n++, m);
    }
    for (const { mesh, n } of this.kinds.values()) { mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; }
  }

  private kindOf(look: string, paint: Paint): Kind {
    const id = vehicleModel(look, paint), had = this.kinds.get(id);
    if (had) return had;
    // All of it as one shape, with its colours on its corners: one kind of car is drawn in one go.
    const model = MADE[id]!(), parts: THREE.BufferGeometry[] = [];
    model.updateMatrixWorld(true);
    model.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld), clean = new THREE.BufferGeometry(), n = g.getAttribute('position').count, c = ([mesh.material].flat()[0] as THREE.MeshStandardMaterial).color ?? new THREE.Color(1, 1, 1);
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      clean.setAttribute('position', g.getAttribute('position')); clean.setAttribute('normal', g.getAttribute('normal'));
      const own = [mesh.material].flat()[0]!.vertexColors ? g.getAttribute('color') : undefined;
      clean.setAttribute('color', own ?? new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]!), 3));
      parts.push(clean);
    });
    const kind: Kind = { mesh: new THREE.InstancedMesh(mergeGeometries(parts)!, this.paint, MANY), size: drawnAt(this.sheet[rowId(look, paint)]!.wide), n: 0 };
    kind.mesh.frustumCulled = false; kind.mesh.castShadow = true;
    this.kinds.set(id, kind); this.group.add(kind.mesh);
    return kind;
  }
  private more(k: Kind): void {
    const old = k.mesh, mesh = new THREE.InstancedMesh(old.geometry, this.paint, old.instanceMatrix.count * 2);
    mesh.instanceMatrix.array.set(old.instanceMatrix.array); mesh.frustumCulled = false; mesh.castShadow = true;
    this.group.remove(old); this.group.add(mesh); old.dispose(); k.mesh = mesh;
  }
}
