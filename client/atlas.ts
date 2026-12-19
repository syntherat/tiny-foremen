// The sea chart: every project is an island. The ones you started show their
// real town, small; the ones you never started are shapes in the fog. Click one
// to travel there (client/travel.ts); a foggy one is started first.
//
// Plain page elements over the game, so it scrolls, and the keyboard reaches
// every island. It asks the server for news every few seconds while open.

import { noise } from '../shared/noise.ts';
import { biomeOf, seedOf, type Biome } from '../shared/terrain.ts';
import { projectLabel, type TownMap } from '../shared/town.ts';
import { sortIslands, type Chart, type ChartIsland, type FogIsland, type ProjectState, type SortBy } from '../shared/chart.ts';
import { setUpSprites } from './clouds.ts';
import { drawIsland, drawUnexplored } from './islandPicture.ts';
import { currentProject, fetchChart, fetchIsland, setState } from './projects.ts';

const REFRESH_MS = 4000;
const SORT_KEY = 'tiny-foremen-chart-sort';
const SORTS: Record<SortBy, string> = { recent: 'Recent', busy: 'Busy', name: 'Name' };
const LAND: Record<Biome, string> = {
  meadow: 'Meadows', autumn: 'Autumn woods', boreal: 'Snowy forest', desert: 'Desert', tropics: 'Tropics', blossom: 'Blossom groves',
};
const ISLAND_WIDTH = { least: 230, most: 400 }; // css pixels: by how many buildings it has
const FOG_WIDTH = 170;

export type Destination = { folder: string; name: string; unexplored: boolean };

type Card = { el: HTMLElement; button: HTMLButtonElement; picture: HTMLElement; meta: HTMLElement; drawn: string };

export class Atlas {
  private box = document.createElement('div');
  private note = element('p', 'note');
  private isles = element('div', 'isles');
  private fogTitle = element('h2', '', 'Uncharted waters');
  private fogHint = element('p', 'hint', 'Claude has worked in these projects, but their worlds are not built yet. Choose one to explore it.');
  private fog = element('div', 'isles');
  private hiddenButton = element('button', '');
  private closeButton = element('button', 'close', '✕ Close');
  private cards = new Map<string, Card>(); // by folder
  private toDraw: (() => Promise<void> | void)[] = [];
  private drawing = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private chart: Chart = { islands: [], fog: [] };
  private sort: SortBy = 'recent';
  private showHidden = false;
  private onTravel: (to: Destination) => void;
  private before: Element | null = null; // what had the keyboard before it opened

