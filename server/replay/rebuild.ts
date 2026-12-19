// Replays rebuild the town: you watch what the session built go up again.
//
//   1. Files the session created (its first touch of the file was a Write)
//      are taken off the map when the replay starts. The town keeps its
//      final layout, so their buildings' lots stand empty, roads and paths and all.
//   2. As the replay reaches each Write, that file comes back: a folder's
//      first file brings its building (which goes up stage by stage in the
//      browser), later ones a desk inside it.
//   3. When the replay ends, the real town comes back.

import path from 'node:path';
import type { Hook, TimedHook } from './transcript.ts';
import { buildingKind } from '../../shared/kinds.ts';
import type { TownMap } from '../../shared/town.ts';
import { landmarksEarned, structuresEarned } from '../town/settle.ts';

// Project files (relative paths) the session made: its first tool call on each was a Write.
export function filesCreated(hooks: TimedHook[], project: string, files: string[]): Set<string> {
  const onMap = new Set(files);
  const firstTool = new Map<string, string>();
  for (const { hook } of hooks) {
    const file = writtenFile(hook, project) ?? touchedFile(hook, project);
    if (file && !firstTool.has(file)) firstTool.set(file, String(hook.tool_name));
  }
  return new Set([...firstTool].filter(([file, tool]) => tool === 'Write' && onMap.has(file)).map(([file]) => file));
}

// The project file this hook writes, if it's a Write about to happen.
export function writtenFile(hook: Hook, project: string): string | undefined {
  if (hook.hook_event_name !== 'PreToolUse' || hook.tool_name !== 'Write') return undefined;
  return touchedFile(hook, project);
}

function touchedFile(hook: Hook, project: string): string | undefined {
  if (hook.hook_event_name !== 'PreToolUse') return undefined;
  const filePath = (hook.tool_input as { file_path?: unknown } | undefined)?.file_path;
  if (typeof filePath !== 'string') return undefined;
  const rel = path.relative(project, filePath);
  return rel === '' || rel.startsWith('..') || path.isAbsolute(rel) ? undefined : rel;
}

// The town with only these files: empty buildings are left out, everything
// else stays put. Each building keeps the type and height it has with all its files.
// The structures those buildings earned are left out with them: the last ones first,
// so they come back in the order they were put up.
export function townWith(full: TownMap, shown: Set<string>): TownMap {
  const buildings = full.buildings
    .map((b) => ({
      ...b,
      desks: b.desks.filter((d) => shown.has(d.file)),
      planned: { kind: buildingKind(b), files: b.desks.length },
    }))
    .filter((b) => b.desks.length > 0);
  const earned = (n: number) => structuresEarned(n) + landmarksEarned(n);
  const unearned = earned(full.buildings.length) - earned(buildings.length);
  const structures = full.structures.slice(0, full.structures.length - unearned);
  return { ...full, buildings, structures, fileCount: buildings.reduce((n, b) => n + b.desks.length, 0) };
}
