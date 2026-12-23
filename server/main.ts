// Tiny Foremen server.
//
//   Claude Code --POST /hooks/claude--> this server --> console + browsers
//   Browser     --GET  /api/city-----> a project's city; ?look=1 without opening it
//   Browser     --GET  /api/events---> live stream for one project: what its agents do, when its city
//                                      looks different, and the started projects with their workers
//   Browser     --GET  /api/chart----> every project, started or not
//   Browser     --POST /api/projects-> start a project, or put it back
//   A script    --GET  /api/map------> a project's files and work (scripts/demo.ts)
//   Browser     --GET  /-------------> the page (page.ts)
//
// Only projects the user started have a city (registry.ts); hooks from any other
// folder are ignored. A started project is opened (its files scanned and watched)
// when a page shows it or a session works in it, and closed when it goes quiet.
//
// The /api/ paths about a project take ?project=<folder>; without it they mean the
// first project: the one the server was started for.
//
// Usage:  npm start -- /path/to/project     (defaults to the current folder)

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { claudeToWorldEvent } from './adapters/claude.ts';
import { broadcastCity, broadcastProjects, cityMessage, isShown, projectOf, projectsMessage } from './stream.ts';
import { Project } from './project.ts';
import { Registry } from './registry.ts';
import { CityKeeper } from './city/keeper.ts';
import { isLocalHost } from './localHost.ts';
import { pageServer } from './page.ts';
import { loadTown } from './town/saved.ts';
import { workedIn } from './unexplored.ts';
import type { Chart, ProjectState } from '../shared/chart.ts';
import type { ProjectInfo, TownMap } from '../shared/town.ts';
import type { WorldEvent } from '../shared/events.ts';

const HOST = '127.0.0.1'; // local only: hook payloads include your code and commands
const PORT = Number(process.env.PORT ?? 4000);
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const FIRST = path.resolve(process.argv[2] ?? process.cwd());

const CLOSE_QUIET_EVERY_MS = 60_000;

const registry = new Registry();
registry.set(FIRST, 'started');

const cities = new CityKeeper(undefined, broadcastCity);

// The started projects that are open now, by folder.
const open = new Map<string, Project>();
let lastSent = ''; // the projects list pages were last told
openProject(FIRST);

// A started project, opened if it isn't.
function openProject(folder: string): Project {
  let project = open.get(folder);
  if (!project) {
    project = new Project(folder, sendProjectsIfChanged, (town, files) => cities.follow(town, files));
    open.set(folder, project);
    console.log(`opened ${folder}`);
  }
  return project;
}

function closeProject(folder: string): void {
  open.get(folder)?.close();
  open.delete(folder);
  cities.forget(folder);
}

// No page shows it and nobody works there: stop watching its files.
setInterval(() => {
  for (const [folder, project] of open) if (project.isQuiet && !isShown(folder)) closeProject(folder);
  sendProjectsIfChanged(); // workers gone quiet for too long are dropped (roster.ts)
}, CLOSE_QUIET_EVERY_MS).unref();

function projectList(): ProjectInfo[] {
  return registry.folders().map((folder) => open.get(folder)?.info() ?? { folder, name: path.basename(folder), workers: 0, asking: 0 });
}

// ---------- all projects, for the plan drawer ----------

function chart(): Chart {
  const worked = workedIn(), started = registry.folders();
  const islands = projectList().map((info) => ({ ...info, used: Math.max(registry.visitedAt(info.folder), worked.find((w) => w.folder === info.folder)?.used ?? 0) }));
  // A folder inside a started project is part of that one: its sessions show there.
  const fog = worked.filter((w) => projectOf(started, w.folder) === null)
    .map((w) => ({ ...w, name: path.basename(w.folder), hidden: registry.isHidden(w.folder) }));
  return { islands, fog };
}

const STATES: ProjectState[] = ['started', 'fog', 'hidden'];

// Start a project (its world is built when it's opened), or put it back in the fog.
function setState(folder: unknown, state: unknown): string | null {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) return 'not a folder';
  if (!STATES.includes(state as ProjectState)) return 'no such state';
  const resolved = path.resolve(folder);
  if (state === 'started') {
    if (!fs.statSync(resolved, { throwIfNoEntry: false })?.isDirectory()) return 'not a folder';
  } else closeProject(resolved);
  registry.set(resolved, state as ProjectState);
  sendProjectsIfChanged();
  return null;
}

// Pages from other sites may not start projects here: a browser says where a POST comes from.
function isOurs(req: http.IncomingMessage): boolean {
  const { origin, host } = req.headers;
  return !origin || origin === `http://${host}`;
}

// Tell every page the projects and their worker counts, when either changed.
function sendProjectsIfChanged(): void {
  const list = projectList();
  const json = JSON.stringify(list);
  if (json === lastSent) return;
  lastSent = json;
  broadcastProjects(list);
}

