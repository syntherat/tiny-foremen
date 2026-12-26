// Words that float up over the city and are gone (HTML, so they stay sharp): lines written, a building done.
import type { Point } from '../../shared/town.ts';

const WAITS = 900, GOES = 1100, RISES = 26; // ms, ms and the page's pixels
export class Words {
  private readonly root = document.createElement('div');
  private list: { el: HTMLElement; at: Point; up: number; aside: number; since: number }[] = [];
  constructor(page: HTMLElement) { this.root.className = 'city-words'; page.appendChild(this.root); }
  // aside, up: pixels of the page beside, and of the city over that place.
  add(text: string, at: Point, up: number, colour: string, aside = 0): void { const el = this.root.appendChild(document.createElement('b')); el.textContent = text; el.style.color = colour; this.list.push({ el, at, up, aside, since: performance.now() }); }
  put(place: (at: Point, up: number) => Point): void {
    const now = performance.now();
    this.list = this.list.filter(w => {
      const t = Math.max(0, (now - w.since - WAITS) / GOES); if (t >= 1) { w.el.remove(); return false; }
      const p = place(w.at, w.up); w.el.style.transform = `translate(${(p.x + w.aside).toFixed(1)}px, ${(p.y - RISES * t).toFixed(1)}px) translate(-50%, -100%)`; w.el.style.opacity = String(1 - t);
      return true;
    });
  }
}
