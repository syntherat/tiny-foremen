// Everything the user holds on to over a city: its name plate, the tools, the alerts, the small map,
// and the two sheets that open over it (docs/interface.md). It only asks the scene to do things.
import type { Limits } from '../../../shared/terminal.ts';
import type { WorldEvent } from '../../../shared/events.ts';
import type { LightMode } from '../../../shared/daylight.ts';
import type { Shown } from '../shown.ts';
import { noNews, type PulledNews } from '../../../shared/pulled.ts';
import { AlertBook, demoAlert, newAlerts, pulledAlerts, type Alert } from './alertBook.ts';
import { Drawer, type Plans } from './drawer.ts';
import { CityMap } from './map.ts';
import { MapSheet } from './mapSheet.ts';
import { EVENT_COLOUR, Ticket } from './today.ts';
import { Tanks } from './tanks.ts';
import { Money } from './money.ts';
import { SMALL } from '../../device.ts';
import { sayWhose } from '../../projects.ts';
import { visit } from '../../editor.ts';
import { newsOf } from '../../../shared/version.ts';
import { PhoneSheet } from './phoneSheet.ts';
import { naming } from './naming.ts';
import { button, count, el, icon, inkOn, ofProject, SIZES, storeys, type Icon } from './parts.ts';

const EVERY = 90; //      ms between looks at the city
const MOST = 3; //        alerts at once
const DONE_STAYS = 40e3; // ms a finished session's alert stays
const SEEN = 'tiny-foremen-version'; // the newest one this browser has shown
const MINI = { width: 264, height: 164 };
const LIGHTS: LightMode[] = ['auto', 'day', 'night'], LIGHT: Record<LightMode, [Icon, string]> = { auto: ['auto', 'Real time'], day: ['day', 'Day'], night: ['night', 'Night'] };
const LAMP: Record<Alert['kind'], Icon> = { asks: 'hand', whose: 'follow', failed: 'bang', pulled: 'pull', new: 'spark', demo: 'spark', done: 'check' };

export type DeskOptions = { name: string; project: string; rename: (name: string) => Promise<void>; plans: () => Plans | Promise<Plans>; light?: LightMode; tools?: HTMLElement[]; limits?: () => Limits | undefined; phone?: () => boolean; demo?: () => string | undefined; meet?: (agent: string) => void; covered?: (on: boolean) => void }; // demo: the command for a city of one's own, if this is the demo; meet: the user goes to one who needs them; covered: a sheet lies over the city, or no longer

export class Desk {
  private readonly scene: Shown;
  private readonly page: HTMLElement;
  private readonly options: DeskOptions;
  private readonly book: AlertBook;
  private readonly title = el('b');
  private project = ''; // on a strip under the plate, if the city has a name of its own
  private strip = ofProject();
  private readonly row = el('div', 'name-plate');
  private readonly size = el('small');
  private facts = '';
  private sky = '';
  private elsewhere: string[] = [];
  private connected = true;
  private readonly crest = el('span', 'crest');
  private readonly alerts = el('section', 'city-alerts');
  private readonly mini = el('canvas');
  private readonly frame = el('canvas');
  private readonly follow: HTMLButtonElement;
  private readonly streets: HTMLButtonElement;
  private readonly lamp: HTMLButtonElement;
  private readonly money: Money;
  private readonly tanks: Tanks;
  private readonly ticket: Ticket;
  private map?: CityMap;
  private drawn = '';
  private listed = '';
  private light: LightMode;
  private sheet?: { root: HTMLElement; focus(): void; draw?(): void; tick?(): void; close?(): void } | undefined;
  private before?: Element | null;