  constructor(onTravel: (to: Destination) => void) {
    this.onTravel = onTravel;
    setUpSprites();
    const saved = localStorage.getItem(SORT_KEY);
    if (saved && saved in SORTS) this.sort = saved as SortBy;

    this.box.id = 'atlas';
    this.box.hidden = true;
    this.box.tabIndex = -1;
    this.box.setAttribute('role', 'dialog');
    this.box.setAttribute('aria-label', 'Map of your projects');
    const bar = element('header', '');
    const sorts = element('div', 'sorts');
    for (const by of Object.keys(SORTS) as SortBy[]) {
      const b = element('button', '', SORTS[by]);
      b.setAttribute('aria-pressed', String(by === this.sort));
      b.addEventListener('click', () => {
        this.sort = by;
        localStorage.setItem(SORT_KEY, by);
        for (const other of sorts.children) other.setAttribute('aria-pressed', String(other === b));
        this.show();
      });
      sorts.append(b);
    }
    this.closeButton.title = 'Back to the town (Esc)';
    this.closeButton.addEventListener('click', () => this.close());
    this.hiddenButton.addEventListener('click', () => {
      this.showHidden = !this.showHidden;
      this.show();
    });
    bar.append(element('h1', '', 'Your islands'), sorts, this.closeButton);
    this.note.setAttribute('role', 'status');
    const fogBar = element('div', 'fog-bar');
    fogBar.append(this.fogTitle, this.hiddenButton);
    this.box.append(bar, this.note, this.isles, fogBar, this.fogHint, this.fog);
    document.body.append(this.box);

    // The game listens for keys on the window: while the chart is open, they're the chart's.
    this.box.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.stopPropagation();
      if (e.key === 'Escape' || e.key.toLowerCase() === 'm') this.close();
    });
  }

  get isOpen(): boolean {
    return !this.box.hidden;
  }

  // `note`: something to say at the top, e.g. why the town you asked for can't be shown.
  open(note = ''): void {
    this.note.textContent = note;
    if (!this.isOpen) {
      this.before = document.activeElement;
      this.box.hidden = false;
      this.box.focus({ preventScroll: true });
      this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
    }
    void this.refresh();
  }

  // Back to the town you were in, if there is one. `anyway`: you're travelling.
  close(anyway = false): void {
    if (!this.isOpen || (!anyway && !this.hasTown())) return;
    this.box.hidden = true;
    clearInterval(this.timer);
    if (this.before instanceof HTMLElement) this.before.focus({ preventScroll: true });
  }

  private hasTown(): boolean {
    return document.querySelector('#game canvas') !== null && this.chart.islands.some((i) => i.folder === currentProject());
  }

  private async refresh(): Promise<void> {
    try {
      this.chart = await fetchChart();
    } catch (err) {
      this.note.textContent = `Could not load the map: ${(err as Error).message}`;
      return;
    }
    this.show();
  }

  // ---------- the islands ----------

  private show(): void {
    const { islands, fog } = this.chart;
    const hidden = fog.filter((f) => f.hidden).length;
    if (hidden === 0) this.showHidden = false;
    const shownFog = fog.filter((f) => this.showHidden || !f.hidden);

    const started = sortIslands(islands, this.sort).map((i) => this.islandCard(i));
    const foggy = sortIslands(shownFog, this.sort).map((f) => this.fogCard(f));
    place(this.isles, started);
    place(this.fog, foggy);

    const known = new Set([...islands, ...fog].map((i) => i.folder));
    for (const folder of this.cards.keys()) if (!known.has(folder)) this.cards.delete(folder);

    this.closeButton.hidden = !this.hasTown();
    this.fogTitle.hidden = this.fogHint.hidden = fog.length === 0;
    this.hiddenButton.hidden = hidden === 0;
    this.hiddenButton.textContent = this.showHidden ? 'Leave out hidden' : `Show hidden (${hidden})`;
  }

  private islandCard(island: ChartIsland): HTMLElement {
    const here = island.folder === currentProject();
    const card = this.cardFor(island.folder, 'island', () => {
      if (here && this.hasTown()) this.close();
      else this.onTravel({ folder: island.folder, name: island.name, unexplored: false });
    }, 'Back into the fog', 'Stop showing its sessions. Its town is kept for when you start it again.', 'fog');
    const width = Math.round(Math.min(ISLAND_WIDTH.most, ISLAND_WIDTH.least + Math.sqrt(island.buildings) * 9));
    card.el.style.setProperty('--wide', `${width}px`);
    card.el.classList.toggle('here', here);
    card.el.classList.toggle('busy', island.workers > 0);
    card.el.classList.toggle('asking', island.asking > 0);
    const twins = this.chart.islands;
    card.button.title = island.folder;
    fill(card.meta, [
      ['b', projectLabel(island, twins)],
      ['span', island.sketch ? `${plural(island.files, 'file')} · ${plural(island.buildings, 'building')}` : 'Not built yet'],
      ['em', [here ? 'You are here' : '', island.workers ? `${plural(island.workers, 'worker')}` : '', island.asking ? `${island.asking} waiting for you` : ''].filter(Boolean).join(' · ')],
    ]);
    if (card.drawn !== `${island.sketch}:${width}`) {
      card.drawn = `${island.sketch}:${width}`;
      this.draw(async () => {
        let picture: HTMLCanvasElement;
        if (island.sketch) {
          const town: TownMap = await fetchIsland(island.folder);
          picture = drawIsland(town, width * ratio());
          card.button.title = `${island.folder}\n${LAND[biomeOf(town.world)]}`;
        } else picture = drawUnexplored(island.folder, width * ratio());
        card.picture.querySelector('canvas')?.remove();
        card.picture.prepend(picture);
      });
    }
    return card.el;
  }

  private fogCard(island: FogIsland): HTMLElement {
    const card = this.cardFor(island.folder, 'unexplored', () => this.onTravel({ folder: island.folder, name: island.name, unexplored: true }),
      island.hidden ? 'Show again' : 'Hide', island.hidden ? 'Put it back on the map' : 'Leave it off the map', island.hidden ? 'fog' : 'hidden');
    card.el.style.setProperty('--wide', `${FOG_WIDTH}px`);
    card.el.classList.toggle('put-away', island.hidden);
    card.button.title = island.folder;
    const twin = this.chart.fog.some((o) => o !== island && o.name === island.name);
    fill(card.meta, [['b', twin ? island.folder.split(/[/\\]/).slice(-2).join('/') : island.name], ['span', `Last used ${ago(island.used)}`]]);
    if (card.drawn !== 'fog') {
      card.drawn = 'fog';
      for (let i = 0; i < 3; i++) {
        const puff = element('i', 'fog-puff');
        puff.style.backgroundImage = `var(--cloud${i})`;
        puff.style.animationDelay = `${-noise(seedOf(island.folder), i, 331) * 14}s`;
        card.picture.append(puff);
      }
      this.draw(() => card.picture.prepend(drawUnexplored(island.folder, FOG_WIDTH * ratio())));
    }
    return card.el;
  }

  // An island's elements, made once and kept, so that news every few seconds
  // doesn't disturb what you're pointing at. `kind` changes when it's explored.
  private cardFor(folder: string, kind: string, onClick: () => void, action: string, actionTitle: string, to: ProjectState): Card {
    let card = this.cards.get(folder);
    if (!card?.el.classList.contains(kind)) {
      const el = element('article', kind), button = element('button', 'go'), picture = element('span', 'picture'), meta = element('span', 'meta');
      // A little out of line, always the same way, like islands are.
      const seed = seedOf(folder);
      el.style.setProperty('--dx', `${Math.round((noise(seed, 1, 332) - 0.5) * 36)}px`);
      el.style.setProperty('--dy', `${Math.round((noise(seed, 2, 332) - 0.5) * 44)}px`);
      button.append(picture, meta);
      el.append(button, element('button', 'put'));
      card = { el, button, picture, meta, drawn: '' };
      this.cards.set(folder, card);
    }
    card.button.onclick = onClick;
    const put = card.el.querySelector<HTMLButtonElement>('.put')!;
    if (put.textContent !== action) put.textContent = action;
    put.title = actionTitle;
    put.onclick = async () => {
      try {
        await setState(folder, to);
      } catch (err) {
        this.note.textContent = `That didn't work: ${(err as Error).message}`;
      }
      await this.refresh();
    };
    return card;
  }

  // One picture at a time, a frame apart: the page stays smooth while they come in.
  private draw(job: () => Promise<void> | void): void {
    this.toDraw.push(job);
    if (this.drawing) return;
    this.drawing = true;
    const next = async () => {
      const now = this.toDraw.shift();
      if (!now) {
        this.drawing = false;
        return;
      }
      try {
        await now();
      } catch (err) {
        console.warn('could not draw an island:', (err as Error).message);
      }
      setTimeout(next, 16);
    };
    setTimeout(next, 0);
  }
}

// ---------- small helpers ----------

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = text;
  return el;
}

// Put the cards in this order, moving only if it changed (moving takes the keyboard off them).
function place(parent: HTMLElement, cards: HTMLElement[]): void {
  if (cards.length === parent.children.length && cards.every((c, i) => parent.children[i] === c)) return;
  const focused = document.activeElement;
  parent.replaceChildren(...cards);
  if (focused instanceof HTMLElement && parent.contains(focused)) focused.focus({ preventScroll: true });
}

function fill(meta: HTMLElement, lines: ['b' | 'span' | 'em', string][]): void {
  const key = JSON.stringify(lines);
  if (meta.dataset.key === key) return;
  meta.dataset.key = key;
  meta.replaceChildren(...lines.filter(([, text]) => text).map(([tag, text]) => element(tag, '', text)));
}

function ratio(): number {
  return Math.min(2, window.devicePixelRatio || 1);
}

function plural(n: number, one: string): string {
  return `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
}

function ago(ms: number): string {
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days < 1) return 'today';
  if (days < 2) return 'yesterday';
  if (days < 60) return `${days} days ago`;
  return `${Math.round(days / 30)} months ago`;
}
