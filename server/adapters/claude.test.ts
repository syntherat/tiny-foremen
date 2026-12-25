import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claudeToWorldEvent } from './claude.ts';

const base = { session_id: 's1', cwd: '/repo' };

test('main agent reading a file -> read event with relative path', () => {
  const e = claudeToWorldEvent(
    { ...base, hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: '/repo/src/a.ts' } },
    undefined,
    1,
  );
  assert.deepEqual(e, {
    kind: 'read', project: '/repo', sessionId: 's1', agentId: 'main', agentType: 'main', file: 'src/a.ts', time: 1,
  });
});

test('subagent edit is attributed to the subagent', () => {
  const e = claudeToWorldEvent({
    ...base, hook_event_name: 'PreToolUse', tool_name: 'Edit', agent_id: 'abc', agent_type: 'Explore',
    tool_input: { file_path: '/repo/b.ts' },
  });
  assert.equal(e?.kind, 'edit');
  assert.equal(e?.agentId, 'abc');
  assert.equal(e?.agentType, 'Explore');
});

test('Bash -> test for a test command, run for anything else', () => {
  const bash = (command: string) =>
    claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
  assert.equal(bash('npm test')?.kind, 'test');
  assert.equal(bash('npm test')?.command, 'npm test');
  assert.equal(bash('git status')?.kind, 'run');
  assert.equal(bash('git status')?.command, 'git status');
});

test('PowerShell, which Claude Code uses on Windows, is a shell like Bash', () => {
  const shell = (command: string) => claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'PowerShell', tool_input: { command } });
  assert.deepEqual([shell('npm test')?.kind, shell('Get-ChildItem')?.kind, shell('Get-ChildItem')?.command], ['test', 'run', 'Get-ChildItem']);
});

test('a file is named with / on every system', { skip: process.platform !== 'win32' }, () => {
  const read = (file_path: string) => claudeToWorldEvent({ ...base, cwd: 'C:\\my é\\shop', hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path } })?.file;
  assert.equal(read('C:\\my é\\shop\\src\\a.ts'), 'src/a.ts');
  assert.equal(read('c:/My É/Shop/src/a.ts'), 'src/a.ts');
  assert.equal(read('D:\\my é\\shop\\src\\a.ts'), undefined);
});

test('known project wins over a moved cwd', () => {
  const e = claudeToWorldEvent(
    { ...base, cwd: '/repo/src', hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: '/repo/src/a.ts' } },
    '/repo',
  );
  assert.equal(e?.project, '/repo');
  assert.equal(e?.file, 'src/a.ts');
});

test('file outside the project has no file', () => {
  const e = claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: '/etc/hosts' } });
  assert.equal(e?.kind, 'read');
  assert.equal(e?.file, undefined);
});

test('lifecycle events', () => {
  const kind = (hook_event_name: string, extra = {}) => claudeToWorldEvent({ ...base, hook_event_name, ...extra })?.kind;
  assert.equal(kind('SessionStart'), 'enter');
  assert.equal(kind('SubagentStart', { agent_id: 'x', agent_type: 'Plan' }), 'enter');
  assert.equal(kind('SubagentStop', { agent_id: 'x' }), 'leave');
  assert.equal(kind('SessionEnd'), 'leave');
  assert.equal(kind('PermissionRequest', { tool_name: 'Bash' }), 'ask');
  assert.equal(kind('Stop'), 'idle');
  assert.equal(kind('PostToolUse', { tool_name: 'Read' }), 'done');
});

test('done says whether the tool call worked', () => {
  const done = (event: string) => claudeToWorldEvent({ ...base, hook_event_name: event, tool_name: 'Bash', tool_input: { command: 'npm test' } });
  assert.equal(done('PostToolUse')?.ok, true);
  assert.equal(done('PostToolUseFailure')?.kind, 'done');
  assert.equal(done('PostToolUseFailure')?.ok, false);
});

test('permission request carries the tool and what it acts on', () => {
  const bash = claudeToWorldEvent({ ...base, hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'rm -rf build' } });
  assert.equal(bash?.kind, 'ask');
  assert.equal(bash?.tool, 'Bash');
  assert.equal(bash?.command, 'rm -rf build');
  const edit = claudeToWorldEvent({
    ...base, hook_event_name: 'PermissionRequest', tool_name: 'Edit', agent_id: 'sub1', agent_type: 'Plan',
    tool_input: { file_path: '/repo/src/a.ts' },
  });
  assert.equal(edit?.file, 'src/a.ts');
  assert.equal(edit?.agentId, 'sub1');
});

