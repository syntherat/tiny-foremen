import assert from 'node:assert/strict';
import test from 'node:test';
import { fromEditor, fromPage } from './editor.ts';

test('the editor takes only what the page may ask for', () => {
  assert.deepEqual(fromPage({ type: 'start', file: '/bin/sh', args: ['-c', 'x'] }), { type: 'start' }); // never what to run
  assert.deepEqual(fromPage({ type: 'start', chat: 'a', copy: 'yes' }), { type: 'start', chat: 'a', copy: false });
  assert.deepEqual(fromPage({ type: 'open', path: 'src/app' }), { type: 'open', path: 'src/app' });
  assert.deepEqual(fromPage({ type: 'link', url: 'https://example.com' }), { type: 'link', url: 'https://example.com' });
  for (const bad of [null, 'ready', {}, { type: 'run' }, { type: 'start', chat: 5 }, { type: 'show' }, { type: 'open', path: '' }, { type: 'open', path: 'x'.repeat(5000) },
    { type: 'link', url: 'file:///etc/passwd' }, { type: 'link', url: 'command:workbench.action.quit' }, { type: 'link', url: 'vscode://x' }]) assert.equal(fromPage(bad), undefined, JSON.stringify(bad));
});

test('the page takes only the list of sessions', () => {
  assert.deepEqual(fromEditor({ type: 'running', ids: ['a'], editor: 'Code', more: 1 }), { type: 'running', ids: ['a'], editor: 'Code' });
  for (const bad of [null, { type: 'running' }, { type: 'running', ids: [1], editor: 'Code' }, { type: 'running', ids: [], editor: '' }]) assert.equal(fromEditor(bad), undefined);
});
