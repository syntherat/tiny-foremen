// Something that stands in the city, and how it makes way for the next: when each part of that happens, from 0 to 1.
import type { Rect } from '../../shared/town.ts';

export type Standing = { id: string; design: string; turn: number; rect: Rect; over?: boolean | number; flat?: boolean }; // flat: cars drive over it; an id with a # is a part of what comes before it; as the plan has it, in tiles; over: a roof or bridge above what stands there too, and by how much more than others
export const DOWN = [0.1, 0.36] as const; // when the old one is taken down, from the top
export const SWAP = [0.37, 0.43] as const, AGAIN = [0.46, 0.88] as const; // when the new one takes over, and when it rises

