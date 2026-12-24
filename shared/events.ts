// The one event format the whole world understands.
//
// Every AI tool (Claude Code today, maybe others later) gets an adapter that
// turns its raw hook payloads into WorldEvents. The server and the browser only
// ever see WorldEvents, so they never need to know which tool produced them.

import type { Cargo } from './commands.ts';
import type { PlanChange, Todo } from './plan.ts';

export type WorldEventKind =
  | 'enter' // a worker walks into the map (session or subagent started)
  | 'leave' // a worker walks out (session ended or subagent stopped)
  | 'read' //  worker goes to a file's desk to read it
  | 'edit' //  worker builds at a file's bench
  | 'test' //  worker goes to the testing ground (a shell command that runs tests)
  | 'build' // worker goes to the pasture (a shell command that builds)
  | 'install' // worker goes to the harbour, where a ship brings the packages
  | 'research' // worker goes to the harbour, where a ship brings what it found (a web search or fetch)
  | 'flight' // a plane leaves the airport with a question for a connected service (an MCP tool), and is back with the answer
  | 'plan' //  worker goes to the farmland and sows its to-do list (see shared/plan.ts)
  | 'run' //   worker runs any other shell command where it stands
  | 'done' //  the read/edit/test/run just finished
  | 'ask' //   worker raises a hand (needs permission)
  | 'idle'; // worker finished its turn and waits

export type WorldEvent = {
  kind: WorldEventKind;
  project: string; // absolute path of the codebase = which map
  sessionId: string; // one chat session = one team
  agentId: string; // 'main' for the main agent, else the subagent's id
  agentType: string; // 'main', or a subagent name such as 'Explore'
  file?: string; // path relative to the project, for read/edit (and ask)
  command?: string; // shell command, for test/build/run (and ask); the query or URL, for research; service and tool, for flight
  tool?: string; // for ask: the tool that needs permission, e.g. 'Bash'
  service?: string; // for flight: the service it goes to, e.g. 'Notion'
  added?: number; // for edit: lines added and removed (see shared/diff.ts)
  removed?: number;
  cargo?: Cargo; // for install and research: how big the job is, which picks the ship
  plan?: PlanChange; // for plan, from the adapter: what the tool call changes
  todos?: Todo[]; //    for plan, from the server: the session's whole list after it
  ok?: boolean; // for done: false if the tool call failed (a test run that failed, say)
  time: number; // when the server received it (ms since epoch)
};
