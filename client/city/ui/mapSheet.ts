// The map over the whole window: find a folder, a station or an agent, and click to go there.
import { cityName } from '../../../shared/city/view.ts';
import type { CityScene } from '../scene.ts';
import { CityMap, DISTRICTS, middle, Names, type Layers } from './map.ts';
import { LandView, type LandTab } from './land.ts';
import { button, count, el, icon, inkOn, ofProject, type Icon } from './parts.ts';
import { search, type Found } from './search.ts';
import { ServicesView } from './services.ts';
import { EVENT_ICON } from './today.ts';
import { whenWords } from '../../../shared/city/today.ts';

const MARGIN = { left: 40, right: 40, top: 104, bottom: 104 }, SMALL = { left: 14, right: 14, top: 124, bottom: 150 };
const CARD = 384, KEY = 24; // room for a district's card, and for the key over the foot
const KIND: Record<Found['kind'], Icon> = { agent: 'follow', station: 'rail', folder: 'folder' };
const layers: Layers & { agents: boolean; events: boolean } = { railway: true, folders: true, agents: true, events: true, districts: false }; // as the user left them, until the page goes
// These have the map to themselves: another layer ends them.
const ALONE = { services: 'Services', air: 'Air', value: 'Land value' } as const;
type Alone = keyof typeof ALONE;
let alone: Alone | undefined;
const landTab = (): LandTab | undefined => alone === 'air' || alone === 'value' ? alone : undefined;

export class MapSheet {
  readonly root = el('section', 'city-sheet blueprint');
  private readonly canvas = el('canvas');
  private readonly names = el('div', 'names');
  private readonly people = el('div', 'names');
  private readonly events = el('div', 'names'); // today's, each on a pin
  private readonly tip = el('div', 'tip');
  private readonly legend = el('ul', 'lines');
  private readonly field = el('input');
  private readonly found = el('ul', 'found');
  private readonly chips = el('div', 'chips');
  private readonly services = new ServicesView(() => this.draw());
  private readonly land = new LandView();
  private readonly scene: CityScene;
  private readonly leave: () => void;
  private map!: CityMap;
  private hits: Found[] = [];
  private chosen = 0;

  constructor(scene: CityScene, leave: () => void) {
    this.scene = scene; this.leave = leave;
    this.root.setAttribute('aria-label', 'Map');
    this.field.type = 'search'; this.field.placeholder = 'Find a folder, station or agent';
    this.field.setAttribute('aria-label', this.field.placeholder);
    this.field.setAttribute('role', 'combobox'); this.field.setAttribute('aria-expanded', 'false'); this.field.setAttribute('aria-controls', 'city-found');
    this.found.id = 'city-found'; this.found.setAttribute('role', 'listbox'); this.found.hidden = true;
    this.tip.hidden = true;
    this.chips.append(...(['railway', 'folders', 'agents', 'events', 'districts', 'services', 'air', 'value'] as const).map(k => {
      const b = el('button', 'chip-button', k in ALONE ? ALONE[k as Alone] : k[0]!.toUpperCase() + k.slice(1));
      b.type = 'button'; b.dataset.layer = k;
      b.onclick = () => {
        if (k === 'services' || k === 'air' || k === 'value') alone = alone === k ? undefined : k; else { layers[k] = !!alone || !layers[k]; alone = undefined; }
        this.tip.hidden = true; this.draw();
      };
      return b;
    }));
    this.root.append(this.canvas, this.names, this.events, this.people, this.services.pins, this.land.pins, this.tip, el('header', '', el('h1', '', 'Site plan'), el('p', '', cityName(scene.city), ...scene.city.called ? [ofProject(scene.city.name)] : []), this.services.total, this.services.now, this.land.total),
      el('div', 'finder', el('label', 'search', icon('find'), this.field, el('kbd', '', '/')), this.found), button('close', 'Back to the city', 'M', leave, false), el('footer', '', this.services.key, this.land.key, this.legend, this.services.tabs, this.chips), this.services.card, this.land.card);
    this.field.oninput = () => this.look();
    this.field.onkeydown = e => this.key(e);
    this.canvas.onpointermove = e => this.point(e);
    this.canvas.onpointerleave = () => { this.tip.hidden = true; };
    this.canvas.onclick = e => this.go(e);
  }

  focus(): void { this.field.focus(); }

