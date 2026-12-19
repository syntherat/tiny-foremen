// Which projects the user has started: only these have a town. Kept on disk, so
// they are all still on the sea chart after a restart:
//
//   ~/.claude/tiny-foremen/projects.json
//   { "version": 1, "started": { "<folder>": { "visited": <ms> } }, "hidden": ["<folder>"] }
//
// A project is in one of three states (see ProjectState in shared/chart.ts):
//
//   started   it has a town, and its sessions' events are shown
//   fog       never started, or sent back: its events are ignored
//   hidden    in the fog, and left off the chart unless you ask to see it

import fs from 'node:fs';
import path from 'node:path';
import type { ProjectState } from '../shared/chart.ts';
import { DIR, savedProjects } from './town/saved.ts';

type Saved = { version: 1; started: Record<string, { visited: number }>; hidden: string[] };

export class Registry {
  private started = new Map<string, { visited: number }>(); // in the order they were started
  private hidden = new Set<string>();
  private file: string;

  constructor(dir = DIR) {
    this.file = path.join(dir, 'projects.json');
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Saved;
      this.started = new Map(Object.entries(saved.started));
      this.hidden = new Set(saved.hidden);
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

  isHidden(folder: string): boolean {
    return this.hidden.has(folder);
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
    const saved: Saved = { version: 1, started: Object.fromEntries(this.started), hidden: [...this.hidden] };
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const draft = `${this.file}.${process.pid}.tmp`; // swapped in whole, like the towns (town/saved.ts)
      fs.writeFileSync(draft, JSON.stringify(saved, null, 2));
      fs.renameSync(draft, this.file);
    } catch (err) {
      console.warn('could not save the list of projects:', (err as Error).message);
    }
  }
}
