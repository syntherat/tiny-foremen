// Which project this page shows, and asking the server about projects.
//
// The page shows one city, named in the URL (?project=<folder>), so a reload stays there and the
// back button goes to the one before. Without it the server picks the first (the one it was
// started for). You go to another one with the plan drawer (client/city/ui/drawer.ts).

import type { Chart, ProjectState } from '../shared/chart.ts';

let current = projectInUrl();

export function projectInUrl(): string {
  return new URLSearchParams(location.search).get('project') ?? '';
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

export const fetchChart = () => getJson<Chart>('/api/chart');

export async function setState(folder: string, state: ProjectState): Promise<void> {
  const res = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ folder, state }) });
  if (!res.ok) throw new Error(await reason(res));
}

// Empty: the project's name again.
export async function callCity(folder: string, name: string): Promise<void> {
  const res = await fetch('/api/projects/name', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ folder, name }) });
  if (!res.ok || !res.headers.get('Content-Type')?.includes('json')) throw new Error(res.ok ? 'stop Tiny Foremen and start it again first' : await reason(res));
}

// Whether an address of commits that were pulled is the user's own (server/town/pulled.ts).
export async function sayWhose(who: string, me: boolean): Promise<void> {
  const res = await fetch(api('/api/pulled'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ who, me }) });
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