  constructor(scene: Shown, page: HTMLElement, options: DeskOptions) {
    this.book = new AlertBook((agent, type) => scene.callOf(agent, type));
    this.scene = scene; this.page = page; this.options = options;
    this.light = options.light ?? 'auto';
    this.names(options.name, options.project);
    const pen = button('pen', 'Rename this city', '', () => this.rename(), true), open = el('button', 'open');
    pen.classList.add('rename');
    open.type = 'button'; open.title = 'Change city (C)'; open.setAttribute('aria-label', 'Change city');
    open.onclick = () => void this.cities();
    // `open` lies over the whole plate, the pencil over that.
    this.row.append(el('div', 'city-plate', open, this.crest, el('span', 'words', el('span', 'name', this.title, pen), this.size), icon('down')), this.strip);
    this.streets = button('street', 'See streets', 'V', () => scene.seeStreets());
    this.lamp = button(LIGHT[this.light][0], LIGHT[this.light][1], 'N', () => this.nextLight());
    this.follow = button('follow', 'Follow', 'W', () => scene.followNext());
    for (const b of [this.streets, this.follow]) b.setAttribute('aria-pressed', 'false');
    // A phone draws the side it turns to only then: the button says it is on its way.
    const turn = (way: 1 | -1, b: HTMLElement) => { b.classList.add('busy'); void scene.rotate(way).finally(() => b.classList.remove('busy')); };
    const left = button('left', 'Turn left', 'Q', () => turn(-1, left), true), right = button('right', 'Turn right', 'E', () => turn(1, right), true);
    const tools = el('div', 'city-tools', left, right,
      button('whole', 'Whole city', 'F', () => scene.fit()), this.streets, this.lamp, this.follow, ...options.tools ?? []);
    // On a phone they lie along the bottom: the first few, and the rest behind "More" (phone.css).
    const more = button('up', 'More', '', () => unfold(!tools.classList.contains('all'))), map = button('map', 'Map', '', () => this.openMap());
    const near = [button('plus', 'Closer', '', () => scene.zoomBy(1.4)), button('minus', 'Farther', '', () => scene.zoomBy(1 / 1.4))];
    const unfold = (on: boolean) => { tools.classList.toggle('all', on); more.setAttribute('aria-expanded', String(on)); };
    for (const b of [map, ...near, more]) b.classList.add('phone');
    for (const b of [map, more]) b.classList.add('first');
    tools.prepend(map); tools.append(...near, more);
    unfold(false);
    this.fold = e => { if (!tools.contains(e.target as Node) && tools.classList.contains('all')) unfold(false); };
    addEventListener('pointerdown', this.fold);
    tools.setAttribute('role', 'toolbar'); tools.setAttribute('aria-label', 'View');
    this.alerts.setAttribute('aria-label', 'Alerts'); this.alerts.setAttribute('aria-live', 'polite');
    const mini = el('div', 'city-mini', this.mini, this.frame, button('map', 'Map', 'M', () => this.openMap()), el('div', 'zoom', button('plus', 'Closer', '+', () => scene.zoomBy(1.4), true), button('minus', 'Further', '-', () => scene.zoomBy(1 / 1.4), true)));
    this.frame.title = 'Click to look there';
    let down = false;
    const look = (e: PointerEvent) => { if (this.map) scene.goTo({ at: this.map.tile(e.offsetX, e.offsetY) }, true); };
    this.frame.onpointerdown = e => { down = true; this.frame.setPointerCapture(e.pointerId); look(e); };
    this.frame.onpointermove = e => { if (down) look(e); };
    this.frame.onpointerup = this.frame.onpointercancel = () => { down = false; };
    // Three cards at one place: a building's, the savings and the plan.
    this.money = new Money(page, () => { scene.pick(undefined); this.tanks.toggle(false); });
    this.tanks = new Tanks(page, () => { scene.pick(undefined); this.money.toggle(false); });
    this.ticket = new Ticket(e => scene.goTo({ at: e.at }));
    const name = el('div', 'city-name', this.row, this.ticket.root), chips = el('div', 'city-chips', this.tanks.chip, this.money.chip), top = el('div', 'city-top', name, tools, chips);
    page.append(top, this.alerts, mini);
    // How far down the bar reaches on its right side: the cards hang under it, however it wraps.
    this.bar = new ResizeObserver(() => page.style.setProperty('--bar', `${top.offsetTop + Math.max(...(matchMedia(SMALL).matches ? [name, chips] : [tools, chips]).map(part => part.offsetTop + part.offsetHeight))}px`));
    for (const part of [page, top, name, tools, chips]) this.bar.observe(part);
    addEventListener('keydown', this.key);
    addEventListener('resize', this.resized);
    if (options.light) scene.setMode(options.light);
    this.timer = window.setInterval(() => this.tick(), EVERY);
  }
  private readonly fold: (e: PointerEvent) => void;
  private readonly timer: number;
  private readonly bar: ResizeObserver;

