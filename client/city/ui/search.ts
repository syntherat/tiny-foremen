// Finding a folder, a station or an agent by its name.
import type { CityView } from '../../../shared/city/view.ts';

export type Found = { kind: 'agent' | 'station' | 'folder'; text: string; detail: string; agent?: string; station?: number; site?: string };

// The best first: the name itself, then names that start with it, then anything that has it in it.
export function search(view: Pick<CityView, 'name' | 'sites' | 'stations'>, agents: { key: string; name: string; kind: string; text: string }[], query: string, most = 8): Found[] {
  const q = query.trim().toLowerCase().replace(/^\.?\//, '');
  if (!q) return [];
  const found: { score: number; it: Found }[] = [];
  const add = (it: Found, name: string, whole = name, bonus = 0) => {
    const n = name.toLowerCase(), w = whole.toLowerCase();
    const score = n === q || w === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : w.includes(q) ? 3 : -1;
    if (score >= 0) found.push({ score: score * 1000 + bonus + Math.min(whole.length, 500), it });
  };
  for (const a of agents) add({ kind: 'agent', text: a.name, detail: a.text ? `${a.kind}, ${a.text}` : a.kind, agent: a.key }, a.name, a.kind, -500);
  view.stations.forEach((s, station) => add({ kind: 'station', text: s.name, detail: 'Station', station }, s.name));
  for (const s of view.sites) for (const f of s.folders ?? []) {
    const name = f.path.split('/').pop() || view.name;
    add({ kind: 'folder', text: name, detail: f.path ? f.path.slice(0, -name.length - 1) || 'top level' : 'the top folder', site: s.id }, name, f.path || view.name);
  }
  return found.sort((a, b) => a.score - b.score || a.it.text.localeCompare(b.it.text)).slice(0, most).map(f => f.it);
}
