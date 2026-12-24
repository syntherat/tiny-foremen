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

// At a stadium (docs/events.md): the audience, in the colours of the home side or of the visitors, and who plays.
export const HOME_FANS = ['student', 'curls', 'beanie', 'shirt', 'bob', 'holiday', 'puffs', 'grandfather'] as const, AWAY_FANS = ['jumper', 'headscarf', 'turban', 'cap'] as const;
export const PLAYER_IDS = ['home', 'home2', 'away', 'away2', 'keeper', 'referee'] as const;
export type PlayerId = (typeof PLAYER_IDS)[number];
export const BALL_IDS = ['home', 'home2', 'away', 'away2', 'umpire'] as const; // of baseball
export type BallId = (typeof BALL_IDS)[number];
export const GRID_IDS = ['home', 'home2', 'away', 'away2', 'judge'] as const; // of American football
export type GridId = (typeof GRID_IDS)[number];
export const BAND_IDS = ['singer', 'guitar', 'bass', 'drummer', 'keys'] as const; // of a concert
export type BandId = (typeof BAND_IDS)[number];

// The moves, each 8 ways round (0 is N, clockwise), and how many frames of it.
export const FOLK_SHOWS = { walk: 8, stand: 1 } as const, CREW_SHOWS = { walk: 8, stand: 1, hammer: 8, dig: 8 } as const, PORTER_SHOWS = { walk: 8, stand: 1, carry: 8 } as const;
export const FAN_SHOWS = { sit: 2, clap: 4, cheer: 4, dance: 6 } as const, PLAYER_SHOWS = { run: 8, stand: 1, cheer: 4 } as const, BALL_SHOWS = { run: 8, stand: 1, cheer: 4, crouch: 1, pitch: 6, swing: 6 } as const;
export const GRID_SHOWS = { run: 8, stand: 1, cheer: 4, set: 1, throw: 6, down: 1 } as const, BAND_SHOWS = { play: 8, stand: 1, walk: 8 } as const;
// Who stands before a stage or strolls between the stalls, in their own clothes.
export const CROWD_IDS = ['student', 'curls', 'jumper', 'headscarf', 'turban', 'dress', 'bob', 'beanie', 'shirt', 'holiday', 'shopper', 'tunic', 'grandfather', 'puffs'] as const satisfies readonly Folk[];
export const CROWD_SHOWS = { cheer: 4, dance: 6, stand: 1, fist: 4, walk: 8 } as const;
// `first`: the first frame of each person's moves, which follow in the order above.
export type FolkSheet = { tall: number; first: Record<string, number>; frames: Frame[] };

export function folkFrame(sheet: FolkSheet, shows: Record<string, number>, who: string, show: string, dir: number, t: number): number {
  let i = sheet.first[who]!;
  for (const s in shows) { if (s === show) break; i += shows[s]! * 8; }
  const n = shows[show]!;
  return i + dir * n + Math.floor((t % 1 + 1) % 1 * n);
}
