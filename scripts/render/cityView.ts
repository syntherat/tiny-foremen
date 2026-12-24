// The review page for drawing the new cities (scripts/render-city-view.ts packs it in one file).
import * as Phaser from 'phaser';
import { files } from './build.ts';
import type { WorldEvent } from '../../shared/events.ts';
import { unpack, type CityView, type Packed } from '../../shared/city/view.ts';
import { originOf } from '../../client/modernBuildings.ts';
import { CityScene } from '../../client/city/scene.ts';
import { Desk } from '../../client/city/ui/desk.ts';
import { button } from '../../client/city/ui/parts.ts';
import { LiveTurn } from '../../client/city/turn.ts';
import type { LightMode } from '../../shared/daylight.ts';
import type { Picture } from '../../client/city/pictures.ts';

type Preview = { cities: { title: string; view: Packed; places: [string, number, number][]; steps: { at: number; event?: WorldEvent; view?: Partial<CityView> }[] }[]; manifest: Record<string, Picture>; files: Record<string, string>; worker: string };
const { cities, manifest, files: packed, worker } = (window as unknown as { preview: Preview }).preview;
const TYPES: Record<string, string> = { png: 'image/png', webp: 'image/webp', json: 'application/json', glb: 'model/gltf-binary' };
const urls = new Map<string, string>();
const urlOf = (path: string) => {
  let url = urls.get(path);
  if (!url) {
    const data = packed[path];
    if (!data) return path;
    urls.set(path, url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: TYPES[path.split('.').pop()!]! })));
  }
  return url;
};
files.url = path => urlOf(decodeURI(path.replace(/^file:\/\//, '')));
class Page extends CityScene {
  override preload(): void {
    this.load.on('addfile', (_key: string, _type: string, _loader: unknown, file: { url: string }) => { file.url = urlOf(file.url); });
    super.preload();
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const query = new URLSearchParams(location.search), n = Number(query.get('city')) || 0, city = cities[n]!;

const painters = [0, 1].map(() => {
  const painter = new Worker(URL.createObjectURL(new Blob([worker], { type: 'text/javascript' })));
  painter.onerror = e => { throw Error('painter: ' + e.message); };
  return painter;
});
let live: LiveTurn | undefined, desk: Desk | undefined;
const first = unpack(city.view);
const scene: CityScene = new Page({
  view: first, painters, art: { manifest, url: id => urlOf('city/' + id + '.webp') },
  page: $('page'), live: async () => live = new LiveTurn($('game'), key => originOf(scene, key).base),
  onTell: e => desk?.tell(e), onRestore: list => desk?.restore(list),
  onReady: () => { document.body.dataset.ready = '1'; },
});
const game = new Phaser.Game({
  type: Phaser.AUTO, parent: 'game', backgroundColor: '#2f6f94',
  scale: { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight },
  render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' }, scene,
});
// The agents' session, from its start: the city as it was, then every event at its time.
let playing = 0;
const play = async () => {
  const me = ++playing, words = watch.querySelector('span')!;
  words.textContent = 'Start again';
  scene.restore([]);
  await scene.setView(first);
  const start = performance.now();
  for (const [i, step] of city.steps.entries()) {
    while (performance.now() - start < step.at * 1000) await new Promise(r => setTimeout(r, 50));
    if (me !== playing) return;
    if (step.event) scene.tell(step.event);
    if (step.view) void scene.setView({ ...first, ...step.view });
    if (!i) scene.followNext();
  }
  words.textContent = 'Watch agents';
};
const watch = button('play', 'Watch agents', '', () => void play()), light = query.get('light') as LightMode | null;
watch.id = 'play';
desk = new Desk(scene, $('page'), {
  name: city.title, project: city.title, rename: async () => {}, tools: [watch], ...(light ? { light } : {}),
  plans: () => ({ plans: cities.map((c, i) => ({ name: c.title, here: i === n, view: () => i === n ? first : unpack(c.view), open: () => { location.search = `?city=${i}${light ? '&light=' + light : ''}`; } })) }),
});
Object.assign(window, { play, city: scene, game, live: () => live, desk, places: city.places });
