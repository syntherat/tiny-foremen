// The agents you can talk to (docs/terminal.md): a card for each session at work, a button for a new one, and beside the
// city a panel with the real Claude Code of one of them. The panel is shut until somebody opens it.
import type { ChatPart, ChatRow } from '../../../shared/chats.ts';
import type { Limits, TerminalState } from '../../../shared/terminal.ts';
import { SMALL, TOUCH, WINDOWS } from '../../device.ts';
import { EDITOR, editor, onEditor, tellEditor } from '../../editor.ts';
import { api } from '../../projects.ts';
import { ask, onKey, terminalKey } from '../../terminalKey.ts';
import { cardsOf, session, STATE, type Card, type Person } from './crewCards.ts';
import { button, el, icon, inkOn } from './parts.ts';
import { ChatView } from './chatView.ts';
import type { Sides } from './sides.ts';
import type { TerminalView } from './terminalView.ts';

const STEP = 40; // pixels wider or narrower by keyboard
const EVERY = 400; //                       ms between looks at who is there
const MOST = 6, FEW = 4; //                 cards, and on a phone
const [INSTALL, WHERE] = WINDOWS ? ['irm https://claude.ai/install.ps1 | iex', 'PowerShell'] : ['curl -fsSL https://claude.ai/install.sh | bash', 'the Terminal app'];

export const OWN = 'npx tiny-foremen'; // what the demo sends people to

export class Work {
  readonly toggle = button('terminal', 'Terminal', 'A', () => this.show(!this.open));
  readonly another = button('plus', 'New agent', '', () => void this.start()); // the same as `fresh`, for a phone's bar
  told = (): void => {}; // something here is another way now
  private readonly sides: Sides;
  private readonly page: HTMLElement;
  private readonly look: () => Person[];
  private readonly goTo: (agent: string) => void;
  private readonly crew = el('nav', 'city-crew');
  private readonly fresh = button('plus', 'New agent', '', () => void this.start());
  private readonly panel = el('aside', 'city-ui work-panel');
  private readonly head = el('header');
  private readonly body = el('div', 'work-body');
  private state: TerminalState | undefined;
  private get open(): boolean { return this.sides.isOpen('right'); }
  private old: { id: string; title: string; gone?: boolean } | undefined; // the chat that is being read, if it has no card
  private chosen = '';
  private view: { id: string; screen?: TerminalView; chat?: ChatView; foot?: HTMLElement } | undefined;
  private listed = '';
  private headed = '';
  private said = '';
  private sure = 0;

  constructor(page: HTMLElement, sides: Sides, look: () => Person[], goTo: (agent: string) => void) {
    this.page = page; this.sides = sides; this.look = look; this.goTo = goTo;
    this.crew.setAttribute('aria-label', 'Agents');
    this.fresh.classList.add('new-agent'); this.another.classList.add('phone', 'first'); this.toggle.classList.add('first');
    this.panel.setAttribute('aria-label', 'Terminal');
    this.toggle.hidden = this.fresh.hidden = this.another.hidden = true;
    this.toggle.setAttribute('aria-pressed', 'false');
    this.panel.append(this.handle(), this.head, this.body);
    for (const kind of ['keydown', 'keyup', 'keypress'] as const) this.panel.addEventListener(kind, e => {
      e.stopPropagation(); // they are not for the city
      if (kind !== 'keydown' || e.key !== 'Escape' || (e.target as Element).closest('.xterm')) return; // there it is Claude Code's
      this.show(false);
      if (sides.isOpen('left')) sides.focus('left');
    });
    page.append(this.crew, this.fresh); page.after(this.panel);
    addEventListener('keydown', e => { if (e.key.toLowerCase() === 'a' && !e.metaKey && !e.ctrlKey && !e.altKey && !this.toggle.hidden && !page.querySelector('.city-sheet') && !(e.target instanceof HTMLElement && e.target.matches('input, textarea, select'))) { e.preventDefault(); this.show(!this.open); } });
    sides.add('right', this.panel, () => { this.toggle.setAttribute('aria-pressed', String(this.open)); this.tick(); this.draw(); if (!this.open) this.toggle.blur(); else if (this.view?.screen || !document.activeElement?.closest('.chats-panel')) this.focus(); }, () => this.focus());
    onKey(() => void this.renew());
    onEditor(() => { this.tick(); this.draw(); });
    setInterval(() => this.tick(), EVERY);
    void this.renew();
  }

