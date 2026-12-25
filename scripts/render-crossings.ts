// Road and rail crossing review (docs/crossing-review.md): a map of each generated town and a
// sheet of the awkward cases. Generated towns only. It measures the plans and changes nothing.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { CELL } from '../shared/city/cityPlan.ts';
import { small, developed, crowded, harbour, vale, bridged, busy, farBridge } from './migration/fixtures.ts';
import { crossingStudy } from './migration/crossingStudy.ts';
import { awkward, type Treatment, type Verdict } from '../shared/city/railCrossings.ts';

const out = new URL('../assets/rendered/crossings/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
type Case = ReturnType<typeof crossingStudy>;
const COLOUR: Record<Verdict, string> = { barriers: '#1d8a4e', 'full barriers': '#d2222d', bridge: '#e08a00', together: '#a015c4', fence: '#8a8f98' };

// The part of a town inside x, y, w, h (cells).
function map(c: Case, x: number, y: number, w: number, h: number, near: boolean) {
  const { plan: p, terrain, carried, crossings } = c;
  const box = (i: number) => `M${i % p.cols} ${Math.floor(i / p.cols)}h1v1h-1z`;
  const layers = { water: '', hill: '', lane: '', street: '', main: '' };
  for (let b = Math.max(0, y - 1); b < Math.min(p.rows, y + h + 1); b++) for (let a = Math.max(0, x - 1); a < Math.min(p.cols, x + w + 1); a++) {
    const i = b * p.cols + a, kind = p.road[i]!;
    if (kind) layers[(['', 'lane', 'street', 'main'] as const)[kind] as 'lane'] += box(i);
    else if (terrain.isWater(a * CELL + 1, b * CELL + 1)) layers.water += box(i);
    else if (terrain.isHill(a * CELL + 1, b * CELL + 1)) layers.hill += box(i);
  }
  const rect = (r: { x: number; y: number; w: number; h: number }, style: string) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" ${style}/>`;
  const track = p.lines.map(l => {
    const pts = l.curve.map(q => q.x + ',' + q.y).join(' '), wide = near ? (l.tracks === 2 ? .5 : .3) : 1;
    return `<polyline points="${pts}" fill="none" stroke="${l.colour}" stroke-width="${wide}"/>` +
      (near ? `<polyline points="${pts}" fill="none" stroke="#fff" stroke-width=".12" stroke-dasharray=".12 .22"/>` : '');
  }).join('');
  const marks = ({ meeting: m, verdict, signals }: Treatment) => near
    ? `<path d="${(verdict === 'bridge' ? m.over : m.cells).map(box).join('')}" fill="${verdict === 'bridge' ? '#e08a0055' : 'none'}" stroke="${COLOUR[verdict]}" stroke-width=".16"/>` +
      (signals ? `<circle cx="${m.cells[0]! % p.cols + .5}" cy="${Math.floor(m.cells[0]! / p.cols) + .5}" r=".28" fill="#ffd02e" stroke="#111" stroke-width=".08"/>` : '')
    : `<circle cx="${m.cells[0]! % p.cols + .5}" cy="${Math.floor(m.cells[0]! / p.cols) + .5}" r="${verdict === 'fence' ? 1.3 : 2}" fill="${COLOUR[verdict]}" stroke="${awkward(m).length ? '#111' : '#fff'}" stroke-width="${awkward(m).length ? .9 : .4}"/>`;
  const names = p.sites.map(s => {
    const cx = s.rect.x + s.rect.w / 2, cy = s.rect.y + s.rect.h / 2;
    if (cx < x || cy < y || cx > x + w || cy > y + h || (!near && s.kind === 'station' && s.name !== 'Central')) return '';
    return `<text x="${cx}" y="${cy}" font-size="${near ? .85 : 4}" text-anchor="middle" dominant-baseline="middle">${s.name ?? s.kind}</text>`;
  }).join('');
  return `<svg viewBox="${x} ${y} ${w} ${h}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#dfe8cd"/>
    <path d="${layers.water}" fill="#a9d1e6"/><path d="${layers.hill}" fill="#a9b28f"/>
    <path d="${layers.lane}" fill="#c0a27a"/><path d="${layers.street}" fill="#a3a7ae"/><path d="${layers.main}" fill="#4a4e57"/>
    ${p.sites.map(s => rect(s.rect, 'fill="#f3e2ae" stroke="#7d6a2d" stroke-width=".1"')).join('')}
    ${[...carried.city.sites.values()].map(s => rect(s.rect, 'fill="#223d51" stroke="#fff" stroke-width=".08"')).join('')}
    ${track}${carried.moved.map(m => rect(m.from.rect, 'fill="none" stroke="#d6338a" stroke-width=".14" stroke-dasharray=".3 .2"')).join('')}${crossings.map(marks).join('')}${names}</svg>`;
}

const STYLE = `<style>*{box-sizing:border-box}body{font:16px system-ui;margin:24px;background:#f7f7ef;color:#1d2f33}h1{font-size:28px;margin:0 0 6px}
p{margin:6px 0 14px;line-height:1.45}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}figure{margin:0}svg{width:100%;display:block;border-radius:6px}
text{font-weight:700;fill:#111;paint-order:stroke;stroke:#fff;stroke-width:.2}.far text{stroke-width:1}figcaption{padding:7px 2px;line-height:1.4}</style>`;
const KEY = '<p>Dark roads are main roads, grey are streets, brown are lanes. Coloured lines are the railway. <b style="color:#1d8a4e">Green</b>: level crossing with barriers. <b style="color:#d2222d">Red</b>: full barriers, a main road over three or more tracks. <b style="color:#b36e00">Orange</b>: the road goes over on a bridge. <b style="color:#6b7079">Grey</b>: a fence, the road never crosses. Yellow dot: traffic lights tied to the barriers. <b style="color:#d6338a">Pink dashes</b>: a building moved off the track from here.';

// Places to look at, by a cell each covers.
const CASES: [string, number, number, string][] = [
  ['Knollwick', 174, 106, 'The road bridge now crosses at x 170, clear of the Blue Line'],
  ['Knollwick', 144, 149, 'Three buildings moved off the drawn track'],
  ['Heath', 124, 137, 'One building moved. The other door on the track stays'],
  ['Quarry', 146, 70, 'One building moved off the drawn track'],
  ['Harbour', 174, 79, 'A bridge over four tracks'],
  ['Knollwick', 107, 67, 'A bridge over one line and its way back'],
  ['Knollwick', 169, 150, 'A bridge over two lines'],
  ['Quarry', 149, 63, 'Six lines beside Central: full barriers and lights'],
  ['Knollwick', 150, 155, 'Two crossings a cell apart share one set of barriers'],
];
const towns = [small, developed, crowded, harbour, vale, bridged, farBridge, busy].map(f => crossingStudy(f()));
const page = (title: string, body: string) => `<!doctype html><meta charset="utf-8"><title>${title}</title>${STYLE}<h1>${title}</h1>${body}`;
const rail = towns.filter(t => t.plan.lines.length);
const pages = {
  built: page('Road and rail crossings as built in the test rebuilds', KEY + '</p><div class="grid">' + CASES.map(([name, x, y, text]) => {
    const tall = y === 106, w = tall ? 34 : 22, h = tall ? 26 : 17;
    return `<figure>${map(towns.find(t => t.name === name)!, x - w / 2, y - Math.floor(h / 2), w, h, true)}<figcaption><b>${name}</b> (${x}, ${y}). ${text}.</figcaption></figure>`;
  }).join('') + '</div>'),
  towns: page('Every road and rail crossing', KEY + ' A black ring marks an awkward one. Vale and Knollhaven have no railway.</p><div class="grid far">' + rail.map(t => {
    const n = (v: Verdict) => t.crossings.filter(c => c.verdict === v).length;
    return `<figure>${map(t, 0, 0, t.plan.cols, t.plan.rows, false)}<figcaption><b>${t.name}</b>. ${n('barriers')} barriers, ${n('full barriers')} full barriers, ${n('bridge')} bridges, ${n('fence')} fences${n('together') ? ', ' + n('together') + ' shared strip' : ''}.</figcaption></figure>`;
  }).join('') + '</div>'),
};
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const tab = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  for (const [name, html] of Object.entries(pages)) {
    const file = new URL(name + '.html', out);
    fs.writeFileSync(file, html);
    await tab.goto(file.href);
    await tab.screenshot({ path: fileURLToPath(new URL(name + '.png', out)), fullPage: true });
  }
} finally { await browser.close(); }
for (const t of towns) {
  const count: Record<string, number> = {};
  for (const c of t.crossings) for (const k of [c.verdict, ...(c.signals ? ['lights'] : []), ...(c.clearStop ? ['clear stop'] : [])]) count[k] = (count[k] ?? 0) + 1;
  const sets = new Map<number, number>();
  for (const c of t.crossings) if (c.verdict.includes('barriers')) sets.set(c.set, (sets.get(c.set) ?? 0) + 1);
  console.log(t.name, t.crossings.length, JSON.stringify(count), 'shared sets', [...sets.values()].filter(n => n > 1).length,
    'moved', t.carried.moved.filter(m => m.to).length + '/' + t.carried.moved.length);
}
