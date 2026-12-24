// What is left of the Claude plan (docs/terminal.md, "The plan's limits"): a water tower for the 5 hours and a storage tank for
// the week, in the bar at the top; a click says when they are full again. They are there once Claude Code told the numbers.
import type { Limit, Limits } from '../../../shared/terminal.ts';
import { ago } from './chatTime.ts';
import { button, el } from './parts.ts';

const LOW = 0.35, NEARLY = 0.15; // of it left: yellow, red
const OLD = 10 * 60e3; //           ms: numbers older than this say so
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;

type Kind = 'hours' | 'week';
const KINDS: Kind[] = ['hours', 'week'];

// Percent left. Its time has come: it is full, whatever was used before.
export const leftOf = (l: Limit, now: number): number => now >= l.until ? 100 : Math.max(0, Math.floor(100 - l.used));
export const stateOf = (left: number): 'fine' | 'low' | 'nearly' => left <= NEARLY * 100 ? 'nearly' : left <= LOW * 100 ? 'low' : 'fine';

export function fullAgain(l: Limit, now: number): string {
  const wait = l.until - now, at = new Date(l.until), time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  if (wait <= 0 || l.used <= 0) return 'Full';
  const minutes = Math.ceil(wait / MIN), h = Math.floor(minutes / 60), m = minutes % 60;
  if (wait < 12 * HOUR) return `Full again at ${time}, in ${[h ? `${h} h` : '', m || !h ? `${m} min` : ''].filter(Boolean).join(' ')}`;
  const days = Math.round((new Date(l.until).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY);
  return `Full again ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'on ' + at.toLocaleDateString('en-GB', { weekday: 'long' })} at ${time}`;
}

// The drawings: an outline, and the water behind a window as high as the tank. Its level and colour are set by `fill`.
const WAVE = (w: number, x: number, y: number) => `<path class="top" d="M${x} ${y} q${w / 8} -2.600 ${w / 4} 0 t${w / 4} 0 t${w / 4} 0 t${w / 4} 0"/>`;
const DRAWN: Record<Kind, { box: string; top: number; high: number; art: (id: string) => string }> = {
  hours: { box: '0 0 48 62', top: 14, high: 23, art: id => `<clipPath id="${id}"><path d="M6 14V33q18 11 36 0V14z"/></clipPath><path class="legs" d="M12 36L8 60M36 36L40 60M10 48H38M11 47L38 60M37 47L10 60"/><path class="pipe" d="M24 38V60"/><path class="inside" d="M6 14V33q18 11 36 0V14z"/><g clip-path="url(#${id})"><g class="water"><rect x="6" y="14" width="36" height="40"/><rect class="shade" x="31" y="14" width="11" height="40"/>${WAVE(36, 6, 14)}</g></g><path class="line" d="M6 14V33q18 11 36 0V14"/><path class="roof" d="M3 14.500L24 3L45 14.500z"/><circle class="lamp" cx="24" cy="3" r="3.300"/>` },
  week: { box: '0 0 64 62', top: 13, high: 42, art: id => `<clipPath id="${id}"><path d="M8 13V52a24 6 0 0 0 48 0V13a24 6 0 0 1-48 0z"/><path d="M8 13a24 6 0 0 1 48 0 24 6 0 0 1-48 0z"/></clipPath><path class="inside" d="M8 13V52a24 6 0 0 0 48 0V13z"/><g clip-path="url(#${id})"><g class="water"><rect x="8" y="13" width="48" height="60"/><rect class="shade" x="40" y="13" width="16" height="60"/>${WAVE(48, 8, 13)}</g></g><path class="shine" d="M14 20V50"/><path class="hoops" d="M8 25a24 6 0 0 0 48 0M8 37a24 6 0 0 0 48 0"/><path class="line" d="M8 13V52a24 6 0 0 0 48 0V13"/><ellipse class="lid" cx="32" cy="13" rx="24" ry="6"/><rect class="hatch" x="28" y="4" width="8" height="6" rx="1.500"/><circle class="lamp" cx="32" cy="3.500" r="3.500"/>` },
};
let made = 0;

class Tank {
  readonly root = el('i', 'tank');
  private readonly water: SVGElement;
  private readonly high: number;
  constructor(kind: Kind) {
    const { box, art, high } = DRAWN[kind];
    this.high = high;
    this.root.innerHTML = `<svg viewBox="${box}" aria-hidden="true">${art(`tank-${made++}`)}</svg>`;
    this.water = this.root.querySelector('.water')!;
  }
  fill(left: number): void {
    this.root.className = 'tank ' + stateOf(left);
    this.water.style.transform = `translateY(${((1 - left / 100) * this.high).toFixed(2)}px)`;
  }
}

export class Tanks {
  readonly chip = el('button', 'tanks-chip');
  private readonly card = el('aside', 'city-card tanks');
  private readonly note = el('p', 'note');
  private readonly parts: Record<Kind, { small: Tank; large: Tank; share: HTMLElement; chip: HTMLElement; row: HTMLElement; head: HTMLElement; when: HTMLElement }>;
  private readonly opened: () => void;
  private limits?: Limits | undefined;
  private shown = '';
  private open = false;

  // opened: the other cards have to go, as they lie at the same place.
  constructor(page: HTMLElement, opened: () => void) {
    this.opened = opened;
    const make = (kind: Kind) => {
      const small = new Tank(kind), large = new Tank(kind), share = el('b'), head = el('h3'), when = el('p');
      return { small, large, share, head, when, chip: el('span', '', small.root, el('span', 'says', share, el('small', '', kind === 'hours' ? '5 hours' : 'this week'))), row: el('div', 'row', large.root, el('div', '', head, when)) };
    };
    this.parts = { hours: make('hours'), week: make('week') };
    this.chip.type = 'button'; this.chip.title = 'What is left of your Claude plan (L)'; this.chip.hidden = true;
    this.chip.setAttribute('aria-expanded', 'false');
    this.chip.append(...KINDS.map(k => this.parts[k].chip));
    this.chip.addEventListener('click', e => { if (e.detail) this.chip.blur(); this.toggle(); });
    this.card.hidden = true;
    this.card.setAttribute('aria-label', 'Your Claude plan');
    this.card.append(el('h2', '', 'Your Claude plan'), ...KINDS.map(k => this.parts[k].row), this.note, button('close', 'Close', 'Esc', () => this.toggle(false), true));
    page.append(this.card);
  }
  destroy(): void { this.card.remove(); }

  tell(limits: Limits | undefined): void { this.limits = limits; this.tick(); }

  get isOpen(): boolean { return this.open; }
  toggle(on = !this.open): void {
    if (on === this.open || (on && this.chip.hidden)) return;
    if (on) this.opened();
    const held = (on ? this.chip : this.card).contains(document.activeElement);
    this.open = on;
    this.card.hidden = !on;
    this.chip.setAttribute('aria-expanded', String(on));
    if (held) (on ? this.card.querySelector<HTMLElement>('.only')! : this.chip).focus({ preventScroll: true });
  }

  tick(now = Date.now()): void {
    const { limits } = this, key = JSON.stringify([limits, Math.floor(now / MIN)]);
    if (key === this.shown) return;
    this.shown = key;
    const said: string[] = [];
    for (const k of KINDS) {
      const l = limits?.[k], p = this.parts[k];
      p.chip.hidden = p.row.hidden = !l;
      if (!l) continue;
      const left = leftOf(l, now);
      p.small.fill(left); p.large.fill(left);
      p.share.textContent = left + '%';
      p.head.textContent = `${left}% left ${k === 'hours' ? 'for 5 hours' : 'this week'}`;
      p.when.textContent = fullAgain(l, now);
      said.push(p.head.textContent);
    }
    this.chip.hidden = !said.length;
    if (!said.length) { this.toggle(false); return; }
    this.chip.setAttribute('aria-label', 'Your Claude plan: ' + said.join(', '));
    const old = now - limits!.at;
    this.note.textContent = old < OLD ? 'Told with the last answer of an agent here.' : `From ${ago(limits!.at, now)}. An answer of an agent here brings the newest numbers.`;
  }
}
