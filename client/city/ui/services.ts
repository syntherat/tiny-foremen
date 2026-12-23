// The services view of the map: the ground in green, yellow and red by how well each district is
// served, the tabs, and the card of the district that was clicked (docs/utilities.md).
import { CARE, isCare, reached, servicesOf, stateOf, TABS, type DistrictService, type Services, type State, type Tab } from '../../../shared/city/services.ts';
import { renewables, worksOf } from '../../../shared/city/renewables.ts';
import type { Sky } from '../../../shared/city/sky.ts';
import { SUBSTATION, WORKS } from '../../../shared/city/utilities.ts';
import type { CityView } from '../../../shared/city/view.ts';
import { DISTRICTS, middle, type CityMap, type Layers } from './map.ts';
import { count, el, icon } from './parts.ts';

const COLOUR: Record<State, string> = { good: '#3aa394', part: '#ffb62e', none: '#e0533a' }, UNKNOWN = '#5b82a8';
const NAME: Record<Tab, string> = { power: 'Power', water: 'Water', recycling: 'Recycling', fire: 'Fire', police: 'Police', health: 'Health' };
const HELP = { fire: 'A fire engine', police: 'A patrol car', health: 'An ambulance' }, ROUND = 3; // cells of ground round a building that count as lived on
const whole = (n: number) => Math.round(n).toLocaleString('en-US');

export const minutes = (t: number): string => t === Infinity ? 'no road there' : t < 1 ? 'under 1 min' : `${Math.floor(t)} to ${Math.floor(t) + 1} min`;

// What a district is told about one service, and under it what that means.
export function verdict(d: DistrictService, tab: Tab): [string, string] {
  if (isCare(tab)) {
    const t = d[tab], station = CARE[tab].toLowerCase();
    if (t === undefined) return [`No ${station} yet`, 'Nobody in the city has one.'];
    return t === Infinity ? ['No road leads here', `from any ${station}`] : [`${HELP[tab]} needs ${minutes(t)}`, `from the nearest ${station}`];
  }
  const state = stateOf(d, tab), what = tab === 'power' ? 'power' : tab === 'water' ? 'water' : 'recycling';
  return state === 'good' ? [`Enough ${what}`, 'Everybody here gets what they use.'] : [state === 'part' ? `Not enough ${what}` : `No ${what} yet`, 'Nothing is switched off for it.'];
}

// What ends a shortage here, if anything can yet.
export function remedy(s: Services, d: DistrictService, tab: Tab, builds: boolean): string | undefined {
  if (stateOf(d, tab) === 'good' || tab === 'health') return undefined;
  if (isCare(tab)) return builds ? 'One nearer by helps. The city builds it from what its work earns, where there is room.' : undefined;
  if (!builds) return 'This city doesn\'t build works for it yet.';
  const need = s.needs.find(n => n.need === tab || (tab === 'power' && n.need === 'substations'))?.need;
  return need ? `A ${(need === 'substations' ? SUBSTATION : WORKS[tab]).toLowerCase()} helps. The city builds one from what its work earns.` : `The ${WORKS[tab].toLowerCase()} gives more as the city grows.`;
}

export class ServicesView {
  readonly tabs = el('div', 'service-tabs');
  readonly key = el('ul', 'service-key');
  readonly card = el('aside', 'service-card');
  readonly pins = el('div', 'names');
  readonly total = el('p', 'service-total');
  readonly now = el('p', 'service-now');
  tab: Tab = 'power';
  private picked?: number | undefined;
  private view?: CityView;
  private services!: Services;
  private ground = new Map<number, number>(); // the district of each cell that is lived on

  constructor(changed: () => void) {
    this.tabs.setAttribute('role', 'group'); this.tabs.setAttribute('aria-label', 'Service');
    this.card.setAttribute('aria-live', 'polite');
    this.tabs.append(...TABS.map(t => {
      const b = el('button', '', icon(t), el('span', '', NAME[t]));
      b.type = 'button'; b.title = NAME[t]; b.dataset.tab = t; b.setAttribute('aria-label', NAME[t]);
      b.onclick = () => { this.tab = t; changed(); };
      return b;
    }));
  }