  destroy(): void {
    clearInterval(this.timer); this.bar.disconnect(); this.close(); this.money.destroy(); this.tanks.destroy();
    removeEventListener('pointerdown', this.fold); removeEventListener('keydown', this.key); removeEventListener('resize', this.resized);
    for (const c of ['.city-top', '.city-alerts', '.city-mini']) this.page.querySelector(c)?.remove();
  }

  // What an agent did, for the alerts. `restore`: what's so as the page opens, and nothing else.
  tell(e: WorldEvent): void { this.book.tell(e, Date.now()); this.list(); }
  restore(events: WorldEvent[]): void { this.book.clear(); for (const e of events) this.book.tell(e, Date.now()); this.list(); }

  // The city's name and its project's, and the other cities where somebody waits for the user.
  others(name: string, project: string, asking: string[]): void { this.names(name, project); this.elsewhere = asking; this.say(); }
  private names(name: string, project: string): void {
    this.title.textContent = name; this.title.title = name;
    this.project = project;
    const strip = ofProject(project);
    strip.hidden = name === project;
    this.strip.replaceWith(strip); this.strip = strip;
  }
  private rename(): void {
    const form = naming({ now: this.title.textContent!, project: this.project, save: this.options.rename, done: () => { form.replaceWith(this.row); } });
    this.row.replaceWith(form);
    form.querySelector('input')!.select();
  }
  // Teammates' work that was pulled (docs/pulled-work.md).
  private news = noNews;
  private seen = 0; // which of its buildings was gone to last
  private get awayKey(): string { return 'pulled-away:' + this.project; }
  pulled(news: PulledNews): void { if (news.last?.id !== this.news.last?.id) this.seen = 0; this.news = news; this.list(); }
  // Which Tiny Foremen this is. After an update an alert says so, until it is put away or read (docs/releasing.md).
  private version = '';
  private seenVersion = '';
  is(version: string): void {
    this.version = version;
    try { this.seenVersion = localStorage.getItem(SEEN) ?? ''; if (!this.seenVersion) localStorage.setItem(SEEN, version); } catch { /* not kept: nothing to tell */ }
    this.list();
  }
  private knowsDemo = false; // put away, until the page is opened again
  private sawNew(): void { this.seenVersion = this.version; try { localStorage.setItem(SEEN, this.version); } catch { /* it shows again next time */ } this.list(); }
  private toRaised(): void {
    const all = this.scene.raised(this.news.last?.raised ?? []), going = all.filter(s => s.going), sites = going.length ? going : all;
    if (sites.length) this.scene.goTo({ site: sites[this.seen++ % sites.length]!.id });
  }

  online(on: boolean): void { this.connected = on; this.say(); }
  private say(): void {
    const { elsewhere: e } = this, needs = this.connected && e.length > 0;
    this.size.textContent = !this.connected ? 'Reconnecting...' : needs ? `${e[0]}${e.length > 1 ? ` and ${e.length - 1} more` : ''} needs you` : this.sky.includes(':') ? this.sky : [this.facts, this.sky.toLowerCase()].filter(Boolean).join(', ');
    this.size.classList.toggle('needs', needs);
  }

  // ---------- every moment ----------

  private tick(): void {
    const { scene } = this;
    if (!scene.isReady) return;
    const view = scene.city, now = `${scene.facing}/${view.sites.length}/${view.streets.built.length}/${view.lines.length}/${view.townLevel}`;
    if (now !== this.drawn && !scene.isTurning) {
      this.drawn = now;
      this.map = new CityMap(view, scene.facing);
      this.map.paint(this.mini, MINI.width, MINI.height, { left: 10, right: 10, top: 8, bottom: 40 }, { railway: true, folders: false, districts: false }, 1.6);
      this.facts = `${SIZES[view.townLevel]}, ${count(view.sites.filter(s => s.use !== 'event').length, 'building')}`;
      this.say();
      this.crest.replaceChildren(storeys(view.townLevel));
      this.sheet?.draw?.();
    }
    if (scene.skyWords !== this.sky) { this.sky = scene.skyWords; this.say(); }
    const busy = scene.followedName, pressed = String(!!busy), words = busy ? `Following ${busy}` : 'Follow';
    if (this.follow.getAttribute('aria-pressed') !== pressed) this.follow.setAttribute('aria-pressed', pressed);
    const text = this.follow.querySelector('span')!;
    if (text.textContent !== words) text.textContent = words;
    if (this.streets.getAttribute('aria-pressed') !== String(scene.seesStreets)) this.streets.setAttribute('aria-pressed', String(scene.seesStreets));
    if (scene.showsCard) { this.money.toggle(false); this.tanks.toggle(false); } // a building or a lorry was clicked
    this.money.tick(view, scene.hour, scene.busy);
    this.tanks.tell(this.options.limits?.());
    this.ticket.tick(scene.today, scene.clock);
    if (this.sheet) this.sheet.tick?.(); else this.where();
    this.list();
  }

