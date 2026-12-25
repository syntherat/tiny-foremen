// Call `onChange` when files in a project may have changed.
//
// fs.watch with `recursive` reports every change below the folder (macOS,
// Windows, and Linux on Node 20+). A save or a `git checkout` fires many
// events at once, so we wait until things are quiet for a moment and call
// `onChange` once. It doesn't say what changed, only whether a branch may have
// moved (a commit, a pull, a checkout): the caller rescans.
// Returns a function that stops watching.

import fs from 'node:fs';

const QUIET_MS = 300;

// Git writes these last when a branch moves (pulled.ts).
const MOVED = /(^|[/\\])\.git[/\\](logs[/\\])?HEAD$/;
// Other changes in here never add or remove a project file we draw.
const IGNORED = /(^|[/\\])(\.git|node_modules)([/\\]|$)/;

export function watchProject(project: string, onChange: (moved: boolean) => void): () => void {
  let moved = false;
  let timer: NodeJS.Timeout | undefined;
  let watcher: fs.FSWatcher | undefined;
  try {
    watcher = fs.watch(project, { recursive: true }, (_event, filename) => {
      if (filename && MOVED.test(filename)) moved = true;
      else if (filename && IGNORED.test(filename)) return;
      clearTimeout(timer);
      timer = setTimeout(() => { const was = moved; moved = false; onChange(was); }, QUIET_MS);
    });
    watcher.on('error', (err) => console.warn('stopped watching files:', err.message));
  } catch (err) {
    console.warn('cannot watch files, the town will not grow:', (err as Error).message);
  }
  return () => {
    clearTimeout(timer);
    watcher?.close();
  };
}
