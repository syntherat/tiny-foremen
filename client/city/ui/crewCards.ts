// Who gets a card beside the city (work.ts): what is known of the agents and of the terminals, put together.
import type { TerminalInfo } from '../../../shared/terminal.ts';
import type { Agent } from '../agent.ts';

export type Person = { key: string; name: string; colour: string; tone: Agent['tone']; text: string };
export type Card = { id: string; name: string; colour: string; state: 'works' | 'asks' | 'ready' | 'ended'; title: string; here: boolean }; // here: it runs in a terminal of ours

export const session = (key: string) => key.slice(0, key.lastIndexOf(':'));

// Everybody with a session of its own: those in the city, and those whose terminal is open but who aren't in it (yet).
export function cardsOf(people: Person[], terminals: TerminalInfo[]): Card[] {
  const leads = people.filter(p => p.key.endsWith(':main')), known = new Map(terminals.map(t => [t.id, t]));
  const cards = leads.map((p): Card => {
    const t = known.get(session(p.key));
    return { id: session(p.key), name: p.name, colour: p.colour, here: !!t, title: t?.title || p.text,
      state: t?.ended !== undefined ? 'ended' : p.tone === 'hand' ? 'asks' : p.tone === 'faint' || /^(💤|arrived)/u.test(p.text) ? 'ready' : 'works' };
  });
  const there = new Set(cards.map(c => c.id));
  return [...cards, ...terminals.filter(t => !there.has(t.id)).map((t): Card => ({ id: t.id, name: t.ended === undefined ? 'New agent' : 'Agent', colour: '#8d8f99', here: true, title: t.title, state: t.ended === undefined ? 'ready' : 'ended' }))]
    .sort((a, b) => Number(b.here) - Number(a.here));
}
export const STATE: Record<Card['state'], string> = { works: 'working', asks: 'needs your OK', ready: 'your turn', ended: 'ended' };
