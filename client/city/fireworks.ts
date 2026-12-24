// The two big nights over a city (docs/christmas.md): fireworks that go up from its own ground, and "Merry Christmas" written in sparks of gold, or "Happy New
// Year" with the year in big numbers, after the last seconds of the old one are counted down. It lies on two canvases of its own
// over the picture, under the buttons, for half a minute, and then nothing of it is left.
import { COUNTS, type Feast, showOf } from '../../shared/city/season.ts';
import { along, written, type Path } from '../../shared/city/deco.ts';
import { SOFT } from './night.ts';

const LASTS = 30, FALLS = 25.5; // seconds: the whole show, and when the wish falls down
const EVERY = 0.3, FINALE = 21; //                       a rocket every so often, and from when on many more
const G = 70, SHARP = 1.5, SPARKS = 3200; //              pixels a second a second; canvas pixels for each on screen at most; never more sparks
const COLOURS: Record<Feast, string[]> = { // the first is gold, the fourth silver
  christmas: ['255,214,110', '255,84,72', '92,230,130', '196,226,255', '255,150,60', '255,130,190'],
  newyear: ['255,200,92', '255,226,160', '255,176,60', '208,226,255', '255,240,214', '150,190,255'],
};
const LINE: Record<Feast, number> = { christmas: 0.38, newyear: 0.545 }; // how far down the sky the wish stands
const SCRIPT = '"Snell Roundhand", "Apple Chancery", "Segoe Script", "Brush Script MT", "URW Chancery L", cursive';
const FEW = matchMedia('(prefers-reduced-motion: reduce)');

type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; colour: number; drag: number; blinks: boolean };
type Rocket = { x: number; y: number; vy: number; top: number; sway: number; big: number; foot: number }; // foot: how far down the ground is that it came from, or 0
// The city under it: where the picture's corner is, how close, and in the same picture, the places fireworks go up from.
export type Land = { x: number; y: number; zoom: number; pads: { x: number; y: number }[]; plots: { x: number; y: number }[] };
type Line = { text: string; size: number; y: number };
type Letter = { x: number; y: number; from: number; size: number; colour: number; way: number; far: number; blink: number }; // a spark of the words: where it ends up, and when it sets off

const tau = Math.PI * 2, any = (a: number, b: number) => a + Math.random() * (b - a), pick = (n: number) => Math.floor(Math.random() * n);

// How fast each spark of a burst flies, 0 to 1 both ways.
const SHAPES: Record<string, (i: number, n: number) => [number, number]> = {
  ball: () => { const a = any(0, tau), r = Math.sqrt(Math.random()); return [Math.cos(a) * r, Math.sin(a) * r]; },
  ring: (i, n) => { const a = i / n * tau, r = i % 3 ? 1 : 0.5; return [Math.cos(a) * r, Math.sin(a) * r]; },
  star: (i, n) => { // along the lines of a five-pointed star
    const t = i / n * 10, k = Math.floor(t), at = (j: number): [number, number] => { const a = j / 10 * tau - Math.PI / 2, r = j % 2 ? 0.42 : 1; return [Math.cos(a) * r, Math.sin(a) * r]; };
    const [a, b] = [at(k), at(k + 1)]; return [a[0] + (b[0] - a[0]) * (t - k), a[1] + (b[1] - a[1]) * (t - k)];
  },
  flake: (i, n) => { // six arms, each with two pairs of twigs
    const arm = i % 6 / 6 * tau, t = Math.floor(i / 6) / (n / 6), twig = t > 0.6, r = twig ? (t > 0.8 ? 0.8 : 0.5) : t / 0.6, out = twig ? (t * 5 % 1) * 0.26 : 0, side = arm + (i % 12 < 6 ? 1 : -1);
    return [Math.cos(arm) * r + Math.cos(side) * out, Math.sin(arm) * r + Math.sin(side) * out];
  },
};
const KINDS = Object.keys(SHAPES);
const GOLDEN = ['willow', 'willow', 'palm', 'crown', 'strobe'] as const; // the bursts of New Year

