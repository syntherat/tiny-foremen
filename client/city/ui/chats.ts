// The chats of this project, on the left (docs/chats.md): newest first, a search over all that was said in them, and a click opens
// one on the right (work.ts). Shut until somebody opens it.
import type { ChatList, ChatRow } from '../../../shared/chats.ts';
import { api } from '../../projects.ts';
import { ask } from '../../terminalKey.ts';
import { ago } from './chatTime.ts';
import { STATE, type Card } from './crewCards.ts';
import { button, count, el, icon } from './parts.ts';
import type { Sides } from './sides.ts';
import { letter, type Work } from './work.ts';

const EVERY = 5000, TYPED = 180; // ms between looks while it is open, and after the last letter of a search
const DAY = 864e5;

export class Chats {
  readonly toggle = button('chat', 'Chats', 'H', () => this.show(!this.sides.isOpen('left')));
  private readonly sides: Sides;
  private readonly work: Work;
  private readonly field = el('input');
  private readonly rows = el('div', 'chat-rows');
  private readonly foot = el('footer');
  private list: ChatList | undefined;
  private problem = '';
  private all = false;
  private asked = 0;
  private typing = 0;
  private drawn = '';

  constructor(page: HTMLElement, sides: Sides, work: Work) {
    this.sides = sides; this.work = work;
    const { field } = this, panel = el('aside', 'city-ui chats-panel', el('header', '', el('label', 'search', icon('find'), field), button('left2', 'Close the chats', 'H', () => this.show(false), true)), this.rows, this.foot);
    panel.setAttribute('aria-label', 'Chats');
    field.type = 'search'; field.placeholder = 'Search chats'; field.setAttribute('aria-label', 'Search chats'); field.autocomplete = 'off'; field.spellcheck = false;
    field.oninput = () => { clearTimeout(this.typing); this.typing = window.setTimeout(() => void this.renew(), TYPED); };
    for (const kind of ['keydown', 'keyup', 'keypress'] as const) panel.addEventListener(kind, e => {
      e.stopPropagation(); // they are not for the city
      if (kind !== 'keydown') return;
      if (e.key === 'Escape') { if (field.value) { field.value = ''; void this.renew(); } else this.show(false); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') this.step(e);
    });
    page.before(panel);
    this.toggle.hidden = true;
    this.toggle.setAttribute('aria-pressed', 'false');
    sides.add('left', panel, () => {
      const on = sides.isOpen('left');
      this.toggle.setAttribute('aria-pressed', String(on));
      if (on) { void this.renew(); field.focus({ preventScroll: true }); } else this.toggle.blur();
    }, () => (this.rows.querySelector<HTMLElement>('[aria-pressed=true]') ?? field).focus({ preventScroll: true }));
    addEventListener('keydown', e => { if (e.key.toLowerCase() === 'h' && !e.metaKey && !e.ctrlKey && !e.altKey && !this.toggle.hidden && !page.querySelector('.city-sheet') && !(e.target instanceof HTMLElement && e.target.matches('input, textarea, select'))) { e.preventDefault(); this.show(!sides.isOpen('left')); } });
    setInterval(() => { if (sides.isOpen('left') && !document.hidden) void this.renew(); }, EVERY);
    work.told = () => { this.toggle.hidden = !work.works; if (sides.isOpen('left')) { if (work.unlocked && !this.list) void this.renew(); this.draw(); } };
  }

  private show(on: boolean): void { if (this.work.works) this.sides.show('left', on); }

  private async renew(): Promise<void> {
    const n = ++this.asked, find = this.field.value.trim();
    if (!this.work.unlocked) { this.draw(); return; }
    try {
      const list = await ask<ChatList>(`${api('/api/chats')}&find=${encodeURIComponent(find)}${this.all ? '&all=1' : ''}`);
      if (n !== this.asked) return; // another was asked since
      this.list = list; this.problem = '';
    } catch (err) { if (n !== this.asked) return; this.problem = (err as Error).message; }
    this.draw();
  }

  private step(e: KeyboardEvent): void {
    const all = [...this.rows.querySelectorAll<HTMLElement>('.chat-row')], at = all.indexOf(document.activeElement as HTMLElement), next = at + (e.key === 'ArrowDown' ? 1 : -1);
    e.preventDefault();
    if (next < 0) this.field.focus(); else all[Math.min(next, all.length - 1)]?.focus();
  }

  private draw(): void {
    const { list, work } = this, cards = new Map(work.cards().map(c => [c.id, c])), now = Date.now(), find = this.field.value.trim();
    const key = JSON.stringify([list, [...cards.values()], work.reading, this.problem, this.all, work.unlocked, Math.floor(now / 6e4), find]);
    if (key === this.drawn) return;
    this.drawn = key;
    const says = (title: string, text = '', ...more: HTMLElement[]) => { this.rows.replaceChildren(el('div', 'chats-say', el('b', '', title), ...text ? [el('p', '', text)] : [], ...more)); this.foot.replaceChildren(); };
    if (!work.unlocked) return says('The chats are locked', 'Tiny Foremen opens a link with the key in your browser. You need it once in each browser.', button('key', 'Unlock', '', () => work.unlock()));
    if (this.problem) return says('The chats could not be read', this.problem);
    if (!list) return says('Reading your chats...');
    const held = (document.activeElement as HTMLElement | null)?.dataset?.chat, groups = new Map<string, ChatRow[]>(), today = new Date().setHours(0, 0, 0, 0);
    for (const c of list.chats) {
      const when = find ? count(list.chats.length + list.more, 'chat') + ' found' : c.at >= today ? 'Today' : c.at >= today - DAY ? 'Yesterday' : c.at >= today - 6 * DAY ? 'This week' : 'Older';
      groups.set(when, [...groups.get(when) ?? [], c]);
    }
    const parts = [...groups].flatMap(([when, chats]) => [el('h3', '', when), ...chats.map(c => this.row(c, cards.get(c.id), now))]);
    if (list.more) parts.push(el('p', 'quiet', `${list.more} more: search for them`));
    if (parts.length) this.rows.replaceChildren(...parts);
    else says(find ? 'Nothing found' : 'No chats yet', find ? 'Every word you type has to be in the chat.' : 'What you say to Claude in this project is listed here.');
    if (held) this.rows.querySelector<HTMLElement>(`[data-chat="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
    const choice = (words: string, all: boolean) => { const b = el('button', '', words); b.type = 'button'; b.setAttribute('aria-pressed', String(this.all === all)); b.onclick = () => { this.all = all; void this.renew(); }; return b; };
    this.foot.replaceChildren(...list.others ? [choice('This account', false), choice('All accounts', true)] : []);
  }

  private row(c: ChatRow, card: Card | undefined, now: number): HTMLElement {
    const mark = card ? letter(card) : el('i', 'crew-letter old', icon('chat')), line = card ? STATE[card.state] : ago(c.at, now), h = c.hit;
    const b = el('button', `chat-row ${card?.state ?? ''}`, mark, el('span', '', el('b', '', c.title), h ? el('small', 'hit', h.text.slice(0, h.from), el('mark', '', h.text.slice(h.from, h.to)), h.text.slice(h.to)) : el('small', '', line)), ...card ? [el('em')] : []);
    b.type = 'button'; b.dataset.chat = c.id; b.title = `${c.title}\n${new Date(c.at).toLocaleString()}, you wrote ${count(c.asks, 'time')}`;
    b.setAttribute('aria-pressed', String(this.work.reading === c.id));
    b.onclick = () => this.work.read(c);
    return b;
  }
}
