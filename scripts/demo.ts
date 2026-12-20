// Fake a Claude Code session, to watch the workers without running Claude.
//
// It sends the same JSON Claude Code's hooks send, to the same endpoint,
// using real files from the town on the map. The story:
//
//   1. The lead walks in and reads a few files.
//   2. Two subagents (Explore, Plan) walk in and work alongside it.
//   3. The lead checks git (typed where it stands), writes its to-do list (the
//      farmland sprouts a row per item), searches the web (a small boat brings it
//      to the harbour), ticks two items off, installs packages (a big cargo ship),
//      builds (the pasture), then asks permission to run the tests, waits, and
//      walks to the testing ground.
//   4. The subagents finish and walk out; the lead edits.
//   5. The lead writes a new folder, demo-site/: a new building goes up, stage
//      by stage, while it keeps working on those files. (These are real files,
//      so the town really grows; the folder is deleted at the end.)
//   6. The lead ends its turn (💤); the session ends and it walks out.
//
// Usage:  node scripts/demo.ts [port]      (default 4000; the server must be running)

import { mkdir, rm, writeFile } from 'node:fs/promises';
import type { TownMap } from '../shared/town.ts';

const PORT = Number(process.argv[2] ?? 4000);
const BASE = `http://127.0.0.1:${PORT}`;
const SESSION = `demo-${Date.now()}`;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)]!;

const map = (await (await fetch(`${BASE}/api/map`)).json()) as TownMap;
const files = map.buildings.flatMap((b) => b.desks.map((d) => d.file));
const abs = (file: string) => `${map.project}/${file}`;

type Agent = { id?: string; type?: string }; // no id = the lead (main agent)
const LEAD: Agent = {};
const EXPLORE: Agent = { id: 'agent-explore-1', type: 'Explore' };
const PLAN: Agent = { id: 'agent-plan-2', type: 'Plan' };

async function hook(agent: Agent, body: Record<string, unknown>): Promise<void> {
  const who = agent.id ? { agent_id: agent.id, agent_type: agent.type } : {};
  await fetch(`${BASE}/hooks/claude`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: SESSION, cwd: map.project, ...who, ...body }),
  });
}

// One tool call: PreToolUse, the tool "runs" for `ms`, then PostToolUse.
async function tool(agent: Agent, name: string, input: Record<string, unknown>, ms: number): Promise<void> {
  console.log(`${(agent.type ?? 'lead').padEnd(8)} ${name.padEnd(5)} ${input.file_path ?? input.command ?? input.query ?? input.url}`);
  await hook(agent, { hook_event_name: 'PreToolUse', tool_name: name, tool_input: input });
  await sleep(ms);
  await hook(agent, { hook_event_name: 'PostToolUse', tool_name: name, tool_input: input });
}

const read = (agent: Agent, ms = 1500) => tool(agent, 'Read', { file_path: abs(pick(files)) }, ms);

async function subagent(agent: Agent, reads: number): Promise<void> {
  await hook(LEAD, { hook_event_name: 'SubagentStart', agent_id: agent.id, agent_type: agent.type });
  await sleep(1500); // let it walk in
  for (let i = 0; i < reads; i++) await read(agent, 1200);
  await hook(LEAD, { hook_event_name: 'SubagentStop', agent_id: agent.id, agent_type: agent.type });
  console.log(`${agent.type!.padEnd(8)} done, leaving`);
}

async function leadWork(): Promise<void> {
  await sleep(1000);
  await read(LEAD);
  await tool(LEAD, 'Bash', { command: 'git status' }, 1500); // not a test: stays put
  const plan = (todos: [string, string][]) => ({ todos: todos.map(([content, status]) => ({ content, status, activeForm: content })) });
  await tool(LEAD, 'TodoWrite', plan([['Look round the code', 'in_progress'], ['Find a layout', 'pending'], ['Install the parts', 'pending'], ['Run the tests', 'pending']]), 1500); // the farmland
  await tool(LEAD, 'WebSearch', { query: 'isometric town layout ideas' }, 3500); // a small boat to the harbour, or the van out on the outside road
  await tool(LEAD, 'WebFetch', { url: 'https://example.com/guide', prompt: 'summarise' }, 2500);
  await tool(LEAD, 'TodoWrite', plan([['Look round the code', 'completed'], ['Find a layout', 'completed'], ['Install the parts', 'in_progress'], ['Run the tests', 'pending']]), 1200);
  await tool(LEAD, 'Bash', { command: 'npm install' }, 6000); // a big cargo ship, or a flatbed lorry
  await tool(LEAD, 'Bash', { command: 'npm run build' }, 3000); // the pasture
  // Ask before running a command, as Claude does when it needs your OK.
  const command = { command: 'npm test' };
  console.log('lead     asks permission for npm test');
  await hook(LEAD, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: command });
  await hook(LEAD, { hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: command });
  await sleep(4000); // "you" take a moment to approve
  await sleep(2500); // the command runs
  await hook(LEAD, { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: command });
}

// Write real files into a new folder, then keep working on them while the
// building goes up (see client/construction.ts: about 18 s).
const SITE = 'demo-site';
const SITE_FILES = ['plan.ts', 'walls.ts', 'roof.ts'];
async function build(): Promise<void> {
  console.log(`\nlead     builds ${SITE}/ (a new building goes up)`);
  await mkdir(abs(SITE), { recursive: true });
  for (const name of SITE_FILES) {
    const input = { file_path: abs(`${SITE}/${name}`), content: '// made by the Tiny Foremen demo\n' };
    console.log(`lead     Write ${input.file_path}`);
    await hook(LEAD, { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: input });
    await writeFile(input.file_path, input.content);
    await sleep(1500);
    await hook(LEAD, { hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: input });
  }
  for (let i = 0; i < 6; i++) {
    await tool(LEAD, 'Edit', { file_path: abs(`${SITE}/${SITE_FILES[i % SITE_FILES.length]}`), old_string: 'a', new_string: 'b' }, 3000);
  }
}

console.log(`demo session on ${map.name} (${files.length} files)\n`);
await hook(LEAD, { hook_event_name: 'SessionStart' });
await sleep(2000);
for (let i = 0; i < 2; i++) await read(LEAD);

await Promise.all([subagent(EXPLORE, 5), subagent(PLAN, 4), leadWork()]);

await tool(LEAD, 'Edit', { file_path: abs(pick(files)), old_string: 'a', new_string: 'b' }, 2500);
try {
  await build();
  await hook(LEAD, { hook_event_name: 'Stop' });
  console.log('lead     turn over (💤)');
  await sleep(6000); // a moment to look at the finished building
  await hook(LEAD, { hook_event_name: 'SessionEnd', reason: 'exit' });
  console.log('\nsession ended');
  await sleep(4000); // let it walk out before the building goes
} finally {
  await rm(abs(SITE), { recursive: true, force: true });
  console.log(`removed ${SITE}/`);
}
