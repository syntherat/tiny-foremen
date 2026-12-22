// A world's permanent identity, its saved plan and its history (docs/city-store.md).
//
//   claimWorld   the world of a project: made once, with a random ID that never changes
//   savePlan     the plan the world was laid out with, saved once and then only read, so
//                later generation code can't move what a world was planned as. Replacing it
//                is allowed only for the one approved rebuild, and is recorded
//   recordEvent  a dated line in the world's history (plans, rebuilds, later construction)

import { randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { inTransaction, type Store } from './store.ts';

export type WorldRecord = { id: string; project: string; name: string; seed: number; createdAt: number; rules: number };
export type WorldEvent = { at: number; kind: string; data: Record<string, unknown> };

const PLAN_FORMAT = 1;

type Row = { id: string; project: string; name: string; seed: number; created_at: number; rules: number };
const record = (r: Row): WorldRecord => ({ id: r.id, project: r.project, name: r.name, seed: r.seed, createdAt: r.created_at, rules: r.rules });

export function worldOf(db: Store, project: string): WorldRecord | undefined {
  const row = db.prepare('SELECT * FROM worlds WHERE project = ?').get(project) as Row | undefined;
  return row && record(row);
}

export function worldById(db: Store, id: string): WorldRecord | undefined {
  const row = db.prepare('SELECT * FROM worlds WHERE id = ?').get(id) as Row | undefined;
  return row && record(row);
}

export function allWorlds(db: Store): WorldRecord[] {
  return (db.prepare('SELECT * FROM worlds ORDER BY created_at, id').all() as Row[]).map(record);
}

// The project's world, made now if it has none. The seed and rules are kept from the first call.
export function claimWorld(db: Store, w: { project: string; name: string; seed: number; rules: number }, now = Date.now()): WorldRecord {
  return inTransaction(db, () => {
    const found = worldOf(db, w.project);
    if (found) return found;
    const id = randomUUID();
    db.prepare('INSERT INTO worlds (id, project, name, seed, created_at, rules) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, w.project, w.name, w.seed, now, w.rules);
    recordEvent(db, id, 'world-created', { project: w.project, seed: w.seed, rules: w.rules }, now);
    return worldById(db, id)!;
  });
}

// The project's folder moved: the world goes with it, same ID.
export function moveWorld(db: Store, id: string, project: string, now = Date.now()): void {
  inTransaction(db, () => {
    const from = worldById(db, id);
    if (!from) throw Error(`no world ${id}`);
    db.prepare('UPDATE worlds SET project = ? WHERE id = ?').run(project, id);
    recordEvent(db, id, 'world-moved', { from: from.project, to: project }, now);
  });
}

// ---- The saved plan --------------------------------------------------------

// JSON with typed arrays kept as such (the master plan's per-cell grids), gzipped.
export function encodePlan(plan: unknown): Uint8Array {
  const json = JSON.stringify(plan, (_key, value: unknown) => {
    if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
      const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      return { $typed: value.constructor.name, base64: bytes.toString('base64') };
    }
    return value;
  });
  return gzipSync(json);
}

const TYPED: Record<string, new (buffer: ArrayBuffer) => ArrayBufferView> = {
  Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array,
};

export function decodePlan<T>(data: Uint8Array): T {
  return JSON.parse(gunzipSync(data).toString('utf8'), (_key, value: unknown) => {
    const v = value as { $typed?: string; base64?: string } | null;
    if (v && typeof v === 'object' && typeof v.$typed === 'string' && typeof v.base64 === 'string') {
      const Kind = TYPED[v.$typed];
      if (!Kind) throw Error(`unknown array type ${v.$typed} in a saved plan`);
      const bytes = Buffer.from(v.base64, 'base64');
      return new Kind(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    }
    return value;
  }) as T;
}

// Saves the world's plan. Once saved it stays: a second save throws, unless it's the
// approved rebuild (`rebuild`), which replaces it and says so in the history.
export function savePlan(db: Store, id: string, plan: unknown, { now = Date.now(), rebuild = false } = {}): void {
  inTransaction(db, () => {
    if (!worldById(db, id)) throw Error(`no world ${id}`);
    const had = db.prepare('SELECT saved_at FROM world_plans WHERE world_id = ?').get(id) as { saved_at: number } | undefined;
    if (had && !rebuild) throw Error(`world ${id} already has its plan (saved ${new Date(had.saved_at).toISOString()}); a plan is never replaced except by the approved rebuild`);
    db.prepare('INSERT OR REPLACE INTO world_plans (world_id, saved_at, format, data) VALUES (?, ?, ?, ?)')
      .run(id, now, PLAN_FORMAT, encodePlan(plan));
    recordEvent(db, id, had ? 'plan-rebuilt' : 'plan-saved', had ? { replaced: had.saved_at } : {}, now);
  });
}

export function loadPlan<T>(db: Store, id: string): T | undefined {
  const row = db.prepare('SELECT format, data FROM world_plans WHERE world_id = ?').get(id) as { format: number; data: Uint8Array } | undefined;
  if (!row) return undefined;
  if (row.format !== PLAN_FORMAT) throw Error(`world ${id}'s plan is in format ${row.format}, this code reads ${PLAN_FORMAT}`);
  return decodePlan<T>(row.data);
}

// ---- History ---------------------------------------------------------------

export function recordEvent(db: Store, id: string, kind: string, data: Record<string, unknown> = {}, now = Date.now()): void {
  db.prepare('INSERT INTO world_events (world_id, at, kind, data) VALUES (?, ?, ?, ?)').run(id, now, kind, JSON.stringify(data));
}

export function eventsOf(db: Store, id: string): WorldEvent[] {
  return (db.prepare('SELECT at, kind, data FROM world_events WHERE world_id = ? ORDER BY at, id').all(id) as { at: number; kind: string; data: string }[])
    .map((e) => ({ at: e.at, kind: e.kind, data: JSON.parse(e.data) as Record<string, unknown> }));
}
