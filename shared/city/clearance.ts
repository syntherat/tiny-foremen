// Recheck 8.6B spacing on the changed cells of an 8.6C site, without editing the plan.
import { HOMES, RULES, ZONES, type CityPlan, type SiteKind, type Zone } from './cityPlan.ts';
import type { Rect } from '../town.ts';

function distance(x: number, y: number, r: Rect) {
  return Math.hypot(Math.max(0, r.x - x, x - r.x - r.w + 1), Math.max(0, r.y - y, y - r.y - r.h + 1));
}

function gap(a: Zone, b: Zone) {
  if (a === 'village' && b !== 'village' && b !== 'farmland') return RULES.villageFromCity;
  if (a === 'industrial') {
    if (b === 'downtown') return RULES.industryFromDowntown;
    if (HOMES.includes(b)) return RULES.industryFromHomes;
  }
  return 0;
}

const heavy: SiteKind[] = ['powerPlant', 'waterTreatment', 'recycling'];
export function clearance(plan: CityPlan, zones: Int8Array, i: number, zone: Zone, kind: string) {
  const { cols, rows } = plan;
  const x = i % cols, y = Math.floor(i / cols);
  const home = HOMES.includes(zone) || ['House', 'Villa', 'Apartments', 'Farmhouse'].includes(kind);
  const sensitive = kind === 'Hospital' || kind === 'University';
  for (const s of plan.sites) {
    const d = distance(x, y, s.rect);
    if (home && heavy.includes(s.kind) && d <= RULES.heavyFromHomes) return false;
    if (home && (s.kind === 'harbour' || s.kind === 'freightYard') && d <= RULES.industryFromHomes) return false;
    if (home && s.runway?.some(p => Math.hypot(x - p.x, y - p.y) <= RULES.runwayEndsFromHomes)) return false;
    if (zone === 'downtown' && ((s.kind === 'airport' && d <= RULES.airportFromDowntown) ||
      (s.kind === 'harbour' && d <= RULES.harbourFromDowntown))) return false;
    if (zone === 'industrial' && (s.kind === 'hospital' || s.kind === 'university') && d <= RULES.hospitalFromIndustry) return false;
  }
  const radius = Math.max(RULES.villageFromCity, RULES.industryFromDowntown, RULES.hospitalFromIndustry);
  for (let Y = Math.max(0, y - radius); Y <= Math.min(rows - 1, y + radius); Y++) {
    for (let X = Math.max(0, x - radius); X <= Math.min(cols - 1, x + radius); X++) {
      const j = Y * cols + X, other = ZONES[zones[j]!];
      if (!other || j === i) continue;
      const limit = Math.max(gap(zone, other), gap(other, zone),
        other === 'industrial' ? sensitive ? RULES.hospitalFromIndustry : home ? RULES.industryFromHomes : 0 : 0);
      if (limit && (x - X) ** 2 + (y - Y) ** 2 <= limit ** 2) return false;
    }
  }
  return true;
}
