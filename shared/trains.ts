// How the trains' picture sheets are laid out (docs/trains.md). scripts/render/trainModels.ts makes the
// trains, scripts/render-trains.ts draws the sheets, client/city/trainArt.ts reads them.
//
//   a heading   1 of 32, 11.25 degrees apart: 0 heads towards +y, 8 towards +x (tiles)
//   a row       one car: a frame for each heading

export const HEADINGS = 32;
export const SHARP = 3; // the sheets' pixels for each of the city's
export type CarRow = { long: number; at: [x: number, y: number, w: number, h: number, midX: number, midY: number][] }; // long: in tiles; mid: its middle, on the rails, in the frame
export type TrainSheet = { gap: number; wide: number; high: number; rows: CarRow[]; cars: { row: number; back?: boolean }[] }; // gap: tiles between cars; cars: the first in front; back: it faces the other way
export type TrainSheets = Record<string, TrainSheet>;

export const AGES = ['steam', 'late-steam', 'diesel', 'electric', 'modern'] as const; // by the city's level
export const lengthOf = (t: TrainSheet): number => t.cars.reduce((n, c) => n + t.rows[c.row]!.long + t.gap, -t.gap);
