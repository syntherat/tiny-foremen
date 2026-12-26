// The trains of the cities (docs/trains.md). scripts/render/trainModels.ts makes them, scripts/render-trains.ts writes down
// how long each car is.
export type TrainSheet = { gap: number; rows: { long: number }[]; cars: { row: number; back?: boolean }[] }; // in tiles; rows: its different cars; gap: between two; cars: the first in front
export type TrainSheets = Record<string, TrainSheet>;

export const AGES = ['steam', 'late-steam', 'diesel', 'electric', 'modern'] as const; // by the city's level
export const lengthOf = (t: TrainSheet): number => t.cars.reduce((n, c) => n + t.rows[c.row]!.long + t.gap, -t.gap);
