// The small pieces every part of the city's interface is made of (docs/interface.md).
import { MAX_LEVEL } from '../../../shared/work.ts';

const ICONS = {
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>', left: '<path d="M4 9a8.500 8.500 0 1 1-.6 6M4 3.500V9h5.500"/>', right: '<path d="M20 9a8.500 8.500 0 1 0 .6 6M20 3.500V9h-5.500"/>',
  whole: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', night: '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z"/>', day: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>',
  auto: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>', follow: '<circle cx="12" cy="8" r="3.500"/><path d="M5 20c.6-4 3.300-6 7-6s6.400 2 7 6"/>', street: '<path d="M8 3L4 21M16 3l4 18M12 4v3M12 11v3M12 18v3"/>',
  close: '<path d="M5 5l14 14M19 5L5 19"/>', down: '<path d="M5 9l7 7 7-7"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', go: '<path d="M4 12h15M13 6l6 6-6 6"/>', play: '<path d="M7 4.500v15l12-7.500z"/>',
  hand: '<path d="M7 12V6.500a1.500 1.500 0 0 1 3 0V11V4.500a1.500 1.500 0 0 1 3 0V11V5.500a1.500 1.500 0 0 1 3 0V12V8.500a1.500 1.500 0 0 1 3 0V15a6 6 0 0 1-6 6h-1c-2.500 0-4-1-5.500-3.500L4 14c-.8-1.500 1-2.700 2-1.500z"/>',
  pull: '<path d="M12 3.500v11M7 10l5 5 5-5M4.500 20h15"/>', check: '<path d="M4 12.500l5.500 5.500L20 6.500"/>', find: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/>', bang: '<path d="M12 4v10M12 18.500v1"/>', folder: '<path d="M3 6h6l2 2.500h10V19H3z"/>', rail: '<rect x="6" y="3" width="12" height="13" rx="3"/><path d="M6 10h12M8 21l2-4M16 21l-2-4"/>',
  power: '<path d="M13 3L5.500 13.500H11L10 21l8-11h-5.500z"/>', water: '<path d="M12 3.500c3.500 4.500 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 2.500-6.500 6-11z"/>', recycling: '<path d="M4.500 11a7.500 7.500 0 0 1 13-4M19.500 13a7.500 7.500 0 0 1-13 4M18 3v4.500h-4.500M6 21v-4.500h4.500"/>',
  fire: '<path d="M12 3c1 3.500 5.500 5.500 5.500 11a5.500 5.500 0 0 1-11 0c0-2.500 1.500-3.500 2-5.500 1.500.5 2 1.500 2.500 2.500C12.500 8.500 12.500 6 12 3z"/>', police: '<path d="M12 3l7 2.500v6c0 4.500-3 7.500-7 9.500-4-2-7-5-7-9.500v-6z"/>', health: '<path d="M9.500 4h5v5.500H20v5h-5.500V20h-5v-5.500H4v-5h5.500z"/>',
  wind: '<path d="M3 9h11a2.700 2.700 0 1 0-2.700-2.700M3 13h15a2.700 2.700 0 1 1-2.700 2.700M3 17h7a2.200 2.200 0 1 1-2.200 2.200"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100"/>',
  smoke: '<path d="M4 21v-9h5v9M9 21v-5h11v5M2.500 21h19M6.500 8.500c0-3 4-1.500 4-4.500M12 10c0-3 5-1.500 5-5"/>',
  note: '<path d="M9 18V5l11-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>', ball: '<circle cx="12" cy="12" r="8.500"/><path d="M12 8l3.800 2.800-1.500 4.400H9.700l-1.500-4.400zM12 3.500V8M20 10l-4.200.8M17 19l-2.700-3.800M7 19l2.700-3.800M4 10l4.200.8"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v14M16 5v14M3 9.700h5M3 14.300h5M16 9.700h5M16 14.300h5"/>', stall: '<path d="M5 4h14l2 5H3zM5 9v11M19 9v11M5 14h14M9.500 4L9 9M14.500 4l.5 5"/>',
  flags: '<path d="M2.500 5c6 4 13 4 19 0M5 6.500l1.200 5 3-3.800M10.500 8l1.500 5 1.500-5M14.800 7.700l3 3.800 1.200-5M6 20h12"/>', tree: '<path d="M12 3l4 5.500h-2.500L18 14h-3l4 5H5l4-5H6l4.500-5.500H8zM12 19v2.500"/>', spark: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M5.700 5.700l3.400 3.400M14.900 14.900l3.400 3.400M5.700 18.300l3.400-3.400M14.900 9.100l3.400-3.400"/>',
  chat: '<path d="M4 5h16v11.500H10.500L6 20.500v-4H4z M8 9.200h8M8 12.500h5"/>', left2: '<path d="M19 5l-7 7 7 7M11 5l-7 7 7 7"/>', up: '<path d="M5 15l7-7 7 7"/>',
  pen: '<path d="M4 20l1-4.500L16 4.500a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.500 19z M14 6.500l3.500 3.500"/>',
  terminal: '<rect x="2.500" y="4" width="19" height="16" rx="2.500"/><path d="M6.500 9l3.500 3-3.500 3M12.500 15.500H17"/>', right2: '<path d="M5 5l7 7-7 7M13 5l7 7-7 7"/>', key: '<circle cx="8" cy="15.500" r="4"/><path d="M11 12.500L20 3.500M16.500 7l3 3"/>',
  phone: '<rect x="6.500" y="2.500" width="11" height="19" rx="2.500"/><path d="M10.500 18.300h3"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4"/>', old: '<path d="M4 21V10l8-6 8 6v11zM10 21v-6h4v6"/>',
};
export type Icon = keyof typeof ICONS;

// How big a city is, in words, by its level.
export const SIZES = ['Village', 'Small town', 'Town', 'City', 'Metropolis'];
export const count = (n: number, one: string, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;

// Text goes in as text, never as HTML: names of folders and commands come from outside.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, name = '', ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (name) made.className = name;
  made.append(...inside);
  return made;
}

export function icon(name: Icon): Element {
  const holder = document.createElement('div');
  holder.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return holder.firstElementChild!;
}

// A button with an icon, its words, and the key that does the same. `only`: the icon alone.
export function button(image: Icon, words: string, key: string, press: () => void, only = image === 'close'): HTMLButtonElement {
  const b = el('button', only ? 'city-button only' : 'city-button', icon(image));
  b.type = 'button';
  b.title = key ? `${words} (${key})` : words;
  if (only) b.setAttribute('aria-label', words); else { b.append(el('span', '', words)); if (key) b.append(el('kbd', '', key)); }
  // Keys keep going to the city: Space and Enter would press it again.
  b.addEventListener('click', e => { if (e.detail) b.blur(); press(); });
  return b;
}

// The project of a city with a name of its own: a folder and its name.
export function ofProject(name = ''): HTMLElement {
  const line = el('span', 'of-project', icon('folder'), el('span', '', name));
  line.title = `Project: ${name}`;
  return line;
}

// A level as a little building: a coloured storey for each, the next one dashed.
export function storeys(level: number, next = false): HTMLElement {
  return el('div', 'storeys', ...Array.from({ length: MAX_LEVEL }, (_, i) => el('i', i < level ? 'on' : next && i === level ? 'next' : '')));
}

// Black or white, whichever reads better on this colour.
export function inkOn(colour: string): string {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16) / 255).map(v => v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? '#1f1d18' : '#ffffff';
}