test('web search and fetch -> research, installs -> install (both to the harbour); builds -> build (to the pasture)', () => {
  const search = claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'WebSearch', tool_input: { query: 'phaser tweens' } });
  assert.equal(search?.kind, 'research');
  assert.equal(search?.command, 'phaser tweens');
  assert.equal(search?.cargo, 'small');
  const fetch = claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'WebFetch', tool_input: { url: 'https://x.dev' } });
  assert.equal(fetch?.command, 'https://x.dev');
  assert.equal(claudeToWorldEvent({ ...base, hook_event_name: 'PostToolUse', tool_name: 'WebFetch' })?.kind, 'done');
  const install = claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'npm install' } });
  assert.equal(install?.kind, 'install');
  assert.equal(install?.cargo, 'large');
  const add = claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'pnpm add zod' } });
  assert.equal(add?.cargo, 'medium');
  const build = claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'npm run build' } });
  assert.equal(build?.kind, 'build');
});

test('a call to a connected service -> flight, with the service and the tool but not what was asked', () => {
  const call = (tool_name: string) => claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name, tool_input: { query: 'secret plans' } });
  assert.equal(call('mcp__claude_ai_Notion__notion-search')?.kind, 'flight');
  assert.equal(call('mcp__claude_ai_Notion__notion-search')?.service, 'Notion');
  assert.equal(call('mcp__plugin_render_render__list_services')?.command, 'render: list services');
  assert.equal(call('mcp__a6833883-d404-42e0-a33f-e1afd6eb7c40__fetch')?.command, 'connected service: fetch');
  assert.ok(!JSON.stringify(call('mcp__linear__list_issues')).includes('secret'));
  assert.equal(call('mcp__ccd_session__start_session'), null, 'the app itself is no service');
  assert.equal(claudeToWorldEvent({ ...base, hook_event_name: 'PostToolUse', tool_name: 'mcp__linear__list_issues' })?.kind, 'done');
});

test('to-do tools -> plan, with what they change', () => {
  const todo = claudeToWorldEvent({
    ...base, hook_event_name: 'PreToolUse', tool_name: 'TodoWrite',
    tool_input: { todos: [{ content: 'a', status: 'completed', activeForm: 'A' }, { content: 'b', status: 'in_progress' }] },
  });
  assert.equal(todo?.kind, 'plan');
  assert.deepEqual(todo?.plan, { replace: [{ text: 'a', status: 'completed' }, { text: 'b', status: 'in_progress' }] });
  const step = claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'mcp__ccd_turn__update_plan', tool_input: { advance: true } });
  assert.deepEqual(step?.plan, { advance: true });
  assert.equal(claudeToWorldEvent({ ...base, hook_event_name: 'PostToolUse', tool_name: 'TaskCreate' })?.kind, 'done');
});

test('ignored tools and events -> null', () => {
  assert.equal(claudeToWorldEvent({ ...base, hook_event_name: 'PreToolUse', tool_name: 'NotebookRead' }), null);
  assert.equal(claudeToWorldEvent({ ...base, hook_event_name: 'PostToolUse', tool_name: 'AskUserQuestion' }), null);
  assert.equal(claudeToWorldEvent({ ...base, hook_event_name: 'UserPromptSubmit' }), null);
  assert.equal(claudeToWorldEvent({ hook_event_name: 'Stop' }), null); // no session
});

test('Edit carries lines added and removed', () => {
  const e = claudeToWorldEvent({
    ...base, hook_event_name: 'PreToolUse', tool_name: 'Edit',
    tool_input: { file_path: '/repo/a.ts', old_string: 'a\nb\nc', new_string: 'a\nB\nB2\nc' },
  });
  assert.equal(e?.added, 2);
  assert.equal(e?.removed, 1);
});

test('Write and MultiEdit carry line counts too', () => {
  const write = claudeToWorldEvent({
    ...base, hook_event_name: 'PreToolUse', tool_name: 'Write',
    tool_input: { file_path: '/repo/a.ts', content: 'x\ny\n' },
  });
  assert.equal(write?.kind, 'edit');
  assert.equal(write?.added, 2);
  assert.equal(write?.removed, 0);
  const multi = claudeToWorldEvent({
    ...base, hook_event_name: 'PreToolUse', tool_name: 'MultiEdit',
    tool_input: { file_path: '/repo/a.ts', edits: [{ old_string: 'a', new_string: 'b' }, { old_string: 'c', new_string: '' }] },
  });
  assert.equal(multi?.kind, 'edit');
  assert.equal(multi?.file, 'a.ts');
  assert.equal(multi?.added, 1);
  assert.equal(multi?.removed, 2);
});

test('no line counts when the edit input lacks them, or for other kinds', () => {
  const edit = claudeToWorldEvent({
    ...base, hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/repo/a.ts' },
  });
  assert.equal(edit?.kind, 'edit');
  assert.equal('added' in edit!, false);
  assert.equal('removed' in edit!, false);
  const done = claudeToWorldEvent({
    ...base, hook_event_name: 'PostToolUse', tool_name: 'Edit',
    tool_input: { file_path: '/repo/a.ts', old_string: 'a', new_string: 'b' },
  });
  assert.equal(done?.kind, 'done');
  assert.equal(done?.added, undefined);
});
