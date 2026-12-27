// Makes demo/, the city that `tiny-foremen demo` shows (cli/demo.ts), from a saved city of an invented project.
// It is an older saved city like anybody's: later versions bring it up to date as it opens, so it is made again only for another city.
//
// Usage:  node scripts/pack-demo.ts <data folder> <project folder>     (the server on that data folder stopped)
//
// Never from a real project: its folder and file names go to everybody.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { loadTown } from '../server/town/saved.ts';

const [data, project] = process.argv.slice(2).map(a => path.resolve(a));
if (!data || !project) throw Error('usage: node scripts/pack-demo.ts <data folder> <project folder>');
const OUT = fileURLToPath(new URL('../demo/', import.meta.url)), PLACE = '/demo/' + path.basename(project); // where it says it is until it is laid out
const town = loadTown(project, data);
if (!town) throw Error(`no saved town of ${project} in ${data}`);

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-demo-')), copy = path.join(temp, 'copy.db'), small = path.join(temp, 'city.db');
try {
  const from = new DatabaseSync(path.join(data, 'city.db'), { readOnly: true });
  from.prepare('VACUUM INTO ?').run(copy);
  from.close();
  const db = new DatabaseSync(copy), others = (db.prepare('SELECT id FROM worlds WHERE project <> ?').all(project) as { id: string }[]).map(w => w.id);
  db.exec('PRAGMA foreign_keys = OFF');
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]) {
    if (!(db.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[]).some(c => c.name === 'world_id')) continue;
    for (const id of others) db.prepare(`DELETE FROM ${name} WHERE world_id = ?`).run(id);
  }
  for (const id of others) db.prepare('DELETE FROM worlds WHERE id = ?').run(id);
  db.prepare('UPDATE worlds SET project = ?').run(PLACE);
  db.prepare("UPDATE world_events SET data = json_set(data, '$.project', ?) WHERE json_extract(data, '$.project') IS NOT NULL").run(PLACE);
  db.prepare("DELETE FROM world_events WHERE kind = 'world-moved'").run();
  assert.equal((db.prepare('SELECT count(*) n FROM worlds').get() as { n: number }).n, 1, 'one city is left');
  db.prepare('VACUUM INTO ?').run(small);
  db.close();

  const files: [string, Buffer][] = [['city.db.gz', fs.readFileSync(small)], ['town.json.gz', Buffer.from(JSON.stringify({ ...town, project: PLACE }))]];
  for (const [name, bytes] of files) for (const word of ['/private/', '/Users/', '/home/', os.userInfo().username]) assert.ok(!bytes.includes(word), `${name} holds "${word}"`);
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, bytes] of files) { const packed = gzipSync(bytes, { level: 9 }); fs.writeFileSync(OUT + name, packed); console.log(`demo/${name}  ${Math.round(packed.length / 1024)} KB`); }
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
