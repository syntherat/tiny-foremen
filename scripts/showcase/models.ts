// The models behind each Harbour City picture: shared by the picture renderer (render.ts)
// and the live quarter turn (turn.ts).
import { exhibition } from './layout.ts';
import { gallery } from '../render/gallery.ts';
import type { Piece } from '../render/scene.ts';

export const models: Record<string, Piece[]> = {
  tree: [{ kit: 'suburban', model: 'tree-large' }],
  shrub: [{ kit: 'suburban', model: 'tree-small' }],
  lamp: [{ kit: 'roads', model: 'light-curved' }],
  sedan: [{ kit: 'cars', model: 'sedan' }],
  van: [{ kit: 'cars', model: 'van' }],
  sail: [{ kit: 'ships', model: 'boat-sail-a' }],
  worker: [{ kit: 'people', model: 'character-worker', anim: 'idle', size: 1.75 * 2 * 0.44 * 0.8 }],
};
for (const model of ['straight', 'bend', 'intersection-path', 'crossroad-path']) {
  models[model] = [{ kit: 'roads', model: 'road-' + model }];
}
const displayed = new Set(exhibition.map(d => d.name));
for (const [, , rows] of gallery) for (const { options } of rows) {
  for (const { name, pieces } of options) if (displayed.has(name)) models[name] = pieces;
}
