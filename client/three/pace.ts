// Can the graphics card draw the whole city anew for every picture? Seen from how far apart the pictures come while it does,
// next to when they only lay down the one that was kept (kept.ts). If it can't, a zoom stretches the kept picture between two new ones.
const RUN = 6, CALM = 30, LATE = 1.4, HOLDS = 30_000; // pictures in a row that tell; how many at rest; so much further apart is too slow; ms till it is tried again

export class Pace {
  private readonly calm: number[] = []; private readonly run: number[] = [];
  private still = 0; private since = -Infinity;
  // One more picture: ms since the one before it, and whether that one was drawn anew.
  add(gap: number, anew: boolean, now: number): void {
    if (gap > 250) { this.run.length = 0; return; } // the page was hidden, or did something else
    if (!anew) { this.run.length = 0; if (++this.still > 3) { this.calm.push(gap); if (this.calm.length > CALM) this.calm.shift(); } return; }
    this.still = 0; this.run.push(gap);
    if (this.run.length <= RUN) return; // the first one still belongs to what was before
    this.run.shift();
    const beat = [...this.calm].sort((a, b) => a - b)[this.calm.length >> 1]; if (beat && this.run.reduce((a, b) => a + b) / RUN > beat * LATE) this.since = now;
  }
  slow(now: number): boolean { return now - this.since < HOLDS; }
}

export const LARGEST = 1.25, SMALLEST = 0.7, QUIET = 200, OLDEST = 250; // how far it is stretched at most, and shrunk; ms after the last step till it is drawn sharp (the notches of a mouse wheel come up to 150 apart); ms it is shown at most

// Does the kept picture still fill the screen (w, h: its points) when it is stretched so much and has slid so far? room: its margin.
export const fills = (w: number, h: number, by: number, slid: { x: number; y: number }, room: number): boolean =>
  by <= LARGEST && by >= SMALLEST && (w / 2 + Math.abs(slid.x)) / by <= w / 2 + room && (h / 2 + Math.abs(slid.y)) / by <= h / 2 + room;
