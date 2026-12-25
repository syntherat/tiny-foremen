// Names over the city: HTML above the picture, so they stay sharp and one size. Where two would
// touch, the one that matters more shows.
import type * as Phaser from 'phaser';
import { DENSE } from '../device.ts';
import { el } from './ui/parts.ts';

export type Label = { id: string; text: string; x: number; y: number; rank: number; from: number; station?: string[]; look?: 'hall' | 'yard'; more?: number; works?: boolean }; // x, y: the map; from: the zoom it appears at; station: its lines' colours; more: folders that share it; works: being built
const MOST = 80, GAP = 6, STAKE = 12; // each name is a tag on a stake

export class Labels {
  private readonly root = document.createElement('div');
  private readonly made = new Map<string, { el: HTMLElement; w: number; h: number; was: string }>();
  private readonly shown = new Set<string>();
  private list: Label[] = [];
  private last = '';

  constructor(parent: HTMLElement) {
    this.root.className = 'city-labels';
    parent.appendChild(this.root);
  }

  // Another side of the city, or another building picked: `first` always shows.
  set(list: Label[]): void { this.list = [...list].sort((a, b) => b.rank - a.rank); this.last = ''; }
  show(on: boolean): void { this.root.style.display = on ? '' : 'none'; }

  update(cam: Phaser.Cameras.Scene2D.Camera, picked?: string): void {
    const { midPoint: m } = cam, [zoom, width, height] = [cam.zoom / DENSE, cam.width / DENSE, cam.height / DENSE], key = [zoom, width, height, m.x, m.y, picked].join();
    if (key === this.last) return;
    this.last = key;
    const taken: { x0: number; y0: number; x1: number; y1: number }[] = [], now = new Set<string>();
    const order = picked ? [...this.list.filter(l => l.id === picked), ...this.list.filter(l => l.id !== picked)] : this.list;
    for (const l of order) {
      if (now.size >= MOST) break;
      if (zoom < l.from && l.id !== picked) continue;
      const x = Math.round((l.x - m.x) * zoom + width / 2), y = Math.round((l.y - m.y) * zoom + height / 2);
      if (x < -60 || x > width + 60 || y < 0 || y > height + 30 + STAKE) continue;
      const { el, w, h } = this.of(l), box = { x0: x - w / 2 - GAP, y0: y - h - STAKE - GAP, x1: x + w / 2 + GAP, y1: y };
      if (taken.some(t => t.x0 < box.x1 && t.x1 > box.x0 && t.y0 < box.y1 && t.y1 > box.y0)) continue;
      taken.push(box);
      now.add(l.id);
      el.style.transform = `translate(${x - Math.round(w / 2)}px, ${y - h - STAKE}px)`;
      el.classList.toggle('picked', l.id === picked);
      if (!this.shown.has(l.id)) el.style.visibility = 'visible';
    }
    for (const id of this.shown) if (!now.has(id)) this.made.get(id)!.el.style.visibility = 'hidden';
    this.shown.clear();
    for (const id of now) this.shown.add(id);
  }

  private of(l: Label) {
    let m = this.made.get(l.id);
    const now = [l.text, l.more, l.works, l.station].join();
    if (!m || m.was !== now) {
      const tag = m?.el ?? this.root.appendChild(document.createElement('div'));
      tag.className = [l.station ? 'station' : l.look ?? '', l.works ? 'works' : ''].join(' ').trim();
      tag.replaceChildren(...l.station?.length ? [el('i', '', ...l.station.map(c => { const dot = el('b'); dot.style.background = c; return dot; }))] : [], l.text, ...l.more ? [el('em', '', '+' + l.more)] : []);
      this.made.set(l.id, m = { el: tag, w: tag.offsetWidth, h: tag.offsetHeight, was: now });
    }
    return m;
  }
}
