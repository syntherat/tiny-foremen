// Who is in the town right now, so a page opened mid-session shows them.
//
// For each worker we keep just enough of its recent events to rebuild where it
// stands and what it's doing, by replaying them:
//
//   enter / read / edit / test / plan -> start over: [this event]
//                                  (each puts the worker somewhere new)
//   run / done / ask / idle     -> add to the list
//                                  (these happen where the worker already is)
//   leave                       -> forget the worker (a lead: its whole team)
//
// e.g. [read app.ts, done, run ls, done, idle]: resting at app.ts's desk, 💤.
//
// Each session's latest to-do list (a plan event) is kept too, apart from its
// workers, so the farmland shows it even after the worker has moved on.
//
// A session that crashed never sends SessionEnd. So a session quiet for longer
// than STALE_MS is dropped from the snapshot, rather than stand there forever.

import type { WorldEvent } from '../shared/events.ts';

const STALE_MS = 60 * 60 * 1000; // an hour
const MAX_EVENTS = 12; // per worker: the placing event + the latest few after it

const PLACING = new Set<WorldEvent['kind']>(['enter', 'read', 'edit', 'test', 'plan']);

export class Roster {
  private byWorker = new Map<string, WorldEvent[]>(); // "session:agent" -> events
  private lastSeen = new Map<string, number>(); // session -> time of its last event
  private plans = new Map<string, WorldEvent>(); // session -> its latest plan event

  record(event: WorldEvent): void {
    const key = `${event.sessionId}:${event.agentId}`;
    this.lastSeen.set(event.sessionId, event.time);

    if (event.kind === 'leave') {
      if (event.agentId === 'main') this.forgetSession(event.sessionId);
      else this.byWorker.delete(key);
      return;
    }

    if (event.kind === 'plan') this.plans.set(event.sessionId, event);
    const events = this.byWorker.get(key);
    if (!events || PLACING.has(event.kind)) {
      this.byWorker.set(key, [event]);
      return;
    }
    events.push(event);
    if (events.length > MAX_EVENTS) events.splice(1, 1); // keep the placing event
  }

  // Every session's latest plan (unless its worker's events have it anyway), then
  // every worker's events, oldest worker first (so a lead comes before its helpers).
  // The worker's own events come after, so they put it where it is now.
  snapshot(now = Date.now()): WorldEvent[] {
    this.dropStale(now);
    const events = [...this.byWorker.values()].flat();
    return [...[...this.plans.values()].filter((p) => !events.includes(p)), ...events];
  }

  // Is this session's lead in the town, at work or waiting?
  has(sessionId: string, now = Date.now()): boolean {
    this.dropStale(now);
    return this.byWorker.has(`${sessionId}:main`);
  }

  // How many workers (leads and helpers) are in the town now.
  count(now = Date.now()): number {
    this.dropStale(now);
    return this.byWorker.size;
  }

  // How many have a hand up: the last thing they did was ask for your OK.
  asking(now = Date.now()): number {
    this.dropStale(now);
    return [...this.byWorker.values()].filter((events) => events.at(-1)?.kind === 'ask').length;
  }

  private dropStale(now: number): void {
    for (const [session, time] of this.lastSeen) {
      if (now - time > STALE_MS) this.forgetSession(session);
    }
  }

  forgetSession(sessionId: string): void {
    this.lastSeen.delete(sessionId);
    this.plans.delete(sessionId);
    for (const key of this.byWorker.keys()) {
      if (key.startsWith(`${sessionId}:`)) this.byWorker.delete(key);
    }
  }
}
