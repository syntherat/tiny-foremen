// The clouds you travel through: they close over the page, hide one town being
// taken down and the next one loading, then part.
//
// They are plain page elements moved by the browser's own animations (transforms
// only), not drawn by the game, so they keep drifting while the game is busy
// building the next town. With reduced motion they just fade in and out.

import { noise } from '../shared/noise.ts';

const COLUMNS = 6, ROWS = 5;
const CLOSE_MS = 750, OPEN_MS = 850; // at full length; `pace` shortens both
const SPREAD_MS = 160; // they don't all move at once
const SPRITES = 3;

export function prefersStill(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export class Clouds {
  private box = document.createElement('div');
  private sky = document.createElement('div');
  private words = document.createElement('div');
  private puffs: { el: HTMLElement; side: number; delay: number }[] = [];

  constructor() {
    setUpSprites();
    this.box.id = 'clouds';
    this.box.hidden = true;
    this.sky.className = 'sky';
    this.words.className = 'words';
    this.words.setAttribute('role', 'status');
    this.box.append(this.sky);
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLUMNS; col++) {
        const n = row * COLUMNS + col, el = document.createElement('div'), drift = document.createElement('i');
        const x = (col + 0.5) / COLUMNS + (noise(n, 0, 301) - 0.5) * 0.12, y = (row + 0.5) / ROWS + (noise(n, 1, 301) - 0.5) * 0.12;
        el.className = 'puff';
        el.style.left = `${x * 100}%`;
        el.style.top = `${y * 100}%`;
        drift.style.backgroundImage = `var(--cloud${n % SPRITES})`;
        drift.style.animationDelay = `${-noise(n, 2, 301) * 8}s`;
        el.append(drift);
        this.box.append(el);
        this.puffs.push({ el, side: x < 0.5 ? -1 : 1, delay: noise(n, 3, 301) * SPREAD_MS });
      }
    }
    this.box.append(this.words);
    document.body.append(this.box);
  }

  // Over the page. `pace`: 1 = full length, less = quicker. `at once`: already there (the page just opened).
  async close(over: string, name: string, pace = 1, atOnce = false): Promise<void> {
    this.words.replaceChildren(Object.assign(document.createElement('span'), { textContent: over }), Object.assign(document.createElement('b'), { textContent: name }));
    this.box.hidden = false;
    await this.move(true, atOnce ? 0 : CLOSE_MS * pace);
  }

  async open(pace = 1): Promise<void> {
    await this.move(false, OPEN_MS * pace);
    this.box.hidden = true;
  }

  gone(): void { this.box.remove(); }

  private async move(closing: boolean, ms: number): Promise<void> {
    const direction = closing ? 'normal' : 'reverse';
    const still = prefersStill();
    const runs: Animation[] = [];
    const run = (el: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      for (const old of el.getAnimations()) old.cancel();
      runs.push(el.animate(frames, { direction, fill: 'both', ...options }));
    };
    // The plain sky behind the puffs: closes any gap between them at the end, and goes first.
    run(this.sky, still ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: still ? ms * 0.5 : ms });
    run(this.words, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: ms });
    for (const { el, side, delay } of this.puffs) {
      if (still) {
        run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: ms * 0.5 });
        continue;
      }
      const wait = ms === 0 ? 0 : delay;
      run(el, [
        { transform: `translate(${side * 110}vw, ${side * 4}vh) scale(1.25)`, opacity: 0.6 },
        { transform: 'none', opacity: 1 },
      ], { duration: ms, delay: wait, easing: 'cubic-bezier(0.3, 0, 0.25, 1)' });
    }
    await Promise.all(runs.map((a) => a.finished.catch(() => undefined)));
  }
}

// ---------- what a cloud looks like ----------

// A few soft clouds, painted once and used everywhere as CSS images: --cloud0, --cloud1...
let painted = false;
export function setUpSprites(): void {
  if (painted) return;
  painted = true;
  for (let i = 0; i < SPRITES; i++) document.documentElement.style.setProperty(`--cloud${i}`, `url(${paintCloud(i).toDataURL()})`);
}

function paintCloud(which: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 300;
  const g = canvas.getContext('2d')!;
  // Many round lumps: the lower ones first and bluer, the upper ones over them and whiter.
  const lumps = Array.from({ length: 34 }, (_, n) => {
    const a = noise(n, which, 311) * Math.PI * 2, far = Math.sqrt(noise(n, which, 312));
    return { x: 240 + Math.cos(a) * far * 150, y: 160 + Math.sin(a) * far * 62, r: 44 + noise(n, which, 313) * 40 };
  }).sort((a, b) => b.y - a.y);
  for (const { x, y, r } of lumps) {
    const high = 1 - Math.min(1, Math.max(0, (y - 95) / 130)); // 1 at the top
    const tone = `${Math.round(212 + 40 * high)}, ${Math.round(224 + 28 * high)}, ${Math.round(234 + 18 * high)}`;
    const fill = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
    fill.addColorStop(0, `rgba(${tone}, 0.95)`);
    fill.addColorStop(0.55, `rgba(${tone}, 0.7)`);
    fill.addColorStop(1, `rgba(${tone}, 0)`);
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return canvas;
}
