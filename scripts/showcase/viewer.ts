import { CREW_SHOWS, folkFrame, type FolkSheet } from '../../shared/city/folk.ts';
import Phaser from 'phaser';
import type { Rendered } from '../render/scene.ts';
import { exhibit, exhibition, width, depth, type Site } from './layout.ts';
import { LiveTurn, warm, type Ground } from './turn.ts';
import { files } from '../render/build.ts';

type Sprite = Omit<Rendered, 'png'> & { image?: HTMLImageElement };
type Pack = { manifest: Record<string, Sprite>; data: Record<string, string>; files?: Record<string, string>; crew?: FolkSheet };
const base = '/assets/rendered/showcase/';
const pack = (window as Window & { preview?: Pack }).preview;
if (pack?.files) files.url = url => pack.files![decodeURI(url)] ?? url;
const byId = (id: string) => document.getElementById(id)!;
const menu = (id: string) => byId(id) as HTMLSelectElement;
const blocks = exhibit();
const sites = blocks.flatMap(b => b.sites);
const buildings = sites.filter(s => s.design);
const places: [string, number, number, number][] = [
  ['Downtown', 24, 16, 0.65], ['Garden district', 6, 9, 1.55], ['University', 25, 4, 1.45],
  ['Industrial district', 44, 10, 1.13], ['Medical district', 11, 28, 1.28],
  ['Stadiums', 12, 40, 1.08], ['Arts quarter', 26, 46, 1.2], ['Waterfront', 26, 70, 1.22],
];
const modes = ['City', 'Street cutaway', 'Plan'];
const $ = (id: string, fn: () => void) => byId(id).onclick = fn;
const project = (x: number, z: number, turn: number) => {
  for (let i = 0; i < turn; i++) [x, z] = [z, -x];
  return { x: (x - z) * 48, y: (x + z) * 24 };
};
const road = new Set(['straight', 'crossroad-path', 'intersection-path', 'bend']);
type Item = { site: Site; pic: Sprite; x: number; y: number; order: number };

class Showcase extends Phaser.Scene {
  private manifest!: Pack['manifest'];
  private surface!: Phaser.Textures.CanvasTexture;
  private target?: Site;
  private focus = { x: 0, y: 0 };
  private zoom = 1;
  private turn = 0;
  private mode = 0;
  private night = false;
  private revision = 0;
  private visible: Item[] = [];
  private pointer?: { x: number; y: number };
  private ready = false;
  private cast = new Image();
  private crew?: FolkSheet;
  private walking = false;
  private step = 0;
  private live?: LiveTurn;
  private turning = false;
  private queued = 0;
  private painted?: () => void;

  update(time: number) {
    if (!this.walking || !this.ready || this.step === Math.floor(time / 72)) return;
    this.step = Math.floor(time / 72);
    void this.paint();
  }

  private stopWalk() {
    this.walking = false;
    byId('walk').textContent = 'Walk · W';
  }

  private walker() {
    const t = (this.step % 840) / 420;
    const pos = project(20.8 + 8.4 * (1 - Math.abs(t - 1)), 16.4, this.turn);
    const dir = ((t < 1 ? 2 : 6) - this.turn * 2 + 8) % 8;
    return { ...pos, frame: this.crew!.frames[folkFrame(this.crew!, CREW_SHOWS, 'hammer', 'walk', dir, this.step % 8 / 8)]! };
  }

