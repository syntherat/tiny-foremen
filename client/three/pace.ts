// Can the graphics card draw the whole city anew for every picture? Seen from how far apart the pictures come while it does,
// next to when they only lay down the one that was kept (kept.ts). If it can't, a zoom stretches the kept picture between two new ones.
const RUN = 6, CALM = 30, LATE = 1.4, HOLDS = 30_000, WEARY = 18, SMOOTH = 17; // so many of the last ones drawn anew tell; how many at rest; so much further apart is too slow; ms till it is tried again; and so many drawn anew in a row, each time too slow, are more than a busy moment; ms: at 60 pictures a second or more, shadows stay, however fast the screen is

export class Pace {
  private readonly calm: number[] = []; private readonly run: number[] = []; // ms between pictures at rest; and what each one drawn anew took
  private late = 0; private still = Infinity; private since = -Infinity;
  // One more picture: ms since the one before it, and whether that one was drawn anew. Those drawn anew need not come one after the
  // other: the notches of a mouse wheel leave some at rest between. The card works on while the page goes on, so the next few show it too.
  add(gap: number, anew: boolean, now: number): void {
    if (gap > 250) { this.run.length = 0; this.still = Infinity; return; } // the page was hidden, or did something else
    const beat = [...this.calm].sort((a, b) => a - b)[this.calm.length >> 1];
    if (anew) { this.still = 0; this.run.push(gap); if (this.run.length > RUN) this.run.shift(); }
    else if (++this.still > 3) { this.calm.push(gap); if (this.calm.length > CALM) this.calm.shift(); return; }
    else if (beat) this.run[this.run.length - 1]! += Math.max(0, gap - beat);
    const took = this.run.reduce((a, b) => a + b, 0) / RUN, slow = !!beat && this.run.length === RUN && took > beat * LATE;
    if (slow) this.since = now;
    if (anew) this.late = slow && took > SMOOTH ? this.late + 1 : 0;
  }
  // It can't keep up for good, not just for a moment.
  get weary(): boolean { return this.late >= WEARY; }
  slow(now: number): boolean { return now - this.since < HOLDS; }
}

export const LARGEST = 1.25, SMALLEST = 0.7, QUIET = 200, OLDEST = 250; // how far it is stretched at most, and shrunk; ms after the last step till it is drawn sharp (the notches of a mouse wheel come up to 150 apart); ms it is shown at most

// Does the kept picture still fill the screen (w, h: its points) when it is stretched so much and has slid so far? room: its margin.
export const fills = (w: number, h: number, by: number, slid: { x: number; y: number }, room: number): boolean =>
  by <= LARGEST && by >= SMALLEST && (w / 2 + Math.abs(slid.x)) / by <= w / 2 + room && (h / 2 + Math.abs(slid.y)) / by <= h / 2 + room;
