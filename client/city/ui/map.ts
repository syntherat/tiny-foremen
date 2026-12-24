// A city as a blueprint, drawn on a canvas: the small map in the corner, the big one, and the plans
// in the drawer. It lies the way the city is seen, so what's left on the map is left on screen.
import { CELL } from '../../../shared/city/planGrid.ts';
import { Turn } from '../../../shared/city/turned.ts';
import type { CityView } from '../../../shared/city/view.ts';
import type { Zone } from '../../../shared/city/cityPlan.ts';
import type { Point, Rect } from '../../../shared/town.ts';
import { iso, tileAt } from '../../iso.ts';
import { now as there, reachOf, type AirportLevel } from '../../../shared/city/airport.ts';
import { placedAt, type ViewAirport } from '../../../shared/city/airportSite.ts';

const PAPER = { sea: '#123a63', grid: '#1b4a78', land: '#184672', coast: '#8fb6d8', road: '#5f8db6', house: '#a9c8e4', folder: '#ffd23c', ink: '#ffffff', stop: '#ffd23c' };
// The districts in the colours of a game board.
export const DISTRICTS: Record<Zone, [string, string]> = {
  downtown: ['Downtown', '#e0673a'], commercial: ['Shops and offices', '#f6b352'], urbanResidential: ['Flats', '#a48fd0'], residential: ['Houses', '#6f9fe0'], entertainment: ['Going out', '#ee86a6'], education: ['Schools', '#d9b23c'],
  civic: ['City hall', '#6fc0b4'], waterfront: ['Waterfront', '#6cc4d6'], industrial: ['Industry', '#a39b92'], village: ['Village', '#c79f6d'], farmland: ['Farmland', '#86a84f'],
};
// ground: the land in other colours, cell by cell, instead of the districts'.
export type Layers = { railway: boolean; folders: boolean; districts: boolean; ground?: { colour: string; is: (cell: number) => boolean }[] };
export type Part = 'land' | 'streets' | 'railway'; // drawn one over the other, they make the whole map
type Room = { left: number; right: number; top: number; bottom: number };

export class CityMap {
  readonly view: CityView;
  readonly by: Turn;
  private readonly built: Set<number>;
  private readonly box: { x0: number; x1: number; y0: number; y1: number };
  private scale = 1;
  private left = 0;
  private top = 0;

  constructor(view: CityView, turn: number) {
    this.view = view;
    this.by = new Turn(turn, view.width, view.height);
    this.built = new Set(view.streets.built);
    const box = this.box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    view.isle.forEach((isle, i) => {
      if (isle < 0) return;
      const p = this.flat({ x: (i % view.cols + 0.5) * CELL, y: (Math.floor(i / view.cols) + 0.5) * CELL });
      box.x0 = Math.min(box.x0, p.x); box.x1 = Math.max(box.x1, p.x); box.y0 = Math.min(box.y0, p.y); box.y1 = Math.max(box.y1, p.y);
    });
  }

  private flat(p: Point): Point { const q = this.by.point(p); return iso(q.x, q.y); }
  // Where a place (in tiles, as the plan has them) is on the paper, and back.
  at(p: Point): Point { return this.paper(this.flat(p)); }
  paper(p: Point): Point { return { x: p.x * this.scale + this.left, y: p.y * this.scale + this.top }; } // from the picture's own pixels
  tile(x: number, y: number): Point { const t = tileAt((x - this.left) / this.scale, (y - this.top) / this.scale); return this.by.back(t); }

  // The building that stands at this tile.
  site(p: Point) { const x = p.x / CELL, y = p.y / CELL; return this.view.sites.find(({ rect: r }) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h); }

