import fs from 'node:fs';
import path from 'node:path';

// A path of the city as a file or folder on this computer, if it is there and in the project (also behind links).
export function inside(folder: string, name: string): string | undefined {
  try {
    const root = fs.realpathSync(folder), file = fs.realpathSync(path.resolve(root, name)), way = path.relative(root, file);
    return way === '..' || way.startsWith('..' + path.sep) || path.isAbsolute(way) ? undefined : file;
  } catch { return undefined; }
}
