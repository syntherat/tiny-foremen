// The map's two views of the land (docs/land.md): how clean the air is, and what a spot is worth. The ground in five
// colours, a pin on what smokes most, and the card of the spot that was clicked.
import { AIR, landOf, smokeOf, step, VALUE, wellOff, type Land } from '../../../shared/city/land.ts';
import type { CityView, ViewSite } from '../../../shared/city/view.ts';
import { middle, type CityMap, type Layers } from './map.ts';
import { el, icon, inkOn } from './parts.ts';

export type LandTab = 'air' | 'value';
const SCALE = { air: AIR, value: VALUE }, SMOKES = 30; // from here on it gets a pin
const MEANS = { air: 'Only a view: bad air never takes anything away.', value: 'Only a view: low value never takes anything away.' };

export class LandView {
  readonly key = el('ul', 'service-key');
  readonly card = el('aside', 'service-card land');
  readonly pins = el('div', 'names');
  readonly total = el('p', 'service-total');
  tab: LandTab = 'air';
  private picked?: number | undefined; // a cell
  private view?: CityView;
  private land!: Land;

  constructor() { this.card.setAttribute('aria-live', 'polite'); }

  show(tab: LandTab | undefined): void {
    if (tab) this.tab = tab;
    for (const e of [this.key, this.pins, this.total]) e.hidden = !tab;
    this.card.hidden = !tab || this.picked === undefined;
  }

  // Of the city as it is now.
  look(view: CityView): void {
    if (view === this.view) return;
    this.view = view; this.land = landOf(view);
    if (this.picked !== undefined && !this.land.lived[this.picked]) this.picked = undefined;
  }

  layers(): Layers {
    const { land, tab } = this, scale = SCALE[tab], steps = Int8Array.from(land[tab], (v, i) => land.lived[i] ? step(scale, v) : -1);
    return { railway: false, folders: false, districts: false, ground: scale.colours.map((colour, k) => ({ colour, is: i => steps[i] === k })) };
  }

  // Clicked on the map: the building there, or the bare spot. Again, or beside the town: none.
  pick(cell: number): void { const at = this.over(cell) ? this.spot(cell) : undefined; this.picked = at === this.picked ? undefined : at; }
  over(cell: number): boolean { return !!this.land.lived[cell]; }
  private site(cell: number): ViewSite | undefined { const { cols, sites } = this.view!, x = cell % cols, y = Math.floor(cell / cols); return sites.find(({ rect: r }) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h); }
  private spot(cell: number): number { const s = this.site(cell); return s ? this.land.at(s) : cell; }

  // The card, before the map is painted: on a phone the map makes room for it.
  fill(): void {
    const { picked, tab, land } = this, scale = SCALE[tab];
    this.card.hidden = picked === undefined;
    if (picked === undefined) return;
    const site = this.site(picked), path = site?.folders?.[0]?.path, n = step(scale, land[tab][picked]!), says = el('p', 'says', el('b', '', `${scale.names[n]} ${tab === 'air' ? 'air' : 'value'}`), 'What makes it so:');
    says.style.background = scale.colours[n]!; says.style.color = inkOn(scale.colours[n]!);
    const why = (tab === 'air' ? land.airWhy(picked) : land.valueWhy(picked)).filter(w => Math.abs(w.by) >= 1).sort((a, b) => b.by - a.by), most = Math.max(...why.map(w => Math.abs(w.by)));
    this.card.replaceChildren(...path?.includes('/') ? [el('small', '', path)] : [], el('h2', '', site ? path?.split('/').pop() || (path === '' ? this.view!.name : site.name) : this.view!.road[picked] ? 'Street' : 'Open ground'), says, el('dl', '', ...why.map(({ what, by }) => {
      const fill = el('i', by > 0 ? 'helps' : 'hurts');
      fill.style.width = `${Math.abs(by) / most * 100}%`;
      return el('div', '', el('dt', '', what), el('dd', 'bar', fill), el('dd', '', by > 0 ? 'helps' : 'hurts'));
    }), ...why.length ? [] : [el('div', '', tab === 'air' ? 'Nothing near changes it.' : 'Nothing near raises or lowers it.')]), el('p', 'helps', MEANS[tab]));
  }

  // Over the painted map: the line round the spot, the pins, and the words.
  draw(canvas: HTMLCanvasElement, map: CityMap): void {
    const { tab, land, picked } = this, view = this.view!, scale = SCALE[tab];
    const site = picked === undefined ? undefined : this.site(picked), r = site?.rect;
    if (picked !== undefined) map.outline(canvas, i => { const x = i % view.cols, y = Math.floor(i / view.cols); return r ? x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h : i === picked; });
    const worst = tab === 'air' ? view.sites.filter(s => (smokeOf(s)?.[0] ?? 0) >= SMOKES).sort((a, b) => smokeOf(b)![0] - smokeOf(a)![0]) : [], taken: [number, number, number][] = [];
    this.pins.replaceChildren(...worst.flatMap(s => { // the worst first; one that would lie on another is left out
      const p = map.at(middle(s.rect)), wide = s.kind.length * 7 + 40;
      if (taken.some(([x, y, w]) => Math.abs(x - p.x) < (w + wide) / 2 && Math.abs(y - p.y) < 40)) return [];
      taken.push([p.x, p.y, wide]);
      const pin = el('div', 'pin', el('b', '', icon('smoke'), s.kind));
      pin.style.left = `${p.x}px`; pin.style.top = `${p.y}px`;
      return [pin];
    }));
    this.key.replaceChildren(...scale.names.map((name, n) => { const i = el('i'); i.style.background = scale.colours[n]!; return el('li', '', i, name); }));
    const well = Math.floor(wellOff(land, view.sites, tab) * 100);
    this.total.textContent = tab === 'air' ? `${well}% of residents have good or fresh air` : `${well}% of residents live on high-value land`;
  }
}
