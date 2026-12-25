// The plan drawer: every city as its own blueprint, to pick another one.
import type { CityView } from '../../../shared/city/view.ts';
import { CityMap } from './map.ts';
import { button, count, el, ofProject, SIZES } from './parts.ts';

// view: none if it isn't built yet. project: its name, if the city has one of its own.
export type Plan = { name: string; project?: string; view: () => CityView | undefined | Promise<CityView | undefined>; open: () => void; here?: boolean; working?: number; needsYou?: boolean };
export type Plans = { plans: Plan[]; more?: { name: string; detail: string; open: () => void }[] }; // more: projects not started yet

export class Drawer {
  readonly root = el('section', 'city-sheet drawer');
  private gone = false;

  // phone: lets the user's phone in; not there on the phone itself.
  constructor({ plans, more = [] }: Plans, leave: () => void, phone?: () => void) {
    this.root.setAttribute('aria-label', 'Your cities');
    const sheets = plans.map(p => {
      const canvas = el('canvas'), facts = el('span', 'facts'), sheet = el('button', p.here ? 'plan here' : 'plan', canvas, el('span', 'block', el('b', '', p.name), ...p.project ? [ofProject(p.project)] : [], facts));
      sheet.type = 'button'; sheet.title = p.project ? `${p.name}\nProject: ${p.project}` : p.name;
      if (p.here) sheet.setAttribute('aria-current', 'true');
      sheet.onclick = () => { if (p.here) leave(); else p.open(); };
      return { sheet, canvas, facts, p };
    });
    this.root.append(el('header', '', el('h1', '', 'Plan drawer'), el('p', '', `${count(plans.length, 'city', 'cities')}, one sheet each`)), button('close', 'Back', 'Esc', leave, false), el('div', 'plans', ...sheets.map(s => s.sheet)));
    if (phone) { const b = button('phone', 'On your phone', '', phone); b.classList.add('to-phone'); this.root.querySelector(':scope > .city-button')!.before(b); }
    if (more.length) this.root.append(el('h2', '', 'Not started yet'), el('p', '', 'Claude has worked in these. Pick one to survey the land and start its city.'), el('div', 'folders', ...more.map(m => {
      const b = el('button', 'folder', el('b', '', m.name), el('small', '', m.detail));
      b.type = 'button'; b.onclick = m.open;
      return b;
    })));
    // One after the other, so the drawer opens at once.
    void (async () => {
      for (const { canvas, facts, p } of sheets) {
        await new Promise(r => setTimeout(r, 0));
        if (this.gone) return;
        const view = await Promise.resolve(p.view()).catch(() => undefined);
        if (!view) { facts.append(el('small', '', 'Opens as a city soon')); continue; }
        new CityMap(view, 0).paint(canvas, 640, 330, { left: 26, right: 26, top: 22, bottom: 74 }, { railway: true, folders: true, districts: false }, 1.8);
        facts.append(el('small', '', SIZES[view.townLevel]!), el('small', '', count(view.sites.length, 'building')));
        const now = p.needsYou ? 'Needs you' : p.working ? `${p.working} working` : p.here ? 'You are here' : '';
        if (now) facts.append(el('small', p.needsYou ? 'needs' : '', now));
      }
    })();
  }

  focus(): void { (this.root.querySelector('.plan.here') as HTMLElement | null)?.focus(); }
  close(): void { this.gone = true; }
}
