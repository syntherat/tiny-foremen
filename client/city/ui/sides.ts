// The two panels beside the city: chats on the left (chats.ts), a terminal on the right (work.ts). Both are shut until somebody opens
// them. They lie over the city's picture, which stays as it is; its buttons and cards go where there is room.
import { SMALL } from '../../device.ts';

const LEFT = 300, LEAST = 380, WIDE = 540, CITY = 420; // pixels: the chats; the terminal at least and at first; and what the city keeps
const NARROW = matchMedia(`(max-width: 900px), ${SMALL}`); // a window this small shows only one panel, and nothing beside it
const WIDTH = 'tiny-foremen-panel-width';
const SLIDE: KeyframeAnimationOptions = { duration: 260, easing: 'cubic-bezier(.2, .75, .25, 1)' }, STILL = matchMedia('(prefers-reduced-motion: reduce)');
// What lies over the city and makes room for them (desk.ts, work.ts, card.ts).
const PARTS = '.city-top > *, .city-alerts, .city-mini, .city-card, .city-crew, .new-agent';

export type Side = 'left' | 'right';
type Panel = { root: HTMLElement; told: () => void; focus: () => void }; // told: it was opened or shut

export class Sides {
  private readonly panels = new Map<Side, Panel>();
  private readonly shown = new Set<Side>();
  private tucked = false; // the map or the plan drawer has the whole window
  private wide = Number(localStorage.getItem(WIDTH)) || WIDE;

  private readonly page: HTMLElement;
  private readonly slides = new Map<Element, Animation>(); // what is on its way now
  private readonly covers: (left: number, right: number) => void;

  // covers: told how many pixels of the picture lie under them.
  constructor(page: HTMLElement, covers: (left: number, right: number) => void) {
    this.page = page;
    this.covers = covers;
    addEventListener('resize', () => { if (this.shown.size === 2 && this.tight()) this.show('left', false); else this.place(); });
    // A phone's keyboard lies over the page: the panels keep to the part above it (phone.css).
    const seen = visualViewport, fit = () => { const { style } = document.documentElement; style.setProperty('--seen', `${seen!.height}px`); style.setProperty('--from', `${seen!.offsetTop}px`); };
    if (seen) { fit(); seen.addEventListener('resize', fit); seen.addEventListener('scroll', fit); }
    // F6 goes on to the next part, as in other programs. In a terminal it is the only way out: Tab and Esc are Claude Code's there.
    addEventListener('keydown', e => { if (e.key !== 'F6' || this.tucked || !this.shown.size) return; e.preventDefault(); e.stopPropagation(); this.next(e.shiftKey ? -1 : 1); }, true);
  }

  private next(way: 1 | -1): void {
    const city = () => this.page.querySelector<HTMLElement>('.city-plate .open')?.focus({ preventScroll: true }), { left, right } = Object.fromEntries(this.panels) as Record<Side, Panel>;
    const parts = [...this.isOpen('left') ? [{ root: left.root, focus: left.focus }] : [], ...this.isOpen('right') && NARROW.matches ? [] : [{ root: this.page, focus: city }], ...this.isOpen('right') ? [{ root: right.root, focus: right.focus }] : []];
    const at = parts.findIndex(p => p.root.contains(document.activeElement)), from = at < 0 ? parts.findIndex(p => p.root === this.page) : at;
    parts[(from + way + parts.length) % parts.length]?.focus();
  }

  add(side: Side, root: HTMLElement, told: () => void, focus: () => void): void { root.hidden = true; this.panels.set(side, { root, told, focus }); }
  focus(side: Side): void { this.panels.get(side)?.focus(); }
  isOpen(side: Side): boolean { return this.shown.has(side); }

  show(side: Side, on: boolean): void {
    if (on === this.isOpen(side)) return;
    if (on) this.shown.add(side); else this.shown.delete(side);
    const other: Side = side === 'left' ? 'right' : 'left';
    const full = on && this.shown.has(other) && this.tight();
    if (full) this.shown.delete(other);
    this.place(true);
    this.panels.get(side)?.told();
    if (full) this.panels.get(other)?.told();
  }

  // No room for both, and the city.
  private tight(): boolean { return NARROW.matches || innerWidth < LEFT + LEAST + CITY; }

  // Out of the way for a while; its agent goes on, and it comes back as it was.
  tuck(on: boolean): void { if (on !== this.tucked) { this.tucked = on; this.place(!on); } } // at once for a sheet: it measures the room it has

  wider(by: number): void { this.widen(this.panels.get('right')!.root.offsetWidth + by); this.wide = this.panels.get('right')!.root.offsetWidth; this.keep(); }
  widen(to: number): void { this.wide = to; this.place(); }
  keep(): void { try { localStorage.setItem(WIDTH, String(Math.round(this.wide))); } catch { /* not kept */ } }

  // slide: the panels come in and go out from their side, and the parts over the city glide to where they belong now.
  private place(slide = false): void {
    slide &&= !STILL.matches;
    const parts = slide ? [...this.page.querySelectorAll(PARTS)].map(part => ({ part, was: part.getBoundingClientRect() })) : [];
    for (const { part } of parts) this.slides.get(part)?.cancel();
    const small = NARROW.matches, left = this.isOpen('left') ? LEFT : 0, right = Math.max(LEAST, Math.min(innerWidth - CITY - left, this.wide));
    const width: Record<Side, number> = { left: small ? innerWidth : LEFT, right: small ? innerWidth : right }, style = document.documentElement.style, under = { left: 0, right: 0 };
    for (const [side, { root }] of this.panels) {
      const on = this.isOpen(side) && !this.tucked;
      this.move(side, root, on, slide);
      root.style.width = width[side] + 'px';
      const lies = on && !small ? width[side] : 0;
      style.setProperty(side === 'left' ? '--left' : '--beside', lies + 'px');
      under[side] = lies;
    }
    this.page.inert = small && !this.tucked && this.shown.size > 0; // it lies under the panel
    this.covers(under.left, under.right);
    for (const { part, was } of parts) {
      const now = part.getBoundingClientRect(), k = was.right > innerWidth / 2 && Math.abs(was.right - now.right) < Math.abs(was.left - now.left) ? 'right' : 'left', x = was[k] - now[k], y = was.top - now.top;
      if (now.width && was.width && (x || y)) this.go(part, [{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }]);
    }
  }

  private move(side: Side, root: HTMLElement, on: boolean, slide: boolean): void {
    const away = `translateX(${side === 'left' ? -100 : 100}%)`, going = this.slides.get(root), at = root.hidden ? away : getComputedStyle(root).transform;
    if (slide && on !== root.hidden && !going) return; // it is there, or gone, already
    going?.cancel();
    root.hidden = !on && !slide;
    root.inert = !on;
    if (slide) this.go(root, [{ transform: at }, { transform: on ? 'none' : away }], () => { root.hidden = !on; });
  }

  private go(part: Element, frames: Keyframe[], done = (): void => {}): void {
    const a = part.animate(frames, SLIDE);
    this.slides.set(part, a);
    a.oncancel = () => { if (this.slides.get(part) === a) this.slides.delete(part); };
    a.onfinish = () => { this.slides.delete(part); done(); };
  }
}
