// What the server and the page say to each other about replays.

import type { TownMap } from './town.ts';
import type { WorldEvent } from './events.ts';

// One saved Claude Code session, as listed by GET /api/sessions.
export type SessionSummary = {
  id: string;
  title: string; // the session's name, or its first prompt
  started: number; // ms since epoch
  ended: number;
  toolCalls: number;
  subagents: number;
};

// The replay playing now (sent as `event: replay`), or null.
export type ReplayStatus = { id: string; title: string; done: number; total: number; speed: number; paused: boolean } | null;

// What the replay controls can ask: POST /api/replay/control.
export type ReplayControl =
  | { action: 'pause' | 'resume' | 'step' }
  | { action: 'speed'; speed: number }
  | { action: 'jump'; index: number }; // to just before this hook

// Sent as `event: jump` after a jump: the town and the replayed team as they
// are at that point, to show at once (no walking, no building).
export type ReplayJump = { map: TownMap; sessionId: string; events: WorldEvent[] };
