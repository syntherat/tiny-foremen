// The bridges that open for ships (docs/sea.md). A ship never waits for one and never slows down: when it will pass is
// known long before (shipping.ts), so the road is closed in good time, the leaves are up before its bow is there, and they
// come down once its stern is through. Only who uses the road waits, behind the barriers. Nobody may start over it who
// wouldn't be off in time, so the leaves never move with anybody on them. Worked out in the page, never saved.
//
//   open to all -> nobody who is slow -> nobody new -> barriers down -> leaves up -> the ship -> leaves down -> barriers up
import type { Point } from '../town.ts';
import { liftOf, onBridge, type RoadBridge } from './roadBridges.ts';

export type Pass = { from: number; to: number }; // when a ship is between the leaves: seconds on the sea's clock
export type Lift = {
  bridge: RoadBridge; from: number; to: number; middle: number; // from, to: the stretch between the barriers, along it
  up: number; //       its leaves: 0 down, 1 up
  bars: number; //     its barriers: 0 up, 1 down
  warns: boolean; //   its lights are red
  left: number; //     seconds till the leaves begin to move; Infinity: no ship comes
};
type User = (l: Lift) => boolean; // is one of them between the barriers?

export const RISES = 9, FALLS = 9; // seconds the leaves take
const READY = 3, AFTER = 1.5; //      seconds they are up before the bow is there, and stay up after the stern is through
const ARMS = 1.8, FIRST = 5; //       seconds the barriers take, and how long before the leaves they start
const SPARE = 6; //                   seconds between the last one off it and the barriers
const RED = 24; //                    seconds before the leaves that the lights turn red
const STAYS = 30; //                  seconds to the next ship: then it isn't worth coming down

export class Lifts {
  readonly all: Lift[] = [];
  readonly users: User[] = [];
  next: (b: RoadBridge, after: number) => Pass | undefined = () => undefined; // the next ship that isn't through yet
  late = 0; //         how often somebody was still on it when the leaves had to move (never, says the test)
  private clock = 0;

  // The city's bridges now: one that was there stays as it is.
  set(bridges: readonly RoadBridge[]): void {
    const had = new Map(this.all.map(l => [l.bridge.key, l]));
    this.all.length = 0;
    for (const bridge of bridges) { const at = liftOf(bridge); if (at) this.all.push({ up: 0, bars: 0, warns: false, left: Infinity, ...had.get(bridge.key), bridge, ...at }); }
  }
  of(b: RoadBridge): Lift | undefined { return this.all.find(l => l.bridge.key === b.key); }
  // The one that has this place between its barriers.
  at(p: Point): Lift | undefined { return this.all.find(l => { const o = onBridge(l.bridge, p); return o && o.s > l.from && o.s < l.to; }); }

  // May somebody start over it who needs so many seconds to be off again?
  lets(l: Lift, seconds: number): boolean { return l.up === 0 && l.bars === 0 && seconds + SPARE + FIRST < l.left; }
  // Somebody on foot goes from here to there, at so many tiles a second: do they have to wait?
  stops(from: Point, to: Point, pace: number): boolean {
    for (const l of this.all) { const o = onBridge(l.bridge, to); if (!o || o.s <= l.from || o.s >= l.to || this.lets(l, (l.to - l.from) / pace)) continue; const was = onBridge(l.bridge, from); if (!was || was.s <= l.from || was.s >= l.to) return true; }
    return false;
  }

  // clock: the sea's (shipping.ts).
  update(clock: number): void {
    const dt = Math.max(0, Math.min(1, clock - this.clock)); this.clock = clock;
    for (const l of this.all) {
      const pass = this.next(l.bridge, clock - AFTER), wait = pass ? pass.from - READY - RISES - clock : Infinity;
      l.left = l.up > 0 && wait < STAYS ? 0 : wait;
      l.warns = l.left < RED || l.bars > 0;
      const opens = l.left <= 0, closes = l.left < FIRST || l.up > 0, on = closes && l.up === 0 && this.users.some(u => u(l));
      l.bars = Math.min(1, Math.max(0, l.bars + (closes && !(on && l.bars === 0) ? dt : -dt) / ARMS));
      if (opens && on) { this.late += dt; continue; }
      l.up = Math.min(1, Math.max(0, l.up + (opens ? dt / RISES : -dt / FALLS)));
    }
  }
  // As the page opens: up already where a ship is.
  start(clock: number): void {
    this.clock = clock;
    for (const l of this.all) { const pass = this.next(l.bridge, clock - AFTER); if (pass && pass.from - READY - RISES < clock) { l.up = Math.min(1, Math.max(0.01, (clock - pass.from + READY + RISES) / RISES)); l.bars = 1; l.warns = true; l.left = 0; } else l.left = pass ? pass.from - READY - RISES - clock : Infinity; }
  }
  // Somebody the page would put there as it opens: is it free?
  free(p: Point): boolean { const l = this.at(p); return !l || this.lets(l, 20); }
}
// How far up the leaves are drawn: slow at both ends.
export const swung = (up: number): number => up * up * (3 - 2 * up);