  // `dense`: how many of the canvas's pixels one of the page's is. `line`: a track's width. `part`: only that, on clear paper.
  paint(canvas: HTMLCanvasElement, width: number, height: number, room: Room, layers: Layers, line: number, dense = Math.min(2, devicePixelRatio || 1), part?: Part): void {
    const { view, box } = this, { cols } = view, g = canvas.getContext('2d')!;
    canvas.width = Math.round(width * dense); canvas.height = Math.round(height * dense);
    g.scale(dense, dense);
    const w = Math.max(1, width - room.left - room.right), h = Math.max(1, height - room.top - room.bottom);
    this.scale = Math.min(w / (box.x1 - box.x0), h / (box.y1 - box.y0));
    this.left = room.left + (w - (box.x1 - box.x0) * this.scale) / 2 - box.x0 * this.scale;
    this.top = room.top + (h - (box.y1 - box.y0) * this.scale) / 2 - box.y0 * this.scale;

    if (!part) {
      g.fillStyle = PAPER.sea; g.fillRect(0, 0, width, height);
      g.strokeStyle = PAPER.grid; g.lineWidth = 1; g.beginPath();
      for (let k = 0.5; k < width; k += 30) { g.moveTo(k, 0); g.lineTo(k, height); }
      for (let k = 0.5; k < height; k += 30) { g.moveTo(0, k); g.lineTo(width, k); }
      g.stroke();
    }
    const quad = ({ x, y, w, h }: Rect, grow: number) => {
      const a = this.at({ x: (x - grow) * CELL, y: (y - grow) * CELL }), b = this.at({ x: (x + w + grow) * CELL, y: (y - grow) * CELL }), c = this.at({ x: (x + w + grow) * CELL, y: (y + h + grow) * CELL }), d = this.at({ x: (x - grow) * CELL, y: (y + h + grow) * CELL });
      g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath();
    };
    // Cells next to each other in a row go in one piece: a city has some 50,000.
    const cells = (is: (i: number) => boolean, grow: number) => {
      g.beginPath();
      for (let y = 0; y < view.rows; y++) for (let x = 0; x < cols; x++) {
        const from = x;
        while (x < cols && is(y * cols + x)) x++;
        if (x > from) quad({ x: from, y, w: x - from, h: 1 }, grow);
      }
      g.fill();
    };
    const coast = 0.9 / (this.scale * 24);
    if (!part || part === 'land') {
      g.fillStyle = PAPER.coast; cells(i => view.isle[i]! >= 0, coast);
      g.fillStyle = PAPER.land; cells(i => view.isle[i]! >= 0, 0.02);
    }
    if (part === 'land') return;
    if (part !== 'railway') this.streets(g, cells, quad, layers);
    if (!layers.railway || part === 'streets') return;
    this.railway(g, line);
  }

  private streets(g: CanvasRenderingContext2D, cells: (is: (i: number) => boolean, grow: number) => void, quad: (r: Rect, grow: number) => void, layers: Layers): void {
    const { view } = this, coloured = layers.districts || !!layers.ground;
    if (layers.ground) for (const { colour, is } of layers.ground) { g.fillStyle = colour; cells(is, 0.02); }
    else if (layers.districts) for (const [n, zone] of (Object.keys(DISTRICTS) as Zone[]).entries()) {
      g.fillStyle = DISTRICTS[zone][1];
      cells(i => view.isle[i]! >= 0 && view.zone[i] === n, 0.02);
    }
    if (view.airport?.level) this.airport(g, view.airport, coloured ? '#fbf8ef' : PAPER.road);
    g.fillStyle = coloured ? '#fbf8ef' : PAPER.road; cells(i => !!view.road[i] && this.built.has(i), coloured ? 0.05 : -0.1);
    const houses = (mine: boolean) => { g.beginPath(); for (const s of view.sites) if (!!s.folders === mine) quad(s.rect, -0.1); g.fill(); };
    g.fillStyle = coloured ? 'rgba(18, 40, 70, .38)' : PAPER.house; houses(false);
    if (layers.folders && !coloured) g.fillStyle = PAPER.folder; else if (layers.districts && layers.folders) g.fillStyle = '#1f1d18';
    houses(true);
  }

  // The airport: its runways and aprons, as they are now.
  private airport(g: CanvasRenderingContext2D, site: ViewAirport, colour: string): void {
    const level = (site.now?.ground ?? site.level) as AirportLevel, placed = placedAt(site), { airport } = placed;
    if (!level) return;
    const on = (p: Point) => this.at(placed.tile(p));
    g.fillStyle = g.strokeStyle = colour; g.lineCap = 'butt';
    for (const a of airport.aprons) if (there(a, level)) { g.beginPath(); [{ x: a.x, y: a.y }, { x: a.x + a.w, y: a.y }, { x: a.x + a.w, y: a.y + a.h }, { x: a.x, y: a.y + a.h }].forEach((p, k) => { const q = on(p); if (k) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); }); g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; }
    for (const r of airport.runways) if (there(r, level)) { const e = reachOf(r, level), a = on(e.a), b = on(e.b); g.lineWidth = Math.max(1.6, r.wide * CELL * this.scale * 18); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
  }