// The project a request asks for (?project=), else the first. Undefined if it isn't started.
function requested(url: URL): Project | undefined {
  const folder = url.searchParams.get('project') || (registry.has(FIRST) ? FIRST : registry.folders()[0]);
  return folder && registry.has(folder) ? openProject(folder) : undefined;
}

// The first folder we see for a session is its project, even if Claude `cd`s later.
const projectBySession = new Map<string, string>();

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) reject(new Error('body too large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function logEvent(e: WorldEvent): void {
  const who = e.agentId === 'main' ? 'main' : `${e.agentType}#${e.agentId.slice(-6)}`;
  const what = e.file ?? e.command ?? '';
  console.log(`${new Date(e.time).toLocaleTimeString()}  ${who.padEnd(20)} ${e.kind.padEnd(6)} ${what}`);
}

// A live hook: to the started project its session's folder is in, if any.
function handleClaudeHook(raw: Record<string, unknown>): void {
  const sessionId = typeof raw.session_id === 'string' ? raw.session_id : '';
  if (sessionId && !projectBySession.has(sessionId) && typeof raw.cwd === 'string') {
    projectBySession.set(sessionId, raw.cwd);
  }

  const event = claudeToWorldEvent(raw, projectBySession.get(sessionId));
  if (!event) return;
  if (event.kind === 'leave' && event.agentId === 'main') projectBySession.delete(sessionId);

  const folder = projectOf(registry.folders(), event.project);
  if (!folder) return; // never started: no town, nothing to show
  logEvent(event);
  openProject(folder).receive(event);
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
}

// A city's view, or 202 while its first plan is being made, or 404 if it has none.
async function sendCity(res: http.ServerResponse, folder: string, town?: TownMap): Promise<void> {
  const city = registry.has(folder) ? await cities.look(folder, town) : undefined;
  if (city === 'planning') sendJson(res, 202, { planning: true });
  else if (!city) sendJson(res, 404, { error: 'no new city there' });
  else res.writeHead(200, { 'Content-Type': 'application/json' }).end(`{"folder":${JSON.stringify(folder)},"version":${city.version},"view":${city.view}}`);
}

// The requests about one town.
const TOWN_ROUTES = new Set([
  'GET /api/events', 'GET /api/map', 'GET /api/city',
]);

async function townRequest(route: string, project: Project, req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  if (route === 'GET /api/events') {
    registry.visit(project.folder);
    project.openStream(req, res, [projectsMessage(projectList()), cityMessage(cities.versionOf(project.folder))]);
    return;
  }
  if (route === 'GET /api/map') {
    sendJson(res, 200, project.map);
    return;
  }
  await sendCity(res, project.folder);
}

const server = http.createServer(async (req, res) => {
  if (!isLocalHost(req.headers.host)) {
    sendJson(res, 403, { error: 'open this page at 127.0.0.1 or localhost' });
    return;
  }

  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = `${req.method} ${url.pathname}`;

  if (route === 'GET /health') {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (route === 'GET /api/projects') {
    sendJson(res, 200, projectList());
    return;
  }

  if (route === 'GET /api/chart') {
    sendJson(res, 200, chart());
    return;
  }

  if (route === 'POST /api/projects') {
    try {
      if (!isOurs(req)) throw new Error('not from this page');
      const { folder, state = 'started' } = JSON.parse(await readBody(req)) as { folder?: unknown; state?: unknown };
      const error = setState(folder, state);
      sendJson(res, error ? 400 : 200, error ? { error } : { ok: true });
    } catch (err) {
      sendJson(res, 400, { error: (err as Error).message });
    }
    return;
  }

  // For the plan drawer: a city as it was last saved, without opening its project.
  if (route === 'GET /api/city' && url.searchParams.has('look')) {
    const folder = url.searchParams.get('project') ?? '', town = registry.has(folder) && !open.has(folder) ? loadTown(folder) : undefined;
    await sendCity(res, folder, town);
    return;
  }

  if (TOWN_ROUTES.has(route)) {
    const project = requested(url);
    if (project) await townRequest(route, project, req, res);
    else sendJson(res, 404, { error: 'it is not started yet, choose it on the map to start it' });
    return;
  }

  if (route === 'POST /hooks/claude') {
    try {
      handleClaudeHook(JSON.parse(await readBody(req)));
    } catch (err) {
      console.warn('bad hook payload:', (err as Error).message);
    }
    // Always answer 204 (2xx, empty body): Claude Code treats that as
    // "success, no decision", so we never block or change what Claude does.
    res.writeHead(204).end();
    return;
  }

  servePage(req, res); // everything else is the browser page
});

const servePage = await pageServer(server);

server.listen(PORT, HOST, () => {
  console.log(`Tiny Foremen on http://${HOST}:${PORT}`);
  console.log(`  first project:  ${FIRST}`);
  console.log(`  waiting for Claude Code hooks...`);
});
