// The shapes of the 3D city, made off the page's own thread and ready for the graphics card (shapes.ts asks for them): what
// stands there, what moves, and large building sites as far as they are (client/city/siteBuild.ts), cut off where the walls end.
import * as THREE from 'three';
import '../../scripts/render/christmasModels.ts';
import '../../scripts/render/newYearModels.ts';
import { files } from '../../scripts/render/build.ts';
import { MADE } from '../../scripts/render/made.ts';
import { ART_AT } from '../artAt.ts';
import { load, standing, type Ask, type Jobs, type Model } from '../city/siteBuild.ts';
import { forget, merged } from '../city/merged.ts';
import { cut } from './cut.ts';
import { modelOf } from './models.ts';
import type { Job } from './shapes.ts';
import { shinesOf, type Shine } from './shines.ts';
import { CELLS, solidOf, type Part } from './solids.ts';
import { BOWLS } from '../../shared/city/stands.ts';

const SEATED = CELLS.findIndex(c => c > BOWLS.oval!.deep); // of a stadium: simpler than this, its rows of seats would be gone

files.url = path => path.replace(/^\/assets\//, ART_AT + 'models/');

type Numbers = { array: Float32Array | Int8Array | Uint8Array | Uint16Array; size: number; normalized: boolean };
export type Bare = { attributes: Record<string, Numbers>; index?: Uint16Array | Uint32Array | undefined; seen?: number | undefined }; // seen: topOf() in solids.ts
export type Piece = { levels: Bare[]; clear?: Bare | undefined; halo?: Bare | undefined; reach: number; shines: { each: Shine[]; all?: Shine | undefined } }; // one thing, as Solid in solids.ts
export type Site = { solid: Bare; clear?: Bare | undefined; jobs: Jobs; high: number };

const models = new Map<string, Promise<Model>>();
const model = (design: string): Promise<Model> => { let got = models.get(design); if (!got) models.set(design, got = load(design)); return got; };

function partsOf(root: THREE.Object3D): Part[] {
  const parts: Part[] = [];
  root.updateMatrixWorld(true);
  root.traverseVisible(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const material = [m.material].flat()[0]!; if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals();
    const geometry = cut(m.geometry, material.clippingPlanes ?? [], m.matrixWorld); if (geometry.getAttribute('position').count) parts.push({ geometry, material });
  });
  return parts;
}
const bare = (g: THREE.BufferGeometry): Bare => ({ attributes: Object.fromEntries(Object.entries(g.attributes).map(([name, a]) => [name, { array: a.array as Numbers['array'], size: a.itemSize, normalized: a.normalized }])), index: g.index?.array as Bare['index'], seen: g.userData.seen as number | undefined });

async function make(ask: Ask): Promise<Site> {
  const whole = await model(ask.design), before = ask.old && await model(ask.old.design).catch((err: unknown) => { console.warn('no model of what stood there:', err); return undefined; });
  const { site, seen, jobs, high } = standing(ask, whole, before), all = new THREE.Group(); all.add(site, seen);
  const { levels, clear } = solidOf(partsOf(all), false, 1);
  // The building's own model stays for the next time.
  for (const m of [whole, before]) { m?.whole.removeFromParent(); m?.low.removeFromParent(); }
  all.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
  return { solid: bare(levels[0]!), clear: clear && bare(clear), jobs, high };
}

function pieceOf(parts: Part[], windows: boolean | 'all', shines: Piece['shines'] = { each: [] }, many = CELLS.length): Piece {
  const { levels, clear, halo, reach } = solidOf(parts, windows, many); while (levels.length < CELLS.length) levels.push(levels.at(-1)!);
  for (const p of parts) p.geometry.dispose();
  return { levels: levels.map(bare), clear: clear && bare(clear), halo: halo && bare(halo), reach, shines };
}
async function standing3(id: string, windows: boolean): Promise<Piece> { const parts = await merged(id); forget(id); return pieceOf(parts, windows, undefined, id.split('.')[0]! in BOWLS ? SEATED : undefined); }
function piece(id: string): Piece { const model = MADE[id]!(); return pieceOf(partsOf(model), false, shinesOf(model)); }

let last: Promise<unknown> = Promise.resolve(); // sites one after the other: they share the models
const work = async (ask: Job): Promise<Piece | Site> => 'stands' in ask ? standing3(ask.stands, ask.windows) : 'moves' in ask ? pieceOf(partsOf(modelOf(ask.moves)), ask.windows ? 'all' : false) : 'piece' in ask ? piece(ask.piece)
  : last = last.catch(() => {}).then(() => make(ask)) as Promise<Site>;
self.onmessage = ({ data: { n, ask } }: MessageEvent<{ n: number; ask: Job }>) => {
  void work(ask).then(got => {
    const move = new Set([...'solid' in got ? [got.solid] : [...got.levels, got.halo], got.clear].flatMap(b => b ? [...Object.values(b.attributes).map(a => a.array.buffer), ...(b.index ? [b.index.buffer] : [])] : []));
    self.postMessage({ n, got }, { transfer: [...move] as Transferable[] });
  }).catch((err: unknown) => self.postMessage({ n, problem: String(err) }));
};
