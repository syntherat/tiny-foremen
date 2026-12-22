// A work-driven history for the isolated city. No clock, save writes or offline progress.
import { BUILDING_STEPS } from '../work.ts';
import { Placement, type Choice, type Request } from './placement.ts';
import type { DevelopmentLevel } from './designRules.ts';

type Change = 'Opened' | 'Added floor' | 'Added wing' | 'Larger sibling' | 'Annex' | 'Second campus' | 'Level retained';
export type Milestone = { level: DevelopmentLevel; change: Change; model: string; edits: number; site: string };
export type Building = { request: Request; original: Choice; history: Milestone[]; children: string[] };

export function start(city: Placement, request: Request): Building | undefined {
  const c = city.place(request);
  if (!c) return;
  const { level, id } = request;
  return { request, original: c, children: [], history: [
    { level, change: 'Opened', model: c.design.id, edits: BUILDING_STEPS[level]!, site: id },
  ] };
}

// Cumulative, already credited edits. Duplicate or older totals cannot replay a milestone.
export function develop(city: Placement, building: Building, edits: number) {
  const { request, history, children } = building;
  if (!Number.isSafeInteger(edits) || edits < 0) return;
  const id = request.id;
  if (city.shared.has(id)) return;
  for (const level of [1, 2, 3, 4] as const) {
    if (level <= history.at(-1)!.level || edits < BUILDING_STEPS[level]!) continue;
    const old = city.sites.get(id)!;
    const { kind, primary } = old.design;
    let site = id, change: Change = 'Level retained';
    let next: Choice | undefined;
    if (kind === 'Skyscraper' || kind === 'Landmark tower') change = 'Added floor';
    else if (level <= 2) {
      change = city.wing(id) ? 'Added wing' : 'Added floor';
    } else {
      const siblings = city.designs.filter(d => d.kind === kind && d.primary === primary &&
        d.width >= old.design.width && d.depth >= old.design.depth && d.id !== old.design.id)
        .sort((a, b) => a.width * a.depth - b.width * b.depth);
      for (const d of siblings) {
        next = city.place({ ...request, level }, d);
        if (next) break;
      }
      if (next) change = 'Larger sibling';
      else if (city.wing(id)) change = 'Added wing';
      else {
        const child = id + '/addition-' + level;
        next = city.place({ id: child, kind, level }, undefined, old);
        if (next) {
          site = child;
          children.push(child);
          change = old.lot.district === next.lot.district ? 'Annex' : 'Second campus';
        }
      }
    }
    history.push({ level, change, model: (next ?? old).design.id, edits: BUILDING_STEPS[level]!, site });
  }
}
