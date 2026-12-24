// The sheets of scripts/render-stages.ts: for `<model>@<quarter turns>` where it is on its sheet, and where that lies from
// the middle of its foot, in the buildings' own pixels. The stage is drawn as big as it is on the festival ground.
export type Pieces = Record<string, readonly [x: number, y: number, w: number, h: number, left: number, top: number]>;
export const STAGE_SIZE = 1.8;
export const sheetName = (model: string, turn: number): string => `${/^(front-|fair-lights)/.test(model) ? model : 'stage'}-${turn}`; // the big ones have a sheet of their own
export const drawnAs = (model: string): number => model.startsWith('concert') ? STAGE_SIZE : 1;
