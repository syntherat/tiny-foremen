// The names of those at work and what they say, in HTML like the city's own names: sharp, and one size at any zoom.
import type { Agent } from './agent.ts';
import { colourOf, kindOf } from './everybody.ts';
import { el, inkOn } from './ui/parts.ts';

export class Tags {
  private readonly root = document.createElement('div');
  private readonly made = new Map<Agent, { root: HTMLElement; bubble: HTMLElement; note: HTMLElement; was: string }>();
  constructor(page: HTMLElement) { this.root.className = 'city-agents'; page.appendChild(this.root); }

  // at: the top of somebody's head, in the page's pixels.
  put<A extends Agent>(list: Iterable<A>, at: (a: A) => { x: number; y: number }, width: number, height: number): void {
    for (const a of list) {
      let t = this.made.get(a);
      if (!t) {
        const name = a.look.who, colour = colourOf(a), dot = el('i', '', name[0]!), bubble = el('p'), note = el('strong'), root = el('div', '', dot, el('b', '', name), el('em', '', kindOf(a)), bubble, note);
        dot.style.background = colour; dot.style.color = inkOn(colour);
        this.root.appendChild(root);
        this.made.set(a, t = { root, bubble, note, was: '' });
      }
      const say = a.tone + a.note + a.bubble;
      if (say !== t.was) { t.was = say; t.bubble.textContent = a.bubble.replace(/^✋ /, ''); t.root.className = a.note ? a.tone + ' stuck' : a.tone; t.bubble.hidden = !a.bubble; t.note.textContent = a.note; t.note.hidden = !a.note; }
      const p = at(a), x = p.x, y = p.y - 6;
      t.root.style.visibility = x < -100 || x > width + 100 || y < -20 || y > height + 60 ? 'hidden' : 'visible';
      t.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
  drop(a: Agent): void { this.made.get(a)?.root.remove(); this.made.delete(a); }
  show(on: boolean): void { this.root.style.display = on ? '' : 'none'; }
}
