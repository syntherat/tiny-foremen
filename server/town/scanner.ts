// Lists a project's files (scan.ts) in a thread of its own, so the server never waits for git or the disk. The thread starts with
// the first change and stops when nothing has changed for a while.
import { Worker } from 'node:worker_threads';
import type { ScanResult } from './scan.ts';

const REST = 60e3; // ms without a change

const open = new Map<number, { done: (found: ScanResult) => void; fail: (err: Error) => void }>();
let worker: Worker | undefined, rest: NodeJS.Timeout | undefined, n = 0;

export function scanAside(project: string): Promise<ScanResult> {
  clearTimeout(rest);
  const thread = worker ??= start(), id = ++n;
  return new Promise((done, fail) => { open.set(id, { done, fail }); thread.postMessage({ n: id, project }); });
}

function start(): Worker {
  const here = import.meta.url, thread = new Worker(new URL('./scanWorker' + here.slice(here.lastIndexOf('.')), here));
  thread.unref();
  thread.on('message', ({ n, found, error }: { n: number; found: ScanResult; error?: string }) => {
    const q = open.get(n);
    open.delete(n);
    if (error) q?.fail(new Error(error)); else q?.done(found);
    if (!open.size) { clearTimeout(rest); rest = setTimeout(() => stop(new Error('stopped')), REST); rest.unref(); }
  });
  thread.on('error', (err: Error) => { if (worker === thread) stop(err); });
  return thread;
}

function stop(why: Error): void {
  void worker?.terminate();
  worker = undefined;
  for (const q of open.values()) q.fail(why);
  open.clear();
}