  // On the small map: what's on screen, and everybody.
  private where(): void {
    const { map, frame } = this, dense = Math.min(2, devicePixelRatio || 1), g = frame.getContext('2d')!;
    if (!map) return;
    if (frame.width !== MINI.width * dense) { frame.width = MINI.width * dense; frame.height = MINI.height * dense; }
    g.setTransform(dense, 0, 0, dense, 0, 0);
    g.clearRect(0, 0, MINI.width, MINI.height);
    // What is on now: a flag. What comes later today: a smaller one. Not films, they are on every evening.
    for (const e of this.scene.today) if (e.kind !== 'film') {
      const p = map.at(e.at), k = e.on ? 1 : 0.72;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, p.y - 17 * k); g.lineTo(p.x + 12 * k, p.y - 12.5 * k); g.lineTo(p.x, p.y - 8 * k); g.lineJoin = 'round';
      g.strokeStyle = '#fff'; g.lineWidth = 4.5 * k; g.stroke(); g.fillStyle = g.strokeStyle = EVENT_COLOUR; g.fill(); g.lineWidth = 2 * k; g.stroke();
    }
    for (const a of this.scene.people()) {
      const p = map.at(a.at);
      g.beginPath(); g.arc(p.x, p.y, a.tone === 'hand' ? 5 : 3.4, 0, 7); g.fillStyle = a.tone === 'hand' ? '#ffd23c' : a.colour; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.stroke();
    }
    const box = this.scene.window(), a = map.paper({ x: box.left, y: box.top }), b = map.paper({ x: box.right, y: box.bottom });
    const x0 = Math.max(2, a.x), y0 = Math.max(2, a.y), x1 = Math.min(MINI.width - 2, b.x), y1 = Math.min(MINI.height - 2, b.y);
    if (x1 - x0 < 4 || y1 - y0 < 4) return;
    g.strokeStyle = '#ffd23c'; g.lineWidth = 2; g.beginPath(); g.roundRect(x0, y0, x1 - x0, y1 - y0, 3); g.stroke();
  }

  private list(): void {
    const now = Date.now(), { news } = this, raised = news.last?.raised.length ? this.scene.raised(news.last.raised) : [], sites = { going: raised.filter(s => s.going).length, all: raised.length }, command = this.options.demo?.();
    const all = this.book.with([...pulledAlerts(news, sites, localStorage.getItem(this.awayKey) ?? ''), ...newAlerts(this.version, this.seenVersion), ...command && !this.knowsDemo ? [demoAlert(command)] : []]).filter(a => a.kind !== 'done' || now - a.at < DONE_STAYS || (this.book.putAway(a.id), false));
    const old = (a: Alert) => { const m = Math.floor((now - a.at) / 60e3); return !a.at ? '' : m < 1 ? 'now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`; }, key = all.map(a => a.id + a.at + old(a) + a.title + a.detail).join();
    if (key === this.listed) return;
    this.listed = key;
    const colours = new Map(this.scene.people().map(p => [p.key, p.colour]));
    this.alerts.replaceChildren(...all.slice(0, MOST).map(a => {
      const card = el('article', a.kind, el('i', 'lamp', icon(LAMP[a.kind])), el('div', '', el('h3', '', a.title), el('p', '', a.detail)), el('time', '', old(a)));
      const colour = colours.get(a.agent);
      if (colour && a.kind === 'asks') { const lamp = card.firstElementChild as HTMLElement; lamp.style.background = colour; lamp.style.color = inkOn(colour); }
      if (a.kind === 'asks') card.append(button('go', 'Go there', 'G', () => this.meet(a.agent)));
      else if (a.kind === 'whose') {
        const say = (me: boolean) => { for (const b of card.querySelectorAll('button')) b.disabled = true; sayWhose(a.id.slice(6), me).catch((err: Error) => { console.warn('could not say whose it is:', err.message); this.listed = ''; }); };
        card.append(el('div', 'choice', button('check', 'Yes, me', '', () => say(true)), button('follow', 'No, a teammate', '', () => say(false))));
      } else {
        if (a.kind === 'pulled' && sites.all) card.append(button('go', 'Go there', '', () => this.toRaised()));
        if (a.kind === 'new') card.append(button('go', 'See what is new', '', () => { visit(newsOf(this.version)); this.sawNew(); }));
        card.append(button('close', 'Put away', '', () => { if (a.kind === 'new') this.sawNew(); else if (a.kind === 'demo') this.knowsDemo = true; else if (a.kind === 'pulled') localStorage.setItem(this.awayKey, a.id.slice(7)); else this.book.putAway(a.id); this.list(); }));
      }
      return card;
    }), ...all.length > MOST ? [el('p', 'more', `${all.length - MOST} more`)] : []);
  }

  private meet(agent: string): void { this.scene.goTo({ agent }); this.options.meet?.(agent); }

  private nextLight(): void {
    this.light = LIGHTS[(LIGHTS.indexOf(this.light) + 1) % 3]!;
    const [image, words] = LIGHT[this.light];
    this.lamp.firstElementChild!.replaceWith(icon(image));
    this.lamp.querySelector('span')!.textContent = words;
    this.lamp.title = words + ' (N)';
    this.scene.setMode(this.light);
  }

  // ---------- sheets ----------

  openMap(find = false): void { if (!this.scene.isReady || this.scene.isTurning) return; const s = new MapSheet(this.scene, () => this.close()); this.put(s); s.draw(); if (find) s.focus(); }
  async cities(): Promise<void> {
    if (this.fetching) return;
    this.fetching = true;
    try { const d = new Drawer(await this.options.plans(), () => this.close(), this.options.phone?.() ? () => { const s = new PhoneSheet(() => this.close()); this.put(s); s.focus(); } : undefined); this.put(d); d.focus(); } catch { this.online(false); } finally { this.fetching = false; }
  }
  private fetching = false;

  private put(sheet: NonNullable<Desk['sheet']>): void {
    if (!this.sheet) { this.before = document.activeElement; this.options.covered?.(true); }
    this.sheet?.close?.(); this.sheet?.root.remove();
    this.sheet = sheet;
    sheet.root.setAttribute('role', 'dialog'); sheet.root.setAttribute('aria-modal', 'true');
    for (const c of this.page.children) (c as HTMLElement).inert = true; // Tab stays in the sheet
    this.page.append(sheet.root);
    this.scene.listen(false);
  }
  private close(): void {
    if (!this.sheet) return;
    this.sheet.close?.(); this.sheet.root.remove();
    this.sheet = undefined;
    for (const c of this.page.children) (c as HTMLElement).inert = false;
    setTimeout(() => { if (!this.sheet) this.scene.listen(true); }, 80); // not the key that closed it, too
    this.options.covered?.(false);
    if (this.before instanceof HTMLElement) this.before.focus();
  }

  private readonly resized = () => this.sheet?.draw?.();
  private readonly key = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof HTMLElement && e.target.matches('input, textarea, select'))) return;
    const k = e.key.toLowerCase(), map = this.sheet instanceof MapSheet;
    if (k === 'm') { if (map) this.close(); else this.openMap(); }
    else if (k === 'c') { if (this.sheet instanceof Drawer) this.close(); else void this.cities(); }
    else if (k === '/') { e.preventDefault(); if (this.sheet instanceof MapSheet) this.sheet.focus(); else this.openMap(true); }
    else if (k === 'escape') { if (this.sheet) this.close(); else { this.money.toggle(false); this.tanks.toggle(false); } }
    else if (this.sheet) return;
    else if (k === 'n') this.nextLight();
    else if (k === 't') this.ticket.press();
    else if (k === 'b') this.money.toggle();
    else if (k === 'l') this.tanks.toggle();
    else if (k === 'g') { const first = this.book.list.find(a => a.kind === 'asks'); if (first) this.meet(first.agent); }
    else if (k === '+' || k === '=') this.scene.zoomBy(1.4);
    else if (k === '-') this.scene.zoomBy(1 / 1.4);
  };
}
