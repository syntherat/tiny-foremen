// The stuck detector: notices a worker that keeps failing, or that has sat on
// one tool call for a long time, so the town can put a storm cloud over it.
//
// Pure bookkeeping, no drawing and no clock of its own: the caller feeds it
// every WorldEvent and asks with the current time, which keeps it easy to test.

import type { WorldEvent, WorldEventKind } from './events.ts';

export const FAILS_IN_A_ROW = 3;
export const SLOW_MS = 3 * 60_000;

export type StuckReason = 'failing' | 'slow';

// The kinds that start a tool call (the matching 'done' ends it).
const STARTS_A_CALL = new Set<WorldEventKind>(['read', 'edit', 'test', 'build', 'install', 'research', 'flight', 'plan', 'run']);

type Track = {
  fails: number; // failed tool calls in a row
  busySince: number | null; // when the open tool call started, if any
};

export class StuckWatch {
  private tracks = new Map<string, Track>();

  record(key: string, event: WorldEvent): void {
    if (event.kind === 'leave') return this.forget(key);
    if (event.kind === 'enter') {
      this.tracks.set(key, { fails: 0, busySince: null }); // a fresh start
      return;
    }
    const track = this.track(key);
    if (STARTS_A_CALL.has(event.kind)) {
      track.busySince = event.time;
    } else if (event.kind === 'done') {
      track.fails = event.ok === false ? track.fails + 1 : 0;
      track.busySince = null;
    } else if (event.kind === 'ask' || event.kind === 'idle') {
      // Waiting on the user is not stuck, but a run of failures still counts.
      track.busySince = null;
    }
  }

  forget(key: string): void {
    this.tracks.delete(key);
  }

  reason(key: string, now: number): StuckReason | null {
    const track = this.tracks.get(key);
    if (!track) return null;
    if (track.fails >= FAILS_IN_A_ROW) return 'failing';
    if (track.busySince !== null && now - track.busySince >= SLOW_MS) return 'slow';
    return null;
  }

  private track(key: string): Track {
    let track = this.tracks.get(key);
    if (!track) {
      // Events for a worker we never saw enter (the page opened mid-session).
      track = { fails: 0, busySince: null };
      this.tracks.set(key, track);
    }
    return track;
  }
}
