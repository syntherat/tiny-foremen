// The big things of Christmas and New Year, the trees on the squares and the year in golden numbers, are put up as real
// building sites and taken down again as such (docs/christmas.md). It goes by the clock alone: a reload carries on.
import { DOWN } from './bigWorks.ts';
import { COMES, type Decor } from './season.ts';

export const LANDMARK = /^(xmas|newyear)-tree-(grand|town)/;
const GRAND = 24 * 60, TOWN = 12 * 60, GRAND_DOWN = 12 * 60, TOWN_DOWN = 7 * 60; // seconds
const LAST = COMES - 90, WAIT = 15; // all stand a little before the half hour is over; what stands round one goes first

const takes = (model: string, down: boolean): number => /grand/.test(model) ? down ? GRAND_DOWN : GRAND : down ? TOWN_DOWN : TOWN;
// When it stands, in seconds after they began to come. turn: its own, 0 to 1: the nearer to the heart of the city, the sooner.
export const standsAt = (model: string, turn: number): number => /grand/.test(model) ? GRAND : Math.min(LAST, TOWN + turn * (LAST - TOWN));

// takes: seconds of the whole work as a building site counts them (bigSite.ts), and all: how far along that is, 0 to 1.
export type PieceNow = 'gone' | 'stands' | { all: number; takes: number; down: boolean };
export function pieceAt(model: string, turn: number, { since, going }: Decor): PieceNow {
  const long = takes(model, going), end = standsAt(model, turn), k = (since - (going ? COMES - end + WAIT : end - long)) / long;
  if (k <= 0) return going ? 'stands' : 'gone';
  if (k >= 1) return going ? 'gone' : 'stands';
  return going ? { all: k * DOWN * 0.9999, takes: long / DOWN, down: true } : { all: k, takes: long, down: false };
}
