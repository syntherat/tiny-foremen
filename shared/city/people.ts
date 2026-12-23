// The twelve who play the agents in the new cities (docs/characters.md): what is on their sheets
// (client/public/art/cast/<name>.{png,json}, drawn by scripts/render-people.ts).

export const PEOPLE = ['Juno', 'Rook', 'Moss', 'Pixel', 'Dash', 'Ember', 'Nova', 'Otis', 'Wren', 'Flint', 'Olive', 'Ziggy'] as const;
export type Name = (typeof PEOPLE)[number];

// `turns`: drawn 8 ways round, or once, towards you, where the face matters. `frames`: 0 is as many as the move is long.
export const SHOWS = {
  stand: { turns: 8, frames: 4 },
  walk: { turns: 8, frames: 12 },
  carry: { turns: 8, frames: 8 }, // walks with a crate
  work: { turns: 8, frames: 12 }, //  with their own tool, in their own way
  read: { turns: 8, frames: 6 },
  type: { turns: 8, frames: 6 },
  ask: { turns: 1, frames: 0 }, //    a hand up: it needs you
  cheer: { turns: 1, frames: 0 },
  upset: { turns: 1, frames: 0 },
  stuck: { turns: 1, frames: 0 },
  rest: { turns: 1, frames: 0 },
  emote: { turns: 1, frames: 0 }, //  their own
} as const;
export type Show = keyof typeof SHOWS;
export const SHOW_NAMES = Object.keys(SHOWS) as Show[];
export const YOU = 3; // the direction towards you; 0 is N, then clockwise, as client/art.ts

// A frame: its place on the sheet, then where its top left corner and the top of the head are from the feet.
export type Frame = [x: number, y: number, wide: number, high: number, left: number, top: number, headX: number, headY: number];
// `first`: its first frame; then its frames for direction 0, 1 and so on. `sign`: what may float over their head.
export type Sheet = { tall: number; shows: Record<Show, { first: number; frames: number; seconds: number; sign?: string }>; frames: Frame[] };

// At a door they'd have their back to you: they turn towards you by so many eighths, and then you see what they do.
export function turnedTo(dir: number, by: number): number {
  const off = (dir - YOU + 12) % 8 - 4, left = Math.max(0, Math.abs(off) - Math.max(0, by));
  return Math.abs(off) <= 1 ? dir : (YOU + (off < 0 ? -1 : 1) * Math.max(1, left) + 8) % 8;
}

// Who plays an agent: whoever did before (`before`), or else always the same one for the same `key`, but
// nobody twice while there are others free (`taken`: who is out there).
export function whoPlays(key: string, taken: readonly Name[], before?: string): Name {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = (h ^ h >>> 15) >>> 0;
  const least = Math.min(...PEOPLE.map(p => taken.filter(t => t === p).length)), free = PEOPLE.filter(p => taken.filter(t => t === p).length === least);
  return free.find(p => p === before) ?? free.find(p => p === PEOPLE[h % PEOPLE.length]) ?? free[h % free.length]!;
}

// Which frame shows `show`, turned to `dir`, `seconds` into it.
export function frameAt(sheet: Sheet, show: Show, dir: number, seconds: number): number {
  const s = sheet.shows[show], n = Math.floor(seconds / s.seconds * s.frames) % s.frames;
  return s.first + (SHOWS[show].turns === 8 ? dir * s.frames : 0) + (n < 0 ? n + s.frames : n);
}