  // Is this agent's terminal here? Then it opens. Another one is shown if the panel is open anyway.
  pick(agent: string): void { const id = session(agent); if (this.inEditor(id)) return; if (this.open || this.state?.terminals.some(t => t.id === id)) { this.chosen = id; this.old = undefined; this.show(true); } }

  // In a terminal of the editor this page is open in: that one is shown.
  private inEditor(id: string): boolean { const there = editor.ids.includes(id); if (there) tellEditor({ type: 'show', id }); return there; }

  // A chat from the list (chats.ts): its terminal if it runs here, else what was said in it.
  read(c: ChatRow): void {
    const card = this.cards().find(k => k.id === c.id);
    this.chosen = c.id; this.old = { id: c.id, title: c.title, gone: !!c.gone };
    if (card) this.goTo(c.id + ':main');
    this.show(true);
  }
  get reading(): string { return this.open ? this.chosen : ''; }
  get limits(): Limits | undefined { return this.state?.limits; }
  get works(): boolean { return !!this.state; }
  get unlocked(): boolean { return !!this.state?.open; }
  get demo(): boolean { return this.state?.problem === 'demo'; } // `tiny-foremen demo` (docs/installation.md#the-demo)
  get mayPhone(): boolean { return this.unlocked && !this.state?.phone && !this.demo; } // it is let in from the computer
  // What a page without the key says. A phone gets it by scanning, not by a link opened on the computer.
  locked(): [string, ...HTMLElement[]] {
    return this.state?.phone ? ['Scan the code again: on your computer, open the plan drawer, then "On your phone".'] : ['Tiny Foremen opens a link with the key in your browser. You need it once in each browser.', button('key', 'Unlock', '', () => this.unlock())];
  }
  private unlock(): void { void this.post('/key').catch(() => {}); }

  // What runs, asked again whenever the server says it changed.
  async renew(): Promise<void> {
    try {
      this.state = await ask<TerminalState>(api('/api/terminals'));
      if (!Array.isArray(this.state.terminals)) this.state = undefined;
    } catch { this.state = undefined; } // a server from before there were terminals, or none
    this.toggle.hidden = this.fresh.hidden = this.another.hidden = !this.state;
    this.page.classList.toggle('has-crew', !!this.state);
    this.tick(); this.draw(); this.told();
  }

  private post(path: string, body: object = {}): Promise<{ id?: string }> { return ask(api('/api/terminals' + path), body); }

  private starting = false;
  // A new agent, or an old chat carried on, in a copy if it is still open somewhere else.
  private async start(old?: { chat: string; copy: boolean }): Promise<void> {
    if (EDITOR && this.state?.open && this.state.problem !== 'no-claude') { tellEditor({ type: 'start', ...old }); return; }
    this.show(true);
    if (this.starting || !this.state?.open || this.state.problem) return; // the panel says what is missing
    this.starting = true;
    try {
      const { id } = await this.post('', old);
      this.chosen = id!; this.old = undefined;
      await this.renew();
    } catch (err) { this.message('It could not be started', (err as Error).message); } finally { this.starting = false; }
  }

  private async stop(id: string): Promise<void> {
    await this.post('/close', { id }).catch(() => {});
    if (this.chosen === id) this.chosen = '';
    await this.renew();
  }

  show(on: boolean): void {
    if (!this.state) return;
    if (on === this.open) { this.tick(); this.draw(); if (on) this.view?.screen?.focus(); } else this.sides.show('right', on);
  }

  private focus(): void {
    const { view } = this, part = view?.chat?.root ?? this.body.querySelector<HTMLElement>('button');
    if (view?.screen) view.screen.focus(); else part?.focus({ preventScroll: true });
  }

