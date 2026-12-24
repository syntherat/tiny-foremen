// What the render page draws: shared by the page (scripts/render/page.ts) and the
// runner (scripts/render-models.ts). One job is one picture: one model, or a few
// placed together (a vignette), seen from one side, perhaps at one moment of an animation.

// The kits' own units differ: a road tile is 1, a car is 2.5 long, a person 0.67 tall.
// SCALE turns each kit's units into road units, so things come out in proportion
// (a road tile is about 7.5 metres: a car fits a lane, a house is two storeys).
export const KITS = {
  roads: { folder: 'kenney_city-kit-roads', scale: 1 },
  suburban: { folder: 'kenney_city-kit-suburban', scale: 1 },
  commercial: { folder: 'kenney_city-kit-commercial', scale: 1 },
  industrial: { folder: 'kenney_city-kit-industrial', scale: 1 },
  cars: { folder: 'kenney_car-kit', scale: 0.16 },
  ships: { folder: 'kenney_watercraft-kit', scale: 0.3 },
  people: { folder: 'kenney_mini-characters', scale: 0.35 },
  made: { folder: '', scale: 1 }, // pieces no kit has, made in scripts/render/made.ts
} as const;
export type Kit = keyof typeof KITS;

// Road units per town tile side. 3: a road tile is a 3 by 3 tile square in the town.
export const TILES_PER_UNIT = 3;
// Pixels across a tile's diamond, as in the town (client/iso.ts), times this, for sharpness.
export const TILE_W = 32;
export const SHARP = 2;

export type Piece = {
  kit: Kit;
  model: string; // file name without .glb
  x?: number; //    where, in road units (x: down-right on screen, z: down-left)
  z?: number;
  y?: number; //    up
  turn?: number; // quarter turns, anticlockwise seen from above
  skin?: string; // another texture of the kit's (Models/Textures/<skin>.png), e.g. variation-a
  anim?: string; // an animation of the model's, at time t (0 to 1 of its length)
  t?: number;
  size?: number; // extra scale, 1 by default
  cut?: [x: number, y: number, z: number, keep: number][]; // only the part where x, y and z times these stay under `keep` (a building going up)
  face?: Expression; // people only: an expression (scripts/render/people.ts)
  move?: Move; //       people only: a move the kit lacks, at time t
};

export type Job = {
  id: string; // also the file name: <id>.png
  pieces: Piece[];
  hides?: Piece[]; // not drawn themselves, but they hide what is behind them; the picture is as big as with them
  seeThrough?: true; // they don't hide anything after all: only the size of the picture is theirs
  turn?: number; // the whole picture: quarter turns (N, E, S, W views), or eighths with `eighth`
  eighth?: number; // eighth turns, for the 8 directions a person walks in
  roofs?: boolean | 'low' | 'steep'; // only where snow can lie (shared/city/roofs.ts); low: on the ground of it too, as in a garden; steep: a tree's crown
  stadium?: string; // which of its seats and of its pitch can be seen (shared/city/stands.ts)
  panes?: boolean; // windows of the made models by their material: upright panes, light or dark, and clear glass (the new cities)
};

import type { Expression, Move } from './people.ts';

// What the page reports for each picture: its size, where the ground origin (0,0,0) is in it, the
// ground it stands on ([x0, y0, x1, y1] in town tiles from that origin), and its windows (windows.ts).
export type Rendered = {
  id: string; png: string; width: number; height: number; originX: number; originY: number;
  base: [number, number, number, number];
  windows: number[][];
  roof?: string;
  seen?: string; // of a stadium: each seat, then each spot of the pitch (packSeen)
};
