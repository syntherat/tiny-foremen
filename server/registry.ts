// Which projects the user has started: only these have a town. Kept on disk, so
// they are all still on the sea chart after a restart:
//
//   ~/.claude/tiny-foremen/projects.json
//   { "version": 1, "started": { "<folder>": { "visited": <ms> } }, "hidden": ["<folder>"], "names": { "<folder>": "<its city's own name>" } }
//
// A project is in one of three states (see ProjectState in shared/chart.ts):
//
//   started   it has a town, and its sessions' events are shown
//   fog       never started, or sent back: its events are ignored
//   hidden    in the fog, and left off the chart unless you ask to see it

import fs from 'node:fs';
import path from 'node:path';
import type { ProjectState } from '../shared/chart.ts';
import { tidyName } from '../shared/town.ts';
import { sameName, swapIn } from './folders.ts';
import { DIR, savedProjects } from './town/saved.ts';

export type SavedList = { version: 1; started: Record<string, { visited: number }>; hidden: string[]; names?: Record<string, string> }; // names: those the user gave
export const listFile = (dir = DIR): string => path.join(dir, 'projects.json');

export class Registry {
  private started = new Map<string, { visited: number }>(); // in the order they were started
  private hidden = new Set<string>();
  private names = new Map<string, string>(); // kept in the fog too: started again, the city has its name back
  private file: string;

  constructor(dir = DIR) {
    this.file = listFile(dir);
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8')) as SavedList;
      this.started = new Map(Object.entries(saved.started));
      this.hidden = new Set(saved.hidden);
      this.names = new Map(Object.entries(saved.names ?? {}));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`can't read ${this.file}:`, (err as Error).message);
      // No list yet: the towns from before there was one were started already.
      for (const folder of savedProjects(dir)) this.started.set(folder, { visited: 0 });
    }
  }

  folders(): string[] {
    return [...this.started.keys()];
  }

  has(folder: string): boolean {
    return this.started.has(folder);
  }

  // The started project a page means, however it writes the name. Only compared, never looked up: any website can make a browser ask,
  // and looking up \\somewhere\x makes Windows call that computer.
  named(asked: string): string {
    return this.has(asked) ? asked : this.folders().find(f => sameName(f, path.resolve(asked))) ?? asked;
  }

  isHidden(folder: string): boolean {
    return this.hidden.has(folder);
  }

  // What the user calls its city; undefined: nothing else than the project.
  cityOf(folder: string): string | undefined {
    return this.names.get(folder);
  }

  // An empty name, or the project's own, gives it back the project's.
  call(folder: string, name: string): void {
    const city = tidyName(name);
    if (city && city !== path.basename(folder)) this.names.set(folder, city);
    else this.names.delete(folder);
    this.save();
  }

  // When its town was last opened in a page; 0 if never.
  visitedAt(folder: string): number {
    return this.started.get(folder)?.visited ?? 0;
  }

  visit(folder: string, now = Date.now()): void {
    const project = this.started.get(folder);
    if (!project) return;
    project.visited = now;
    this.save();
  }

  set(folder: string, state: ProjectState): void {
    if (state === 'started') {
      if (!this.started.has(folder)) this.started.set(folder, { visited: 0 });
    } else this.started.delete(folder);
    if (state === 'hidden') this.hidden.add(folder);
    else this.hidden.delete(folder);
    this.save();
  }

  // Never throws: a list that can't be saved still works until the server stops.
  private save(): void {
    const saved: SavedList = { version: 1, started: Object.fromEntries(this.started), hidden: [...this.hidden], ...(this.names.size ? { names: Object.fromEntries(this.names) } : {}) };
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const draft = `${this.file}.${process.pid}.tmp`; // swapped in whole, like the towns (town/saved.ts)
      fs.writeFileSync(draft, JSON.stringify(saved, null, 2));
      swapIn(draft, this.file);
    } catch (err) {
      console.warn('could not save the list of projects:', (err as Error).message);
    }
  }
}