  create() {
    const canvas = this.game.canvas;
    this.surface = this.textures.createCanvas('city', innerWidth, innerHeight)!;
    const image = this.add.image(0, 0, 'city').setOrigin(0);
    this.scale.on('resize', () => {
      this.surface.setSize(innerWidth, innerHeight);
      image.setSizeToFrame();
      if (this.ready) void this.paint();
    });
    for (const [name] of places) menu('place').add(new Option(name, name));
    for (const d of exhibition) menu('design').add(new Option(d.name, d.id));
    menu('place').onchange = () => this.visit(menu('place').selectedIndex);
    menu('design').onchange = () => {
      const s = buildings.find(b => b.design?.id === menu('design').value);
      if (s) this.inspect(s);
    };
    $('walk', () => {
      if (this.walking) return this.visit(0);
      this.target = undefined;
      this.mode = 0;
      byId('mode').textContent = 'City · V';
      this.describe('Downtown walk', 'Watch the worker along the north side of the towers');
      this.walking = true;
      byId('walk').textContent = 'Stop · W';
      menu('place').selectedIndex = -1;
      this.centre(25, 16, Math.min(2.2, innerWidth / 540, innerHeight / 340));
    });
    $('reset', () => this.overview());
    $('time', () => {
      this.night = !this.night;
      byId('time').textContent = (this.night ? 'Day' : 'Night') + ' · N';
      void this.paint();
    });
    $('mode', () => {
      this.mode = (this.mode + 1) % 3;
      byId('mode').textContent = modes[this.mode] + ' · V';
      void this.paint();
    });
    $('left', () => this.rotate(3));
    $('right', () => this.rotate(1));
    $('in', () => this.magnify(1.35));
    $('out', () => this.magnify(1 / 1.35));
    window.onkeydown = e => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const id = ({ w: 'walk', q: 'left', e: 'right', v: 'mode', n: 'time', escape: 'reset' } as Record<string, string>)[e.key.toLowerCase()];
      if (id) byId(id).click();
    };
    canvas.onwheel = e => {
      e.preventDefault();
      this.magnify(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY);
    };
    canvas.onpointerdown = e => {
      canvas.setPointerCapture(e.pointerId);
      this.pointer = { x: e.clientX, y: e.clientY };
    };
    canvas.onpointermove = e => {
      if (!this.pointer) return;
      this.focus.x -= e.movementX / this.zoom;
      this.focus.y -= e.movementY / this.zoom;
      void this.paint();
    };
    canvas.onpointercancel = () => this.pointer = undefined;
    canvas.onpointerup = e => {
      const start = this.pointer;
      this.pointer = undefined;
      if (!start || Math.hypot(start.x - e.clientX, start.y - e.clientY) > 5) return;
      const x = this.focus.x + (e.clientX - innerWidth / 2) / this.zoom;
      const y = this.focus.y + (e.clientY - innerHeight / 2) / this.zoom;
      const hit = this.visible.findLast(i => {
        if (!i.site.design) return false;
        const w = (this.turn % 2 ? i.site.design.depth : i.site.design.width) / 2;
        const d = (this.turn % 2 ? i.site.design.width : i.site.design.depth) / 2;
        const u = (x - i.x) / 96, v = (y - i.y) / 48;
        if (Math.abs(u + v) <= w && Math.abs(v - u) <= d) return true;
        if (this.mode === 2) return false;
        const a = (x - i.x) * 2 + i.pic.originX, b = (y - i.y) * 2 + i.pic.originY;
        if (a < 0 || b < 0 || a >= i.pic.width || b >= i.pic.height) return false;
        const c = document.createElement('canvas').getContext('2d')!;
        c.drawImage(i.pic.image!, Math.floor(a), Math.floor(b), 1, 1, 0, 0, 1, 1);
        return c.getImageData(0, 0, 1, 1).data[3]! > 100;
      });
      if (hit) this.inspect(hit.site);
      else {
        this.target = undefined;
        this.describe('Street inspection', 'Clear selection by visiting a district');
        this.pointerFocus = { x, y };
        void this.paint();
      }
    };
    void this.startPreview();
  }

  private pointerFocus?: { x: number; y: number };
  private async startPreview() {
    this.manifest = pack?.manifest ?? await (await fetch(base + 'manifest.json')).json();
    this.cast.src = pack?.data.worker ?? '/client/public/art/cast/crew.png';
    this.crew = pack?.crew ?? await (await fetch('/client/public/art/cast/crew.json')).json() as FolkSheet;
    await this.cast.decode();
    this.ready = true;
    this.visit(0);
    this.live = new LiveTurn();
    void warm();
  }

  private describe(title: string, info = 'Drag to explore · Scroll to zoom · Select a building') {
    this.stopWalk();
    byId('tag').textContent = this.target?.design?.kind ?? 'Exhibition city';
    byId('name').textContent = title;
    byId('info').textContent = info;
    menu('design').value = this.target?.design?.id ?? '';
    this.pointerFocus = undefined;
  }

  private centre(x: number, z: number, zoom: number) {
    this.focus = project(x, z, this.turn);
    this.zoom = zoom;
    void this.paint();
  }

  private visit(index: number) {
    const [name, x, z, zoom] = places[index]!;
    menu('place').selectedIndex = index;
    this.target = undefined;
    this.describe(name);
    this.focus = project(x, z, this.turn);
    if (!index) this.focus.y -= 185;
    if (index === 2) this.pointerFocus = project(25, 4, this.turn);
    this.zoom = zoom * Math.min(innerWidth / 1400, innerHeight / 830);
    void this.paint();
  }

  private inspect(s: Site) {
    this.target = s;
    const d = s.design!;
    this.describe(d.name, d.width + ' × ' + d.depth + ' road cells · ' + d.collection);
    menu('place').selectedIndex = -1;
    const p = this.manifest[s.name + '-' + (this.turn + s.turn) % 4]!;
    this.focus = project(s.x, s.z, this.turn);
    this.focus.y += (p.height / 2 - p.originY) / 2;
    this.zoom = Math.min(2.35, innerHeight * 1.48 / p.height, innerWidth * 1.65 / p.width);
    void this.paint();
  }

  private overview() {
    this.target = undefined;
    menu('place').selectedIndex = -1;
    this.describe('Harbour City', buildings.length + ' sites · 81 designs · 27 building types');
    this.centre(width / 2, depth / 2, Math.min((innerWidth - 40) / 6120, (innerHeight - 140) / 3100));
  }

  // The centre of the screen as a point of the city, in road units, whatever the direction.
  private ground() {
    const X = this.focus.x / 48, Y = this.focus.y / 24;
    let x = (X + Y) / 2, z = (Y - X) / 2;
    for (let i = 0; i < this.turn; i++) [x, z] = [-z, x];
    return { x, z };
  }

  private rotate(dir: number) {
    if (this.turning) { this.queued = dir; return; } // turn again once this turn ends
    const live = this.ready && this.mode === 0 && !this.walking && this.live;
    const from = this.turn, start = this.ground();
    this.turn = (this.turn + dir) % 4;
    const rotatePoint = ({ x, y }: { x: number; y: number }) => project(x / 96 + y / 48, y / 48 - x / 96, dir);
    this.focus = rotatePoint(this.focus);
    if (this.pointerFocus) this.pointerFocus = rotatePoint(this.pointerFocus);
    if (menu('place').selectedIndex === 0) {
      const offset = rotatePoint({ x: 0, y: -185 });
      this.focus.x -= offset.x;
      this.focus.y -= offset.y + 185;
    }
    if (!live) {
      if (this.target) this.inspect(this.target);
      else void this.paint();
      return;
    }
    // Turn the city live in 3D, while the pictures for the new direction are drawn underneath.
    const end = this.ground(), zoom = this.zoom, night = this.night;
    const units = Math.hypot(innerWidth, innerHeight * 2) / (2 * 67.9 * zoom) + 9;
    const near = (p: { x: number; z: number }, s: Site) => Math.hypot(s.x - p.x, s.z - p.z) < units;
    const sites = blocks.flatMap(b => b.sites).filter(s => (near(start, s) || near(end, s)) &&
      !(zoom < 0.38 && ['worker', 'lamp', 'sedan', 'van'].includes(s.name)));
    const ground: Ground = [];
    const add = (x: number, z: number, w: number, d: number, colour: string) => ground.push({ x, z, w, d, colour });
    for (const [extra, day, dark] of [[3.2, '#7ed6cd', '#235569'], [1.9, '#77867e', '#384353'], [1.67, '#ded9be', '#536177'], [1, '#98bf77', '#294957']] as const) {
      add(width / 2, depth / 2, width + extra, depth + extra, night ? dark : day);
    }
    for (const b of blocks) {
      if (b.z >= depth - 8) add(b.x + 5, depth + 1.35, 1, 2, night ? '#554c4c' : '#c29868');
      if (b.z === 16 && b.x >= 20 || b.z < 16 && b.x >= 30) add(b.x + 5, b.z + 4, 9, 7, night ? '#394756' : '#c1c9bb');
    }
    this.turning = true;
    const drawn = new Promise<void>(r => { this.painted = r; });
    if (this.target) this.inspect(this.target);
    else void this.paint();
    void this.live!.run({ sites, ground, water: night ? '#173951' : '#5cb9c4', night, zoom,
      from, to: this.turn, dir: dir === 1 ? 1 : -1, start, end }, drawn).finally(() => {
      this.turning = false;
      const next = this.queued;
      this.queued = 0;
      if (next) this.rotate(next);
    });
  }

  private magnify(factor: number, x = innerWidth / 2, y = innerHeight / 2) {
    const next = Phaser.Math.Clamp(this.zoom * factor, 0.08, 4);
    this.focus.x += (x - innerWidth / 2) * (1 / this.zoom - 1 / next);
    this.focus.y += (y - innerHeight / 2) * (1 / this.zoom - 1 / next);
    this.zoom = next;
    void this.paint();
  }

  private async paint() {
    if (!this.ready) return;
    const revision = ++this.revision;
    const halfW = innerWidth / (2 * this.zoom), halfH = innerHeight / (2 * this.zoom);
    const visible: Item[] = [];
    const load = new Set<Sprite>();
    const add = (site: Site) => {
      const { name, turn } = site;
      if (this.zoom < 0.38 && ['worker', 'lamp', 'sedan', 'van'].includes(name)) return;
      const pic = this.manifest[name + '-' + (turn + this.turn) % 4]!;
      const { x, y } = project(site.x, site.z, this.turn);
      const left = x - this.focus.x - pic.originX / 2, top = y - this.focus.y - pic.originY / 2;
      if (left > halfW || top > halfH || left + pic.width / 2 < -halfW || top + pic.height / 2 < -halfH) return;
      if (!pic.image?.naturalWidth) load.add(pic);
      visible.push({ site, pic, x, y, order: road.has(name) ? y - 10000 : y });
    };
    for (const block of blocks) {
      const p = project(block.x + 5, block.z + 4, this.turn);
      // A whole block spans 864 × 432 pixels. Allow for the tops of the landmark towers.
      if (Math.abs(p.x - this.focus.x) > halfW + 510 || p.y - this.focus.y < -halfH - 270 ||
          p.y - this.focus.y > halfH + 1100) continue;
      for (const site of block.sites) add(site);
    }
    for (const [x, z, turn] of [[3, 4, 2], [14, 2, 3], [22, 5, 0], [31, 3, 1], [44, 6, 0]] as const) {
      add({ name: 'sail', x, z: depth + z, turn });
    }
    await Promise.all([...load].map(async p => {
      if (!p.image) {
        p.image = new Image();
        p.image.src = pack?.data[p.id] ?? base + encodeURIComponent(p.id) + '.png';
      }
      await p.image.decode();
    }));
    if (revision !== this.revision) return;
    this.visible = visible.sort((a, b) => a.order - b.order);
    const ctx = this.surface.context;
    ctx.save();
    ctx.fillStyle = this.night ? '#173951' : '#5cb9c4';
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    ctx.translate(innerWidth / 2, innerHeight / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.focus.x, -this.focus.y);
    this.land(ctx);
    const walker = this.walking && this.mode !== 2 ? this.walker() : undefined;
    const focus = walker ?? (this.target ? project(this.target.x, this.target.z, this.turn) : this.pointerFocus);
    for (const item of this.visible) this.draw(ctx, item, focus);
    if (walker) {
      const { frame, x, y } = walker;
      ctx.translate(x, y);
      ctx.fillStyle = '#ffce50aa';
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 6, 0, 0, 2 * Math.PI);
      ctx.fill();
      const [sx, sy, w, h, ox, oy] = frame, size = 25 / this.crew!.tall; // as tall as in the cities
      ctx.scale(size, size);
      ctx.drawImage(this.cast, sx, sy, w, h, ox, oy, w, h);
    }
    ctx.restore();
    this.surface.refresh();
    document.body.dataset.frame = String(revision);
    this.painted?.();
    this.painted = undefined;
  }

  private plot(c: CanvasRenderingContext2D, x: number, z: number, w: number, d: number, color: string) {
    c.beginPath();
    for (const [i, j] of [[-1,-1],[1,-1],[1,1],[-1,1]] as const) {
      const p = project(x + i * w / 2, z + j * d / 2, this.turn);
      c.lineTo(p.x, p.y);
    }
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }

  private land(c: CanvasRenderingContext2D) {
    const night = this.night;
    c.fillStyle = night ? '#285169' : '#91d8d8';
    for (let n = 0; n < 2100; n++) c.fillRect(n * 1823 % 8401 - 4200, n * 1543 % 8009 - 4000, 7 + n % 19, 1.7);
    const island = (extra: number, colour: string) => this.plot(c, width / 2, depth / 2, width + extra, depth + extra, colour);
    island(3.2, night ? '#235569' : '#7ed6cd');
    island(1.9, night ? '#384353' : '#77867e');
    island(1.67, night ? '#536177' : '#ded9be');
    island(1, night ? '#294957' : '#98bf77');
    for (const b of blocks) {
      if (b.z >= depth - 8) this.plot(c, b.x + 5, depth + 1.35, 1, 2, night ? '#554c4c' : '#c29868');
      if (b.z === 16 && b.x >= 20 || b.z < 16 && b.x >= 30) {
        this.plot(c, b.x + 5, b.z + 4, 9, 7, night ? '#394756' : '#c1c9bb');
      }
    }
  }

  private draw(c: CanvasRenderingContext2D, item: Item, focus?: { x: number; y: number }) {
    const { site, pic, x, y } = item;
    const d = site.design;
    const left = x - pic.originX / 2, top = y - pic.originY / 2;
    if (d && this.mode === 2) {
      const color = ({ skyline: '#396884', industry: '#d48c59', civic: '#cb6b75', neighbourhood: '#5c995c',
        venues: '#986198', parking: '#617376', commerce: '#e8b44c' } as Record<string, string>)[d.collection] ?? '#428e94';
      this.plot(c, site.x, site.z, d.width - 0.05, d.depth - 0.05, site === this.target ? '#fff194' : color);
      if (this.zoom > 0.63) {
        c.fillStyle = site === this.target ? '#273b44' : 'white';
        c.textAlign = 'center';
        c.font = 'bold 13px system-ui';
        c.fillText(d.width + '×' + d.depth, x, y + 4);
      }
      return;
    }
    if (this.mode === 2 && !road.has(site.name)) return;
    if (this.walking && site.name === 'worker') return;
    c.save();
    if (d) {
      const blocksFocus = focus && y > focus.y && focus.y >= top && focus.x > left && focus.x < left + pic.width / 2;
      if (site !== this.target && (blocksFocus || (this.mode === 1 && pic.originY > 300))) c.globalAlpha = 0.21;
      c.shadowColor = '#18334533';
      c.shadowOffsetX = -6 * this.zoom;
      c.shadowOffsetY = 4 * this.zoom;
      if (site === this.target) {
        c.shadowColor = '#fff2a1';
        c.shadowBlur = 15;
      }
    }
    c.translate(left, top);
    c.scale(0.5, 0.5);
    if (this.night) c.filter = 'brightness(46%) saturate(80%) hue-rotate(15deg)';
    c.drawImage(pic.image!, 0, 0);
    if (d && c.globalAlpha < 1) {
      // Keep the pavement and the foot of the structure visible through a cutaway.
      c.save();
      c.globalAlpha = 1;
      const w = (this.turn % 2 ? d.depth : d.width) / 2;
      const h = (this.turn % 2 ? d.width : d.depth) / 2;
      c.beginPath();
      for (const [a, b] of [[-w,h],[w,h],[w,-h]] as const) {
        c.lineTo(pic.originX + (a - b) * 96, pic.originY + (a + b) * 48 - 45);
      }
      c.lineTo(pic.width, pic.height);
      c.lineTo(0, pic.height);
      c.clip();
      c.drawImage(pic.image!, 0, 0);
      c.restore();
    }
    if (this.night) {
      c.filter = 'none';
      c.shadowColor = 'transparent';
      if (d) {
        for (const [i, points] of pic.windows.entries()) {
          if ((i * 7 + Math.floor(site.x)) % 11 < 4) continue;
          const xs = points.filter((_, j) => j % 2 === 0), ys = points.filter((_, j) => j % 2 === 1);
          // Custom roof slabs and whole curtain walls can share a kit window colour.
          if (Math.max(...ys) - Math.min(...ys) > 72 || Math.max(...xs) - Math.min(...xs) > 94 ||
              Math.min(...ys) < 27) continue;
          c.fillStyle = i % 3 ? '#ffcf80cc' : '#fff2bccc';
          c.beginPath();
          for (let j = 0; j < points.length; j += 2) c.lineTo(points[j]!, points[j + 1]!);
          c.fill();
        }
      }
      if (site.name === 'lamp') {
        const glow = c.createRadialGradient(pic.originX, pic.originY, 1, pic.originX, pic.originY, 93);
        glow.addColorStop(0, '#ffd77a99');
        glow.addColorStop(1, '#ffcf6100');
        c.fillStyle = glow;
        c.fillRect(-100, -100, 230, 300);
        c.fillStyle = '#fff4b9';
        c.fillRect(pic.width / 2 - 4, 10, 8, 6);
      }
    }
    c.restore();
  }
}

new Phaser.Game({
  type: Phaser.CANVAS, width: innerWidth, height: innerHeight, scene: Showcase,
  scale: { mode: Phaser.Scale.RESIZE }, banner: false, audio: { noAudio: true },
});
