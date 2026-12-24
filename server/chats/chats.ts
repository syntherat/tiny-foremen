// Claude Code's conversations of a project, for the page (docs/chats.md). A thread reads them (worker.ts); it starts with the first
// question and stops when nobody has asked for a while, so their words don't stay in memory.
import { Worker } from 'node:worker_threads';
import type { ChatList, ChatPart } from '../../shared/chats.ts';

const REST = 5 * 60e3; // ms without a question

type Of = { folder: string; started: string[] };
export type Ask = Of & ({ want: 'list'; find: string; all: boolean } | { want: 'read'; id: string; before?: number } | { want: 'where'; id: string });

export class Chats {
  private worker: Worker | undefined;
  private readonly open = new Map<number, { done: (answer: never) => void; fail: (err: Error) => void }>();
  private n = 0;
  private rest: NodeJS.Timeout | undefined;

  list(of: Of, find: string, all: boolean): Promise<ChatList> { return this.ask({ ...of, want: 'list', find, all }); }
  read(of: Of, id: string, before?: number): Promise<ChatPart | undefined> { return this.ask({ ...of, want: 'read', id, ...(before === undefined ? {} : { before }) }); }
  where(of: Of, id: string): Promise<{ cwd: string; title: string } | undefined> { return this.ask({ ...of, want: 'where', id }); }

  private ask<T>(ask: Ask): Promise<T> {
    clearTimeout(this.rest);
    const worker = this.worker ??= this.start(), n = ++this.n;
    return new Promise<T>((done, fail) => { this.open.set(n, { done, fail }); worker.postMessage({ n, ask }); });
  }

  private start(): Worker {
    const here = import.meta.url, worker = new Worker(new URL('./worker' + here.slice(here.lastIndexOf('.')), here));
    worker.unref();
    worker.on('message', ({ n, answer, error }: { n: number; answer: never; error?: string }) => {
      const q = this.open.get(n);
      this.open.delete(n);
      if (error) q?.fail(new Error(error)); else q?.done(answer);
      if (!this.open.size) { clearTimeout(this.rest); this.rest = setTimeout(() => this.stop(), REST); this.rest.unref(); }
    });
    worker.on('error', (err: Error) => { console.warn('could not read the chats:', err.message); if (this.worker === worker) this.stop(); });
    return worker;
  }

  stop(): void {
    clearTimeout(this.rest);
    void this.worker?.terminate();
    this.worker = undefined;
    for (const q of this.open.values()) q.fail(new Error('the chats could not be read'));
    this.open.clear();
  }
}
