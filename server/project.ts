// One project the server shows: its town, who is in it, and its replays.
//
// The server keeps one of these per project folder (see server/main.ts), so
// two repos open at once each get their own town, and a replay in one town
// doesn't stop another's. Everything here only talks to the pages showing
// this project.

import http from 'node:http';
import path from 'node:path';
import { claudeToWorldEvent } from './adapters/claude.ts';
import {
  broadcast, broadcastJump, broadcastMap, broadcastReplay, forProject, mapMessage, openStream, replayMessage, snapshotMessage,
} from './stream.ts';
import { listSessions, loadSession } from './replay/sessions.ts';
import { Player } from './replay/player.ts';
import { filesCreated, townWith, writtenFile } from './replay/rebuild.ts';
import type { Hook, TimedHook } from './replay/transcript.ts';
import type { ReplayControl } from '../shared/replay.ts';
import type { ProjectInfo, TownMap } from '../shared/town.ts';
import { Roster } from './roster.ts';
import { scanProject } from './town/scan.ts';
import { growTown } from './town/grow.ts';
import { pastWork, withPast } from './town/past.ts';
import { openTown, saveTown } from './town/saved.ts';
import { watchProject } from './town/watch.ts';
import type { WorldEvent } from '../shared/events.ts';
import { PlanBook } from '../shared/plan.ts';
import { countWork, levelsChanged, noWork, withLevels as levelsOnly, workWithout, type Work } from '../shared/work.ts';
import { withAvenues } from './town/avenues.ts';
import { withHarbour } from './town/planned.ts';

// The levels, and the harbour if they've earned it (a modern town's agents build it then).
const withLevels = (town: TownMap, work: Work): TownMap => withHarbour(levelsOnly(town, work));

export const SPEEDS = [1, 2, 4, 8];
const SAVE_WORK_MS = 2000; // work is saved this long after the last edit, not on every one

export class Project {
  readonly folder: string;
  // The town: laid out once, then grown in place as files come and go, and
  // saved (town/saved.ts), so buildings never move, not even after a restart.
  private town: TownMap;
  // Who is in the town now: sent to each page when it connects.
  private roster = new Roster();
  // Each session's to-do list, so every plan event carries the whole of it.
  private plans = new PlanBook();
  // While a replay plays, the town as it was then (see replay/rebuild.ts).
  // `before`: the files there before the session (they're always shown).
  // `base`: the work done before the session; `work`: that, plus what the replay has played so far.
  private rebuilding: { created: Set<string>; before: Set<string>; shown: Set<string>; base: Work; work: Work } | null = null;
  private saveTimer: NodeJS.Timeout | undefined;
  private replaySession = ''; // the replayed session's id, as its hooks carry it
  private player: Player;
  private onEvent: () => void;
  private stopWatching: () => void;
  private files: string[] | undefined; // as last listed; none if the folder couldn't be read
  private onTown: (town: TownMap, files: string[]) => void;

  // `onEvent`: told after every event, so the server can update the projects list.
  // `onTown`: told when the town is opened, has grown, or its work is saved (the saved city follows it, city/keeper.ts).
  constructor(folder: string, onEvent: () => void, onTown: (town: TownMap, files: string[]) => void = () => {}) {
    this.folder = folder;
    this.onEvent = onEvent;
    this.onTown = onTown;
    const opened = openTown(folder, () => this.scan()), town = opened.past || !this.files?.length ? opened : withPast(opened, pastWork(folder, this.files));
    this.town = withAvenues(withLevels(town, town.work ?? noWork()));
    if (town !== opened || this.town.streetUpgrades !== town.streetUpgrades) saveTown(this.town);
    this.tellTown();
    this.stopWatching = watchProject(folder, () => this.rescan());
    this.player = new Player({
      deliver: (hook) => this.deliverReplayed(hook),
      onJump: (played) => this.jumpReplay(played),
      onStatus: (status) => {
        broadcastReplay(this.folder, status);
        if (!status && this.rebuilding) {
          this.rebuilding = null; // finished or stopped: the real town again
          broadcastMap(this.folder, this.town);
        }
      },
    });
  }

