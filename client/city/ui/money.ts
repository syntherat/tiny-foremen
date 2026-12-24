// The city's savings: a small button at the top right, and the card with the day's books that a click
// opens under it (docs/money.md). It only shows them.
import { booksOf, COSTS, dayOf, INCOME, perEdit, type Books, type Cost, type Day, type Income } from '../../../shared/city/money.ts';
import type { CityView } from '../../../shared/city/view.ts';
import { button, el, icon } from './parts.ts';

const WORDS: Record<Income | Cost, string> = { homes: 'Homes', shops: 'Shops, offices', industry: 'Industry', trade: 'Trade',
  transport: 'Transport', care: 'Health, safety', schools: 'Schools', power: 'Power, water', upkeep: 'Upkeep' };
const STAYS = 120e3; // ms after the last job until nobody works: agents think between two edits
const GROWS = 380, SHUT = 1.5; // ms to become the card; how much faster it goes back
const coins = (n: number) => Math.round(n).toLocaleString('en-US');

// What the card says under the savings: the amount, if any, and the words after it.
export function saying(each: number, idle: boolean, guessed: boolean): [string, string] {
  if (guessed) return ['', 'An estimate: edits don\'t add to it yet.'];
  return idle ? ['', 'Nobody is working. Your savings wait.'] : ['+' + coins(each), ' with every edit'];
}

// Each hour's income up and costs down, bright as far as the day has come.
function chart(bars: Day['bars'], hour: number): Element {
  const top = Math.max(1, ...bars.flatMap(b => [b.income, b.costs])), holder = el('div');
  const all = bars.map((b, h) => { const up = b.income / top * 34, down = b.costs / top * 34, x = h * 11 + 0.5;
    return `<rect class="in" x="${x}" y="${36 - up}" width="8" height="${up}" rx="1.5"/><rect class="out" x="${x}" y="38" width="8" height="${down}" rx="1.5"/>`; }).join('');
  holder.innerHTML = `<svg viewBox="0 0 264 74" preserveAspectRatio="none" aria-hidden="true"><clipPath id="day-so-far"><rect width="${hour * 11}" height="74"/></clipPath><g opacity=".25">${all}</g><g clip-path="url(#day-so-far)">${all}</g><path d="M${hour * 11} 0V74"/></svg>`;
  return holder.firstElementChild!;
}

export class Money {
  readonly chip = el('button', 'money-chip');
  private readonly card = el('aside', 'city-card money');
  private readonly amount = el('span');
  private readonly body = el('div', 'books');
  private view?: CityView;
  private books?: Books;
  private shown = '';
  private open = false;
  private back = false; // the button gets the focus again once it's there
  private moves: Animation[] = [];
  private last?: [hour: number, busy: boolean];
  private worked = -Infinity; // when somebody was last at a job
  private readonly opened: () => void;

  // opened: the other card has to go, as they lie at the same place.
  constructor(page: HTMLElement, opened: () => void) {
    this.opened = opened;
    this.chip.type = 'button'; this.chip.title = 'City savings (B)'; this.chip.hidden = true;
    this.chip.setAttribute('aria-expanded', 'false');
    this.chip.append(el('i', 'coin'), this.amount, icon('down'));
    this.chip.addEventListener('click', e => { if (e.detail) this.chip.blur(); this.toggle(); });
    this.card.hidden = true;
    this.card.setAttribute('aria-label', 'City savings');
    this.card.append(this.body, button('close', 'Close', 'Esc', () => this.toggle(false)));
    page.append(this.card);
  }
  destroy(): void { this.card.remove(); }

  get isOpen(): boolean { return this.open; }
  toggle(on = !this.open): void {
    if (on === this.open || (on && this.chip.hidden)) return;
    if (on) this.opened();
    const held = (on ? this.chip : this.card).contains(document.activeElement);
    this.open = on;
    this.chip.setAttribute('aria-expanded', String(on));
    if (on && this.card.hidden) { this.card.hidden = false; this.redraw(); this.place(); }
    this.chip.style.visibility = 'hidden'; // it is the card now
    this.morph();
    if (held) { if (on) this.card.querySelector<HTMLElement>('.only')!.focus({ preventScroll: true }); else if (this.card.hidden) this.chip.focus(); else this.back = true; }
  }

  // The card hangs where the button is, or under the bar where it would lie over the tools or the tanks.
  private place(): void {
    const page = this.card.parentElement!.getBoundingClientRect(), chip = this.chip.getBoundingClientRect(), others = ['.city-tools', '.tanks-chip'].map(q => this.card.parentElement!.querySelector(q)?.getBoundingClientRect());
    const left = page.right - parseFloat(getComputedStyle(this.card).right) - this.card.offsetWidth, over = others.some(o => o?.width && left < o.right + 12 && chip.top < o.bottom);
    if (over) this.card.style.removeProperty('--top'); else this.card.style.setProperty('--top', `${Math.round(chip.top - page.top)}px`);
  }

