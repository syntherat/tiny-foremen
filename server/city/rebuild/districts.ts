// District levels at the new addresses, from the edits of the buildings standing in them.
import { DISTRICT_STEPS, levelFor } from '../../../shared/work.ts';

type Move = { edits: number; target: number | null; district: number };

export function recount(old: Record<number, number>, moves: Move[]) {
  const totals = new Map<number, number>();
  for (const { target, edits } of moves) {
    if (target !== null) totals.set(target, (totals.get(target) ?? 0) + edits);
  }
  const districts: { id: number; edits: number; level: number; inherited?: number }[] =
    Array.from(totals, ([id, edits]) => ({ id, edits, level: levelFor(edits, DISTRICT_STEPS) }));
  // Approved 2026-12-21: no downgrades. The new district holding the largest share of an old
  // earned district's edits keeps that level (ties: lower id). Other pieces recount, so no level is copied.
  for (const [key, level] of Object.entries(old)) {
    if (!level) continue;
    const shares = new Map<number, number>();
    for (const m of moves) if (m.district === +key && m.target !== null && m.target >= 0)
      shares.set(m.target, (shares.get(m.target) ?? 0) + m.edits);
    const best = [...shares].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    const next = best && districts.find(d => d.id === best[0]);
    if (next && next.level < level) { next.level = level; next.inherited = +key; }
  }
  const losses: string[] = [];
  for (const [key, level] of Object.entries(old)) {
    if (!level) continue;
    const destinations = new Set(moves.filter(m => m.district === +key).map(m => m.target));
    if (!destinations.size) destinations.add(null);
    for (const id of destinations) {
      const next = districts.find(d => d.id === id);
      if (!next || next.level < level) losses.push('#' + key + ' L' + level + ' → ' +
        (next ? '#' + id + ' L' + next.level : 'no destination'));
    }
  }
  return { districts, losses };
}
