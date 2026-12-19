// Play a session's hooks back, one at a time, with time between them.
//
// Real gaps run from milliseconds to hours (you went for lunch), so each gap
// is capped at MAX_GAP_MS, then divided by the speed: 2x plays twice as fast.
// One replay at a time; starting another stops the first.
//
// While it plays you can pause, step one hook on, change speed, or jump to
// any point. Jumping doesn't play the hooks in between: the caller is told
// where the replay now is (`onJump`) and puts the town in that state at once.

import type { Hook, TimedHook } from './transcript.ts';
import type { ReplayStatus } from '../../shared/replay.ts';

const MAX_GAP_MS = 1500;

type Callbacks = {
  deliver: (hook: Hook) => void; //                  play one hook
  onStatus: (status: ReplayStatus) => void; //       progress, or null when it ends
  onJump: (played: TimedHook[]) => void; //          jumped: these are the hooks "already played"
};

export class Player {
  status: ReplayStatus = null;
  private hooks: TimedHook[] = [];
  private next = 0; // index of the next hook to play
  private timer: NodeJS.Timeout | undefined;
  private callbacks: Callbacks;

  constructor(callbacks: Callbacks) {
    this.callbacks = callbacks;
  }

  start(id: string, title: string, hooks: TimedHook[], speed: number): void {
    this.stop();
    if (hooks.length === 0) return;
    this.hooks = hooks;
    this.next = 0;
    this.status = { id, title, done: 0, total: hooks.length, speed, paused: false };
    this.report();
    this.schedule();
  }

  // Stop now: the replayed team walks out.
  stop(): void {
    if (!this.status) return;
    clearTimeout(this.timer);
    this.callbacks.deliver(this.hooks.at(-1)!.hook); // the SessionEnd
    this.finish();
  }

  pause(): void {
    if (!this.status || this.status.paused) return;
    clearTimeout(this.timer);
    this.status.paused = true;
    this.report();
  }

  resume(): void {
    if (!this.status?.paused) return;
    this.status.paused = false;
    this.report();
    this.schedule();
  }

  // Paused: play just the next hook.
  step(): void {
    if (!this.status?.paused) return;
    this.playNext();
  }

  setSpeed(speed: number): void {
    if (!this.status) return;
    this.status.speed = speed;
    this.report();
    if (!this.status.paused) this.schedule(); // the wait for the next hook, at the new speed
  }

  // Go to just before hook `index` (0: the start). Playing or paused, it stays that way.
  jump(index: number): void {
    if (!this.status) return;
    clearTimeout(this.timer);
    this.next = Math.max(0, Math.min(index, this.hooks.length - 1)); // never past the SessionEnd
    this.callbacks.onJump(this.hooks.slice(0, this.next));
    this.report();
    if (!this.status.paused) this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    const at = this.hooks[this.next];
    if (!this.status || !at) return;
    const before = this.hooks[this.next - 1];
    const gap = before ? Math.min(at.at - before.at, MAX_GAP_MS) : 0;
    this.timer = setTimeout(() => {
      this.playNext();
      if (this.status && !this.status.paused) this.schedule();
    }, gap / this.status.speed);
  }

  private playNext(): void {
    const hook = this.hooks[this.next];
    if (!this.status || !hook) return;
    this.callbacks.deliver(hook.hook);
    this.next++;
    if (this.next >= this.hooks.length) {
      this.finish();
      return;
    }
    this.report();
  }

  private report(): void {
    if (this.status) this.status.done = this.next;
    this.callbacks.onStatus(this.status && { ...this.status });
  }

  private finish(): void {
    clearTimeout(this.timer);
    this.status = null;
    this.hooks = [];
    this.next = 0;
    this.callbacks.onStatus(null);
  }
}
