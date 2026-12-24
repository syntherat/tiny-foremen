// Today's events for the desk (docs/events.md): their pictures, and the ticket under the name plate.
import type { EventKind } from '../../../shared/city/events.ts';
import { whenWords, type Happening } from '../../../shared/city/today.ts';
import { el, icon, type Icon } from './parts.ts';

export const EVENT_ICON: Record<EventKind, Icon> = { match: 'ball', concert: 'note', film: 'film', market: 'stall', food: 'stall', festival: 'flags', winter: 'tree', newYear: 'spark' };
export const EVENT_COLOUR = '#ff7a9c';

// What is on now, or what comes next today: a click goes there.
export class Ticket {
  readonly root = el('button', 'city-today');
  private first?: Happening | undefined;
  private said = '';

  private readonly go: (e: Happening) => void;

  constructor(go: (e: Happening) => void) {
    this.go = go;
    this.root.type = 'button'; this.root.hidden = true;
    this.root.onclick = e => { if (e.detail) this.root.blur(); this.press(); };
  }
  press(): void { if (this.first) this.go(this.first); }

  tick(list: readonly Happening[], now: number): void {
    const [first] = list, all = list.map(e => `${e.name}, ${whenWords(e, now)}`), said = all.join('\n');
    this.first = first;
    if (said === this.said) return;
    this.said = said;
    this.root.hidden = !first;
    if (!first) return;
    this.root.classList.toggle('on', first.on);
    this.root.title = `Go there (T)\n${said}`;
    this.root.replaceChildren(icon(EVENT_ICON[first.kind]), el('b', '', first.name), el('span', '', whenWords(first, now)));
  }
}
