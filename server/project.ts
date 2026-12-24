// One project the server shows: its town (the saved work and files its city grows from) and who is in it.
//
// The server keeps one of these per project folder (see server/main.ts). Everything here only talks
// to the pages showing this project.

import http from 'node:http';
import path from 'node:path';
import { broadcast, forProject, openStream, snapshotMessage } from './stream.ts';
import type { ProjectInfo, TownMap } from '../shared/town.ts';
import { Roster } from './roster.ts';
import { scanProject } from './town/scan.ts';
import { growTown } from './town/grow.ts';
import { pastWork, withPast } from './town/past.ts';
import { openTown, saveTown } from './town/saved.ts';
import { watchProject } from './town/watch.ts';
import type { WorldEvent } from '../shared/events.ts';
import { PlanBook } from '../shared/plan.ts';
import { countWork, noWork, withLevels as levelsOnly, type Work } from '../shared/work.ts';
import { withAvenues } from './town/avenues.ts';
import { withHarbour } from './town/planned.ts';

// The levels, and the harbour if they've earned it (a modern town's agents build it then).
const withLevels = (town: TownMap, work: Work): TownMap => withHarbour(levelsOnly(town, work));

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
  private saveTimer: NodeJS.Timeout | undefined;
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

  has(sessionId: string): boolean { return this.roster.has(sessionId); }

  // Nobody in it: it can be closed, and opened again when needed
  // (its town is saved, so it comes back the same).
  get isQuiet(): boolean {
    return this.roster.count() === 0;
  }

  close(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      saveTown(this.town);
      this.tellTown();
    }
    this.stopWatching();
  }

  get map(): TownMap { return this.town; }

  // A page starts listening: catch it up first.
  openStream(req: http.IncomingMessage, res: http.ServerResponse, extra: string[]): void {
    openStream(req, res, this.folder, [snapshotMessage(this.roster.snapshot()), ...extra]);
  }

  // An event whose folder is in this project (the caller checked).
  receive(event: WorldEvent): void {
    const found = forProject(event, this.folder);
    if (!found) return;
    this.count(found);
    const local = withTodos(this.plans, found);
    this.roster.record(local);
    broadcast(this.folder, local);
    this.onEvent();
  }

  // Work done: counted, and saved soon after. The city follows what is saved.
  private count(event: WorldEvent): void {
    const work = countWork(this.town.work ?? noWork(), event);
    if (!work) return;
    const before = this.town;
    this.town = withLevels(before, work);
    if (before.levels !== this.town.levels) this.town = withAvenues(this.town);
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      saveTown(this.town);
      this.tellTown();
    }, SAVE_WORK_MS);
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
  }
}

// A plan event leaves with the session's whole to-do list, not just the change.
// A lead that leaves takes its list with it.
function withTodos(book: PlanBook, event: WorldEvent): WorldEvent {
  if (event.kind === 'leave' && event.agentId === 'main') book.forget(event.sessionId);
  if (event.kind !== 'plan') return event;
  const { plan, ...rest } = event;
  return { ...rest, todos: book.apply(event.sessionId, plan) };
}
