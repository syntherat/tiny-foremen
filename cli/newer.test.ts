import assert from 'node:assert/strict';
import test from 'node:test';
import { fromNpm, newer } from './newer.ts';

test('a newer version on npm is told, and nothing else', async () => {
  const says = (body: string) => async () => new Response(body);
  assert.equal(await newer('0.1.0', says('{"version":"0.2.0"}')), '0.2.0');
  for (const body of ['{"version":"0.1.0"}', '{"version":"0.0.9"}', '{"version":3}', '{}', 'null', 'not json']) assert.equal(await newer('0.1.0', says(body)), undefined, body);
  assert.equal(await newer('0.1.0', async () => { throw new Error('offline'); }), undefined);
});

test('only a copy that npm installed asks', () => {
  assert.ok(fromNpm('/usr/lib/node_modules/tiny-foremen/dist/cli/main.js'));
  assert.ok(fromNpm('C:\\npm\\node_modules\\tiny-foremen\\dist\\cli\\main.js'));
  assert.ok(!fromNpm('/home/a/tiny-foremen/cli/main.ts'));
  assert.ok(!fromNpm('/home/a/.vscode/extensions/syntherat.tiny-foremen-0.2.0/app/cli/main.js'));
});
