// What a building is, beside the city: its folder, level and people. Only what's saved.
import { secondsFor } from '../../shared/city/bigWorks.ts';
import { EDITOR, editor, tellEditor } from '../editor.ts';
import { button, el, storeys } from './ui/parts.ts';
import { BUILDING_STEPS, MAX_LEVEL } from '../../shared/work.ts';
import { LEVEL_NAMES, now as there, type AirportLevel } from '../../shared/city/airport.ts';
import { placedAt, type ViewAirport } from '../../shared/city/airportSite.ts';
import { REST } from '../../shared/city/airportWorks.ts';
import type { ViewSite } from '../../shared/city/view.ts';

export type Details = { title: string; kind: string; lines: [string, string][]; folders?: string[]; level?: number; next?: { left: number; share: number }; routes?: number[]; site?: string; path?: string }; // next: edits to go to the next level, and how far it is

const many = (n: number, one: string, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
const NEEDS: Record<string, string> = { shops: 'shoppers', schools: 'pupils', health: 'patients', entertainment: 'visitors' };
const nameOf = (path: string, town: string) => path || `${town} (the top folder)`;

// The edits its next level still takes, and how far along this one it is, 0 to 1.
function nextOf(level: number, edits: number) {
  const from = BUILDING_STEPS[level]!, to = BUILDING_STEPS[level + 1]!;
  return { left: Math.max(0, to - edits), share: Math.min(1, Math.max(0, (edits - from) / (to - from))) };
}

export function detailsOf(s: ViewSite, town: string, trades: [string, string][] = []): Details {
  const [own, ...others] = s.folders ?? [], lines: [string, string][] = [];
  const left = s.since === undefined ? 0 : (secondsFor(s.design) ?? 0) - (Date.now() - s.since) / 1000;
  if (left > 0) lines.push(['Going up', left > 90 ? `${Math.round(left / 60)} minutes to go` : 'almost done']);
  if (own) {
    lines.push(['Work done', many(own.edits, 'edit')]);
    lines.push(['Files', own.files.toLocaleString('en-US')]);
  }
  const { residents, jobs, serves, need } = s.people ?? {};
  if (residents) lines.push(['Homes for', many(residents, 'person', 'people')]);
  if (jobs) lines.push(['Jobs for', many(jobs, 'person', 'people')]);
  if (serves) lines.push(['Room for', `${serves.toLocaleString('en-US')} ${NEEDS[need!] ?? 'people'}`]);
  lines.push(...trades);
  if (s.use === 'support') lines.push(['Built for', "the city's people"]);
  if (s.use === 'annex') lines.push(['Part of', 'the building beside it']);
  return {
    site: s.id, title: own ? nameOf(own.path, town) : s.name, kind: own && s.name !== s.kind ? `${s.name}, ${s.kind.toLowerCase()}` : s.kind,
    lines, level: s.use === 'support' ? s.people && s.level : own?.level,
    ...(own ? { path: own.path || '.' } : {}),
    ...(own && own.level < MAX_LEVEL ? { next: nextOf(own.level, own.edits) } : {}),
    ...(others.length ? { folders: others.map(f => nameOf(f.path, town)) } : {}),
  };
}

// Its airport: what it is now, and what has been flown (docs/airport.md).
export const airportName = (level: number, town: string) => `${town} ${level > 1 ? 'Airport' : 'Airstrip'}`;
export function airportDetails(site: ViewAirport, town: string): Details {
  const { airport } = placedAt(site), level = site.level as AirportLevel, on = <T extends { from: number; to?: number }>(list: T[]) => list.filter(s => there(s, level)).length, left = site.now?.stage === REST || !site.now ? 0 : 1;
  return { title: airportName(level, town), kind: `${LEVEL_NAMES[level - 1]!}, level ${level} of ${LEVEL_NAMES.length}`, lines: [
    ...(left ? [['Going up', 'the works go on'] as [string, string]] : []),
    ['Runways', String(on(airport.runways))], ['Places for planes', String(on(airport.stands))], ['Flown', site.flights ? many(site.flights, 'call') + ' to connected services' : 'nothing of yours yet'],
  ] };
}

type Here = { key: string; name: string };
export type CardWork = { close: () => void; here: (site: string) => Here | undefined; follow: (agent: string) => void; routes: () => { name: string; colour: string }[] };

// A job sheet on a clip.
export class Card {
  private readonly root = el('aside', 'city-card');
  private readonly work: CardWork;
  private site?: string | undefined;
  private worker?: { cell: HTMLElement; button: HTMLButtonElement; was: string } | undefined;

  constructor(parent: HTMLElement, work: CardWork) {
    this.work = work;
    this.root.hidden = true;
    this.root.setAttribute('aria-live', 'polite');
    parent.appendChild(this.root);
  }

  get isOpen(): boolean { return !this.root.hidden; }

  show(d?: Details): void {
    this.root.hidden = !d;
    this.root.replaceChildren();
    this.site = this.worker = undefined;
    if (!d) return;
    // A folder's path: its own name large, where it is above it.
    const cut = d.title.endsWith(')') ? -1 : d.title.lastIndexOf('/'), close = button('close', 'Close', 'Esc', this.work.close);
    this.root.setAttribute('aria-label', d.title);
    this.root.append(el('header', '', el('p', '', cut < 0 ? d.kind : d.title.slice(0, cut).replaceAll('/', ' / ')), el('h2', '', ...d.title.slice(cut + 1).split(/(?<=[-_.])/).flatMap(part => [part, el('wbr')]))), close);
    if (d.level !== undefined) {
      const { next } = d, meter = el('div', 'meter', el('i'));
      (meter.firstChild as HTMLElement).style.width = `${Math.round((next?.share ?? 1) * 100)}%`;
      this.root.append(el('div', 'grow', storeys(d.level, !!next), el('div', '', el('b', '', `Level ${d.level} of ${MAX_LEVEL}`),
        ...(d.site && d.next === undefined && d.level < MAX_LEVEL ? [] : [el('p', '', next ? `${many(next.left, 'more edit')} to level ${d.level + 1}` : 'As high as it goes')]), ...(next ? [meter] : []))));
    }
    const list = el('dl'), row = (k: string, v: Node | string) => { const dd = el('dd', '', v); list.append(el('div', '', el('dt', '', k), dd)); return dd; };
    if (cut >= 0) row('Building', d.kind);
    d.lines.forEach(([k, v], n) => row(k === d.lines[n - 1]?.[0] ? '' : k, v)); // several of one kind: named once
    for (const n of d.routes ?? []) { const r = this.work.routes()[n]; if (r) { const chip = el('i', 'chip'); chip.style.background = r.colour; list.append(el('div', '', el('dt', '', chip, r.name), el('dd', '', 'stops here'))); } }
    if (list.childElementCount) this.root.append(list);
    if (d.folders) this.root.append(el('h3', '', 'Also in this building'), el('ul', '', ...d.folders.map(f => el('li', '', f))));
    if (d.site) {
      const cell = row('Here now', ''), follow = button('follow', '', '', () => { const a = this.site && this.work.here(this.site); if (a) this.work.follow(a.key); });
      this.site = d.site;
      const { path } = d;
      if (EDITOR && path) this.root.append(button('folder', `Show in ${editor.editor}`, '', () => tellEditor({ type: 'open', path })));
      this.root.append(follow);
      this.worker = { cell, button: follow, was: '-' };
      this.tick();
    }
  }

  // Who is at work there, a few times a second.
  tick(): void {
    if (!this.worker || !this.site) return;
    const a = this.work.here(this.site), { cell, button: b, was } = this.worker;
    if (was === (a?.key ?? '')) return;
    this.worker.was = a?.key ?? '';
    cell.textContent = a?.name ?? '';
    cell.parentElement!.hidden = b.hidden = !a;
    b.querySelector('span')!.textContent = `Follow ${a?.name}`;
  }
}
