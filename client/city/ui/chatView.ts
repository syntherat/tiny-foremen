// A conversation to read, in the panel on the right (docs/chats.md): what was said, and in between the steps Claude took.
import type { ChatItem, ChatPart } from '../../../shared/chats.ts';
import { button, count, el } from './parts.ts';

const AGAIN = 4000, FEW = 3; // ms between looks at one that goes on, and steps shown without folding them up
const NEAR = 60; //             pixels from its end that count as its end

export class ChatView {
  readonly root = el('div', 'chat-view');
  private readonly ask: (before?: number) => Promise<ChatPart>;
  private readonly told: (part: ChatPart) => void;
  private readonly timer: number;
  private items: ChatItem[] = [];
  private from = 0;
  private gone = false;

  // told: of what it is called, each time something came.
  constructor(ask: (before?: number) => Promise<ChatPart>, told: (part: ChatPart) => void) {
    this.ask = ask; this.told = told;
    this.root.tabIndex = 0;
    this.root.append(el('p', 'quiet', 'Reading it...'));
    void this.renew();
    this.timer = window.setInterval(() => { if (!document.hidden) void this.renew(); }, AGAIN);
  }
  destroy(): void { this.gone = true; clearInterval(this.timer); }

  private async renew(): Promise<void> {
    const part = await this.ask().catch(() => undefined);
    if (this.gone) return;
    if (!part) { if (!this.items.length) this.root.replaceChildren(el('p', 'quiet', 'It could not be read.')); return; }
    const end = this.from + this.items.length, now = part.from + part.items.length;
    this.told(part);
    if (this.items.length && now === end) return;
    const { root } = this, atEnd = !this.items.length || root.scrollHeight - root.scrollTop - root.clientHeight < NEAR, stay = root.scrollTop;
    if (!this.items.length || part.from > end || now < end) { this.items = part.items; this.from = part.from; } else this.items = [...this.items, ...part.items.slice(end - part.from)];
    this.draw();
    root.scrollTop = atEnd ? root.scrollHeight : stay;
  }

  private async earlier(): Promise<void> {
    const part = await this.ask(this.from).catch(() => undefined), { root } = this;
    if (!part || this.gone || part.from >= this.from) return;
    const below = root.scrollHeight - root.scrollTop;
    this.items = [...part.items.slice(0, this.from - part.from), ...this.items]; this.from = part.from;
    this.draw();
    root.scrollTop = root.scrollHeight - below; // what was being read stays where it is
  }

  private draw(): void {
    const parts: HTMLElement[] = this.from ? [button('up', 'Earlier', '', () => void this.earlier())] : [];
    for (let i = 0; i < this.items.length;) {
      const { who, text } = this.items[i]!;
      if (who !== 'did') { parts.push(el('div', who, ...who === 'you' ? [el('p', '', text)] : formed(text))); i++; continue; }
      const steps: HTMLElement[] = [];
      for (; this.items[i]?.who === 'did'; i++) steps.push(stepLine(this.items[i]!.text));
      parts.push(steps.length <= FEW ? el('div', 'did', ...steps) : el('details', 'did', el('summary', '', count(steps.length, 'step')), ...steps));
    }
    this.root.replaceChildren(...parts);
  }
}

// "Changed src/a.ts  +3 -1": the numbers in green and red.
function stepLine(text: string): HTMLElement {
  const m = /^(.*) {2}\+(\d+) -(\d+)$/.exec(text);
  return m ? el('p', '', m[1]!, el('ins', '', '+' + m[2]), el('del', '', '-' + m[3])) : el('p', '', text);
}

// Claude's answers are Markdown: only what makes them easy to read, and text stays text.
export function formed(text: string): HTMLElement[] {
  const out: HTMLElement[] = [];
  text.split(/^\s*```.*$/m).forEach((part, i) => {
    if (i % 2) { out.push(el('pre', '', part.replace(/^\n|\n$/g, ''))); return; }
    for (const block of part.split(/\n\s*\n/)) {
      const lines = block.replace(/^\n+|\s+$/g, '').split('\n');
      if (!lines[0]?.trim()) continue;
      if (lines.every(l => /^\s*\|/.test(l))) { out.push(tableOf(lines)); continue; }
      const head = /^#{1,6}\s+(.*)$/.exec(lines[0]);
      if (head) out.push(el('h3', '', ...inline(head[1]!)));
      const rest = lines.slice(head ? 1 : 0).map(l => l.replace(/^(\s*)[-*]\s+/, '$1•  ')).join('\n');
      if (rest) out.push(el('p', '', ...inline(rest)));
    }
  });
  return out;
}

function tableOf(lines: string[]): HTMLElement {
  const rows = lines.filter(l => !/^\s*\|[\s:|-]+\|?\s*$/.test(l)).map(l => l.trim().replace(/^\||\|$/g, '').split('|'));
  return el('div', 'table', el('table', '', ...rows.map((r, i) => el('tr', '', ...r.map(c => el(i ? 'td' : 'th', '', ...inline(c.trim())))))));
}

function inline(text: string): (Node | string)[] {
  return text.replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1').split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/).filter(Boolean).map(t =>
    /^\*\*[^*]+\*\*$/.test(t) ? el('b', '', t.slice(2, -2)) : /^`[^`]+`$/.test(t) ? el('code', '', t.slice(1, -1)) : t);
}
