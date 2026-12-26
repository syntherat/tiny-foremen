// The crews that put things up in the 3D city: what they do is in client/builders.ts, people.ts draws them.
import { CREW_IDS, CREW_SHOWS } from '../../shared/city/folk.ts';
import type { Point } from '../../shared/town.ts';
import { Builders, type Builder, type MoveName, type Mover } from '../builders.ts';
import { guests } from '../city/guests.ts';

const SHOW = { walk: 'walk', stand: 'stand', hammer: 'hammer', tend: 'dig' } as const, TAKES = { walk: 420, stand: 900, hammer: 900, dig: 1300 }; // ms for all its pictures

export class Member implements Mover {
  readonly who: string; readonly tools = true;
  move: MoveName = 'stand'; dir = 0;
  private since = 0;
  constructor(i: number) { this.who = CREW_IDS[i % CREW_IDS.length]!; }
  show(move: MoveName, dir: number, start = 0): void { if (move !== this.move) { this.move = move; this.since = performance.now() - start * 1000; } this.dir = dir; }
  get does() { return SHOW[this.move]; }
  at(now: number): number { return (now - this.since) / TAKES[this.does]; }
  get step(): number { return Math.floor(this.at(performance.now()) % 1 * CREW_SHOWS[this.does]); }
  // The blow lands at the end of a swing, or with the shovel right down.
  get lands(): number { return this.move === 'hammer' ? 7 : 4; }
}

// Who of a crew is where (in tiles; up: the city's pixels over the ground), and at what.
export type Seen = { at: Point; up?: number; who: string; show: keyof typeof CREW_SHOWS; dir: number; step: number };
export type Gang3 = { wears: 'crew' | 'guests'; alpha: number; seen(now: number): Iterable<Seen> };

export class Crew3 extends Builders<Member> implements Gang3 {
  readonly wears: 'crew' | 'guests'; // a teammate's crew has red helmets
  private readonly turn: (way: Point) => Point; private readonly dust: (at: Point, colour: number) => void;
  constructor(start: Point, site: string, turn: (way: Point) => Point, dust: (at: Point, colour: number) => void) { super(start, 3, i => new Member(i)); this.wears = guests.has(site) ? 'guests' : 'crew'; this.turn = turn; this.dust = dust; }
  protected override turned(way: Point): Point { return this.turn(way); }
  protected blow(_: Builder<Member>, at: Point, colour: number): void { this.dust(at, colour); }
  *seen(now: number): Generator<Seen> { for (const { pos, person: p } of this.builders) yield { at: pos, who: p.who, show: p.does, dir: p.dir, step: p.at(now) }; }
}
