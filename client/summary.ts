// What a session did, counted from its events as they arrive, for the card
// shown when it ends (see showSummary).
//
// No Phaser here, so it can be tested on its own.

import type { WorldEvent } from '../shared/events.ts';

export type SessionSummary = {
  sessionId: string;
  started: number; //   ms since epoch, its first event
  ended: number;
  read: Set<string>; // files
  edited: Set<string>;
  tests: { passed: number; failed: number };
  builds: { passed: number; failed: number };
  research: number; //  web searches and fetches
  commands: number; //  other shell commands
  failed: number; //    tool calls that failed (any kind)
  asks: number; //      permission requests
  helpers: Map<string, number>; // type -> how many
  buildingsBuilt: number;
  partial: boolean; //  we joined late (the page opened mid-session, or a replay jumped)
};

export class SessionTracker {
  private sessions = new Map<string, SessionSummary>();
  private lastKind = new Map<string, WorldEvent['kind']>(); // worker -> what its last action was

  // `seenLate`: the event came from a catch-up (a snapshot or a jump), not as it happened.
  record(event: WorldEvent, seenLate = false): void {
    const s = this.sessionFor(event, seenLate);
    s.ended = Math.max(s.ended, event.time);
    const worker = `${event.sessionId}:${event.agentId}`;

    switch (event.kind) {
      case 'enter':
        if (event.agentId !== 'main') s.helpers.set(event.agentType, (s.helpers.get(event.agentType) ?? 0) + 1);
        break;
      case 'read':
        if (event.file) s.read.add(event.file);
        break;
      case 'edit':
        if (event.file) s.edited.add(event.file);
        break;
      case 'research':
        s.research++;
        break;
      case 'run':
        s.commands++;
        break;
      case 'ask':
        s.asks++;
        break;
      case 'done': {
        const ok = event.ok !== false;
        const was = this.lastKind.get(worker);
        if (was === 'test') s.tests[ok ? 'passed' : 'failed']++;
        if (was === 'build' || was === 'install') s.builds[ok ? 'passed' : 'failed']++;
        if (!ok) s.failed++;
        break;
      }
    }
    if (event.kind !== 'done') this.lastKind.set(worker, event.kind);
  }

  // A new building went up for these files: credit the sessions that edited them.
  built(files: string[]): void {
    for (const s of this.sessions.values()) {
      if (files.some((f) => s.edited.has(f))) s.buildingsBuilt++;
    }
  }

  // The session is over: its summary, and forget it.
  finish(sessionId: string): SessionSummary | undefined {
    const s = this.sessions.get(sessionId);
    this.sessions.delete(sessionId);
    for (const key of this.lastKind.keys()) if (key.startsWith(`${sessionId}:`)) this.lastKind.delete(key);
    return s;
  }

  // A replay jumped: what it did before doesn't add up any more.
  forget(sessionId: string): void {
    this.finish(sessionId);
  }

  private sessionFor(event: WorldEvent, seenLate: boolean): SessionSummary {
    let s = this.sessions.get(event.sessionId);
    if (!s) {
      s = {
        sessionId: event.sessionId, started: event.time, ended: event.time,
        read: new Set(), edited: new Set(),
        tests: { passed: 0, failed: 0 }, builds: { passed: 0, failed: 0 },
        research: 0, commands: 0, failed: 0, asks: 0, helpers: new Map(), buildingsBuilt: 0,
        partial: seenLate || !(event.kind === 'enter' && event.agentId === 'main'),
      };
      this.sessions.set(event.sessionId, s);
    }
    return s;
  }
}

// The card's lines, in plain words. Empty counts are left out.
export function summaryLines(s: SessionSummary): string[] {
  const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  const result = (r: { passed: number; failed: number }) =>
    [r.passed ? `${r.passed} passed` : '', r.failed ? `${r.failed} failed` : ''].filter(Boolean).join(', ');
  const helpers = [...s.helpers].map(([type, count]) => (count > 1 ? `${type} x${count}` : type)).join(', ');
  return [
    s.read.size ? `📖 read ${n(s.read.size, 'file')}` : '',
    s.edited.size ? `🔨 edited ${n(s.edited.size, 'file')}` : '',
    s.buildingsBuilt ? `🏗️ built ${n(s.buildingsBuilt, 'building')}` : '',
    s.tests.passed + s.tests.failed ? `🧪 test runs: ${result(s.tests)}` : '',
    s.builds.passed + s.builds.failed ? `🐑 installs and builds: ${result(s.builds)}` : '',
    s.research ? `⚓ ${n(s.research, 'web search or fetch', 'web searches and fetches')}` : '',
    s.commands ? `⌨️ ${n(s.commands, 'other command')}` : '',
    s.helpers.size ? `👥 helpers: ${helpers}` : '',
    s.asks ? `✋ asked your OK ${n(s.asks, 'time')}` : '',
    s.failed ? `❌ ${n(s.failed, 'tool call')} failed` : '',
  ].filter(Boolean);
}

export function duration(s: SessionSummary): string {
  const minutes = Math.round((s.ended - s.started) / 60_000);
  if (minutes < 1) return 'under a minute';
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

// ---------- the card ----------

// "📖 read 3 files" -> the icon in its own column, so the words line up.
function lineRow(line: string): HTMLDivElement {
  const [icon, ...words] = line.split(' ');
  const row = document.createElement('div');
  row.className = 'line';
  row.append(Object.assign(document.createElement('span'), { className: 'icon', textContent: icon }), words.join(' '));
  return row;
}

const CARD_SECONDS = 25;

// Show what a session did, bottom-centre, until closed or for CARD_SECONDS.
// Nothing to say (it did nothing): no card.
export function showSummary(s: SessionSummary): void {
  const lines = summaryLines(s);
  if (lines.length === 0) return;
  let stack = document.getElementById('summaries');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'summaries';
    document.body.append(stack);
  }
  const card = document.createElement('div');
  card.className = 'summary';
  const head = document.createElement('div');
  head.className = 'head';
  const what = s.sessionId.startsWith('replay-') ? 'Replay finished' : 'Session ended';
  head.textContent = `${what} · ${duration(s)}${s.partial ? ' (seen from partway)' : ''}`;
  const close = document.createElement('button');
  close.textContent = '✕';
  close.title = 'Close';
  close.addEventListener('click', () => card.remove());
  head.append(close);
  card.append(head, ...lines.map(lineRow));
  stack.append(card);
  setTimeout(() => card.remove(), CARD_SECONDS * 1000);
}
