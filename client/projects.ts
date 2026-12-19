// Which project this page shows, and asking the server about projects.
//
// The page shows one town, named in the URL (?project=<folder>), so a reload
// stays there and the back button goes to the town before. Without it the
// server picks the first (the one it was started for). You go to another one
// over the sea chart (client/atlas.ts, client/travel.ts).

import type { Chart, ProjectState } from '../shared/chart.ts';
import { projectLabel, type ProjectInfo, type TownMap } from '../shared/town.ts';

let current = projectInUrl();

export function projectInUrl(): string {
  return new URLSearchParams(location.search).get('project') ?? '';
}

export function currentProject(): string {
  return current;
}

// An /api/ path for a project: this page's, or another.
export function api(path: string, folder = current): string {
  return folder ? `${path}?project=${encodeURIComponent(folder)}` : path;
}

// The page shows this project now. `push`: as a new step in the browser's history.
export function setProject(folder: string, push: boolean): void {
  current = folder;
  const url = new URL(location.href);
  if (url.searchParams.get('project') === folder) return;
  url.searchParams.set('project', folder);
  if (push) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}

// ---------- asking the server ----------

export const fetchTown = (folder: string) => getJson<TownMap>(api('/api/map', folder));
export const fetchIsland = (folder: string) => getJson<TownMap>(api('/api/island', folder));
export const fetchChart = () => getJson<Chart>('/api/chart');

export async function setState(folder: string, state: ProjectState): Promise<void> {
  const res = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ folder, state }) });
  if (!res.ok) throw new Error(await reason(res));
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(await reason(res));
  // A server from before the chart answers an address it doesn't know with the page itself.
  if (!res.headers.get('Content-Type')?.includes('json')) throw new Error('the server is from before this page: stop Tiny Foremen and start it again');
  return (await res.json()) as T;
}

async function reason(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `the server said ${res.status}`;
}

// ---------- the panel ----------

// The server's list of started projects, whenever it changes: the town's name, and
// whether anyone in another town needs you.
export function showProjects(projects: ProjectInfo[]): void {
  const name = document.getElementById('project'), map = document.getElementById('map-button');
  const here = projects.find((p) => p.folder === current);
  if (name && here) {
    name.textContent = projectLabel(here, projects);
    name.title = current;
  }
  if (!map) return;
  const asking = projects.filter((p) => p !== here && p.asking > 0);
  map.textContent = `🗺️ Map${asking.length ? ' ✋' : ''}`;
  map.title = asking.length
    ? `Waiting for you: ${asking.map((p) => projectLabel(p, projects)).join(', ')}`
    : 'All your projects (M)';
}
