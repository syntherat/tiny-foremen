// Push world events to the open browser tabs, with Server-Sent Events (SSE).
//
// SSE is a normal HTTP response that never ends: the server keeps writing
//   data: {...json...}\n\n
// and the browser's EventSource turns each one into a message, reconnecting
// by itself if the server restarts. The kinds of message:
//   data: {...}                    a WorldEvent (the default "message" event)
//   event: map / data: {...}       the town changed shape: here is the new TownMap
//   event: snapshot / data: [...]  who is in the town now (sent on connect)
//   event: replay / data: {...}    a replay's progress, or null when none is playing
//   event: jump / data: {...}      a replay jumped: the town and its team at that point
//   event: city / data: 3          the project's new city looks different: fetch it (0: it has none yet)
//   event: projects / data: [...]  every project's name and workers (for the switcher)
// Each page shows one project, so it only gets that project's messages
// (and the projects list, which every page gets).
// Events only go server -> browser, which is all we need, so this is simpler
// than a WebSocket.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { WorldEvent } from '../shared/events.ts';
import type { ProjectInfo, TownMap } from '../shared/town.ts';
import type { ReplayJump, ReplayStatus } from '../shared/replay.ts';

const clients = new Map<http.ServerResponse, string>(); // page -> the project folder it shows

// `hello`: messages for this browser only, sent first (the map and the snapshot),
// so a page that opens, or reconnects after a restart, catches up.
export function openStream(req: http.IncomingMessage, res: http.ServerResponse, project: string, hello: string[] = []): void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write(': connected\n\n'); // a comment line: ignored by the browser
  for (const message of hello) res.write(message);
  clients.set(res, project);
  req.on('close', () => clients.delete(res));
}

// Is any page showing this project?
export function isShown(project: string): boolean {
  return [...clients.values()].includes(project);
}

export function broadcast(project: string, event: WorldEvent): void {
  sendTo(project, `data: ${JSON.stringify(event)}\n\n`);
}

export function broadcastMap(project: string, town: TownMap): void {
  sendTo(project, mapMessage(town));
}

export function mapMessage(town: TownMap): string {
  return `event: map\ndata: ${JSON.stringify(town)}\n\n`;
}

export function broadcastCity(project: string, version: number): void {
  sendTo(project, cityMessage(version));
}

export function cityMessage(version: number): string {
  return `event: city\ndata: ${version}\n\n`;
}

export function broadcastReplay(project: string, status: ReplayStatus): void {
  sendTo(project, replayMessage(status));
}

export function replayMessage(status: ReplayStatus): string {
  return `event: replay\ndata: ${JSON.stringify(status)}\n\n`;
}

export function broadcastJump(project: string, jump: ReplayJump): void {
  sendTo(project, `event: jump\ndata: ${JSON.stringify(jump)}\n\n`);
}

export function snapshotMessage(events: WorldEvent[]): string {
  return `event: snapshot\ndata: ${JSON.stringify(events)}\n\n`;
}

export function projectsMessage(projects: ProjectInfo[]): string {
  return `event: projects\ndata: ${JSON.stringify(projects)}\n\n`;
}

// Every page, whichever project it shows.
export function broadcastProjects(projects: ProjectInfo[]): void {
  for (const res of clients.keys()) res.write(projectsMessage(projects));
}

function sendTo(project: string, message: string): void {
  for (const [res, shown] of clients) if (shown === project) res.write(message);
}

// Some networks and proxies close quiet connections; a comment every 25s keeps it open.
setInterval(() => {
  for (const res of clients.keys()) res.write(': ping\n\n');
}, 25_000).unref();

// ---------- only events for the project on the map ----------

function realPath(p: string): string {
  try {
    return fs.realpathSync(p); // e.g. /tmp -> /private/tmp on macOS
  } catch {
    return p;
  }
}

// Make an event's file path relative to `project`, the folder the map shows.
// A session may have started in a subfolder (then its paths are relative to that
// subfolder), or in another project entirely (then the event isn't for this map).
export function forProject(event: WorldEvent, project: string): WorldEvent | null {
  const offset = path.relative(realPath(project), realPath(event.project));
  if (offset.startsWith('..') || path.isAbsolute(offset)) return null;

  const prefix = offset.split(path.sep).join('/');
  const file = event.file === undefined ? undefined : path.posix.join(prefix, event.file);
  return { ...event, project, file };
}

// The project an event's folder belongs to: the deepest known project folder
// that holds it (a session in a subfolder joins its project), or null if none.
export function projectOf(folders: Iterable<string>, dir: string): string | null {
  let best: string | null = null;
  for (const folder of folders) {
    const offset = path.relative(realPath(folder), realPath(dir));
    if (offset.startsWith('..') || path.isAbsolute(offset)) continue;
    if (best === null || folder.length > best.length) best = folder;
  }
  return best;
}
