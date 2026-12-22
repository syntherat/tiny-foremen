// Browser entry: the project's new city (client/city/app.ts), or its town as it was: the panel, and
// off to the first town (client/travel.ts).

import { setUpReplay } from './replay.ts';
import { Bell } from './bell.ts';
import { Blueprint } from './blueprint.ts';
import { fetchCity, show, wantsCity } from './city/view.ts';
import { projectInUrl } from './projects.ts';
import type { Travel } from './travel.ts';
import type { TownMap } from '../shared/town.ts';

const hud = document.getElementById('hud')!;
const bell = new Bell(), bellButton = bell.button();

// The panel for a town you arrive in. What happens there fills in the rest.
function showPanel(map: TownMap): void {
  hud.innerHTML = `
    <b id="project">${escapeHtml(map.name)}</b> <button id="map-button" title="All your projects (M)">🗺️ Map</button><br>
    <span id="counts">${map.fileCount} files · ${map.buildings.length} buildings</span><br>
    ${map.truncated ? '<span class="warn">Big project: only the first files are drawn</span><br>' : ''}
    <span id="live">○ connecting…</span> · <span id="workers">no workers yet</span> · <span id="weather"></span><br>
    <span id="bell-slot"></span><br>
    <span id="replay-line"></span><br>
    <span class="hint">Drag to move · scroll to zoom · F to fit · W to follow · <span id="light">N light</span><br>
    M for the map · L for the last town</span><br>
    <button id="city-button" title="See it as a modern city" hidden>🏙️ New city</button>`;
  void offerCity(map.project);
  document.getElementById('bell-slot')!.append(bellButton);
  document.getElementById('map-button')!.addEventListener('click', () => travel.openChart());
  setUpReplay();
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// The way to the new city, for a project that has one. While its first plan is being made it says so.
async function offerCity(folder: string): Promise<void> {
  const button = document.getElementById('city-button') as HTMLButtonElement;
  button.onclick = () => show('city');
  for (;;) {
    const city = await fetchCity(folder).catch(() => undefined);
    if (!button.isConnected || !city) return;
    button.hidden = false;
    button.disabled = city === 'planning';
    button.textContent = city === 'planning' ? '🏗️ Planning its new city…' : '🏙️ New city';
    if (city !== 'planning') return;
    await new Promise((r) => setTimeout(r, 3000));
  }
}

let travel: Travel;

async function start(): Promise<void> {
  if (wantsCity()) {
    const sheet = new Blueprint(), folder = projectInUrl();
    void sheet.close('Plan of', folder.split(/[/\\]/).filter(Boolean).at(-1) ?? 'Tiny Foremen', 0.8, true);
    try {
      const city = await fetchCity();
      if (typeof city === 'object') {
        sheet.draw(city.view, 'land');
        const { openCity } = await import('./city/app.ts');
        await openCity(city, bell, sheet);
        await sheet.open(0.8);
        return;
      }
    } catch (err) {
      console.error('could not show the new city, so here is the town:', err);
      if (document.querySelector('.city-ui')) { show('town'); return; } // it was half there
    }
    sheet.gone();
  }
  const { Travel } = await import('./travel.ts');
  travel = new Travel(bell, showPanel);
  await travel.arrive();
}
void start();
