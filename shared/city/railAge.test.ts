import assert from 'node:assert/strict';
import test from 'node:test';
import { railAge } from './railAge.ts';

const rect = { x: 0, y: 0, w: 6, h: 2 };
const line = (kind: 'loop' | 'freight', stops: number[]) => ({ name: '', kind, path: [], curve: [], tracks: kind === 'loop' ? 2 as const : 1 as const, stops });
const plan = {
  sites: ['Central', 'A', 'B', 'C', 'D', 'Lost'].map(name => ({ kind: 'station' as const, name, rect })),
  lines: [line('loop', [0, 1]), line('loop', [0, 2, 1]), line('loop', [0, 3]), line('loop', [0, 4]), line('freight', [])],
} as unknown as Parameters<typeof railAge>[0];

test('lines open one after another, then get their second track', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(level => railAge(plan, level).line.join('')), ['10000', '11000', '22100', '22221', '22221']);
});

test('a station opens with its first line, and grows with it', () => {
  const looks = (level: number) => [...railAge(plan, level).station.values()].map(s => s.stage ?? '-').join('');
  assert.deepEqual([0, 1, 2, 3, 4].map(looks), ['00----', '111---', '2441--', '344444', '444444']);
});
