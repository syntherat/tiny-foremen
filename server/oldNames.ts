// On Windows a project may still be saved under another spelling of its folder (c:\dev\shop for C:\Dev\Shop), from before a folder
// had one name there (folders.ts). Before the server looks for its projects, all that is saved of such a one gets the folder's
// one name: its city, town, pulled work, place in the list and own name. Of two spellings the one visited last goes on. Nothing
// that is saved under the one name already is replaced, and what is not taken over stays where it is.
import fs from 'node:fs';
import path from 'node:path';
import { openStore, storeFile } from './city/persistence/store.ts';
import { allWorlds, moveWorld } from './city/persistence/worlds.ts';
import { folderName, swapIn } from './folders.ts';
import { listFile, type SavedList } from './registry.ts';
import { pulledFile } from './town/pulled.ts';
import { DIR, savedFile } from './town/saved.ts';

export function takeOldNames(dir = DIR, name = folderName): void {
  if (name === folderName && process.platform !== 'win32') return; // there every spelling is a folder of its own
  try {
    const list = readList(dir), db = fs.existsSync(storeFile(dir)) ? openStore(storeFile(dir)) : undefined;
    try {
      const worlds = new Map(db ? allWorlds(db).map(w => [w.project, w.id]) : []), old = new Map<string, string[]>(); // by the one name
      for (const folder of new Set([...Object.keys(list?.started ?? {}), ...list?.hidden ?? [], ...Object.keys(list?.names ?? {}), ...worlds.keys()])) {
        const one = name(folder);
        if (one !== folder) old.set(one, [...old.get(one) ?? [], folder]);
      }
      if (!old.size) return;
      const isSaved = (folder: string) => worlds.has(folder) || fs.existsSync(savedFile(folder, dir)), visited = (folder: string) => list?.started[folder]?.visited ?? -1;
      for (const [one, folders] of old) {
        folders.sort((a, b) => visited(b) - visited(a));
        const from = isSaved(one) ? undefined : folders.find(isSaved);
        if (from) {
          const town = draftOf(savedFile(from, dir), savedFile(one, dir), one);
          if (db && worlds.has(from)) moveWorld(db, worlds.get(from)!, one);
          town?.();
          if (fs.existsSync(pulledFile(from, dir))) swapIn(pulledFile(from, dir), pulledFile(one, dir));
          console.log(`the city of ${from} goes on as ${one}`);
        }
        if (list) rename(list, one, folders);
      }
      if (list) { const draft = `${listFile(dir)}.${process.pid}.tmp`; fs.writeFileSync(draft, JSON.stringify(list, null, 2)); swapIn(draft, listFile(dir)); }
    } finally { db?.close(); }
  } catch (err) { console.warn('could not go through the old names of projects:', (err as Error).message); } // the server starts all the same
}

function readList(dir: string): SavedList | undefined {
  try { return JSON.parse(fs.readFileSync(listFile(dir), 'utf8')) as SavedList; } catch { return undefined; } // none yet, or broken: Registry says so
}

// The town under its new name, written but not in place yet. Gives back what puts it there.
function draftOf(from: string, to: string, project: string): (() => void) | undefined {
  if (!fs.existsSync(from)) return undefined;
  const saved = JSON.parse(fs.readFileSync(from, 'utf8')) as { town: { project: string } }, draft = `${to}.${process.pid}.tmp`;
  saved.town.project = project;
  fs.writeFileSync(draft, JSON.stringify(saved));
  return () => { swapIn(draft, to); fs.rmSync(from); };
}

// `folders`: its other spellings, the one visited last first. Each project keeps its place in the list.
function rename(list: SavedList, one: string, folders: string[]): void {
  const started: SavedList['started'] = {}, all = [one, ...folders], visited = Math.max(...all.map(f => list.started[f]?.visited ?? 0));
  for (const [folder, was] of Object.entries(list.started)) started[all.includes(folder) ? one : folder] = all.includes(folder) ? { visited } : was;
  list.started = started;
  const hidden = list.hidden.some(f => all.includes(f)) && !started[one];
  list.hidden = [...list.hidden.filter(f => !all.includes(f)), ...(hidden ? [one] : [])];
  if (!list.names) return;
  const called = all.map(f => list.names![f]).find(Boolean);
  for (const f of folders) delete list.names[f];
  if (called) list.names[one] = called;
}
