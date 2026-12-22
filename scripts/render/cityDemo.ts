// A made-up session of agents for a test city, to review how it moves (docs/city-view.md). Only the
// agents are made up: every edit is counted and the city grown by the server's own code, so what
// goes up in the demo is what those edits would earn.
import { looksOf } from '../../client/city/growth.ts';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { WorldEvent } from '../../shared/events.ts';
import type { TownMap } from '../../shared/town.ts';
import { BUILDING_STEPS, countWork, levelFor, noWork, withLevels, type Work } from '../../shared/work.ts';
import { follow } from '../../server/city/grow.ts';
import type { City } from '../../server/city/rebuild/rebuild.ts';
import { support } from '../../server/city/support.ts';
import { viewOf } from '../../server/city/view.ts';

export type Step = { at: number; event?: WorldEvent; view?: CityView }; // seconds from the start

export function demoOf(first: TownMap, plan: CityPlan, built: City): { view: CityView; steps: Step[] } {
  let files = first.buildings.flatMap(b => b.desks.map(d => d.file)), town = first, city = built;
  const grow = (work: Work) => { town = withLevels(town, work); city = support(plan, follow(plan, city, town, files).city).city; return viewOf(plan, city, town); };
  const inFolder = (f: string) => files.filter(x => x.slice(0, Math.max(0, x.lastIndexOf('/'))) === f);

  // Which folders would visibly grow with their next level? Those near the hall, and one over the water.
  const hall = city.sites.find(s => s.id === city.addresses.find(a => !a.folder)?.site)!, sites = new Map(city.sites.map(s => [s.id, s]));
  const far = (site: string) => { const r = sites.get(site)!.rect; return Math.hypot(r.x - hall.rect.x, r.y - hall.rect.y); };
  const next = (f: string) => BUILDING_STEPS[levelFor(town.work?.folders[f] ?? 0, BUILDING_STEPS) + 1];
  // 2: a larger building or one beside it, 1: a wing or a floor (its picture is the same), 0: only the level.
  const shows = (f: string) => {
    const n = next(f)!, work = town.work ?? noWork(), own = city.addresses.find(a => a.folder === f)!.site;
    const { city: after, changes } = follow(plan, city, withLevels(town, { ...work, folders: { ...work.folders, [f]: n } }), files);
    if (after.sites.some(s => (s.id === own && s.design !== sites.get(own)!.design) || (s.id.startsWith(own + '/') && !sites.has(s.id)))) return 2;
    return changes.some(c => /Added/.test(String(c.data.change))) ? 1 : 0;
  };
  const owners = city.addresses.filter(a => a.folder && a.how === 'own').sort((a, b) => far(a.site) - far(b.site)).map(a => a.folder), can = owners.filter(f => next(f) !== undefined);
  const best = (list: string[], n: number) => list.map(f => ({ f, n: shows(f) })).sort((a, b) => b.n - a.n).slice(0, n).map(x => x.f), over = can.slice(-5).reverse();
  const ready = [...best(can.filter(f => !over.includes(f)).slice(0, 60), 3), ...best(over, 1)];
  // Earlier work: each is a few edits short of its next level.
  const work = town.work ?? noWork(), folders = { ...work.folders };
  for (const f of ready) folders[f] = next(f)! - 3;
  const view = grow({ ...work, folders, total: work.total + ready.reduce((n, f) => n + folders[f]! - (work.folders[f] ?? 0), 0) });

  // ---------- the session ----------
  const steps: Step[] = [];
  let shown = looksOf(view), now = 0;
  const tell = (agent: string, kind: WorldEvent['kind'], more: Partial<WorldEvent> = {}) => {
    const event: WorldEvent = { kind, project: town.project, sessionId: 'demo', agentId: agent, agentType: agent === 'main' ? 'main' : agent, time: 0, ...more };
    steps.push({ at: now, event });
    const counted = countWork(town.work ?? noWork(), event);
    if (!counted) return;
    const after = grow(counted), looks = looksOf(after);
    if (looks !== shown) { shown = looks; steps.push({ at: now + 0.4, view: after }); }
  };
  const job = (agent: string, start: number, seconds: number, kind: WorldEvent['kind'], more: Partial<WorldEvent> = {}, ok = true) => { jobs.push([start, () => tell(agent, kind, more)], [start + seconds, () => tell(agent, 'done', { ok })]); };
  const jobs: [number, () => void][] = [], once = (at: number, go: () => void) => jobs.push([at, go]);
  const file = (f: string, i = 0) => { const list = inFolder(f); return list[i % list.length] ?? f + '/a.ts'; };
  const near = owners.slice(0, 12), away = owners.at(-1) ?? '';
  const edit = (agent: string, start: number, f: string, i: number, seconds = 2.6) => job(agent, start, seconds, 'edit', { file: file(f, i), added: 4 + i * 7 % 23, removed: i * 5 % 9 });

  once(0, () => tell('main', 'enter'));
  job('main', 5, 3, 'read', { file: file(near[0] ?? '') });
  job('main', 9, 3, 'plan', { todos: [{ content: 'a' }, { content: 'b' }].map((_, i) => ({ id: String(i), text: ['Look round the code', 'Build the new parts'][i]!, status: i ? 'pending' as const : 'in_progress' as const })) });
  once(13, () => tell('Explore', 'enter')); once(14, () => tell('Plan', 'enter'));
  const [a, b, c, d] = [ready[0] ?? near[0] ?? '', ready[1] ?? near[1] ?? '', ready[2] ?? near[2] ?? '', ready[3] ?? away];
  for (let i = 0; i < 3; i++) edit('main', 18 + i * 4, a, i);
  for (let i = 0; i < 4; i++) job('Explore', 19 + i * 5, 3, 'read', { file: file(near[(i * 3 + 2) % Math.max(1, near.length)] ?? '', i) });
  for (let i = 0; i < 3; i++) edit('Plan', 20 + i * 4, b, i);
  // A new folder: its first files.
  once(36, () => { files = [...files, 'src/launch/plan.ts', 'src/launch/walls.ts', 'src/launch/roof.ts']; });
  for (let i = 0; i < 4; i++) edit('main', 37 + i * 4, 'src/launch', i);
  for (let i = 0; i < 3; i++) edit('Plan', 38 + i * 4, c, i);
  for (let i = 0; i < 3; i++) edit('Explore', 42 + i * 8, d, i, 3);
  job('main', 54, 5, 'install', { command: 'npm install' });
  job('Plan', 53, 4, 'research', { command: 'isometric city ideas' });
  once(61, () => tell('main', 'test', { command: 'npm test' })); once(62.5, () => tell('main', 'ask', { tool: 'Bash', command: 'npm test' }));
  once(68, () => tell('main', 'done', { ok: false }));
  edit('main', 70, a, 5);
  job('main', 74, 4, 'test', { command: 'npm test' });
  job('Plan', 66, 4, 'build', { command: 'npm run build' });
  job('main', 80, 3, 'run', { command: 'git status' });
  once(80, () => tell('Plan', 'leave')); once(84, () => tell('Explore', 'leave'));
  once(86, () => tell('main', 'idle')); once(93, () => tell('main', 'leave'));
  for (const [at, go] of jobs.sort((x, y) => x[0] - y[0])) { now = at; go(); }
  console.log('  demo:', ready.join(', '), '|', steps.filter(s => s.view).map(s => s.at + 's').join(' '));
  return { view, steps };
}
