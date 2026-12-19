import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filesCreated, townWith, writtenFile } from './rebuild.ts';
import { buildTown } from '../town/layout.ts';
import { buildingKind } from '../../shared/kinds.ts';
import type { TimedHook } from './transcript.ts';

const P = '/p/demo';
const pre = (tool: string, file: string): TimedHook => ({ at: 0, hook: { hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { file_path: `${P}/${file}` } } });

test('a file is created if the session first touched it with a Write', () => {
  const hooks = [pre('Read', 'old.ts'), pre('Write', 'old.ts'), pre('Write', 'src/new.ts'), pre('Edit', 'src/new.ts'), pre('Write', 'gone.ts')];
  const created = filesCreated(hooks, P, ['old.ts', 'src/new.ts']);
  assert.deepEqual([...created], ['src/new.ts']); // old.ts was read first; gone.ts isn't in the project now
  assert.equal(writtenFile(pre('Write', 'src/new.ts').hook, P), 'src/new.ts');
  assert.equal(writtenFile(pre('Edit', 'src/new.ts').hook, P), undefined);
  assert.equal(writtenFile(pre('Write', '../elsewhere.ts').hook, P), undefined);
});

test('the replay town keeps the layout, minus what is not built yet', () => {
  const full = buildTown(P, ['README.md', 'src/a.ts', 'src/b.ts', 'docs/x.md']);
  const early = townWith(full, new Set(['README.md', 'src/a.ts']));
  assert.deepEqual(early.buildings.map((b) => b.folder).sort(), ['', 'src']);
  assert.equal(early.fileCount, 2);
  const src = early.buildings.find((b) => b.folder === 'src')!;
  assert.deepEqual(src.rect, full.buildings.find((b) => b.folder === 'src')!.rect); // same place, same size
  assert.deepEqual(early.roads, full.roads);
  assert.deepEqual(early.paths, full.paths);
});

test('a half-built building already has its final type and size', () => {
  // docs-ish first file, but the folder ends up mostly code: a workshop all along.
  const full = buildTown(P, ['tools2/notes.md', 'tools2/a.ts', 'tools2/b.ts', 'tools2/c.ts']);
  const early = townWith(full, new Set(['tools2/notes.md']));
  const b = early.buildings[0]!;
  assert.equal(buildingKind(b), 'workshop');
  assert.deepEqual(b.planned, { kind: 'workshop', files: 4 });
});

test('structures come back as the buildings that earned them do', () => {
  const files = Array.from({ length: 10 }, (_, i) => `d${i}/a.ts`);
  const full = buildTown(P, files);
  assert.equal(full.structures.length, 4); // the statue, and one for every third building
  const counts = files.map((_, i) => townWith(full, new Set(files.slice(0, i + 1))).structures.length);
  assert.deepEqual(counts, [1, 1, 2, 2, 2, 3, 3, 3, 4, 4]);
  assert.deepEqual(townWith(full, new Set(files)).structures, full.structures);
  assert.deepEqual(townWith(full, new Set()).structures, full.structures.slice(0, 1));
});
