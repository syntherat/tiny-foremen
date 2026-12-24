// How much of the Claude plan is used. Claude Code tells it only to a status line, after an answer: sessions started here have
// one (claude.ts, hooks/limits.mjs), and it counts for the whole account. The last numbers are kept over a restart.
import fs from 'node:fs';
import path from 'node:path';
import type { Limit, Limits } from '../../shared/terminal.ts';
import { DIR } from '../town/saved.ts';

const LONGEST = 8 * 864e5; // ms: nothing fills up later than that

export class PlanLimits {
  private readonly file: string;
  private readonly said = new Map<string, string>(); // by session
  now: Limits | undefined;

  constructor(file = path.join(DIR, 'limits.json')) {
    this.file = file;
    try { const { at, hours, week } = JSON.parse(fs.readFileSync(file, 'utf8')) as Limits; if (Number.isFinite(at)) this.now = { at, ...(isLimit(hours) ? { hours } : {}), ...(isLimit(week) ? { week } : {}) }; } catch { /* none yet */ }
  }

  // Is it news? A session says its own last numbers again whenever its line is drawn, also when another one knows better by now.
  take(told: unknown, at = Date.now()): boolean {
    const { session_id: id, five_hour, seven_day } = (told ?? {}) as { session_id?: unknown; five_hour?: unknown; seven_day?: unknown };
    const hours = limitOf(five_hour, at), week = limitOf(seven_day, at), key = JSON.stringify([hours, week]);
    if (typeof id !== 'string' || (!hours && !week) || this.said.get(id) === key) return false;
    this.said.set(id, key);
    // One that is left out has filled up again since: its time, which is kept, says so.
    this.now = { ...this.now, ...(hours ? { hours } : {}), ...(week ? { week } : {}), at };
    try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(this.now), { mode: 0o600 }); } catch { /* only for after a restart */ }
    return true;
  }
}

function limitOf(told: unknown, now: number): Limit | undefined {
  const { used_percentage: used, resets_at: until } = (told ?? {}) as { used_percentage?: unknown; resets_at?: unknown };
  const l = { used: Math.max(0, Math.min(100, Number(used ?? NaN))), until: Number(until ?? NaN) * 1000 };
  return isLimit(l) && l.until < now + LONGEST ? l : undefined;
}
const isLimit = (l: Limit | undefined): l is Limit => Number.isFinite(l?.used) && Number.isFinite(l?.until);
