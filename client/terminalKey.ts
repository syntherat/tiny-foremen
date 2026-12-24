// This page's key to the terminals (docs/terminal.md). It comes once, behind the '#' of the link Tiny Foremen opens,
// and stays in this browser.
import { KEY_HEADER } from '../shared/terminal.ts';

const KEPT = 'tiny-foremen-terminal-key';

export function takeKey(): void {
  const key = /^#key=([\w-]{32,})$/.exec(location.hash)?.[1];
  if (!key) return;
  try { localStorage.setItem(KEPT, key); } catch { /* a private window: only until it is loaded again */ held = key; }
  history.replaceState(null, '', location.pathname + location.search);
}
let held = '';
export function terminalKey(): string { try { return localStorage.getItem(KEPT) ?? held; } catch { return held; } }
// Another page of this browser got it: the link opens a new one.
export function onKey(told: () => void): void { addEventListener('storage', e => { if (e.key === KEPT) told(); }); }

// Asks the server with the key.
export async function ask<T>(url: string, body?: object): Promise<T> {
  const res = await fetch(url, { headers: { [KEY_HEADER]: terminalKey(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
  if (!res.headers.get('Content-Type')?.includes('json')) throw new Error('the server is from before this page: stop Tiny Foremen and start it again');
  const answer = await res.json() as T & { error?: string };
  if (!res.ok) throw new Error(answer.error ?? `the server said ${res.status}`);
  return answer;
}
