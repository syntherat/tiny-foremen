// The city in pictures, on the page: its art, its painters and the 2D engine.
import * as Phaser from 'phaser';
import { ART_AT } from '../artAt.ts';
import { DENSE, PHONE } from '../device.ts';
import { originOf } from '../modernBuildings.ts';
import type { Picture } from './pictures.ts';
import { CityScene } from './scene.ts';
import type { Opening, Shown } from './shown.ts';

const PAINTERS = PHONE ? 1 : Math.max(2, Math.min(3, (navigator.hardwareConcurrency || 4) >> 1)); // they paint the land

export async function openFlat(opening: Opening): Promise<Shown> {
  const parent = document.getElementById('game')!;
  const manifest = await (await fetch(ART_AT + 'city/manifest.json')).json() as Record<string, Picture>;
  const painters = Array.from({ length: PAINTERS }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: PHONE ? 'phone' : '' }));
  for (const p of painters) p.onerror = e => opening.failed(new Error(e.message || 'the painter stopped'));
  const scene: CityScene = new CityScene({
    ...opening, painters, art: { manifest, url: id => `${ART_AT}city/${id}.webp` },
    // The 3D models weigh more than the rest together: fetched once the city is there.
    live: async () => {
      const [{ LiveTurn }, { files }] = await Promise.all([import('./turn.ts'), import('../../scripts/render/build.ts')]);
      files.url = path => path.replace(/^\/assets\//, ART_AT + 'models/');
      return new LiveTurn(parent, key => originOf(scene, key).base);
    },
  });
  const game = new Phaser.Game({
    type: Phaser.AUTO, parent: 'game', backgroundColor: '#2f6f94',
    scale: DENSE === 1 ? { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight } : { mode: Phaser.Scale.NONE, width: innerWidth * DENSE, height: innerHeight * DENSE, zoom: 1 / DENSE },
    render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' }, scene,
  });
  if (DENSE > 1) addEventListener('resize', () => game.scale.resize(innerWidth * DENSE, innerHeight * DENSE));
  // The graphics card lost its pictures and is back: the page keeps no copy of the big ones (client/hills.ts), so it starts again.
  game.canvas?.addEventListener('webglcontextrestored', () => location.reload());
  return scene;
}
