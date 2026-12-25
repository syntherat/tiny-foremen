// The city standing on a world's saved plan: its sites, addresses, levels and infrastructure
// (docs/city-store.md, schema 2). saveCity() writes it once, whole; loadCity() gives it back the
// same; updateCity() writes only the rows that changed as the city grows.
import type { SQLInputValue } from 'node:sqlite';
import type { City, CitySite, Address } from '../rebuild/rebuild.ts';
import { recordEvent, worldById } from './worlds.ts';
import { inTransaction, type Store } from './store.ts';

const PARTS = ['harbour', 'ferries', 'bridges', 'parking', 'streets', 'crossings', 'unplaced', 'kept', 'stations', 'bays', 'hydrants', 'goods', 'utilities', 'byLand', 'savings', 'airport', 'roadBridges'] as const;

export function hasCity(db: Store, id: string): boolean {
  return !!db.prepare('SELECT 1 FROM cities WHERE world_id = ?').get(id);
}

// A city as rows: table, its key column, and per row its key and other columns. `seq` keeps the order.
type Row = { key: SQLInputValue; values: Record<string, SQLInputValue> };
const TABLES = { city_work: 'folder', city_sites: 'id', city_addresses: 'folder', city_districts: 'id', city_infrastructure: 'kind' } as const;
type Table = keyof typeof TABLES;

function rowsOf(city: City): Record<Table, Row[]> {
  return {
    city_work: Object.entries(city.work.folders).map(([key, edits]) => ({ key, values: { edits } })),
    city_sites: city.sites.map(s => ({ key: s.id, values: { use: s.use, design: s.design, name: s.name, kind: s.kind, ...s.rect,
      door: s.door, front: s.front, zone: s.zone, district: s.district, lot: JSON.stringify(s.lot), reserved: Number(s.reserved) } })),
    city_addresses: city.addresses.map(a => ({ key: a.folder, values: { id: a.id, files: a.files, site: a.site, how: a.how, suite: a.suite,
      level: a.level, history: JSON.stringify(a.history) } })),
    city_districts: city.districts.map(d => ({ key: d.id, values: { edits: d.edits, level: d.level } })),
    city_infrastructure: PARTS.flatMap(key => city[key] === undefined ? [] : [{ key, values: { data: JSON.stringify(city[key]) } }]),
  };
}

function write(db: Store, id: string, city: City, before?: City) {
  const now = rowsOf(city), old = before && rowsOf(before);
  const totals = [city.work.total, city.work.trips, city.nextFolder];
  if (before) db.prepare('UPDATE cities SET work_total = ?, work_trips = ?, next_folder = ? WHERE world_id = ?').run(...totals, id);
  else db.prepare('INSERT INTO cities (work_total, work_trips, next_folder, world_id, dominant, complement) VALUES (?, ?, ?, ?, ?, ?)')
    .run(...totals, id, city.styles.dominant, city.styles.complement);
  // An address points at its site: sites are written before addresses, and removed after them.
  for (const table of Object.keys(TABLES) as Table[]) {
    const had = new Map(old?.[table].map(r => [r.key, JSON.stringify(r.values)]));
    let seq = (db.prepare(`SELECT COALESCE(MAX(seq), -1) AS n FROM ${table} WHERE world_id = ?`).get(id) as { n: number }).n;
    for (const { key, values } of now[table]) {
      const was = had.get(key), columns = Object.keys(values);
      if (was === JSON.stringify(values)) continue;
      if (was) db.prepare(`UPDATE ${table} SET ${columns.map(c => `"${c}" = ?`).join(', ')} WHERE world_id = ? AND ${TABLES[table]} = ?`).run(...Object.values(values), id, key);
      else db.prepare(`INSERT INTO ${table} (world_id, ${TABLES[table]}, seq, ${columns.map(c => `"${c}"`).join(', ')}) VALUES (?, ?, ?${', ?'.repeat(columns.length)})`)
        .run(id, key, ++seq, ...Object.values(values));
    }
  }
  if (old) for (const table of (Object.keys(TABLES) as Table[]).reverse()) {
    const keys = new Set(now[table].map(r => r.key));
    for (const { key } of old[table]) if (!keys.has(key)) db.prepare(`DELETE FROM ${table} WHERE world_id = ? AND ${TABLES[table]} = ?`).run(id, key);
  }
}

export function saveCity(db: Store, id: string, city: City, now = Date.now()): void {
  inTransaction(db, () => {
    if (!worldById(db, id)) throw Error(`no world ${id}`);
    if (hasCity(db, id)) throw Error(`world ${id} already has its city: it is never written over`);
    write(db, id, city);
    recordEvent(db, id, 'city-saved', { sites: city.sites.length, folders: city.addresses.length }, now);
  });
}

// before: the city as loaded or last written. changes: dated lines for the world's history.
export function updateCity(db: Store, id: string, before: City, city: City, changes: { kind: string; data: Record<string, unknown> }[] = [], now = Date.now()): void {
  inTransaction(db, () => {
    write(db, id, city, before);
    for (const { kind, data } of changes) recordEvent(db, id, kind, data, now);
  });
}

type SiteRow = Omit<CitySite, 'rect' | 'lot' | 'reserved'> & { x: number; y: number; w: number; h: number; lot: string; reserved: number };
type AddressRow = Omit<Address, 'edits' | 'history'> & { history: string };

export function loadCity(db: Store, id: string): City | undefined {
  const c = db.prepare('SELECT * FROM cities WHERE world_id = ?').get(id) as
    { dominant: City['styles']['dominant']; complement: City['styles']['complement']; work_total: number; work_trips: number; next_folder: number } | undefined;
  if (!c) return undefined;
  const all = <T>(table: Table) => db.prepare(`SELECT * FROM ${table} WHERE world_id = ? ORDER BY seq`).all(id) as T[];
  const folders = Object.fromEntries(all<{ folder: string; edits: number }>('city_work').map(w => [w.folder, w.edits]));
  const sites = all<SiteRow>('city_sites').map((s): CitySite => ({
    id: s.id, use: s.use, design: s.design, name: s.name, kind: s.kind, rect: { x: s.x, y: s.y, w: s.w, h: s.h }, door: s.door,
    front: s.front, zone: s.zone, district: s.district, lot: JSON.parse(s.lot) as CitySite['lot'], reserved: !!s.reserved }));
  const addresses = all<AddressRow>('city_addresses').map((a): Address => ({
    id: a.id, folder: a.folder, files: a.files, site: a.site, suite: a.suite, how: a.how, edits: folders[a.folder] ?? 0, level: a.level,
    history: JSON.parse(a.history) as Address['history'] }));
  const housed = new Set(addresses.map(a => a.folder));
  const parts = Object.fromEntries(all<{ kind: string; data: string }>('city_infrastructure').map(p => [p.kind, JSON.parse(p.data)])) as Pick<City, typeof PARTS[number]>;
  return {
    styles: { dominant: c.dominant, complement: c.complement }, work: { folders, total: c.work_total, trips: c.work_trips }, nextFolder: c.next_folder,
    sites, addresses, districts: all<City['districts'][number]>('city_districts').map(({ id, edits, level }) => ({ id, edits, level })),
    elsewhere: Object.entries(folders).filter(([f]) => !housed.has(f)).map(([folder, edits]) => ({ folder, edits })), ...parts,
  };
}