  show(on: boolean): void { for (const e of [this.tabs, this.key, this.pins, this.total]) e.hidden = !on; if (!on) this.now.hidden = true; this.card.hidden = !on || this.picked === undefined; }

  // Of the city as it is now.
  look(view: CityView): void {
    if (view === this.view) return;
    this.view = view; this.services = servicesOf(view); this.ground.clear();
    const { at, districts } = this.services, { cols, rows } = view, blank = new Set<number>();
    for (const { id, rect: r } of view.sites) if (districts.has(at.get(id)!)) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) this.ground.set(y * cols + x, at.get(id)!);
    for (const { rect: r } of view.sites) for (let y = Math.max(0, r.y - ROUND); y < Math.min(rows, r.y + r.h + ROUND); y++) for (let x = Math.max(0, r.x - ROUND); x < Math.min(cols, r.x + r.w + ROUND); x++) {
      const i = y * cols + x, d = view.district[i]!;
      if (view.isle[i]! < 0 || this.ground.has(i)) continue;
      if (districts.has(d)) this.ground.set(i, d); else blank.add(i);
    }
    // Streets and courts are nobody's: they go with most of the ground beside them, ring by ring.
    for (let ring = 0; ring < ROUND; ring++) {
      const now: [number, number][] = [];
      for (const i of blank) {
        const votes = new Map<number, number>();
        for (const j of [i - 1, i + 1, i - cols, i + cols, i - cols - 1, i - cols + 1, i + cols - 1, i + cols + 1]) { const d = this.ground.get(j); if (d !== undefined) votes.set(d, (votes.get(d) ?? 0) + 1); }
        if (votes.size) now.push([i, [...votes].reduce((a, b) => b[1] > a[1] ? b : a)[0]]);
      }
      for (const [i, d] of now) { this.ground.set(i, d); blank.delete(i); }
    }
    if (this.picked !== undefined && !this.services.districts.has(this.picked)) this.picked = undefined;
  }

  layers(): Layers {
    const state = new Map([...this.services.districts].map(([id, d]) => [id, stateOf(d, this.tab)])), at = (i: number) => this.ground.get(i);
    const is = (s: State | undefined) => (i: number) => { const d = at(i); return d !== undefined && state.get(d) === s; };
    return { railway: false, folders: false, districts: false, ground: [{ colour: UNKNOWN, is: is(undefined) }, ...(['good', 'part', 'none'] as const).map(s => ({ colour: COLOUR[s], is: is(s) }))] };
  }

  // What wind and sun give just now, on the power tab. air: undefined before the first look at the sky.
  told(air: { sky: Sky; snow: number; hour: number } | undefined, view: CityView): void {
    const got = air && this.tab === 'power' ? renewables(worksOf(view.sites, view.townLevel), air.sky, air.hour, air.snow) : undefined, { uses } = this.services.totals.power;
    const text = got && `${got.wind?.toFixed(2)} ${got.sun?.toFixed(2)} ${uses}`;
    this.now.hidden = !got || (got.wind === undefined && got.sun === undefined);
    if (this.now.hidden || this.now.dataset.is === text) return;
    this.now.dataset.is = text!;
    const meter = (name: 'wind' | 'sun', of?: number) => { if (of === undefined) return []; const fill = el('i'); fill.style.width = `${Math.round(of * 100)}%`; return [el('span', '', icon(name), name === 'wind' ? 'Wind' : 'Sun', el('span', 'meter', fill), `${Math.round(of * 100)}%`)]; };
    const share = Math.round(Math.min(1, got!.makes / (uses || 1)) * 100);
    this.now.replaceChildren(...meter('wind', got!.wind), ...meter('sun', got!.sun), el('span', '', share >= 100 ? 'All the city\'s power now' : `${share < 1 ? 'Under 1' : share}% of the city's power now`));
    this.now.title = 'How much the wind and the sun give just now, next to all they can. The rest comes from the power station: nobody is ever cut off.';
  }

  // Clicked on the map: this district, or none.
  pick(cell: number): void { const d = this.ground.get(cell); this.picked = d === this.picked ? undefined : d; }
  over(cell: number): boolean { return this.ground.has(cell); }

  // Over the painted map: the line round the district, the pins, and the words.
  draw(canvas: HTMLCanvasElement, map: CityMap): void {
    const { tab, services, picked } = this, view = this.view!;
    for (const b of this.tabs.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.tab === tab));
    if (picked !== undefined) map.outline(canvas, i => this.ground.get(i) === picked);
    this.place(map, view.sites.filter(s => s.kind === (isCare(tab) ? CARE[tab] : WORKS[tab]) || (tab === 'power' && s.kind === SUBSTATION)));
    const none = isCare(tab) && ![...services.districts.values()].some(d => d[tab] !== undefined);
    const keys: [string, string][] = none ? [[UNKNOWN, `No ${CARE[tab as 'fire'].toLowerCase()} yet`]] : isCare(tab) ? [[COLOUR.good, 'Within 1 minute'], [COLOUR.part, 'Within 2 minutes'], [COLOUR.none, 'Longer']] : [[COLOUR.good, 'Enough'], [COLOUR.part, 'Some'], [COLOUR.none, 'None yet']];
    this.key.replaceChildren(...keys.map(([colour, words]) => { const i = el('i'); i.style.background = colour; return el('li', '', i, words); }));
    this.total.textContent = none ? `The city has no ${CARE[tab as 'fire'].toLowerCase()} yet` : isCare(tab) ? `${Math.floor(reached(services, tab, 'good', 'part') * 100)}% of residents have ${HELP[tab].toLowerCase()} within 2 minutes`
      : `The city uses ${whole(services.totals[tab].uses)} and gets ${whole(services.totals[tab].gets)}`;
  }

  // The works first. One that would lie on another keeps only its picture.
  private place(map: CityMap, sites: CityView['sites']): void {
    const taken: [number, number, number][] = [];
    this.pins.replaceChildren(...sites.sort((a, b) => Number(a.kind === SUBSTATION) - Number(b.kind === SUBSTATION)).map(s => {
      const p = map.at(middle(s.rect)), wide = s.kind.length * 7 + 40, clash = taken.some(([x, y, w]) => Math.abs(x - p.x) < (w + wide) / 2 && Math.abs(y - p.y) < 30);
      taken.push([p.x, p.y, clash ? 30 : wide]);
      const pin = el('div', 'pin', el('b', clash ? 'only' : '', icon(this.tab), ...clash ? [] : [s.kind]));
      pin.style.left = `${p.x}px`; pin.style.top = `${p.y}px`;
      return pin;
    }));
  }

  // The card, before the map is painted: on a phone the map makes room for it.
  fill(): void {
    const { picked, services, tab } = this, view = this.view!, d = picked === undefined ? undefined : services.districts.get(picked);
    this.card.hidden = !d;
    if (!d) return;
    const [says, means] = verdict(d, tab), helps = remedy(services, d, tab, !!view.utilities), far = (r: { x: number; y: number; w: number; h: number }) => Math.hypot(r.x + r.w / 2 - d.at.x, r.y + r.h / 2 - d.at.y);
    const near = view.stations.reduce<CityView['stations'][number] | undefined>((a, b) => !a || far(b.rect) < far(a.rect) ? b : a, undefined), zone = DISTRICTS[view.zones[d.id]!]?.[0] ?? 'District';
    const rows = TABS.map(t => {
      const row = el('div', t === tab ? 'now' : '', icon(t), el('dt', '', NAME[t]));
      if (isCare(t)) row.append(el('dd', '', d[t] === undefined ? 'none yet' : minutes(d[t]!)));
      else {
        const { uses, gets } = d[t], fill = el('i');
        fill.style.width = `${Math.max(4, uses ? gets / uses * 100 : 100)}%`; fill.style.background = COLOUR[stateOf(d, t)!];
        row.append(el('dd', 'bar', fill), el('dd', '', `${whole(gets)} of ${whole(uses)}`));
      }
      return row;
    });
    this.card.replaceChildren(el('small', '', near ? zone : ''), el('h2', '', near ? `Near ${near.name}` : zone), el('small', '', `${count(Math.round(d.residents), 'resident')}, ${count(Math.round(d.jobs), 'job')}`),
      el('p', `says ${stateOf(d, tab) ?? 'unknown'}`, el('b', '', says), means), el('dl', '', ...rows), ...helps ? [el('p', 'helps', helps)] : []);
  }
}
