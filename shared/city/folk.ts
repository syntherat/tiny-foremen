// The people who live in the new cities, the building crew and the porters (docs/characters.md): who there is, and
// what is on their sheets (client/public/art/cast/{townspeople,crew,porters}.{png,json}, drawn by scripts/render-townsfolk.ts).
import type { Frame } from './people.ts';

// What somebody mostly does all day; day.ts says when each is about. `child`: only out with a grown-up.
export type Life = 'office' | 'student' | 'home' | 'nurse' | 'runner' | 'old' | 'child';
export const TOWNSPEOPLE = {
  suit: 'office', blazer: 'office', jumper: 'office', student: 'student', curls: 'student', shopper: 'home', tunic: 'home', headscarf: 'home',
  turban: 'office', dress: 'home', bob: 'office', beanie: 'home', shirt: 'office', coat: 'office', runner: 'runner', holiday: 'home', nurse: 'nurse',
  grandmother: 'old', grandfather: 'old', sunhat: 'old', schoolbag: 'child', puffs: 'child', cap: 'child', plait: 'child',
} as const satisfies Record<string, Life>;
export type Folk = keyof typeof TOWNSPEOPLE;
export const FOLK_IDS = Object.keys(TOWNSPEOPLE) as Folk[];
export const CREW_IDS = ['hammer', 'shovel', 'plank'] as const;
export type CrewId = (typeof CREW_IDS)[number];
export const PORTER_IDS = ['apron', 'overalls'] as const; // who load and unload lorries
export type PorterId = (typeof PORTER_IDS)[number];

// The moves, each 8 ways round (0 is N, clockwise), and how many frames of it.
export const FOLK_SHOWS = { walk: 8, stand: 1 } as const, CREW_SHOWS = { walk: 8, stand: 1, hammer: 8, dig: 8 } as const, PORTER_SHOWS = { walk: 8, stand: 1, carry: 8 } as const;
// `first`: the first frame of each person's moves, which follow in the order above.
export type FolkSheet = { tall: number; first: Record<string, number>; frames: Frame[] };

export function folkFrame(sheet: FolkSheet, shows: Record<string, number>, who: string, show: string, dir: number, t: number): number {
  let i = sheet.first[who]!;
  for (const s in shows) { if (s === show) break; i += shows[s]! * 8; }
  const n = shows[show]!;
  return i + dir * n + Math.floor((t % 1 + 1) % 1 * n);
}
