import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transcriptHooks } from './transcript.ts';

const t = (s: number) => new Date(Date.UTC(2026, 0, 1, 12, 0, s)).toISOString();
const jsonl = (...lines: object[]) => lines.map((l) => JSON.stringify(l)).join('\n') + '\n';

const toolUse = (s: number, id: string, name: string, input: object, extra = {}) => ({
  type: 'assistant', timestamp: t(s), cwd: '/p',
  message: { stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] }, ...extra,
});
const toolResult = (s: number, id: string, extra = {}) => ({
  type: 'user', timestamp: t(s), cwd: '/p', message: { content: [{ type: 'tool_result', tool_use_id: id }] }, ...extra,
});
const prompt = (s: number) => ({ type: 'user', timestamp: t(s), cwd: '/p', message: { content: 'hi' } });
const endTurn = (s: number) => ({
  type: 'assistant', timestamp: t(s), message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'done' }] },
});

const names = (hooks: { hook: Record<string, unknown> }[]) =>
  hooks.map(({ hook }) => [hook.hook_event_name, hook.tool_name, hook.agent_id].filter(Boolean).join(' '));

test('a main-agent turn: start, tool calls, end of turn, end', () => {
  const main = jsonl(
    prompt(0),
    toolUse(1, 'a', 'Read', { file_path: '/p/x.ts' }), toolResult(2, 'a'),
    toolUse(3, 'b', 'Bash', { command: 'npm test' }), toolResult(5, 'b'),
    { type: 'file-history-snapshot' }, // other line types are skipped
    endTurn(6),
  );
  const hooks = transcriptHooks('replay-1', [{ text: main }]);
  assert.deepEqual(names(hooks), [
    'SessionStart', 'PreToolUse Read', 'PostToolUse Read', 'PreToolUse Bash', 'PostToolUse Bash', 'Stop', 'SessionEnd',
  ]);
  for (const { hook } of hooks) {
    assert.equal(hook.session_id, 'replay-1');
    assert.equal(hook.cwd, '/p');
  }
  assert.deepEqual(hooks[1]!.hook.tool_input, { file_path: '/p/x.ts' });
  assert.ok(hooks.every((h, i) => i === 0 || h.at >= hooks[i - 1]!.at), 'in time order');
});

test('a subagent file walks in before its first tool call and out after its last', () => {
  const main = jsonl(prompt(0), toolUse(1, 'a', 'Agent', { prompt: 'look' }), toolResult(9, 'a'), endTurn(10));
  const sub = jsonl(prompt(2), toolUse(3, 's1', 'Grep', { pattern: 'x' }), toolResult(4, 's1'));
  const hooks = transcriptHooks('r', [{ text: main }, { text: sub, agentId: 'ag1', agentType: 'Explore' }]);
  assert.deepEqual(names(hooks), [
    'SessionStart', 'PreToolUse Agent', 'SubagentStart ag1', 'PreToolUse Grep ag1', 'PostToolUse Grep ag1',
    'SubagentStop ag1', 'PostToolUse Agent', 'Stop', 'SessionEnd',
  ]);
  assert.equal(hooks.find((h) => h.hook.hook_event_name === 'SubagentStart')!.hook.agent_type, 'Explore');
});

test('older transcripts: subagent lines inside the main file', () => {
  const main = jsonl(
    prompt(0),
    toolUse(1, 's1', 'Read', { file_path: '/p/y.ts' }, { agentId: 'old', isSidechain: true }),
    toolResult(2, 's1', { agentId: 'old', isSidechain: true }),
    endTurn(3),
  );
  assert.deepEqual(names(transcriptHooks('r', [{ text: main }])), [
    'SessionStart', 'SubagentStart old', 'PreToolUse Read old', 'PostToolUse Read old', 'SubagentStop old', 'Stop', 'SessionEnd',
  ]);
});

test('a half-written last line or an empty transcript is fine', () => {
  const main = jsonl(prompt(0), toolUse(1, 'a', 'Read', { file_path: '/p/x.ts' })) + '{"type":"assis';
  assert.equal(transcriptHooks('r', [{ text: main }]).length, 3);
  assert.deepEqual(transcriptHooks('r', [{ text: '' }]), []);
});

test('a tool result that is an error replays as a failure', () => {
  const main = jsonl(prompt(0), toolUse(1, 'a', 'Bash', { command: 'npm test' }), {
    type: 'user', timestamp: t(3), cwd: '/p', message: { content: [{ type: 'tool_result', tool_use_id: 'a', is_error: true }] },
  });
  assert.deepEqual(names(transcriptHooks('r', [{ text: main }])), ['SessionStart', 'PreToolUse Bash', 'PostToolUseFailure Bash', 'SessionEnd']);
});