export class Fireworks {
  private readonly over = document.createElement('div');
  private readonly sky: CanvasRenderingContext2D; //   sparks, which leave a trail
  private readonly words: CanvasRenderingContext2D;
  private readonly dots: HTMLCanvasElement[];
  private readonly page: HTMLElement;
  private readonly done: () => void;
  private readonly feast: Feast;
  private readonly year: number;
  private readonly says: number; //  when the wish comes
  private readonly counted = new Map<string, Letter[]>();
  private sparks: Spark[] = [];
  private rockets: Rocket[] = [];
  private letters: Letter[] = [];
  private t = 0;
  private last = performance.now();
  private next = 0.4;
  private near = 3; //  till the next small one on the screen itself
  private eye = { x: 0, y: 0, zoom: 1 };
  private from?: Land;
  private readonly land: () => Land;
  private wide = 0;
  private high = 0;
  private frame = 0;

  // night: how dark it is already, 0 to 1. done: it has been seen, the wish too.
  // left: seconds to the new year, which it counts first.
  constructor(page: HTMLElement, night: number, { feast, year, left }: { feast: Feast; year: number; left: number }, land: () => Land, done: () => void) {
    this.land = land; this.from = land(); this.eye = { x: this.from.x, y: this.from.y, zoom: this.from.zoom };
    this.page = page; this.done = done; this.feast = feast; this.year = year; this.t = -left; this.says = left ? 0.35 : 2.6;
    this.over.className = 'christmas-night';
    this.over.style.setProperty('--dark', String(0.72 - 0.57 * night));
    this.over.setAttribute('role', 'img');
    this.over.setAttribute('aria-label', feast === 'christmas' ? 'Merry Christmas' : `Happy New Year ${year}`);
    [this.sky, this.words] = [0, 1].map(() => this.over.appendChild(document.createElement('canvas')).getContext('2d')!) as [CanvasRenderingContext2D, CanvasRenderingContext2D];
    this.dots = COLOURS[feast].map(dot);
    page.before(this.over);
    page.classList.add('christmas-show');
    requestAnimationFrame(() => this.over.classList.add('on'));
    this.frame = requestAnimationFrame(this.tick);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.over.remove();
    this.page.classList.remove('christmas-show');
  }

