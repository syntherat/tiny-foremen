// Browser entry: the project's city (client/city/app.ts), drawn on a blueprint while it loads.

import { Bell } from './bell.ts';
import { Blueprint } from './blueprint.ts';
import { fetchCity } from './city/view.ts';
import { projectInUrl } from './projects.ts';
import { takeKey } from './terminalKey.ts';

const ASK_AGAIN_MS = 400;

takeKey();

const draws3D = (): boolean => !!document.createElement('canvas').getContext('webgl2');

async function start(): Promise<void> {
  const sheet = new Blueprint(), folder = projectInUrl();
  void sheet.close('Plan of', folder.split(/[/\\]/).filter(Boolean).at(-1) ?? 'Tiny Foremen', 0.8, true);
  try {
    let city = await fetchCity();
    if (city === 'planning') sheet.say('Planning the city', 'The first time takes longest. After that it opens quicker.');
    while (city === 'planning') {
      await new Promise((r) => setTimeout(r, ASK_AGAIN_MS));
      city = await fetchCity();
    }
    if (!city) return sheet.stop('No city here yet', folder ? { text: 'Open another city', go: () => { location.search = ''; } } : undefined);
    sheet.draw(city.view, 'land');
    const [{ openCity }, { open3 }] = await Promise.all([import('./city/app.ts'), import('./three/open.ts')]);
    await openCity(city, new Bell(), sheet, open3);
    await sheet.open(0.8);
  } catch (err) {
    console.error('could not show the city:', err);
    sheet.stop(draws3D() ? 'The city could not be opened' : 'This browser can\'t draw in 3D. Switch on graphics acceleration in its settings, or try another one');
  }
}
void start();