  private handle(): HTMLElement {
    const bar = el('i', 'work-handle');
    bar.title = 'Pull to make it wider';
    bar.tabIndex = 0; bar.setAttribute('role', 'separator'); bar.setAttribute('aria-orientation', 'vertical'); bar.setAttribute('aria-label', 'Width of the panel: arrow keys left and right');
    bar.onkeydown = e => { const by = e.key === 'ArrowLeft' ? STEP : e.key === 'ArrowRight' ? -STEP : 0; if (by) { e.preventDefault(); this.sides.wider(by); } };
    bar.onpointerdown = e => { bar.setPointerCapture(e.pointerId); };
    bar.onpointermove = e => { if (bar.hasPointerCapture(e.pointerId)) this.sides.widen(innerWidth - e.clientX); };
    bar.onpointerup = () => this.sides.keep();
    return bar;
  }

  // ---------- who is there ----------

  cards(): Card[] { return cardsOf(this.look(), this.state?.terminals ?? []); }

  private tick(): void {
    const cards = this.state ? this.cards() : [], most = matchMedia(SMALL).matches ? FEW : MOST, key = JSON.stringify([cards, most, this.chosen, this.open]);
    if (key === this.listed) return;
    this.listed = key;
    this.told();
    this.page.style.setProperty('--crew', cards.length ? '68px' : '0px');
    this.crew.replaceChildren(...cards.slice(0, most).map(c => {
      const b = el('button', `crew-card ${c.state}`, letter(c), el('em'));
      b.type = 'button'; b.title = `${c.name}: ${STATE[c.state]}${c.title ? `\n${c.title}` : ''}`;
      b.setAttribute('aria-label', `${c.name}, ${STATE[c.state]}`); b.setAttribute('aria-pressed', String(this.open && this.chosen === c.id));
      b.onclick = () => { if (this.inEditor(c.id)) { this.goTo(c.id + ':main'); return; } if (this.open && this.chosen === c.id) { this.show(false); return; } this.chosen = c.id; this.old = undefined; this.goTo(c.id + ':main'); this.show(true); };
      return b;
    }), ...cards.length > most ? [el('small', '', `+${cards.length - most}`)] : []);
    if (this.open) this.draw();
  }

  // ---------- the panel ----------

