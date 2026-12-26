// Which machines and which gangs are at work on a large building site, as far as it is (docs/building-works.md).
import { alongFence, allOver, digging, pouring, type Machine, type Place } from '../../shared/city/siteWork.ts';
import { BOWLS } from '../../shared/city/stands.ts';
import type { Jobs } from './siteBuild.ts';

export type Gang = { places: Place[]; of: number; up: number; seen: boolean; top: 'mid' | 'fence' }; // seen: the places are as the site is seen, not as its model has it; top: before what of it they stand

// w, d: its plot in cells, as its model has it. down: how far along taking the old one down is, while that goes on.
export function machinesOf(design: string, step: string, down: number | undefined, [w, d]: readonly [number, number], jobs: Jobs, seconds: number, luck: number): { machines: Machine[]; floor: number } {
  const bowl = BOWLS[design];
  let machines: Machine[] = [], floor = 0.012;
  if (step === 'digging' || (down ?? 0) > 0.95) machines = digging(w, d, seconds, luck);
  else if (step === 'footing') machines = bowl ? digging(w, d, seconds, luck, { rolls: true }) : jobs.base ? pouring(w, d, jobs.base, seconds) : [];
  else if (step === 'frame' && bowl) { floor = bowl.pitch.up + 0.04; machines = digging(bowl.pitch.w, bowl.pitch.d, seconds, luck, { rolls: true, most: 1 }); }
  return { machines, floor };
}

// a, b: its plot as it is seen.
export function gangsOf(design: string, step: string, [a, b]: readonly [number, number], [w, d]: readonly [number, number], jobs: Jobs): Gang[] {
  const bowl = BOWLS[design], fence = (of: number): Gang => ({ places: alongFence(a, b), of, up: 0.012, seen: true, top: 'mid' });
  if (step === 'footing' && jobs.base) return [{ places: allOver({ x0: jobs.base.x0 + 0.1, z0: jobs.base.z0 + 0.1, x1: jobs.base.x1 - 0.1, z1: jobs.base.z1 - 0.1 }), of: 4, up: 0.06, seen: false, top: 'mid' }, fence(2)];
  if (step === 'frame' && bowl) {
    const { w: pw, d: pd, up } = bowl.pitch, z = pd / 2 - 0.25, end = (from: number, to: number): Gang => ({ places: allOver({ x0: from, z0: -z, x1: to, z1: z }), of: 3, up: up + 0.04, seen: false, top: 'mid' });
    return [end(-pw / 2 + 0.15, -0.85), end(0.95, pw / 2 - 0.15), { ...fence(6), top: 'fence' }];
  }
  if (step === 'down' && jobs.deck?.spots.length) return [{ places: jobs.deck.spots, of: Math.min(4, jobs.deck.spots.length), up: jobs.deck.up, seen: true, top: 'fence' }, fence(4)];
  if (step === 'frame' && jobs.deck?.spots.length) return [{ places: jobs.deck.spots, of: Math.min(4, jobs.deck.spots.length), up: jobs.deck.up, seen: false, top: 'fence' }, fence(3)];
  return [fence(Math.min(8, Math.round((w + d) * 0.6)))];
}