  private readonly tick = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000), was = this.t;
    this.last = now;
    this.t += dt;
    if (this.over.clientWidth !== this.wide || this.over.clientHeight !== this.high) this.fit();
    this.follow();
    if (!FEW.matches) this.shoot(dt);
    this.fly(dt);
    if (this.t < 0) this.count(); else this.write();
    if (was < 0 && this.t >= 0 && !FEW.matches) this.midnight();
    if (was < this.says + 5 && this.t >= this.says + 5) this.done();
    if (was < LASTS - 1.5 && this.t >= LASTS - 1.5) this.over.classList.remove('on');
    if (this.t >= LASTS) this.stop(); else this.frame = requestAnimationFrame(this.tick);
  };

  private fit(): void {
    this.wide = this.over.clientWidth || innerWidth; this.high = this.over.clientHeight || innerHeight;
    const sharp = Math.min(SHARP, devicePixelRatio || 1);
    for (const c of [this.sky, this.words]) { c.canvas.width = this.wide * sharp; c.canvas.height = this.high * sharp; c.scale(sharp, sharp); }
    this.counted.clear();
    this.letters = this.feast === 'christmas' ? this.lines().flatMap(line => this.lettersOf(line)) : this.card();
  }

  private lines(): Line[] {
    const { wide, high } = this;
    return [{ text: 'Merry Christmas', size: Math.min(wide * 0.13, high * 0.24), y: high * LINE.christmas }];
  }

  // Where the sparks of a line end up: points spread evenly over the letters.
  private lettersOf({ text, size: most, y }: Line): Letter[] {
    const { wide, high } = this, c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, out: Letter[] = [], set = (size: number) => { c.font = `700 ${size}px ${SCRIPT}`; };
    c.canvas.width = wide; c.canvas.height = high;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    set(100);
    const size = Math.min(most, 100 * wide * 0.86 / c.measureText(text).width), gap = Math.max(1.6, size * (size > 150 ? 0.022 : 0.026));
    set(size);
    c.fillText(text, wide / 2, y);
    const { data } = c.getImageData(0, 0, wide, high);
    for (let j = Math.max(0, y - size); j < Math.min(high, y + size); j += gap) for (let i = 0; i < wide; i += gap) {
      const px = Math.round(i + any(-0.3, 0.3) * gap), py = Math.round(j + any(-0.3, 0.3) * gap);
      if (px < 0 || px >= wide || py < 0 || py >= high || data[(py * wide + px) * 4 + 3]! < 128) continue;
      out.push(this.letter(px, py, gap * any(1.9, 2.9), Math.random() < 0.1 ? 3 : 0));
    }
    return out;
  }
  private letter(x: number, y: number, size: number, colour: number): Letter { return { x, y, from: this.says + x / this.wide * 0.9 + any(0, 0.25), size, colour, way: any(0, tau), far: any(0.1, 0.4), blink: any(0, tau) }; }

  // New Year's wish, like a card of the 1920s: the words, a rule with a diamond, the year in numbers of five fine lines, and a fan of rays.
  private card(): Letter[] {
    const { wide, high } = this, out: Letter[] = [], size = Math.min(wide * 0.12, high * 0.2), cx = wide / 2, cy = high * LINE.newyear, small = size * 0.32, foot = cy + size * 0.62;
    const line = (path: Path, colour: number, thick: number, step = thick * 0.55) => { for (const [x, y] of along(path, step)) out.push(this.letter(x, y, thick * any(0.85, 1.15), colour)); };
    const word = (text: string, tall: number, base: number, apart: number, more?: { strokes: number; gap: number }) => {
      const { wide: w, lines } = written(text, apart, more), to = (p: Path): Path => p.map(([x, y]) => [cx + (x - w / 2) * tall, base - y * tall]);
      return { half: w * tall / 2, lines: lines.map(({ path, edge }) => ({ path: to(path), edge })) };
    };
    const FINE = Math.max(3, size * 0.027), year = word(String(this.year), size, foot, 0.24, { strokes: 5, gap: 0.04 }), words = word('HAPPY NEW YEAR', small, cy - size * 0.72, 0.3);
    for (const { path, edge } of year.lines) line(path, edge ? 1 : 0, FINE * (edge ? 1.15 : 0.9));
    for (const { path, edge } of words.lines) line(path, 3, FINE * (edge ? 0.85 : 1.25));
    // The rules above and below the year, with a diamond in the middle, shorter lines beside them.
    for (const [y, d] of [[cy - size * 0.55, 1], [foot + size * 0.17, -1]] as const) {
      const half = Math.max(year.half, words.half) * 1.04, dia = size * 0.05;
      for (const s of [-1, 1]) { line([[cx + s * dia * 2.4, y], [cx + s * half, y]], 0, FINE * 0.8); line([[cx + s * dia * 4.4, y + d * size * 0.045], [cx + s * half * 0.8, y + d * size * 0.045]], 4, FINE * 0.6); }
      for (const k of [1, 0.45]) line([[cx - dia * k, y], [cx, y - dia * 1.3 * k], [cx + dia * k, y], [cx, y + dia * 1.3 * k], [cx - dia * k, y]], k === 1 ? 1 : 3, FINE * 0.8);
    }
    // The fan over the words.
    const base = cy - size * 1.14;
    for (let i = -6; i <= 6; i++) { const a = i / 6 * 1.32, r = size * (i % 2 ? 0.34 : 0.5), near = size * 0.12, at = (d: number): [number, number] => [cx + Math.sin(a) * d * 1.5, base - Math.cos(a) * d]; line([at(near), at(r)], i % 2 ? 4 : 0, FINE * 0.75); out.push(this.letter(...at(r + FINE * 2.4), FINE * 2.2, 3)); }
    return out;
  }

  // The last seconds of the year: each a number of sparks that lands, glitters and goes, in a ring that runs out.
  private count(): void {
    const c = this.words, { t, wide, high } = this, left = -t, n = Math.ceil(left), p = n - left, size = Math.min(wide * 0.09, high * 0.13), cx = wide / 2, cy = high / 2;
    c.globalAlpha = 1;
    c.clearRect(0, 0, wide, high);
    if (n < 1 || n > COUNTS) return;
    this.shade(1, 0.62);
    c.globalCompositeOperation = 'lighter';
    const text = String(n), dots = this.counted.get(text) ?? this.number(text, size, cx, cy);
    this.counted.set(text, dots);
    const still = FEW.matches, land = Math.min(1, p / 0.28), big = still ? 1 : 1 + 0.5 * (1 - land) ** 3, alpha = Math.min(1, p / 0.12) * Math.min(1, (1 - p) / 0.16);
    for (const l of dots) this.dot(c, l.colour, cx + (l.x - cx) * big, cy + (l.y - cy) * big, l.size, alpha * (0.76 + 0.24 * Math.sin(t * 5 + l.blink)));
    const RING = 60, r = size * 1.05;
    for (let i = 0; i < RING; i++) {
      const at = i / RING, a = at * tau - Math.PI / 2, on = at >= p, head = Math.abs(at - p) < 0.012;
      this.dot(c, head ? 3 : 1, cx + Math.cos(a) * r, cy + Math.sin(a) * r, (head ? 0.13 : i % 6 ? 0.045 : 0.075) * size, on ? 0.85 : 0.12);
    }
    c.globalAlpha = 1;
  }
  private number(text: string, size: number, cx: number, cy: number): Letter[] {
    const { wide, lines } = written(text, 0.24, { strokes: 3, gap: 0.05 }), dot = Math.max(2.2, size * 0.035);
    return lines.flatMap(({ path, edge }) => along(path.map(([x, y]) => [cx + (x - wide / 2) * size, cy + (0.5 - y) * size]), dot * 0.55).map(([x, y]) => this.letter(x, y, dot * any(0.9, 1.15), edge ? 1 : 0)));
  }
  // The new year is there: the whole sky at once.
  private midnight(): void {
    const { wide, high } = this;
    for (const [x, y, kind, big] of [[0.5, 0.36, 'crown', 1.5], [0.2, 0.3, 'willow', 1.15], [0.8, 0.3, 'willow', 1.15], [0.35, 0.16, 'strobe', 0.9], [0.65, 0.16, 'strobe', 0.9]] as const) {
      const p = this.inView().reduce<{ x: number; y: number } | undefined>((a, b) => !a || Math.abs(b.x - wide * x) < Math.abs(a.x - wide * x) ? b : a, undefined);
      if (p) this.golden(p.x, Math.max(high * 0.12, Math.min(high * y, p.y - high * 0.2)), kind, big * 0.85, p.y);
    }
    this.next = 1.6;
  }

  private shoot(dt: number): void {
    const { t, wide, high } = this;
    if (t < 0) return; // while it counts the sky is dark
    if (this.feast === 'newyear' && (t < 7 || t > FINALE) && t < FALLS) this.fountains(dt);
    // A small one now and then at the edge of the screen itself; the show is over the city.
    if (t < FALLS && (this.near -= dt) < 0) { this.near = any(5, 8); this.launch(wide * (Math.random() < 0.5 ? any(0.03, 0.09) : any(0.91, 0.97)), high, high * any(0.62, 0.76), 0.4, false); }
    if (t > FALLS || (this.next -= dt) > 0) return;
    this.next = EVERY * any(0.6, 1.4) * (t > FINALE ? 0.3 : 1);
    const pads = this.inView(), beside = pads.filter(q => Math.abs(q.x / wide - 0.5) > 0.24), from = beside.length && Math.random() < 0.6 ? beside : pads, pad = from[pick(from.length)];
    if (pad) this.launch(pad.x, pad.y, Math.max(high * any(0.08, 0.2), pad.y - high * any(0.17, 0.36)), any(0.45, 1));
  }
  private launch(x: number, y: number, top: number, big: number, foot = true): void {
    const up = Math.max(40, y - top);
    this.rockets.push({ x, y, vy: -Math.sqrt(2 * G * 2.2 * up), top: y - up, sway: any(-12, 12), big, foot: foot ? y : 0 });
    if (foot) { this.sky.globalCompositeOperation = 'lighter'; this.dot(this.sky, 0, x, y, 46, 0.8); } // off the ground
  }
  // The places it goes up from that are in view, on the screen: squares, parks and other open ground, or, close by, any plot.
  private inView(): { x: number; y: number }[] {
    const { wide, high, eye } = this;
    for (const list of [this.from?.pads ?? [], this.from?.plots ?? []]) {
      const seen = list.map(p => ({ x: (p.x - eye.x) * eye.zoom, y: (p.y - eye.y) * eye.zoom })).filter(p => p.x > wide * 0.03 && p.x < wide * 0.97 && p.y > high * 0.22 && p.y < high * 1.05);
      if (seen.length > 2) return seen;
    }
    return [];
  }
  // The city was moved or zoomed: what is in its sky goes with it.
  private follow(): void {
    const was = this.eye, now = this.land();
    this.from = now;
    if (now.x === was.x && now.y === was.y && now.zoom === was.zoom) return;
    this.eye = { x: now.x, y: now.y, zoom: now.zoom };
    const k = now.zoom / was.zoom, dx = (was.x - now.x) * now.zoom, dy = (was.y - now.y) * now.zoom, c = this.sky;
    for (const r of this.rockets) { r.x = r.x * k + dx; r.y = r.y * k + dy; r.top = r.top * k + dy; r.foot = r.foot && r.foot * k + dy; }
    for (const s of this.sparks) { s.x = s.x * k + dx; s.y = s.y * k + dy; s.vx *= k; s.vy *= k; }
    c.globalCompositeOperation = 'copy'; c.globalAlpha = 1;
    c.drawImage(c.canvas, dx, dy, this.wide * k, this.high * k);
  }

  // Fountains of sparks from the ground of the city, as it begins and as it ends.
  private spouts = 0;
  private wells: { x: number; y: number }[] = []; // where, as the city has it
  private fountains(dt: number): void {
    const { high, eye } = this;
    if (!this.wells.length) { const at = this.inView(); for (let k = 0; k < 6 && at.length; k++) { const p = at.splice(pick(at.length), 1)[0]!; this.wells.push({ x: p.x / eye.zoom + eye.x, y: p.y / eye.zoom + eye.y }); } }
    if (!this.wells.length) return;
    for (this.spouts += dt * 110; this.spouts >= 1; this.spouts--) {
      if (this.sparks.length >= SPARKS * 0.8) return void (this.spouts = 0);
      const p = this.wells[pick(this.wells.length)]!;
      this.sparks.push({ x: (p.x - eye.x) * eye.zoom, y: (p.y - eye.y) * eye.zoom, vx: any(-1, 1) * high * 0.045, vy: -high * any(0.16, 0.27), age: 0, life: any(0.9, 1.5), size: any(3, 5.5), colour: Math.random() < 0.75 ? 0 : 4, drag: 0.9, blinks: true });
    }
  }

  // New Year's: wide and golden, they burst and trail down.
  private golden(x: number, y: number, kind: typeof GOLDEN[number] = GOLDEN[pick(GOLDEN.length)]!, big = 1, foot = 0): void {
    const size = Math.min(this.wide, this.high) * 0.36 * big, add = (a: number, fast: number, more: Partial<Spark>) => { if (this.sparks.length < SPARKS) this.sparks.push({ x, y, vx: Math.cos(a) * fast, vy: Math.sin(a) * fast, age: 0, life: 2, size: 6, colour: 0, drag: 1.7, blinks: false, ...more }); };
    if (kind === 'willow') for (let i = 0; i < 170; i++) add(any(0, tau), size * 2 * Math.sqrt(any(0.12, 1)), { life: any(2.6, 4), size: any(4, 7.5), colour: i % 5 ? 0 : 1, blinks: true });
    else if (kind === 'palm') for (let arm = 0, arms = 9 + pick(4), turn = any(0, tau); arm < arms; arm++) for (let i = 0; i < 17; i++) add(turn + arm / arms * tau + any(-0.025, 0.025), size * 2.3 * (0.35 + 0.65 * i / 16), { life: 1.5 + i / 16 * 1.4, size: 5 + i / 16 * 6, colour: i > 13 ? 4 : 2 });
    else if (kind === 'crown') { // a ring round a full ball, silver in gold
      for (let i = 0; i < 90; i++) add(i / 90 * tau, size * 2.1, { life: any(1.9, 2.5), size: 8, colour: 3 });
      for (let i = 0; i < 120; i++) add(any(0, tau), size * 1.5 * Math.sqrt(Math.random()), { life: any(1.8, 2.8), size: any(5, 8), colour: i % 4 ? 0 : 4 });
    } else for (let i = 0; i < 130; i++) add(any(0, tau), size * 1.7 * Math.sqrt(any(0.1, 1)), { life: any(1.6, 3), size: any(6, 11), colour: i % 3 ? 3 : 4, drag: 2.3, blinks: true }); // white ones that flicker
    this.sky.globalCompositeOperation = 'lighter';
    this.dot(this.sky, kind === 'strobe' ? 3 : 0, x, y, size * 3, 0.3);
    this.pool(kind === 'strobe' ? 3 : 0, x, foot, size);
  }

  private burst(x: number, y: number, big: number, foot: number): void {
    if (this.feast === 'newyear') return this.golden(x, y, undefined, big, foot);
    const size = Math.min(this.wide, this.high) * 0.34 * big, kind = KINDS[pick(KINDS.length)]!, one = pick(COLOURS.christmas.length), two = Math.random() < 0.4 ? pick(COLOURS.christmas.length) : one;
    const n = kind === 'ball' ? 130 : 90, willow = kind === 'ball' && Math.random() < 0.35, tilt = kind === 'star' ? 0 : any(0, tau);
    for (let i = 0; i < n && this.sparks.length < SPARKS; i++) {
      const [u, v] = SHAPES[kind]!(i, n), c = Math.cos(tilt), s = Math.sin(tilt), fast = size * 1.9 * (kind === 'ball' ? any(0.85, 1.1) : 1);
      this.sparks.push({ x, y, vx: (u * c - v * s) * fast, vy: (u * s + v * c) * fast, age: 0, life: willow ? any(2, 3) : any(1.2, 1.9), size: any(5, 9), colour: willow ? 0 : i % 2 ? one : two, drag: 1.9, blinks: Math.random() < 0.3 });
    }
    // It lights up the sky for a moment.
    this.sky.globalCompositeOperation = 'lighter';
    this.dot(this.sky, one, x, y, size * 2.6, 0.32);
    this.pool(one, x, foot, size);
  }
  // Its light on the ground below.
  private pool(colour: number, x: number, y: number, size: number): void {
    if (!y) return;
    this.sky.globalAlpha = 0.3;
    this.sky.drawImage(this.dots[colour]!, x - size * 1.3, y - size * 0.65, size * 2.6, size * 1.3);
  }

  private fly(dt: number): void {
    const c = this.sky, g = this.high / 900 * G;
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = 1 - Math.exp(-dt * (this.feast === 'newyear' ? 4 : 7)); // how fast their trails fade
    c.fillRect(0, 0, this.wide, this.high);
    c.globalCompositeOperation = 'lighter';
    this.rockets = this.rockets.filter(r => {
      r.vy += G * 2.2 * dt; r.y += r.vy * dt; r.x += r.sway * dt;
      this.dot(c, 0, r.x + any(-1, 1), r.y, 9, 0.9);
      if (r.y > r.top && r.vy < -30) return true;
      this.burst(r.x, r.y, r.big, r.foot);
      return false;
    });
    this.sparks = this.sparks.filter(s => {
      if ((s.age += dt) > s.life) return false;
      const slow = Math.exp(-s.drag * dt);
      s.vx *= slow; s.vy = s.vy * slow + g * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      const left = 1 - s.age / s.life;
      if (!s.blinks || left > 0.5 || Math.random() < 0.6) this.dot(c, s.colour, s.x, s.y, s.size * (0.5 + 0.5 * left), Math.min(1, left * 1.6));
      return true;
    });
    c.globalAlpha = 1;
  }

  // Each spark flies out of the middle to its place in a letter, glitters there, and falls at the end.
  private write(): void {
    const c = this.words, { t, wide, high } = this, still = FEW.matches;
    c.globalAlpha = 1;
    c.clearRect(0, 0, wide, high);
    if (t < this.says || t > LASTS) return;
    if (this.feast === 'newyear') this.shade(Math.min(1, (t - this.says) / 1.2, (LASTS - 2 - t) / 2));
    c.globalCompositeOperation = 'lighter';
    const cx = wide / 2, cy = high * LINE[this.feast], end = t - FALLS, rains = this.feast === 'newyear', gleam = (t % 4.5) / 1.6 * 1.4 - 0.2; // gleam: a light that runs over the numbers
    for (const l of this.letters) {
      const k = still ? 1 : Math.min(1, (t - l.from) / 1.3), shown = still ? Math.min(1, (t - l.from) / 1.5) : Math.min(1, k * 4);
      if (k <= 0 || shown <= 0) continue;
      const gone = 1 - (1 - k) ** 3, over = Math.sin(k * Math.PI) * l.far * high;
      // Out of the middle, or as a golden rain that stops where it belongs.
      let x = rains ? l.x + Math.cos(l.way) * over * 0.12 : cx + (l.x - cx) * gone + Math.cos(l.way) * over, y = rains ? l.y - high * (0.25 + l.far) * (1 - gone) : cy + (l.y - cy) * gone + Math.sin(l.way) * over, alpha = shown * (0.72 + 0.28 * Math.sin(t * 3.2 + l.blink));
      if (end > 0) { alpha *= Math.max(0, 1 - end / 2.6 * (0.8 + l.far)); if (!still) { x += Math.cos(l.way) * end * 12; y += G * end * end * (0.3 + l.far); } }
      const near = rains && !still ? Math.max(0, 1 - Math.abs((l.x + (l.y - cy) * 0.35) / wide - gleam) / 0.07) : 0;
      if (alpha > 0.01) this.dot(c, l.colour === 0 && near > l.far ? 1 : l.colour, x, y, l.size * (1 + near * 0.22), Math.min(1, alpha + near * 0.3));
    }
    c.globalAlpha = 1;
  }

  // A soft shade behind fine lines, or the lights of the city swallow them.
  private shade(much: number, big = 1): void {
    const { words: c, wide, high } = this, size = Math.min(wide * 0.12, high * 0.2) * big;
    if (much <= 0) return;
    c.save();
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = much; c.translate(wide / 2, big === 1 ? high * LINE.newyear - size * 0.42 : high / 2); c.scale(big === 1 ? 2.1 : 1, 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, size * 2.1);
    g.addColorStop(0, 'rgba(8,14,40,.72)'); g.addColorStop(0.55, 'rgba(8,14,40,.55)'); g.addColorStop(1, 'rgba(8,14,40,0)');
    c.fillStyle = g; c.fillRect(-size * 2.1, -size * 2.1, size * 4.2, size * 4.2);
    c.restore();
  }

  private dot(c: CanvasRenderingContext2D, colour: number, x: number, y: number, size: number, alpha: number): void {
    c.globalAlpha = alpha;
    c.drawImage(this.dots[colour]!, x - size / 2, y - size / 2, size, size);
  }
}

