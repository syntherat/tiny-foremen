// What you see between two projects: a blueprint unrolls over the page, hides one city being taken
// down and the next one loading, then rolls back up. The next city is drawn on it as it loads: its
// land, then its streets and buildings, then its railway.
//
// It moves by the browser's own animations (transforms and opacity only), not the game's, so it
// goes on while the page is busy building. With reduced motion it only fades.
import type { CityView } from '../shared/city/view.ts';
import { CityMap, type Part } from './city/ui/map.ts';

const UNROLL_MS = 700, ROLL_UP_MS = 650, DRAW_MS = 450; // the first two at full length; `pace` shortens them
const EASE = 'cubic-bezier(0.45, 0, 0.2, 1)';
const STEPS = { land: 'Surveying the land', streets: 'Laying the streets', railway: 'Raising the buildings' } satisfies Record<Part, string>;

function prefersStill(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export class Blueprint {
  private readonly box = document.createElement('div');
  private readonly sheet = document.createElement('div'); // slides one way
  private readonly paper = document.createElement('div'); // and what's on it the other, so it stays still
  private readonly roll = document.createElement('div');
  private readonly map = document.createElement('div');
  private readonly over = document.createElement('small');
  private readonly name = document.createElement('b');
  private readonly step = document.createElement('span');
  private drawn: CityMap | undefined;

  constructor() {
    const block = document.createElement('div');
    this.box.id = 'blueprint';
    this.box.hidden = true;
    this.sheet.className = 'sheet'; this.paper.className = 'paper'; this.roll.className = 'roll'; this.map.className = 'map'; block.className = 'block';
    block.setAttribute('role', 'status');
    block.append(this.over, this.name, this.step);
    this.paper.append(this.map, block);
    this.sheet.append(this.paper);
    this.box.append(this.sheet, this.roll);
    document.body.append(this.box);
  }

  // Over the page. `pace`: 1 = full length, less = quicker. `atOnce`: already there (the page just opened).
  async close(over: string, name: string, pace = 1, atOnce = false): Promise<void> {
    this.over.textContent = over; this.name.textContent = name; this.step.textContent = 'Fetching the plan';
    this.map.replaceChildren();
    this.drawn = undefined;
    this.box.hidden = false;
    await this.move(true, atOnce ? 0 : UNROLL_MS * pace);
  }

  say(text: string): void { this.step.textContent = text; }

  // It can't go on: why, and what to do about it.
  stop(why: string, other?: { text: string; go: () => void }): void {
    this.say(why);
    for (const { text, go } of [{ text: 'Try again', go: () => location.reload() }, ...(other ? [other] : [])]) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = text; button.onclick = go;
      this.step.after(button);
    }
  }

  // The next part of the city's plan, on the paper. Known only once the city is fetched.
  draw(view: CityView, part: Part): void {
    this.step.textContent = STEPS[part];
    const { innerWidth: w, innerHeight: h } = window, small = w < 700, canvas = document.createElement('canvas');
    this.drawn ??= new CityMap(view, 0);
    this.drawn.paint(canvas, w, h, small ? { left: 14, right: 14, top: 30, bottom: 190 } : { left: 40, right: 40, top: 40, bottom: 130 }, { railway: true, folders: true, districts: false }, small ? 3 : 4.4, undefined, part);
    this.map.append(canvas);
    canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DRAW_MS, easing: 'ease-out' });
  }

  // Until the browser has shown what was drawn: what comes next may keep the page busy.
  shown(): Promise<void> {
    return new Promise(done => { requestAnimationFrame(() => setTimeout(done)); setTimeout(done, 100); }); // a hidden tab draws no frames
  }

  async open(pace = 1): Promise<void> {
    await this.move(false, ROLL_UP_MS * pace);
    this.box.hidden = true;
    this.map.replaceChildren();
  }

  private async move(closing: boolean, duration: number): Promise<void> {
    const options: KeyframeAnimationOptions = { duration, easing: EASE, fill: 'both', direction: closing ? 'normal' : 'reverse' };
    for (const el of [this.box, this.sheet, this.paper, this.roll]) for (const old of el.getAnimations()) old.cancel();
    const slide = (el: HTMLElement, from: string, to: string) => el.animate([{ transform: `translateX(${from})` }, { transform: `translateX(${to})` }], options);
    // The sheet's right edge crosses the page with the roll on it.
    const runs = prefersStill() ? [this.box.animate([{ opacity: 0 }, { opacity: 1 }], { ...options, duration: duration * 0.5 })]
      : [slide(this.sheet, '-100%', '0'), slide(this.paper, '100%', '0'), slide(this.roll, '-40px', '100vw')];
    await Promise.all(runs.map(a => a.finished.catch(() => undefined)));
  }
}
