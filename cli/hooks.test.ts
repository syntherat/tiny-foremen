import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeHooks, missingHooks, ourHooks, type Settings } from './hooks.ts';

const URL = 'http://127.0.0.1:4000/hooks/claude';
const template: Settings = {
  hooks: {
    Stop: [{ hooks: [{ type: 'http', url: 'http://127.0.0.1:4000/hooks/claude', timeout: 2 }] }],
    PreToolUse: [{ matcher: 'Read|Bash|WebSearch', hooks: [{ type: 'http', url: 'http://127.0.0.1:4000/hooks/claude', timeout: 2 }] }],
  },
};
const ours = ourHooks(template, URL);

test('empty settings: everything is missing, and merging adds it all', () => {
  assert.deepEqual(missingHooks({}, ours), ['Stop', 'PreToolUse']);
  const merged = mergeHooks({}, ours);
  assert.deepEqual(missingHooks(merged, ours), []);
  assert.equal(merged.hooks?.PreToolUse?.[0]?.matcher, 'Read|Bash|WebSearch');
});

test('other hooks and settings are kept', () => {
  const settings: Settings = {
    model: 'opus',
    hooks: { PreToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'lint' }] }] },
  };
  const merged = mergeHooks(settings, ours);
  assert.equal(merged.model, 'opus');
  assert.equal(merged.hooks?.PreToolUse?.length, 2);
  assert.equal(merged.hooks?.PreToolUse?.[0]?.hooks[0]?.command, 'lint');
  assert.equal(settings.hooks?.PreToolUse?.length, 1, 'the input is not changed');
});

test('an entry of ours with fewer tools gets the missing ones added', () => {
  const settings: Settings = { hooks: { PreToolUse: [{ matcher: 'Read|Bash', hooks: [{ type: 'http', url: URL }] }] } };
  assert.deepEqual(missingHooks(settings, ours), ['Stop', 'PreToolUse: WebSearch']);
  const merged = mergeHooks(settings, ours);
  assert.equal(merged.hooks?.PreToolUse?.length, 1);
  assert.equal(merged.hooks?.PreToolUse?.[0]?.matcher, 'Read|Bash|WebSearch');
});

test('a matcher that matches everything needs nothing added', () => {
  const settings: Settings = { hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'http', url: URL }] }] } };
  assert.deepEqual(missingHooks(settings, ours), ['Stop']);
});

test('merging twice changes nothing the second time', () => {
  const once = mergeHooks({}, ours);
  assert.deepEqual(mergeHooks(once, ours), once);
});

test('the URL follows the port', () => {
  const other = ourHooks(template, 'http://127.0.0.1:5000/hooks/claude');
  assert.equal(other.Stop?.[0]?.hooks[0]?.url, 'http://127.0.0.1:5000/hooks/claude');
  assert.deepEqual(missingHooks(mergeHooks({}, ours), other), ['Stop', 'PreToolUse']);
});