  // A white line round these cells.
  outline(canvas: HTMLCanvasElement, is: (i: number) => boolean): void {
    const { cols, rows } = this.view, g = canvas.getContext('2d')!, SIDES = [[1, 0, 1, 0, 1, 1], [-1, 0, 0, 0, 0, 1], [0, 1, 0, 1, 1, 1], [0, -1, 0, 0, 1, 0]] as const;
    g.beginPath(); g.lineCap = 'round';
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (is(y * cols + x)) for (const [dx, dy, ax, ay, bx, by] of SIDES) {
      if (x + dx >= 0 && x + dx < cols && is((y + dy) * cols + x + dx)) continue;
      const a = this.at({ x: (x + ax) * CELL, y: (y + ay) * CELL }), b = this.at({ x: (x + bx) * CELL, y: (y + by) * CELL });
      g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
    }
    g.strokeStyle = PAPER.sea; g.lineWidth = 6; g.stroke(); g.strokeStyle = PAPER.ink; g.lineWidth = 3; g.stroke();
  }

  private railway(g: CanvasRenderingContext2D, line: number): void {
    const { view } = this;
    g.lineJoin = g.lineCap = 'round';
    const way = (curve: Point[]) => { g.beginPath(); curve.forEach((p, k) => { const q = this.at({ x: p.x * CELL, y: p.y * CELL }); if (k) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); }); };
    for (const l of view.lines) { way(l.curve); g.strokeStyle = PAPER.sea; g.lineWidth = line + 3; g.stroke(); }
    for (const l of view.lines) { way(l.curve); g.strokeStyle = PAPER.ink; g.lineWidth = line + 1; g.stroke(); }
    for (const l of view.lines) { way(l.curve); g.strokeStyle = view.routes?.[l.route ?? -1]?.colour ?? '#8b9198'; g.lineWidth = line - 0.6; g.stroke(); }
    for (const s of view.stations) {
      const main = s.name === 'Central', r = main ? line * 1.5 + 1 : line * 0.75 + 0.5;
      if (!main && line < 3) continue;
      const p = this.at(middle(s.rect));
      g.beginPath(); g.roundRect(p.x - r, p.y - r, 2 * r, 2 * r, r * 0.4); g.fillStyle = main ? PAPER.stop : PAPER.ink; g.fill(); g.strokeStyle = '#1f1d18'; g.lineWidth = main ? 1.8 : 1.3; g.stroke();
    }
  }
}

export const middle = (r: Rect): Point => ({ x: (r.x + r.w / 2) * CELL, y: (r.y + r.h / 2) * CELL });

// Places names so that none lies on another, or on the railway if that can be helped. Each spot is
// tried in turn; a name that finds none is left out.
export class Names {
  private readonly taken: [number, number, number, number][] = [];
  private readonly tracks: Point[];
  private readonly width: number;
  constructor(tracks: Point[], width: number) { this.tracks = tracks; this.width = width; }
  block(x: number, y: number, w: number, h: number): void { this.taken.push([x, y, x + w, y + h]); }
  put(p: Point, w: number, h: number, off: number, must: boolean): Point | undefined {
    const spots = [[off, -h / 2], [-w - off, -h / 2], [-w / 2, off], [-w / 2, -h - off], [off, off / 2], [-w - off, off / 2], [off, -h - off / 2], [-w - off, -h - off / 2]] as const;
    for (const clear of must ? [true, false] : [true]) for (const [dx, dy] of spots) {
      const x = p.x + dx, y = p.y + dy;
      if (x < 4 || x + w > this.width - 4 || this.taken.some(t => t[0] < x + w && t[2] > x && t[1] < y + h && t[3] > y)) continue;
      if (clear && this.tracks.some(t => t.x > x - 3 && t.x < x + w + 3 && t.y > y && t.y < y + h)) continue;
      this.block(x, y, w, h);
      return { x, y };
    }
    return undefined;
  }
}