  draw(): void {
    const { clientWidth: w, clientHeight: h } = this.root, view = this.scene.city, small = w < 900;
    this.map = new CityMap(view, this.scene.facing);
    for (const b of this.chips.children) { const k = (b as HTMLElement).dataset.layer as keyof typeof layers | Alone; b.setAttribute('aria-pressed', String(k in ALONE ? alone === k : !alone && layers[k as keyof typeof layers])); }
    this.root.querySelector('h1')!.textContent = alone ? ALONE[alone] : 'Site plan';
    this.services.show(alone === 'services'); this.land.show(landTab());
    this.legend.hidden = !!alone;
    if (alone) {
      const shows = this.own;
      const room = small ? SMALL : MARGIN;
      this.root.style.setProperty('--foot', `${this.foot.offsetHeight}px`);
      shows.look(view);
      shows.fill();
      const card = small && !shows.card.hidden ? shows.card.offsetHeight + 8 : 0;
      this.map.paint(this.canvas, w, h, { ...room, top: room.top + (small ? 26 : 0), right: small ? room.right : CARD, bottom: Math.max(room.bottom, this.foot.offsetHeight + 34) + KEY + card }, shows.layers(), 3);
      shows.draw(this.canvas, this.map);
      this.names.replaceChildren(); this.pinned = '';
      this.tick();
      return;
    }
    this.map.paint(this.canvas, w, h, small ? SMALL : MARGIN, layers, small ? 3 : 4.4);
    const open = (view.routes ?? []).filter(r => r.stops);
    this.legend.replaceChildren(...layers.districts
      ? [...new Set(view.zones)].sort((a, b) => Object.keys(DISTRICTS).indexOf(a) - Object.keys(DISTRICTS).indexOf(b)).map(z => { const i = el('i'); i.style.background = DISTRICTS[z][1]; return el('li', '', i, DISTRICTS[z][0]); })
      : open.map(r => { const i = el('i'), li = el('li', '', i, r.name, el('em', '', String(r.stops))); i.style.background = r.colour; li.title = count(r.stops, 'stop'); return li; }));
    const tracks = layers.railway ? view.lines.flatMap(l => l.curve.filter((_, k) => k % 6 === 0).map(p => this.map.at({ x: p.x * 3, y: p.y * 3 }))) : [], names = new Names(tracks, w), out: HTMLElement[] = [];
    const size = document.createElement('canvas').getContext('2d')!, family = getComputedStyle(this.root).fontFamily;
    this.pinned = '';
    this.pin();
    for (const b of this.events.children) { const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = b as HTMLElement; names.block(x - w / 2, y - h, w, h); }
    const say = (text: string, p: { x: number; y: number }, look: string, px: number, off: number, must: boolean) => {
      size.font = `600 ${px}px ${family}`;
      const wide = Math.ceil(size.measureText(text).width) + 12, high = Math.round(px * 1.5), at = names.put(p, wide, high, off, must);
      if (!at) return;
      const tag = el('span', look, text);
      tag.style.cssText = `left:${at.x}px;top:${at.y}px;width:${wide}px;height:${high}px;font-size:${px}px`;
      out.push(tag);
    };
    if (layers.railway) {
      const spots = view.stations.map(s => ({ s, p: this.map.at(middle(s.rect)) }));
      for (const { p } of spots) names.block(p.x - 5, p.y - 5, 10, 10);
      // Named ones before those with a number.
      for (const { s, p } of spots.sort((a, b) => Number(/\d$/.test(a.s.name)) - Number(/\d$/.test(b.s.name)))) if (!small || !/\d$/.test(s.name)) {
        const main = s.name === 'Central';
        say(s.name, p, main ? 'main' : /\d$/.test(s.name) ? 'faint' : '', main ? 18 : /\d$/.test(s.name) ? 12 : 15, main ? 12 : 8, !/\d$/.test(s.name));
      }
    }
    // The folders worked on the most, as far as there is room.
    if (layers.folders) for (const s of view.sites.filter(s => s.folders).sort((a, b) => b.folders![0]!.edits - a.folders![0]!.edits).slice(0, small ? 6 : 24)) {
      const f = s.folders![0]!;
      say(f.path.split('/').pop() || view.name, this.map.at(middle(s.rect)), 'folder', 12, 5, false);
    }
    this.names.replaceChildren(...out);
    this.tick();
  }

  // Today's events, where they are; again when the words change.
  private pin(): void {
    const { today, clock: time } = this.scene, list = layers.events && !alone ? today : [], key = list.map(e => e.id + whenWords(e, time)).join() + alone;
    if (key === this.pinned) return;
    this.pinned = key;
    // Two in one place: the first of them says it.
    this.events.replaceChildren(...list.filter((e, i) => list.findIndex(o => o.site === e.site) === i).reverse().map(e => {
      const p = this.map.at(e.at), b = el('button', e.on ? 'pin event on' : 'pin event', el('b', '', icon(EVENT_ICON[e.kind]), e.name, el('em', '', whenWords(e, time))));
      b.type = 'button'; b.title = `${e.name}, ${e.place}, ${whenWords(e, time)}`;
      b.style.left = `${p.x}px`; b.style.top = `${p.y}px`;
      b.onclick = () => { this.leave(); this.scene.goTo({ at: e.at }); };
      return b;
    }));
  }
  private pinned = '';

