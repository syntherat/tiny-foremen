// Opens the city in 3D: what it is made of is fetched, its land planned, and then it is drawn (scene.ts).
import type * as Phaser from 'phaser';
import '../city/scene.ts'; // first, as in the city: its parts need each other in this order
import { cuttings } from '../../shared/city/cuttings.ts';
import { airportStaged } from '../../shared/city/airportWorks.ts';
import type { Wild } from '../../shared/city/plants.ts';
import { Lanes } from '../../shared/city/lanes.ts';
import { placesAre } from '../../shared/city/parking.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { lyingNow } from '../../shared/city/sky.ts';
import type { CityView } from '../../shared/city/view.ts';
import { terrainOf } from '../../shared/terrain.ts';
import type { TrainSheets } from '../../shared/trains.ts';
import type { VehicleSheet } from '../../shared/vehicles.ts';
import { files } from '../../scripts/render/build.ts';
import { ART_AT } from '../artAt.ts';
import { DENSE } from '../device.ts';
import { originOf } from '../modernBuildings.ts';
import { NATURE, prepareNature, wildLook } from '../nature.ts';
import type { Opening, Shown } from '../city/shown.ts';
import { breathe } from '../city/merged.ts';
import type { World } from '../city/side.ts';
import type { Plants } from '../city/worker.ts';
import { carsOf } from './cars.ts';
import { Scene3 } from './scene.ts';
import { soon } from './shapes.ts';

const SMALL = new Set(['bush', 'flower', 'grass', 'mushroom', 'reeds', 'lily']);

// The few things the trees' sheet and the kits' sizes ask of the 2D engine, which isn't started here.
type Frame = { cutX: number; cutY: number; cutWidth: number; cutHeight: number; pivotX: number; pivotY: number };
async function pretend(kits: string[]): Promise<{ scene: Phaser.Scene; atlas: () => { canvas: HTMLCanvasElement; frames: Map<string, Frame> } }> {
  const images = new Map<string, HTMLImageElement>(), json = new Map<string, unknown>(), frames = new Map<string, Frame>();
  let canvas!: HTMLCanvasElement;
  await Promise.all([
    ...NATURE.map(async f => { const i = new Image(); i.src = `${ART_AT}kenney/nature/${f}.png`; await i.decode(); images.set(`kenney/nature/${f}`, i); }),
    ...kits.map(async k => json.set(`kenney/${k}/origins`, await (await fetch(`${ART_AT}kenney/${k}/origins.json`)).json())),
  ]);
  const textures = {
    get: (key: string) => ({ getSourceImage: () => images.get(key) }), remove: () => {}, exists: () => false,
    createCanvas: (_: string, width: number, height: number) => {
      canvas = Object.assign(document.createElement('canvas'), { width, height });
      return { context: canvas.getContext('2d', { willReadFrequently: true }), refresh: () => {}, add: (name: string, _n: number, cutX: number, cutY: number, cutWidth: number, cutHeight: number) => { const f = { cutX, cutY, cutWidth, cutHeight, pivotX: 0, pivotY: 0 }; frames.set(name, f); return f; } };
    },
  };
  return { scene: { textures, cache: { json } } as unknown as Phaser.Scene, atlas: () => ({ canvas, frames }) };
}

export async function open3(opening: Opening): Promise<Shown> {
  let base: ConstructorParameters<typeof Scene3>[2] | undefined;
  const city = new Scene3(document.getElementById('game')!, opening, key => base!(key));
  void start(city, opening, of => { base = of; }).catch((e: unknown) => { opening.failed(e as Error); throw e; });
  return city;
}

// For the checks: ?snow=0.5, ?wet=1, ?sharp=2 (four times the pixels), and a place: ?x=&y= (tiles) &zoom= &turn= (0 to 3).
async function start(city: Scene3, opening: Opening, based: (of: ConstructorParameters<typeof Scene3>[2]) => void): Promise<void> {
  const q = new URLSearchParams(location.search), number = (name: string) => q.has(name) ? Number(q.get(name)) : undefined, date = opening.now();
  const { world: { seed } } = opening.view, land = airportStaged(opening.view, Date.now()), planned = city.paint(land);
  const json = async <T>(path: string) => await (await fetch(ART_AT + path)).json() as T;
  const [{ scene, atlas }, cars, trains] = await Promise.all([pretend(['roads', 'suburban', 'commercial', 'industrial', 'cars', 'made']), json<VehicleSheet>('kenney/vehicles/vehicles.json').then(sheet => { if (opening.traffic) soon(carsOf(sheet).map(id => 'made/' + id)); return sheet; }), json<TrainSheets>('trains/trains.json')]);
  based(key => originOf(scene, key).base);
  const terrain = cuttings(terrainOf(land), land);
  const snow = number('snow') ?? (opening.sky ? 0 : lyingNow(terrain.biome, seed, date));
  prepareNature(scene, terrain.biome);
  const { canvas, frames } = atlas(), names = new Map<string, number>(), cuts: number[] = [], small: number[] = [];
  // The city as this plan has it, on the same land.
  const worldOf = (view: CityView, scenery: Scenery, all: Wild[]): World => {
    const list = new Float32Array(all.length * 6);
    all.forEach((w, i) => {
      const look = wildLook(w, terrain.biome), f = frames.get(look.frame)!;
      let n = names.get(look.frame);
      if (n === undefined) { names.set(look.frame, n = names.size); cuts.push(f.cutX, f.cutY, f.cutWidth, f.cutHeight, f.pivotX * f.cutWidth, f.pivotY * f.cutHeight); small.push(SMALL.has(w.kind) ? 1 : 0); }
      list.set([w.x, w.y, w.up, n, look.scale * look.tall / f.cutHeight, Math.abs(look.scale) * look.tall / f.cutHeight], i * 6);
    });
    const plants: Plants = { image: undefined as unknown as ImageBitmap, wilds: list, frames: Float32Array.from(cuts), small: Uint8Array.from(small) };
    return { view, terrain, scenery, plants, names: [...names.keys()], flats: undefined as unknown as World['flats'] };
  };
  await breathe();
  const { scenery, plants, lanes: ways, points, places } = await planned, lanes = Lanes.back(ways, points), world = worldOf(land, scenery, plants);
  placesAre(places, land, scenery, lanes);
  opening.onPlanned();
  files.url = path => path.replace(/^\/assets\//, ART_AT + 'models/');
  await city.begin({ world, lanes, atlas: canvas, sheets: { cars, trains }, snow, fixed: q.has('snow') || q.has('wet'), wet: number('wet') ?? 0, sharp: number('sharp') ?? DENSE, traffic: opening.traffic, people: opening.people, now: opening.now, worldOf });
  if (['x', 'y', 'zoom', 'turn'].some(k => q.has(k))) city.view3(number('x') ?? land.width / 2, number('y') ?? land.height / 2, number('zoom') ?? city.zoom, number('turn') ?? 0);
  if (q.has('shadows')) city.shade(true);
  Object.assign(window, { three: city, setView: (view: CityView) => city.setView(view), view: land }); // for the checks
  opening.onReady();
}
