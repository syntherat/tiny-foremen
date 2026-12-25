// One terminal on the page: it draws what the server's terminal shows and sends what is typed (docs/terminal.md).
// Loaded with the first terminal that is opened.
import { visit } from '../../editor.ts';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { TOUCH, WINDOWS } from '../../device.ts';
import { el } from './parts.ts';
import { TERMINAL_PATH, type FromPage, type ToPage } from '../../../shared/terminal.ts';

const AGAIN = 1000; // ms before a lost line is tried again
const LINE = 4000; //  codes from here on: the server says no, trying again won't help
const COLOURS = {
  background: '#16171c', foreground: '#dcdcdc', cursor: '#ffd23c', cursorAccent: '#16171c', selectionBackground: '#4d5468',
  black: '#24262e', red: '#f0716a', green: '#6cc58a', yellow: '#ffd23c', blue: '#6aaef0', magenta: '#c99bf0', cyan: '#64c8c8', white: '#dcdcdc',
  brightBlack: '#8d8f99', brightRed: '#ff918a', brightGreen: '#8fdfa8', brightYellow: '#ffe07a', brightBlue: '#94c8ff', brightMagenta: '#dcbcff', brightCyan: '#8fe3e3', brightWhite: '#ffffff',
};

// Only web pages, never the other kinds of links a program could print.
const follow = (_: MouseEvent, link: string) => { if (/^https?:\/\//i.test(link)) visit(link); };

export class TerminalView {
  private readonly term = new Terminal({ fontFamily: 'Menlo, Consolas, "DejaVu Sans Mono", monospace', fontSize: TOUCH ? 12 : 13, lineHeight: 1.15, scrollback: 3000, theme: COLOURS, linkHandler: { activate: follow }, macOptionIsMeta: true });
  private readonly fit = new FitAddon();
  private readonly watch: ResizeObserver;
  private readonly holder: HTMLElement;
  private readonly key: string;
  private readonly id: string;
  private line?: WebSocket;
  private again = 0;
  private gone = false;
  private drawn = false;
  private over = false; // the program has ended

  constructor(holder: HTMLElement, key: string, id: string) {
    this.holder = holder; this.key = key; this.id = id;
    this.term.loadAddon(this.fit);
    this.term.loadAddon(new WebLinksAddon(follow));
    this.term.open(holder);
    if (TOUCH) this.keys(holder);
    this.term.onData(data => this.send({ type: 'input', data }));
    // What a program asks its terminal (what it is, where the cursor is) the server answers: each page would do it again.
    for (const asked of [{ final: 'c' }, { prefix: '>', final: 'c' }, { final: 'n' }, { prefix: '?', final: 'n' }, { intermediates: '$', final: 'p' }, { prefix: '?', intermediates: '$', final: 'p' }]) this.term.parser.registerCsiHandler(asked, () => true);
    this.term.parser.registerDcsHandler({ intermediates: '$', final: 'q' }, () => true);
    // Shift and Enter: a new line, as Claude Code knows it from other terminals.
    this.term.attachCustomKeyEventHandler(e => {
      if (WINDOWS && this.copies(e)) return false; // the browser's own then
      if (e.key !== 'Enter' || !e.shiftKey) return true;
      if (e.type === 'keydown') this.send({ type: 'input', data: '\x1b\r' });
      e.preventDefault();
      return false;
    });
    this.watch = new ResizeObserver(() => this.fill());
    this.watch.observe(holder);
    this.term.textarea!.addEventListener('focus', () => this.fill()); // the page in use says how big it is, if there are several
    this.call();
  }

  // Copying and pasting have no key of their own on Windows: as in its own terminal, Ctrl and V pastes, and Ctrl and C copies what is
  // marked. With nothing marked it goes to Claude Code.
  private copies(e: KeyboardEvent): boolean {
    if (!e.ctrlKey || e.shiftKey || e.altKey) return false;
    if (e.key.toLowerCase() === 'v') return true;
    if (e.key.toLowerCase() !== 'c' || !this.term.hasSelection()) return false;
    if (e.type === 'keydown') setTimeout(() => this.term.clearSelection());
    return true;
  }

  // What Claude Code needs and a phone's keyboard hasn't got. They leave the keyboard as it is, up or down.
  private keys(holder: HTMLElement): void {
    const arrow = (way: string) => () => (this.term.modes.applicationCursorKeysMode ? '\x1bO' : '\x1b[') + way;
    const keys: [string, string, () => string][] = [['Esc', 'Escape', () => '\x1b'], ['Mode', 'Shift and Tab: how much Claude asks', () => '\x1b[Z'], ['\u2190', 'Left', arrow('D')], ['\u2191', 'Up', arrow('A')], ['\u2193', 'Down', arrow('B')], ['\u2192', 'Right', arrow('C')], ['Enter', 'Enter', () => '\r'], ['New line', 'A new line', () => '\x1b\r'], ['Tab', 'Tab', () => '\t'], ['Ctrl C', 'Control and C', () => '\x03']];
    const row = el('div', 'work-keys', ...keys.map(([words, title, code]) => {
      const b = el('button', '', words);
      b.type = 'button'; b.setAttribute('aria-label', title);
      b.onpointerdown = e => e.preventDefault(); // or the keyboard goes
      b.onclick = () => this.send({ type: 'input', data: code() });
      return b;
    }));
    row.setAttribute('role', 'toolbar'); row.setAttribute('aria-label', 'Keys');
    holder.after(row);
  }

  focus(): void { this.term.focus(); }
  destroy(): void { this.gone = true; clearTimeout(this.again); this.watch.disconnect(); this.line?.close(); this.term.dispose(); }

  // Only asks for the size: the page takes it when the server says so, at its place in the text (Terminals.resize).
  private fill(): void {
    if (!this.drawn || this.holder.clientWidth <= 60) return;
    if (this.over) { this.fit.fit(); return; } // nothing comes any more
    const size = this.fit.proposeDimensions();
    if (size) this.send({ type: 'size', cols: size.cols, rows: size.rows });
  }
  private send(m: FromPage): void { if (this.line?.readyState === WebSocket.OPEN) this.line.send(JSON.stringify(m)); }

  private call(): void {
    const line = this.line = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${TERMINAL_PATH}`);
    line.onopen = () => this.send({ type: 'hello', key: this.key, id: this.id });
    line.onmessage = message => {
      const m = JSON.parse(message.data as string) as ToPage;
      if (m.type === 'output') this.term.write(m.data);
      else if (m.type === 'end') { this.over = true; this.term.options.cursorBlink = false; }
      else {
        const take = () => { if (!this.gone) this.term.resize(m.cols, m.rows); }; // once all that came before is drawn
        if (m.type === 'size') { this.term.write('', take); return; }
        this.drawn = this.over = false;
        this.term.write('\x1bc', take); // wiped in the text itself: what waits to be drawn is in the new screen already
        this.term.write(m.data, () => { if (this.gone) return; this.drawn = true; this.fill(); });
      }
    };
    line.onclose = e => { if (!this.gone && e.code < LINE) this.again = window.setTimeout(() => this.call(), AGAIN); };
  }
}
