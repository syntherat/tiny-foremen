// The running server's side of the saved cities (docs/rebuild.md). Until the switch there is no
// city.db, and this does nothing at all.
//
// After it, every time a town is opened, grows or has its work saved, the town and its file list go
// to a worker thread (worker.ts), which brings the saved city in step and gives back how it looks:
// what the page draws. A city that can't be updated never stops the town: the next update makes up
// for it, and the page shows the city as it was saved.
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import type { TownMap } from '../../shared/town.ts';
import { storeFile } from './persistence/store.ts';
import { DIR } from '../town/saved.ts';
import type { Answer } from './worker.ts';

export type Update = { town: TownMap; files: string[] };

export type Shown = { version: number; view: string } | 'planning' | undefined; // view: a CityView, packed, as JSON

export class CityKeeper {
  private worker: Worker | undefined;
  private waiting = new Map<string, { town: TownMap; files?: string[] }>(); // the latest per project: older ones no longer matter
  private busy = ''; // what the worker has now
  private idle: (() => void)[] = [];
  private listeners: (() => void)[] = []; // told once, at the worker's next answer
  private readonly shown = new Map<string, { version: number; view: string }>();
  private readonly planning = new Set<string>();
  private file: string;
  private onView: (project: string, version: number) => void;

  // `onView`: told when a city looks different from before.
  constructor(dir = DIR, onView: (project: string, version: number) => void = () => {}) {
    this.file = storeFile(dir);
    this.onView = onView;
  }

  follow(town: TownMap, files: string[]): void {
    if (!fs.existsSync(this.file)) return;
    this.waiting.set(town.project, { town, files });
    this.next();
  }

  versionOf(project: string): number { return this.shown.get(project)?.version ?? 0; }

  // A project's city as it looks now. `town`: to look at one that isn't open; nothing is saved or made.
  async look(project: string, town?: TownMap): Promise<Shown> {
    if (!fs.existsSync(this.file)) return undefined;
    if (town && !this.shown.has(project) && !this.waiting.has(project)) { this.waiting.set(project, { town }); this.next(); }
    while (!this.shown.has(project) && (this.busy === project || this.waiting.has(project))) await new Promise<void>(done => this.listeners.push(done));
    return this.shown.get(project) ?? (this.planning.has(project) ? 'planning' : undefined);
  }

  // Closed: the next look reads it afresh.
  forget(project: string): void { this.shown.delete(project); }

  // When everything sent so far has been saved, new cities too (for tests and a tidy stop).
  settled(): Promise<void> {
    return this.busy || this.waiting.size || this.planning.size ? new Promise(resolve => this.idle.push(resolve)) : Promise.resolve();
  }

  async close(): Promise<void> {
    await this.settled();
    await this.worker?.terminate();
    this.worker = undefined;
  }

  private next(): void {
    if (this.busy) return;
    const [first] = this.waiting;
    if (!first) {
      if (!this.planning.size) for (const done of this.idle.splice(0)) done();
      return;
    }
    this.waiting.delete(first[0]);
    this.busy = first[0];
    this.worker ??= this.open();
    this.worker.postMessage(first[1]);
  }

  private hear({ project, ended, view, planning, problem }: Answer): void {
    if (problem) console.warn('could not update the saved city, it will catch up next time:', problem);
    if (planning) this.planning.add(project); else this.planning.delete(project);
    const before = this.shown.get(project);
    if (view && view !== before?.view) {
      const version = (before?.version ?? Date.now()) + 1; // never the same as one from before a restart
      this.shown.set(project, { version, view });
      this.onView(project, version);
    }
    if (ended) this.busy = '';
    for (const done of this.listeners.splice(0)) done();
    this.next();
  }

  private open(): Worker {
    const here = import.meta.url; // .ts from the source, .js in the package
    const worker = new Worker(new URL('./worker' + here.slice(here.lastIndexOf('.')), here), { workerData: { file: this.file } });
    worker.unref(); // it never keeps the server from stopping
    worker.on('message', (a: Answer) => this.hear(a));
    worker.on('error', (err) => {
      this.worker = undefined;
      this.planning.clear();
      this.hear({ project: this.busy, ended: true, problem: (err as Error).message });
    });
    return worker;
  }
}