  private scan() {
    const found = scanProject(this.folder);
    this.files = found.files;
    return found;
  }

  private tellTown(): void {
    if (this.files) this.onTown(this.town, this.files);
  }

  info(): ProjectInfo {
    return { folder: this.folder, name: path.basename(this.folder), workers: this.roster.count(), asking: this.roster.asking() };
  }

  // Nobody in it and nothing playing: it can be closed, and opened again when needed
  // (its town is saved, so it comes back the same).
  get isQuiet(): boolean {
    return this.roster.count() === 0 && !this.player.status;
  }

  close(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      saveTown(this.town);
      this.tellTown();
    }
    this.stopWatching();
    this.player.stop();
  }

  // The map the pages see: the real town, or the replay's.
  shownMap(): TownMap {
    return this.rebuilding ? withHarbour(levelsOnly(townWith(this.town, this.rebuilding.shown), this.rebuilding.work, true)) : this.town;
  }

  // A page starts listening: catch it up first.
  openStream(req: http.IncomingMessage, res: http.ServerResponse, extra: string[]): void {
    const hello = [mapMessage(this.shownMap()), snapshotMessage(this.roster.snapshot()), replayMessage(this.player.status)];
    openStream(req, res, this.folder, [...hello, ...extra]);
  }

  // An event whose folder is in this project (the caller checked).
  // `replayed`: from a replay, so it counts towards the replay's work, not the town's.
  receive(event: WorldEvent, replayed = false): void {
    const found = forProject(event, this.folder);
    if (!found) return;
    if (replayed) this.countReplayed(found);
    else this.count(found);
    const local = withTodos(this.plans, found);
    this.roster.record(local);
    broadcast(this.folder, local);
    this.onEvent();
  }

  // Work done: counted, and when a level goes up, the pages see it (the crew builds the upgrade).
  private count(event: WorldEvent): void {
    const work = countWork(this.town.work ?? noWork(), event);
    if (!work) return;
    const before = this.town;
    this.town = withLevels(before, work);
    if (before.levels !== this.town.levels) this.town = withAvenues(this.town);
    if (levelsChanged(before, this.town) && !this.rebuilding) broadcastMap(this.folder, this.town);
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      saveTown(this.town);
      this.tellTown();
    }, SAVE_WORK_MS);
  }

  private countReplayed(event: WorldEvent): void {
    if (!this.rebuilding) return;
    const work = countWork(this.rebuilding.work, event);
    if (!work) return;
    const before = this.shownMap();
    this.rebuilding.work = work;
    const after = this.shownMap();
    if (levelsChanged(before, after)) broadcastMap(this.folder, after);
  }

  listSessions() {
    return listSessions(this.folder);
  }

  private rescan(): void {
    let grown = this.town;
    try {
      const { files, truncated } = this.scan();
      grown = growTown(this.town, files, truncated);
    } catch (err) {
      console.warn(`could not rescan ${this.folder}:`, (err as Error).message);
    }
    grown = withLevels(grown, this.town.work ?? noWork()); // new buildings get the level their folder's work gives
    if (grown === this.town) return;
    grown = withAvenues(grown);
    const added = grown.fileCount - this.town.fileCount;
    console.log(`${grown.name}: ${grown.fileCount} files (${added >= 0 ? '+' : ''}${added}), ${grown.buildings.length} buildings`);
    this.town = grown;
    saveTown(grown);
    this.tellTown();
    if (!this.rebuilding) broadcastMap(this.folder, this.town); // a replay shows its own town; this one comes back after it
  }

  // ---------- replays ----------

  // Replays go through the same path as real hooks, so the town can't tell them apart.
  // A Write of a file the session created first puts the file back on the map.
  private deliverReplayed(hook: Hook): void {
    const file = this.rebuilding && writtenFile(hook, this.folder);
    if (this.rebuilding && file && this.rebuilding.created.has(file) && !this.rebuilding.shown.has(file)) {
      this.rebuilding.shown.add(file);
      broadcastMap(this.folder, this.shownMap());
    }
    const cwd = typeof hook.cwd === 'string' && hook.cwd ? hook.cwd : this.folder;
    const event = claudeToWorldEvent(hook, cwd);
    if (event) this.receive(event, true);
  }

  // Jumped: show the town and the replayed team as they'd be after `played`,
  // without playing those hooks one by one.
  private jumpReplay(played: TimedHook[]): void {
    if (this.rebuilding) {
      this.rebuilding.shown = new Set(this.rebuilding.before);
      this.rebuilding.work = this.rebuilding.base;
      for (const { hook } of played) {
        const local = localEvent(hook, this.folder);
        if (local) this.rebuilding.work = countWork(this.rebuilding.work, local) ?? this.rebuilding.work;
        const file = writtenFile(hook, this.folder);
        if (file && this.rebuilding.created.has(file)) this.rebuilding.shown.add(file);
      }
    }
    const team = new Roster(); // where everyone is, worked out the same way as for a page that connects
    const plans = new PlanBook();
    for (const { hook } of played) {
      const event = claudeToWorldEvent(hook, this.folder);
      const local = event && forProject(event, this.folder);
      if (local) team.record(withTodos(plans, local));
    }
    this.plans.forget(this.replaySession); // from here on, the replayed list goes on from the jump's
    for (const e of team.snapshot()) if (e.kind === 'plan') this.plans.apply(e.sessionId, { replace: e.todos ?? [] });
    const events = team.snapshot();
    this.roster.forgetSession(this.replaySession);
    for (const event of events) this.roster.record(event);
    broadcastJump(this.folder, { map: this.shownMap(), sessionId: this.replaySession, events });
    this.onEvent();
  }

  // Play a saved session. False if there's no such session.
  startReplay(id: unknown, speed: unknown): number | null {
    const session = this.listSessions().find((s) => s.id === id);
    const hooks = session && loadSession(this.folder, session.id, `replay-${session.id}`);
    if (!session || !hooks) return null;
    this.player.stop();
    this.replaySession = `replay-${session.id}`;
    const files = this.town.buildings.flatMap((b) => b.desks.map((d) => d.file));
    const created = filesCreated(hooks, this.folder, files);
    const before = new Set(files.filter((f) => !created.has(f)));
    // The work as it was before the session: what it did is counted again as it plays.
    const base = workWithout(this.town.work ?? noWork(), sessionWork(hooks, this.folder));
    this.rebuilding = { created, before, shown: new Set(before), base, work: base };
    broadcastMap(this.folder, this.shownMap());
    this.player.start(session.id, session.title, hooks, SPEEDS.includes(Number(speed)) ? Number(speed) : 1);
    return hooks.length;
  }

  controlReplay(control: ReplayControl): void {
    const player = this.player;
    if (control.action === 'pause') player.pause();
    else if (control.action === 'resume') player.resume();
    else if (control.action === 'step') player.step();
    else if (control.action === 'speed' && SPEEDS.includes(control.speed)) player.setSpeed(control.speed);
    else if (control.action === 'jump' && Number.isInteger(control.index)) player.jump(control.index);
  }

  stopReplay(): void {
    this.player.stop();
  }
}

// The work a session's hooks did, counted as the live hooks would be.
function sessionWork(hooks: TimedHook[], folder: string): Work {
  let work = noWork();
  for (const { hook } of hooks) {
    const local = localEvent(hook, folder);
    if (local) work = countWork(work, local) ?? work;
  }
  return work;
}

// A replayed hook as this project's event (its file relative to the project), if it's in it.
function localEvent(hook: Hook, folder: string): WorldEvent | null {
  const event = claudeToWorldEvent(hook, typeof hook.cwd === 'string' && hook.cwd ? hook.cwd : folder);
  return event && forProject(event, folder);
}

// A plan event leaves with the session's whole to-do list, not just the change.
// A lead that leaves takes its list with it.
function withTodos(book: PlanBook, event: WorldEvent): WorldEvent {
  if (event.kind === 'leave' && event.agentId === 'main') book.forget(event.sessionId);
  if (event.kind !== 'plan') return event;
  const { plan, ...rest } = event;
  return { ...rest, todos: book.apply(event.sessionId, plan) };
}
