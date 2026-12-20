// The people of a modern town (see docs/workers.md, "Characters"): Kenney's Mini Characters, as one
// sheet of frames each (scripts/render-cast.ts draws them, client/people.ts plays them).
//
// Adding a character: a model on the same 7-joint skeleton in assets/kenney_mini-characters, its
// name in CAST, then `node scripts/render-cast.ts`. Every move and face comes with it.

import type { Expression, Move } from './faces.ts';

export const CAST = [
  'female-a', 'male-a', 'female-b', 'male-b', 'female-c', 'male-d', 'female-d', 'male-e', 'female-e', 'male-f', 'female-f', 'male-g', 'male-c',
];
export const BUILDER = 'worker'; // the crew: a hard hat of their own

// Every move: from one of the kit's animations (`anim`) or made by us (`move`, scripts/render/people.ts).
// `turns`: 8 ways round, or 1: only towards you (they show a face you should see).
export type CastMove = { frames: number; fps: number; turns: 1 | 8; face: Expression; anim?: string; move?: Move; once?: boolean };
export const CAST_MOVES = {
  stand: { frames: 1, fps: 1, turns: 8, face: 'neutral', anim: 'idle' },
  walk: { frames: 8, fps: 14, turns: 8, face: 'neutral', anim: 'walk' },
  carry: { frames: 8, fps: 14, turns: 8, face: 'neutral', move: 'carry' },
  read: { frames: 3, fps: 2, turns: 8, face: 'focused', move: 'read' },
  type: { frames: 4, fps: 8, turns: 8, face: 'focused', move: 'type' },
  hammer: { frames: 5, fps: 10, turns: 8, face: 'determined', move: 'hammer' },
  tend: { frames: 5, fps: 6, turns: 8, face: 'happy', anim: 'pick-up' },
  ask: { frames: 4, fps: 6, turns: 1, face: 'expectant', move: 'hand-up' },
  cheer: { frames: 6, fps: 12, turns: 1, face: 'happy', move: 'cheer' },
  upset: { frames: 5, fps: 7, turns: 1, face: 'frustrated', anim: 'emote-no' },
  worry: { frames: 2, fps: 2, turns: 1, face: 'worried', anim: 'idle' },
  sleep: { frames: 2, fps: 1, turns: 1, face: 'sleepy', move: 'sleep' },
} satisfies Record<string, CastMove>;
export type MoveName = keyof typeof CAST_MOVES;

const NAMES = Object.keys(CAST_MOVES) as MoveName[];
export const COLUMNS = 16; // frames across a sheet
export const CELL = { width: 72, height: 76, feetX: 36, feetY: 62 }; // one frame, and where the feet are in it

// Which frame of the sheet is frame `n` of a move, facing `dir` (0 to 7 clockwise from N, as client/art.ts).
export function frameOf(name: MoveName, dir: number, n: number): number {
  let first = 0;
  for (const other of NAMES) {
    if (other === name) break;
    first += CAST_MOVES[other].frames * CAST_MOVES[other].turns;
  }
  const move = CAST_MOVES[name];
  return first + (move.turns === 8 ? dir * move.frames : 0) + n;
}

// Every frame in the sheet's order.
export function allFrames(): { name: MoveName; dir: number; n: number }[] {
  return NAMES.flatMap((name) => {
    const { frames, turns } = CAST_MOVES[name];
    return Array.from({ length: turns * frames }, (_, i) => ({ name, dir: turns === 8 ? Math.floor(i / frames) : 3, n: i % frames }));
  });
}

// Who plays an agent: the same one every time for the same session and agent.
export function castFor(key: string): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  return CAST[(h >>> 0) % CAST.length]!;
}

// What comes with the sheets (cast.json): the size of a frame, where the feet are in it, and the
// top of the head in each frame of each character, from the feet. All in the sheet's pixels.
export type CastInfo = { width: number; height: number; feetX: number; feetY: number; heads: Record<string, [number, number][]> };
