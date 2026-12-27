// Opens the city in 3D: what it is made of is fetched, its land planned, and then it is drawn (scene.ts).
import { cuttings, landKey } from '../../shared/city/cuttings.ts';
import { airportStaged } from '../../shared/city/airportWorks.ts';
import type { Wild } from '../../shared/city/plants.ts';
import { Lanes } from '../../shared/city/lanes.ts';
import type { Base } from '../../shared/plotLayout.ts';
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
import { looksOf, wildLook } from '../nature.ts';
import type { Opening, Shown } from '../city/shown.ts';
import { breathe } from '../city/merged.ts';
import type { Plants, World } from '../city/side.ts';
import { carsOf } from './cars.ts';
import { Scene3 } from './scene.ts';
import { soon } from './shapes.ts';

const SMALL = new Set(['bush', 'flower', 'grass', 'mushroom', 'reeds', 'lily']);

// Where each piece of the kits touches the ground, by kit and piece (scripts/copy-rendered.ts).
const KITS = ['roads', 'suburban', 'commercial', 'industrial', 'cars', 'made'];
type Grounds = Record<string, { base: Base }>;
const TILE: Base = [-0.5, -0.5, 0.5, 0.5];

export async function open3(opening: Opening): Promise<Shown> {
  let base = (_key: string): Base => TILE; // until the kits' sizes are here: only which models there are is asked before
  const city = new Scene3(document.getElementById('game')!, opening, key => base(key));
  void start(city, opening, of => { base = of; }).catch((e: unknown) => { opening.failed(e as Error); throw e; });
  return city;
}

// For the checks: ?snow=0.5, ?wet=1, ?sharp=2 (four times the pixels), and a place: ?x=&y= (tiles) &zoom= &turn= (0 to 3).
async function start(city: Scene3, opening: Opening, based: (of: ConstructorParameters<typeof Scene3>[2]) => void): Promise<void> {
  const q = new URLSearchParams(location.search), number = (name: string) => q.has(name) ? Number(q.get(name)) : undefined, date = opening.now();
  const { world: { seed } } = opening.view, land = airportStaged(opening.view, Date.now()), planned = city.paint(land);
  const json = async <T>(path: string) => await (await fetch(ART_AT + path)).json() as T;
  let terrain = cuttings(terrainOf(land), land), lies = landKey(land);
  const [kits, cars, trains] = await Promise.all([Promise.all(KITS.map(async kit => [kit, await json<Grounds>(`kenney/${kit}/origins.json`)] as const)), json<VehicleSheet>('kenney/vehicles/vehicles.json').then(sheet => { if (opening.traffic) soon(carsOf(sheet).map(id => 'made/' + id)); return sheet; }), json<TrainSheets>('trains/trains.json')]);
  const { frames } = city.plant(looksOf(terrain.biome)), grounds = new Map(kits);
  based(key => { const [, kit, piece] = key.split('/'); return grounds.get(kit!)?.[piece!]?.base ?? TILE; });
  const snow = number('snow') ?? (opening.sky ? 0 : lyingNow(terrain.biome, seed, date));
  const names = new Map<string, number>(), cuts: number[] = [], small: number[] = [];
  // The city as this plan has it, its land cut for the railway it has now.
  const worldOf = (view: CityView, scenery: Scenery, all: Wild[]): World => {
    if (landKey(view) !== lies) { terrain = cuttings(terrainOf(view), view); lies = landKey(view); }
    const list = new Float32Array(all.length * 6);
    all.forEach((w, i) => {
      const look = wildLook(w, terrain.biome), f = frames.get(look.frame)!;
      let n = names.get(look.frame);
      if (n === undefined) { names.set(look.frame, n = names.size); cuts.push(f.x, f.y, f.w, f.h, f.baseX, f.baseY); small.push(SMALL.has(w.kind) ? 1 : 0); }
      list.set([w.x, w.y, w.up, n, look.scale * look.tall / f.h, Math.abs(look.scale) * look.tall / f.h], i * 6);
    });
    const plants: Plants = { wilds: list, frames: Float32Array.from(cuts), small: Uint8Array.from(small) };
    return { view, terrain, scenery, plants, names: [...names.keys()] };
  };
  await breathe();
  const { scenery, plants, lanes: ways, points, places } = await planned, lanes = Lanes.back(ways, points), world = worldOf(land, scenery, plants);
  placesAre(places, land, scenery, lanes);
  opening.onPlanned();
  files.url = path => path.replace(/^\/assets\//, ART_AT + 'models/');
  await city.begin({ world, lanes, sheets: { cars, trains }, snow, fixed: q.has('snow') || q.has('wet'), wet: number('wet') ?? 0, sharp: number('sharp') ?? DENSE, traffic: opening.traffic, people: opening.people, now: opening.now, shadows: q.get('shadows') !== '0', worldOf });
  if (['x', 'y', 'zoom', 'turn'].some(k => q.has(k))) city.view3(number('x') ?? land.width / 2, number('y') ?? land.height / 2, number('zoom') ?? city.zoom, number('turn') ?? 0);
  Object.assign(window, { three: city, setView: (view: CityView) => city.setView(view), view: land }); // for the checks
  opening.onReady();
}
