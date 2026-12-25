// One name for each folder. Windows takes C:\Dev\Shop, c:\dev\shop and C:\DEV\SHOP for the same folder, and an editor and a
// terminal write it differently: a project would get a city for each. So there it is always the name as it is on the disk.
import fs from 'node:fs';
import path from 'node:path';

export function folderName(folder: string): string {
  if (process.platform !== 'win32') return folder;
  const plain = path.resolve(folder).replace(/^[a-z]:/, drive => drive.toUpperCase());
  try {
    const real = fs.realpathSync.native(plain);
    return sameName(real, plain) ? real : plain; // behind a link, or on a drive that stands for another place: as it was asked
  } catch { return plain; } // not there
}

export const sameName = (a: string, b: string): boolean => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

// A path in a project, as the towns and the page write it.
export const slashed = (file: string): string => file.split(path.sep).join('/');

// Puts a finished draft in a file's place. Windows refuses while another program has the file open, as a virus scanner has for a
// moment after each change: so it is tried for a quarter of a second.
export function swapIn(draft: string, file: string): void {
  for (let left = 10; ; left--) {
    try { fs.renameSync(draft, file); return; } catch (err) {
      if (process.platform !== 'win32' || !left || !['EPERM', 'EACCES', 'EBUSY'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}
