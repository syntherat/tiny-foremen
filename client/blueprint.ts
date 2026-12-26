// What you see between two projects: a blueprint unrolls over the page, hides one city being taken
// down and the next one loading, then rolls back up. The next city is drawn on it as it loads: its
// land, then its streets and buildings, then its railway.
//
// Till it opens something always moves, so nobody thinks it is stuck: a sketch of a city while there is no plan yet, a
// survey line that passes over the paper, and a scale bar with a piece for each step.
//
// It moves by the browser's own animations (transforms and opacity only), not the game's, so it
// goes on while the page is busy building. With reduced motion it only fades.
import type { CityView } from '../shared/city/view.ts';
import { CityMap, type Part } from './city/ui/map.ts';
import { iso } from './iso.ts';

const UNROLL_MS = 700, ROLL_UP_MS = 650, DRAW_MS = 450; // the first two at full length; `pace` shortens them
const EASE = 'cubic-bezier(0.45, 0, 0.2, 1)';
const STEPS = { land: 'Surveying the land', streets: 'Laying the streets', railway: 'Raising the buildings' } satisfies Record<Part, string>;
const ORDER = [undefined, ...Object.keys(STEPS)] as (Part | undefined)[]; // the scale bar's pieces; first there is no plan yet
const LONG_MS = 7000, LONG = 'Big cities take a little longer.'; // it says so when it takes this long

// Plots in blocks of four with streets between, seen as the city is, some with a house on: the browser draws them by turns, row by row (index.html).
function sketch(): string {
  const at = (x: number, y: number, up = 0) => { const p = iso(x, y); return `${p.x} ${p.y - up}`; }, rows: string[] = [];
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const x = i * 3.2 + (i >> 1) * 1.6, y = j * 3.2 + (j >> 1) * 1.6, up = [0, 26, 0, 44, 18, 0, 34][(i * 5 + j * 3) % 7]!, [a, b] = [0.5, 2.1], [r, l, f] = [at(x + b, y + a, up), at(x + a, y + b, up), at(x + b, y + b, up)];
    const plot = `<path class="plot" d="M${at(x, y)}L${at(x + 2.6, y)}L${at(x + 2.6, y + 2.6)}L${at(x, y + 2.6)}Z"/>`;
    const house = up ? `<path d="M${at(x + a, y + a, up)}L${r}L${f}L${l}ZM${r}L${at(x + b, y + a)}L${at(x + b, y + b)}L${at(x + a, y + b)}L${l}M${f}L${at(x + b, y + b)}"/>` : '';
    rows[i + j] = (rows[i + j] ?? '') + plot + house;
  }
  return `<svg viewBox="-490 -60 980 550" aria-hidden="true">${rows.map((row, n) => `<g style="animation-delay:${n * 0.14}s">${row}</g>`).join('')}</svg>`;
}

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
  private readonly note = document.createElement('em');
  private readonly bar = document.createElement('div');
  private readonly rough = document.createElement('div'); // the sketch, till there is a plan
  private late: ReturnType<typeof setTimeout> | undefined;
  private drawn: CityMap | undefined;

  constructor() {
    const block = document.createElement('div'), line = document.createElement('div');
    this.box.id = 'blueprint';
    this.box.hidden = true;
    this.sheet.className = 'sheet'; this.paper.className = 'paper'; this.roll.className = 'roll'; this.map.className = 'map'; block.className = 'block'; this.bar.className = 'bar'; this.rough.className = 'rough'; line.className = 'line';
    this.bar.ariaHidden = 'true'; this.bar.append(...ORDER.map(() => document.createElement('i'))); this.rough.innerHTML = sketch();
    block.setAttribute('role', 'status');
    block.append(this.over, this.name, this.step, this.bar, this.note);
    this.paper.append(this.rough, this.map, line, block);
    this.sheet.append(this.paper);
    this.box.append(this.sheet, this.roll);
    document.body.append(this.box);
  }

  // Over the page. `pace`: 1 = full length, less = quicker. `atOnce`: already there (the page just opened).
  async close(over: string, name: string, pace = 1, atOnce = false): Promise<void> {
    this.over.textContent = over; this.name.textContent = name; this.step.textContent = 'Fetching the plan';
    this.at(undefined); this.box.classList.remove('stopped'); this.after(LONG_MS, LONG);
    this.map.replaceChildren();
    this.drawn = undefined;
    this.box.hidden = false;
    await this.move(true, atOnce ? 0 : UNROLL_MS * pace);
  }

  // note: what else to say if that takes long.
  say(text: string, note?: string): void { this.step.textContent = text; if (note) this.after(LONG_MS / 2, note); }
  private after(ms: number, text: string): void { clearTimeout(this.late); this.note.hidden = true; this.late = setTimeout(() => { this.note.textContent = text; this.note.hidden = false; }, ms); }
  // The step it is at: those before it are done.
  private at(part: Part | undefined): void { const now = ORDER.indexOf(part); [...this.bar.children].forEach((piece, n) => { piece.className = n < now ? 'done' : n === now ? 'now' : ''; }); this.rough.classList.toggle('gone', now > 0); }

  // It can't go on: why, and what to do about it.
  stop(why: string, other?: { text: string; go: () => void }): void {
    this.say(why); clearTimeout(this.late); this.note.hidden = true; this.box.classList.add('stopped');
    for (const { text, go } of [{ text: 'Try again', go: () => location.reload() }, ...(other ? [other] : [])]) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = text; button.onclick = go;
      this.note.after(button);
    }
  }

  // The next part of the city's plan, on the paper. Known only once the city is fetched.
  draw(view: CityView, part: Part): void {
    this.step.textContent = STEPS[part]; this.at(part);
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
    clearTimeout(this.late);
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