  private draw(): void {
    if (!this.open || !this.state) return;
    const { state } = this, cards = this.cards(), mine = cards.filter(c => c.here);
    if (this.old?.id !== this.chosen && !cards.some(c => c.id === this.chosen)) this.chosen = mine[0]?.id ?? '';
    const card = cards.find(c => c.id === this.chosen), old = this.old?.id === this.chosen ? this.old : undefined;
    this.heading(card, old?.title);
    if (card?.here && state.open) { void this.terminal(card.id); return; }
    if (this.demo) this.message('This is the demo', 'Its crew only pretends, so there is nothing to type to. In a project of your own this is the real Claude Code. In its folder, run:', el('code', '', OWN));
    else if (!state.open) this.message('Typing is locked', ...this.locked());
    else if (card || old) this.chat(this.chosen, card, old);
    else if (state.problem === 'no-terminal' && !EDITOR) this.message('No terminal on this computer', 'The part that runs it is missing or does not work here. Run "npm install" again, then restart Tiny Foremen.');
    else if (state.problem === 'no-claude') this.message('Claude Code is not installed yet', `The terminal needs the claude command. Run this once in ${WHERE}:`, el('code', '', INSTALL), button('check', 'I installed it', '', () => void this.renew()));
    else this.message('No agent here yet', `A new agent is a real Claude Code in this project. You type to it ${EDITOR ? `in ${editor.editor}'s own terminal` : 'here'}, and it walks into the city.`, button('plus', 'New agent', '', () => void this.start()));
  }

  private heading(card: Card | undefined, old = ''): void {
    const key = JSON.stringify([card, old, this.sure]);
    if (key === this.headed) return;
    this.headed = key;
    const stop = card?.here && this.state?.open ? [button('close', card.state === 'ended' ? 'Put away' : this.sure ? 'Really stop it?' : 'Stop agent', '', () => {
      if (card.state === 'ended' || this.sure) { clearTimeout(this.sure); this.sure = 0; void this.stop(card.id); return; }
      this.sure = window.setTimeout(() => { this.sure = 0; this.draw(); }, 4000); // asked twice: it may be in the middle of something
      this.draw();
    }, false)] : [];
    for (const b of stop) b.classList.add('stop');
    this.head.replaceChildren(...card ? [letter(card), el('div', '', el('b', '', (card.here ? card.title : old) || card.title || card.name), el('small', '', `${card.name}, ${STATE[card.state]}`))] : old ? [el('i', 'crew-letter old', icon('chat')), el('div', '', el('b', '', old), el('small', '', 'An earlier chat'))] : [el('div', '', el('b', '', 'Terminal'))], ...stop, button('right2', 'Close the panel (F6: to the next part)', 'A', () => this.show(false), true));
  }

  private message(title: string, text: string, ...more: HTMLElement[]): void {
    const key = title + text;
    if (key === this.said) return;
    this.drop();
    this.said = key;
    this.body.replaceChildren(el('div', 'work-says', el('h2', '', title), el('p', '', text), ...more));
  }

  private drop(): void { this.view?.screen?.destroy(); this.view?.chat?.destroy(); this.view = undefined; this.said = ''; }

  // What was said in it, and under that how to go on with it.
  private chat(id: string, card: Card | undefined, old: { gone?: boolean } | undefined): void {
    const problem = EDITOR && this.state!.problem === 'no-terminal' ? undefined : this.state!.problem, foot = this.view?.foot ?? el('footer', 'chat-foot'), key = `${id}/${!!card}/${!!old?.gone}/${problem ?? ''}/${editor.ids.includes(id)}`;
    if (foot.dataset.key !== key) {
      foot.dataset.key = key;
      const go = (words: string, copy: boolean) => button('terminal', words, '', () => void this.start({ chat: id, copy }));
      foot.replaceChildren(...problem ? [el('p', '', problem === 'no-claude' ? 'To carry on here, install Claude Code: "New agent" says how.' : 'It can only be read: there is no terminal on this computer.')]
        : old?.gone ? [el('p', '', 'The folder it ran in is gone, so it can only be read.')]
        : editor.ids.includes(id) ? [el('p', '', `It runs in a terminal of ${editor.editor}.`), button('terminal', 'Show it', '', () => tellEditor({ type: 'show', id }))]
        : card ? [el('p', '', 'It is open in the Claude app, an editor or another window. Type to it there, or go on in a copy here.'), go('Go on in a copy', true)]
        : [go('Carry on here', false)]);
    }
    if (this.view?.id === 'chat:' + id) return;
    this.drop();
    const chat = new ChatView(before => ask<ChatPart>(`${api('/api/chats/read')}&id=${encodeURIComponent(id)}${before === undefined ? '' : `&before=${before}`}`), part => {
      if (this.chosen === id && (this.old?.id !== id || this.old.title !== part.title || !!this.old.gone !== !!part.gone)) { this.old = { id, title: part.title, gone: !!part.gone }; this.draw(); }
    });
    this.view = { id: 'chat:' + id, chat, foot };
    this.body.replaceChildren(chat.root, foot);
  }

  private async terminal(id: string): Promise<void> {
    if (this.view?.id === id) return;
    this.drop();
    const view: NonNullable<Work['view']> = this.view = { id }, holder = el('div', 'work-screen');
    this.body.replaceChildren(holder);
    const { TerminalView } = await import('./terminalView.ts');
    if (this.view !== view) return;
    view.screen = new TerminalView(holder, terminalKey(), id);
    if (!TOUCH) view.screen.focus(); // on a phone that opens the keyboard: a tap does
  }
}

export function letter(c: Card): HTMLElement {
  const i = el('i', 'crew-letter', c.name === 'New agent' ? icon('plus') : c.name[0]!.toUpperCase());
  i.style.background = c.colour; i.style.color = inkOn(c.colour);
  return i;
}
