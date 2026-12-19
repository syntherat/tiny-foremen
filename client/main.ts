// Browser entry: the panel, and off to the first town (client/travel.ts).

import { setUpReplay } from './replay.ts';
import { Bell } from './bell.ts';
import { Travel } from './travel.ts';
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
    M for the map · L for the last town</span>`;
  document.getElementById('bell-slot')!.append(bellButton);
  document.getElementById('map-button')!.addEventListener('click', () => travel.openChart());
  setUpReplay();
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const travel = new Travel(bell, showPanel);
void travel.arrive();
