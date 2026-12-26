// One project the server shows: its town (the saved work and files its city grows from) and who is in it.
//
// The server keeps one of these per project folder (see server/main.ts). Everything here only talks
// to the pages showing this project.

import http from 'node:http';
import path from 'node:path';
import { broadcast, broadcastPulled, forProject, openStream, pulledMessage, snapshotMessage } from './stream.ts';
import type { ProjectInfo, TownMap } from '../shared/town.ts';
import { Roster } from './roster.ts';
import { scanProject } from './town/scan.ts';
import { scanAside } from './town/scanner.ts';
import { growTown } from './town/grow.ts';
import { pastWork, withPast } from './town/past.ts';
import { Pulled, type Work as PulledWork } from './town/pulled.ts';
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
const LOOK_MS = 5000; //      a branch that can't be watched is looked at this long after a file changed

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
  private readonly pulled: Pulled; // teammates' work
  private lookTimer: NodeJS.Timeout | undefined;
  private closed = false;
  private looking = 0;

  // `onEvent`: told after every event, so the server can update the projects list.
  // `onTown`: told when the town is opened, has grown, or its work is saved (the saved city follows it, city/keeper.ts).
  constructor(folder: string, onEvent: () => void, onTown: (town: TownMap, files: string[]) => void = () => {}) {
    this.folder = folder;
    this.onEvent = onEvent;
    this.onTown = onTown;
    const opened = openTown(folder, () => this.scan()), afresh = !opened.past && !!this.files?.length, town = afresh ? withPast(opened, pastWork(folder, this.files!)) : opened;
    this.town = withAvenues(withLevels(town, town.work ?? noWork()));
    if (town !== opened || this.town.streetUpgrades !== town.streetUpgrades) saveTown(this.town);
    this.tellTown();
    this.pulled = new Pulled(folder, afresh);
    this.stopWatching = watchProject(folder, moved => {
      void this.rescan();
      if (moved) void this.look();
      else if (this.pulled.elsewhere) this.lookTimer ??= setTimeout(() => { this.lookTimer = undefined; void this.look(); }, LOOK_MS);
    });
    void this.look();
  }

  // What teammates did came with a pull: it counts at once, as if it was done here, and their crews build it.
  private async look(): Promise<void> {
    if (!this.files) return;
    this.looking++;
    try { this.countPulled(await this.pulled.look(() => this.files ?? [])); } finally { this.looking--; }
  }
  private countPulled(found: PulledWork | undefined): void {
    if (this.closed) return;
    if (found) {
      const before = this.town.work ?? noWork(), folders = { ...before.folders }, was = levelsOf(this.town), up: Record<string, number> = {};
      for (const [folder, n] of Object.entries(found.folders)) folders[folder] = (folders[folder] ?? 0) + n;
      this.town = withAvenues(withLevels(this.town, { ...before, folders, total: before.total + found.files }));
      for (const [folder, level] of levelsOf(this.town)) if (found.folders[folder] && (level > (was.get(folder) ?? 0) || !before.folders[folder])) up[folder] = level;
      this.pulled.counted(found, up);
      console.log(`${this.town.name}: ${found.commits} commits pulled, ${found.files} files changed in them`); // nobody's name
      saveTown(this.town);
    }
    // First whose work it is, then the city: its crews are the right ones from the start.
    void this.pulled.news().then(news => {
      if (this.closed) return;
      broadcastPulled(this.folder, news);
      if (found) this.tellTown();
    });
  }
  // The user says whether an address is theirs too.
  async answer(who: string, isMe: boolean): Promise<void> { this.countPulled(await this.pulled.answer(who, isMe)); }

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
    return this.roster.count() === 0 && !this.looking;
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.lookTimer);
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
    void this.pulled.news().then(news => { if (!res.writableEnded) res.write(pulledMessage(news)); });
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

  // The files are listed in a thread of their own (town/scanner.ts): git and the disk take their time, on Windows most of all, and
  // what is typed in a terminal, the chats and the events of every project come through this one.
  private listing = false;
  private listAgain = false; // something changed meanwhile
  private async rescan(): Promise<void> {
    if (this.listing) { this.listAgain = true; return; }
    this.listing = true;
    try {
      do { this.listAgain = false; await this.regrow(); } while (this.listAgain && !this.closed);
    } finally { this.listing = false; }
  }
  private async regrow(): Promise<void> {
    let grown = this.town;
    try {
      const { files, truncated } = await scanAside(this.folder);
      if (this.closed) return;
      this.files = files;
      grown = this.town;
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

const levelsOf = (town: TownMap) => new Map(town.buildings.map(b => [b.folder, b.level ?? 0]));

// A plan event leaves with the session's whole to-do list, not just the change.
// A lead that leaves takes its list with it.
function withTodos(book: PlanBook, event: WorldEvent): WorldEvent {
  if (event.kind === 'leave' && event.agentId === 'main') book.forget(event.sessionId);
  if (event.kind !== 'plan') return event;
  const { plan, ...rest } = event;
  return { ...rest, todos: book.apply(event.sessionId, plan) };
}