  // Everybody where they are now.
  tick(): void {
    this.pin();
    if (alone === 'services') this.services.told(this.scene.airNow, this.scene.city);
    const all = layers.agents && !alone ? this.scene.people() : [];
    while (this.people.childElementCount > all.length) this.people.lastElementChild!.remove();
    all.forEach((a, i) => {
      const p = this.map.at(a.at), tag = this.people.children[i] as HTMLElement ?? this.people.appendChild(el('button', 'who', el('i'), el('b')));
      tag.className = 'who ' + a.tone;
      tag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      const dot = tag.firstElementChild as HTMLElement;
      dot.style.background = a.colour; dot.style.color = inkOn(a.colour);
      if (tag.dataset.key !== a.key) { tag.dataset.key = a.key; dot.textContent = a.name[0]!; tag.lastElementChild!.textContent = a.name; }
      tag.title = a.text ? `${a.name}: ${a.text}` : a.name;
      tag.onclick = () => { this.leave(); this.scene.goTo({ agent: a.key }); };
    });
  }

  private point(e: PointerEvent): void {
    const s = this.map.site(this.map.tile(e.offsetX, e.offsetY)), stop = this.stop(e.offsetX, e.offsetY), text = stop ? stop.name : s ? s.folders?.[0] ? s.folders[0].path || this.scene.city.name : s.name : '';
    this.tip.hidden = !text;
    this.canvas.style.cursor = text || (alone && this.own.over(this.cell(e))) ? 'pointer' : '';
    if (!text) return;
    this.tip.textContent = text;
    this.tip.style.transform = `translate(${Math.min(e.offsetX + 14, this.root.clientWidth - this.tip.offsetWidth - 8)}px, ${e.offsetY + 16}px)`;
  }
  private get own(): ServicesView | LandView { return alone === 'services' ? this.services : this.land; }
  private get foot(): HTMLElement { return this.root.querySelector('footer')!; }
  private stop(x: number, y: number) {
    if (!layers.railway || alone) return undefined;
    return this.scene.city.stations.map((s, n) => { const p = this.map.at(middle(s.rect)); return { n, name: s.name, far: Math.hypot(p.x - x, p.y - y) }; }).filter(s => s.far < 10).sort((a, b) => a.far - b.far)[0];
  }
  private cell(e: MouseEvent): number { const t = this.map.tile(e.offsetX, e.offsetY); return Math.floor(t.y / 3) * this.scene.city.cols + Math.floor(t.x / 3); }
  private go(e: MouseEvent): void {
    if (alone) { this.own.pick(this.cell(e)); this.draw(); return; }
    const tile = this.map.tile(e.offsetX, e.offsetY), stop = this.stop(e.offsetX, e.offsetY), site = this.map.site(tile);
    const cell = Math.floor(tile.y / 3) * this.scene.city.cols + Math.floor(tile.x / 3);
    if (!stop && !site && !(this.scene.city.isle[cell]! >= 0)) return; // the sea
    this.leave();
    this.scene.goTo(stop ? { station: stop.n } : site ? { site: site.id } : { at: tile });
  }

  // ---------- finding ----------

  private look(): void {
    this.hits = search(this.scene.city, this.scene.people(), this.field.value);
    this.chosen = 0;
    this.found.hidden = !this.field.value.trim();
    this.field.setAttribute('aria-expanded', String(!this.found.hidden));
    this.found.replaceChildren(...this.hits.length ? this.hits.map((f, i) => {
      const li = el('li', '', icon(KIND[f.kind]), el('b', '', f.text), el('span', '', f.detail));
      li.id = 'city-found-' + i; li.setAttribute('role', 'option');
      li.onpointerdown = e => { e.preventDefault(); this.take(f); };
      li.onpointermove = () => { if (this.chosen !== i) { this.chosen = i; this.mark(); } };
      return li;
    }) : [el('li', 'none', 'Nothing by that name. Try part of a folder.')]);
    this.mark();
  }
  private mark(): void {
    [...this.found.children].forEach((li, i) => li.setAttribute('aria-selected', String(!!this.hits.length && i === this.chosen)));
    if (this.hits.length) this.field.setAttribute('aria-activedescendant', 'city-found-' + this.chosen); else this.field.removeAttribute('aria-activedescendant');
  }
  private key(e: KeyboardEvent): void {
    e.stopPropagation(); // the letters are for the search, not the city
    if (e.key === 'Escape') { if (this.field.value) { this.field.value = ''; this.look(); } else this.leave(); return; }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, n = this.hits.length;
    if (step && n) { e.preventDefault(); this.chosen = (this.chosen + step + n) % n; this.mark(); }
    if (e.key === 'Enter' && this.hits[this.chosen]) this.take(this.hits[this.chosen]!);
  }
  private take(f: Found): void {
    this.leave();
    this.scene.goTo(f.agent ? { agent: f.agent } : f.site ? { site: f.site } : { station: f.station! });
  }
}