// A soft dot of light, white in its middle.
function dot(colour: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas'), R = 32, c = canvas.getContext('2d')!, g = c.createRadialGradient(R, R, 0, R, R, R);
  canvas.width = canvas.height = R * 2;
  g.addColorStop(0, 'rgba(255,255,255,1)');
  for (const [at, alpha] of SOFT.slice(1)) g.addColorStop(at, `rgba(${colour},${alpha})`);
  c.fillStyle = g; c.fillRect(0, 0, R * 2, R * 2);
  return canvas;
}

// Once for each city, feast and year in this browser: at midnight if the page is open then, or else when the city is
// next opened that day, or in the first ten days of the year. kept: false for a date that is only tried out (?date=).
export function wishes(page: HTMLElement, folder: string, { now, night, land, kept }: { now: () => Date; night: () => number; land: () => Land; kept: boolean }): void {
  let show: Fireworks | undefined, seen = '';
  const look = () => {
    const what = showOf(now());
    if (!what || show || document.hidden) return;
    const key = `${what.feast}-${what.year}:${folder}`;
    if (seen === key || (kept && stored(key))) return;
    show = new Fireworks(page, night(), what, land, () => { seen = key; if (kept) store(key); });
    setTimeout(() => { show = undefined; }, (what.left + LASTS + 2) * 1000);
  };
  setTimeout(() => { look(); setInterval(look, 250); }, 2500); // once the plan has rolled away
}
// Without storage (a private window) it is once for each time the page is opened.
const stored = (key: string): boolean => { try { return localStorage.getItem(key) !== null; } catch { return false; } };
const store = (key: string): void => { try { localStorage.setItem(key, '1'); } catch { /* it shows again next time */ } };