  // The button grows into the card, its amount into the headline, and back. Turned round halfway, it goes back from there.
  private morph(): void {
    if (this.moves.length) { for (const m of this.moves) m.updatePlaybackRate(this.open ? 1 : -SHUT); return; }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return this.settled();
    const chip = this.chip.getBoundingClientRect(), card = this.card.getBoundingClientRect(), head = this.card.querySelector('h2')!, h2 = head.getBoundingClientRect(), coin = this.chip.querySelector('.coin')!.getBoundingClientRect();
    const paper = getComputedStyle(this.card).backgroundColor, dark = getComputedStyle(this.chip).backgroundColor, ink = getComputedStyle(head).color, timing = { duration: GROWS, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'both' as const };
    this.moves = [
      this.card.animate([
        { clipPath: `inset(${chip.top - card.top}px ${card.right - chip.right}px ${card.bottom - chip.bottom}px ${chip.left - card.left}px round 9px)`, backgroundColor: dark },
        { backgroundColor: paper, offset: 0.5 }, { clipPath: 'inset(0px 0px 0px 0px round 12px)', offset: 0.85 }, { clipPath: 'inset(-20px -20px -20px -20px round 12px)', backgroundColor: paper }], timing),
      this.card.animate([{ opacity: 0 }, { opacity: 0, offset: 0.85 }, { opacity: 1 }], { ...timing, pseudoElement: '::before' }),
      head.animate([{ transform: `translate(${coin.left - h2.left}px, ${(coin.top + coin.bottom - h2.top - h2.bottom) / 2}px) scale(${17 / 29})`, color: '#fff' }, { color: ink, offset: 0.5 }, { transform: 'none', color: ink }], timing),
      ...[...this.card.querySelectorAll('header p, .books > :not(header), .only')].map(e => e.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], timing)),
    ];
    const [first] = this.moves;
    if (!this.open) for (const m of this.moves) { m.currentTime = GROWS; m.updatePlaybackRate(-SHUT); }
    first!.onfinish = () => { this.settled(); };
  }
  private settled(): void {
    for (const m of this.moves) m.cancel();
    this.moves = [];
    this.card.hidden = !this.open;
    this.chip.style.visibility = this.open ? 'hidden' : '';
    if (this.back && !this.open) this.chip.focus();
    this.back = false;
  }

  // Every moment: drawn again only when a minute has passed, or something changed.
  tick(view: CityView, hour: number, busy: boolean, now = Date.now()): void {
    if (view.savings === undefined) return; // from a server of before
    this.last = [hour, busy];
    if (this.moves.length) return; // nothing is replaced while it moves
    if (this.open) this.place();
    if (busy || (this.view && view.savings > this.view.savings)) this.worked = now;
    if (view !== this.view) { this.view = view; this.books = booksOf(view); }
    const idle = now - this.worked > STAYS, minute = Math.floor(hour * 60), key = `${view.savings}/${view.guessed}` + (this.isOpen ? `/${minute}/${idle}/${JSON.stringify(this.books)}` : '');
    if (key === this.shown) return;
    this.shown = key;
    this.chip.hidden = false;
    this.amount.textContent = coins(view.savings);
    this.chip.setAttribute('aria-label', `City savings: ${coins(view.savings)}`);
    if (this.isOpen) this.fill(view, this.books!, minute, idle);
  }

  private redraw(): void { this.shown = ''; if (this.view && this.last) this.tick(this.view, ...this.last); }

  private fill(view: CityView, books: Books, minute: number, idle: boolean): void {
    const day = dayOf(books, minute / 60), most = Math.max(1, ...Object.values(day.rows)), left = day.income - day.costs, [plus, words] = saying(perEdit(books), idle, !!view.guessed);
    const sum = (name: string, n: number) => el('div', 'sum', el('dt', '', name), el('dd', '', coins(n)));
    const rows = (keys: readonly (Income | Cost)[], side: 'in' | 'out') => keys.map(k => {
      const bar = el('i', side);
      bar.style.width = `${day.rows[k] / most * 100}%`;
      return el('div', '', el('dt', '', WORDS[k]), el('dd', 'bar', bar), el('dd', '', coins(day.rows[k])));
    });
    const clock = `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`, scrolled = this.body.querySelector('dl')?.scrollTop ?? 0;
    const list = el('dl', '', sum('Comes in', day.income), ...rows(INCOME, 'in'), sum('Goes out', day.costs), ...rows(COSTS, 'out'));
    this.body.replaceChildren(
      el('header', '', el('p', '', 'City savings'), el('h2', '', el('i', 'coin'), coins(view.savings))),
      el('p', 'say', ...plus ? [el('b', '', plus)] : [], words),
      chart(day.bars, minute / 60), el('div', 'hours', el('span', '', '0:00'), el('span', '', `Today until ${clock}`), el('span', '', '24:00')),
      list, el('div', 'left', el('span', '', 'Left over so far'), el('span', left < 0 ? 'less' : '', `${left < 0 ? '-' : '+'}${coins(Math.abs(left))}`)));
    list.scrollTop = scrolled;
  }
}
