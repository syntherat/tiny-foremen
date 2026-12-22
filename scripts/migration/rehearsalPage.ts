// The page comparing one saved town with its rebuilt city: both maps, every folder's old and new
// address, what was carried over, and what moved, shares or found no room. It holds real project
// names, so it is only ever written to a git-ignored folder.
import { CELL, type CityPlan } from '../../shared/city/cityPlan.ts';
import { terrainOf, type Terrain } from '../../shared/terrain.ts';
import { yardsOf, type Rect, type TownMap } from '../../shared/town.ts';
import { modernWorld } from '../../shared/worldShape.ts';
import { CITY_GROW } from '../../shared/city/cityPlan.ts';
import type { Prepared } from '../../server/city/rebuild/prepare.ts';
import type { City, CitySite, Rebuilt } from '../../server/city/rebuild/rebuild.ts';

export type Summary = { name: string; version: number; folders: number; own: number; suites: number; parents: number; annexes: string; edits: number;
  yards: string; structures: string; oldStructures: number; styles: string; personality: string; unplaced: number; folderGone: boolean; notes: string[] };

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1).replace(/([A-Z])/g, ' $1').toLowerCase();
const COLOUR = { hall: '#d34622', folder: '#143e3b', annex: '#3f8f86', parking: '#ef9c23', yard: '#8b2fc9', depot: '#8b2fc9', structure: '#b98ad6', support: '#c9782b' };
const box = (r: Rect, colour: string, id = '', dashed = false) => `<rect data-id="${id}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" ` +
  (dashed ? `fill="none" stroke="${colour}" stroke-width=".5" stroke-dasharray="1 .6"/>` : `fill="${colour}"/>`);

function land(t: Terrain) {
  let d = '';
  for (let y = 0; y < t.height; y += CELL) for (let x = 0, from = -1; x <= t.width + CELL; x += CELL) {
    const dry = x < t.width && !t.isWater(x + 1, y + 1);
    if (dry && from < 0) from = x;
    if (!dry && from >= 0) { d += `M${from} ${y}h${x - from}v${CELL}H${from}Z`; from = -1; }
  }
  return `<path d="${d}" fill="#e1e9cf"/>`;
}

function oldMap(town: TownMap) {
  const t = terrainOf(town);
  const ways = town.roads.map(w => `<polyline fill="none" stroke="#84998a" stroke-width="2" points="${w.points.map(p => p.x + ',' + p.y).join(' ')}"/>`).join('');
  return { size: [t.width, t.height], svg: land(t) + ways + yardsOf(town).filter(y => y.rect.w).map(y => box(y.rect, COLOUR.yard)).join('') +
    (town.depot ? box(town.depot.rect, COLOUR.depot) : '') + town.structures.map(s => box(s.rect, COLOUR.structure)).join('') +
    town.buildings.map((b, i) => box(b.rect, b.folder ? COLOUR.folder : COLOUR.hall, 'old-' + i)).join('') };
}

export function cityMap(plan: CityPlan, city: City) {
  const world = modernWorld(plan.seed, CITY_GROW), t = terrainOf(world), rootSite = city.addresses.find(a => !a.folder)?.site ?? 'hall';
  let roads = '';
  plan.road.forEach((r, i) => { if (r) roads += `M${i % plan.cols} ${Math.floor(i / plan.cols)}h1v1h-1Z`; });
  const ferries = city.ferries.map(f => `<polyline fill="none" stroke="#12629c" stroke-width="2" points="${[...f.approach, ...f.water, ...f.exit].map(i => i % t.width + ',' + Math.floor(i / t.width)).join(' ')}"/>`).join('');
  return { size: [t.width, t.height], svg: land(t) + ferries + `<g transform="scale(${CELL})"><path fill="#a9b8a9" d="${roads}"/>` +
    plan.sites.map(s => box(s.rect, '#e3cf9a')).join('') +
    plan.lines.map(l => `<polyline fill="none" stroke="#725594" stroke-width=".6" points="${l.curve.map(p => p.x + ',' + p.y).join(' ')}"/>`).join('') +
    city.sites.map(s => box(s.rect, s.id === rootSite ? COLOUR.hall : COLOUR[s.use], s.id, s.reserved)).join('') + '</g>' };
}

export function summaryOf({ version, original, town, notes }: Prepared, { plan, city }: Rebuilt, folderGone: boolean): Summary {
  const how = (h: string) => city.addresses.filter(a => a.how === h).length, uses = (u: string) => city.sites.filter(s => s.use === u).length;
  const extra = uses('annex') + city.unplaced.filter(u => u.what.includes(', annex ')).length;
  return { name: original.name, version, folders: city.addresses.length, own: how('own'), suites: how('suite'), parents: how('parent'), annexes: `${uses('annex')} of ${extra}`,
    edits: city.work.total, yards: `${uses('yard')} of 3`, structures: `${uses('structure')} of ${town.structures.length}`, oldStructures: original.structures.length,
    styles: cap(city.styles.dominant) + ', then ' + city.styles.complement, personality: cap(plan.personality), unplaced: city.unplaced.length, folderGone, notes };
}

export const style = `<style>
*{box-sizing:border-box}body{font:15px/1.5 system-ui;background:#f7f7ef;color:#193e39;margin:24px auto;padding:0 26px;max-width:1500px}
a{color:#266458}h1{font-size:34px;margin:12px 0 4px}h2{margin:26px 0 8px;font-size:20px}nav{border-bottom:2px solid;padding-bottom:10px;display:flex;gap:18px;flex-wrap:wrap}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{padding:7px 10px;text-align:left;border-bottom:1px solid #c5d3ca;vertical-align:top;overflow-wrap:anywhere}
thead{background:#204b45;color:#fff;position:sticky;top:0}.maps{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:14px}
svg{width:100%;height:520px;background:#c8e3e9;border-radius:8px}.list table{table-layout:fixed}.list th:nth-child(1){width:34%}.list th:nth-child(2){width:14%}.list th:nth-child(4){width:10%}.list{max-height:520px;overflow:auto;border:1px solid #c5d3ca}.list tr[data-row]{cursor:pointer}
.list tr[data-row]:hover,.list tr.on{background:#ffebc9}select,button,input{font:inherit;padding:6px 10px;border:1px solid #548477;border-radius:5px;background:#fff;color:inherit}
.key span{display:inline-block;margin-right:16px}.key i{display:inline-block;width:12px;height:12px;margin-right:6px;border-radius:2px}.tools{display:flex;gap:12px;margin:10px 0;flex-wrap:wrap;align-items:center}
small{color:#4c675f}@media(max-width:900px){.maps{grid-template-columns:1fr}svg{height:360px}}</style>`;
const nav = (names: { name: string; file: string }[]) => `<nav><b>Rehearsal on copies</b><a href="index.html">All worlds</a>${names.map(n => `<a href="${encodeURI(n.file)}">${esc(n.name)}</a>`).join('')}</nav>`;

export function worldPage(p: Prepared, r: Rebuilt, s: Summary, names: { name: string; file: string }[]) {
  const { original } = p, { city, plan } = r, sites = new Map(city.sites.map(x => [x.id, x]));
  const old = oldMap(original), next = cityMap(plan, city), moved = new Set(r.moved.map(m => m.id));
  const place = (x: CitySite) => cap(x.zone) + (x.district < 0 ? '' : ', district ' + x.district) + (plan.isle[x.door]! > 0 ? ', island ' + (plan.isle[x.door]! + 1) : '');
  const rows = city.addresses.map(a => {
    const was = original.buildings.map((b, i) => ({ b, i })).filter(({ b }) => b.folder === a.folder), site = sites.get(a.site)!;
    const host = city.addresses.find(h => h.id === a.site)?.folder;
    const annexes = city.sites.filter(x => x.use === 'annex' && x.id.startsWith(a.id + '/'));
    return { how: moved.has(a.id) ? 'moved' : a.how, isNew: !was.length, old: was.map(({ i }) => 'old-' + i), now: [a.site, ...annexes.map(x => x.id)], html:
      `<td>${esc(a.folder || 'Project root')}<br><small>${a.files} file${a.files === 1 ? '' : 's'}</small></td><td>${!was[0] ? 'No building' : (was.length > 1 ? was.length + ' buildings, ' : '') + 'tile ' + was[0].b.rect.x + ', ' + was[0].b.rect.y + '<br><small>Level ' + (was[0].b.level ?? 0) + '</small>'}</td>` +
      `<td>${esc(site.name)}${annexes.length ? ' and ' + annexes.length + (annexes.length > 1 ? ' annexes' : ' annex') : ''}<br><small>${place(site)}</small></td><td>Level ${a.level}<br><small>${a.edits} edits</small></td>` +
      `<td>${a.how === 'own' ? 'Own building' : a.how === 'suite' ? 'Own suite in the building of ' + esc(host || 'the project root') : 'Shares with ' + esc(host || 'the hall') + ' until land is free'}${moved.has(a.id) ? '<br><small>Moved off the railway</small>' : ''}</td>` };
  });
  const carried = city.sites.filter(x => ['yard', 'depot', 'structure'].includes(x.use));
  const facts: [string, string, string][] = [
    ['Folders with an address', String(new Set(original.buildings.map(b => b.folder)).size), String(city.addresses.length)],
    ['Edits counted', String(original.work?.total ?? 0), String(city.work.total)],
    ['Yards', String(yardsOf(original).filter(y => y.rect.w).length), String(city.sites.filter(x => x.use === 'yard').length)],
    ['Depot', original.depot ? 'Yes' : 'No', sites.has('depot') ? 'Yes' : 'No'],
    ['Structures', String(original.structures.length), String(city.sites.filter(x => x.use === 'structure').length)],
    ['Harbour', original.harbourAt ? 'Built' : original.world.modern ? 'Not earned yet' : 'The old island pier', city.harbour ? 'Built' : 'Not earned yet, its land is kept'],
    ['Bridges between islands', String(r.carried.bridges.old.length + (original.bridges?.length ?? 0)), String(city.bridges.length)],
    ['Ferry routes', String(original.ferries?.length ?? 0), String(city.ferries.length)],
  ];
  const [ow, oh] = old.size, [nw, nh] = next.size;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(s.name)}, old and new</title>${style}${nav(names)}
<h1>${esc(s.name)}</h1><p>${s.personality} world. Building styles: ${s.styles.toLowerCase()}.${s.folderGone ? ' <b>Its project folder is missing.</b>' : ''} ${s.notes.map(n => esc(n) + '.').join(' ')}</p>
<div class="maps"><section><h2>Today's town</h2><svg id="old" viewBox="0 0 ${ow} ${oh}">${old.svg}<g class="pins"></g></svg></section>
<section><h2>New city</h2><svg id="new" viewBox="0 0 ${nw} ${nh}">${next.svg}<g class="pins"></g></svg></section></div>
<p class="key">${([['Hall', COLOUR.hall], ['Folder', COLOUR.folder], ['Annex', COLOUR.annex], ['Yard or depot', COLOUR.yard], ['Structure', COLOUR.structure], ['Parking', COLOUR.parking], ['Land kept for later', '#e3cf9a'], ['Railway', '#725594'], ['Ferry', '#12629c']] as const).map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join('')}</p>
<p><small>The new map shows every planned street. The two maps have their own scale: the new world is 1.6 times wider.</small></p>
<h2>Every folder, old and new</h2><div class="tools"><input id="find" placeholder="Find a folder" aria-label="Find a folder"><select id="how" aria-label="Show">
<option value="">All ${rows.length} folders</option><option value="own">Own building</option><option value="suite">Own suite</option><option value="parent">Shares for now</option><option value="moved">Moved off the railway</option><option value="new">No building today</option></select>
<button id="clear">Clear marks</button><span id="count"></span></div>
<div class="list"><table><thead><tr><th>Folder</th><th>Today</th><th>New building</th><th>Work kept</th><th>Address</th></tr></thead><tbody id="rows">${rows.map((x, i) => `<tr data-row="${i}" tabindex="0">${x.html}</tr>`).join('')}</tbody></table></div>
<h2>Carried over</h2><table><thead><tr><th></th><th>Today</th><th>New city</th></tr></thead><tbody>${facts.map(f => '<tr><td>' + f.join('</td><td>') + '</td></tr>').join('')}</tbody></table>
<h2>Found no room, or lost</h2>${city.unplaced.length + r.losses.length ? '<ul>' + [...city.unplaced.map(u => u.what + ': ' + u.why), ...r.losses.map(l => 'District level lower: ' + l.replace('→', 'to'))].map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '<p>Nothing.</p>'}
<details><summary>Where the ${carried.length} yards, depot and structures went</summary><ul>${carried.map(x => `<li>${esc(x.name)}: ${place(x)}</li>`).join('')}</ul></details>
<script>
const rows=${JSON.stringify(rows.map(({ how, isNew, old: o, now }) => ({ how, isNew, old: o, now }))).replaceAll('<', '\\u003c')},trs=[...document.querySelectorAll('#rows tr')];
function mark(svg,ids,scale){const g=svg.querySelector('.pins');g.innerHTML='';for(const id of ids){const r=svg.querySelector('[data-id="'+CSS.escape(id)+'"]');if(!r)continue;const n=k=>+r.getAttribute(k)*scale;
g.innerHTML+='<circle cx="'+(n('x')+n('width')/2)+'" cy="'+(n('y')+n('height')/2)+'" r="13" fill="none" stroke="#bb2445" stroke-width="4"/>'}}
function pick(i){trs.forEach((t,k)=>t.classList.toggle('on',k===i));mark(document.getElementById('old'),i<0?[]:rows[i].old,1);mark(document.getElementById('new'),i<0?[]:rows[i].now,${CELL})}
function list(){const q=find.value.toLowerCase(),h=how.value;let n=0;trs.forEach((t,i)=>{const ok=t.cells[0].textContent.toLowerCase().includes(q)&&(!h||rows[i].how===h||(h==='new'&&rows[i].isNew)||(h==='own'&&rows[i].how==='moved'));t.hidden=!ok;n+=ok});count.textContent=n+' shown'}
const find=document.getElementById('find'),how=document.getElementById('how'),count=document.getElementById('count');
trs.forEach((t,i)=>{t.onclick=t.onfocus=()=>pick(i)});find.oninput=how.onchange=list;document.getElementById('clear').onclick=()=>pick(-1);list();
</script></html>`;
}

export function indexPage(all: Summary[], refused: { file: string; why: string }[], names: { name: string; file: string }[]) {
  const row = (label: string, f: (s: Summary) => string | number) => `<tr><td>${label}</td>${all.map(s => `<td>${esc(String(f(s)))}</td>`).join('')}</tr>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Rehearsal on copies</title>${style}${nav(names)}<h1>All worlds, rebuilt on copies</h1>
<p>Nothing real has changed. These come from the checked backup, rebuilt in a throwaway folder.</p>
<table id="all"><thead><tr><th></th>${all.map((s, i) => `<th><a style="color:#fff" href="${encodeURI(names[i]!.file)}">${esc(s.name)}</a></th>`).join('')}</tr></thead><tbody>
${row('Saved as', s => s.version === 2 ? 'Modern town' : 'Older island town')}${row('Folders', s => s.folders)}${row('Own building', s => s.own)}${row('Own suite', s => s.suites)}${row('Shares for now', s => s.parents)}
${row('Further buildings kept as annexes', s => s.annexes)}${row('Edits counted so far', s => s.edits)}${row('Yards', s => s.yards)}${row('Structures', s => s.structures)}${row('Character', s => s.personality)}${row('Building styles', s => s.styles)}
${row('Found no room', s => s.unplaced)}${row('Project folder', s => s.folderGone ? 'Missing' : 'There')}</tbody></table>
${refused.length ? '<h2>Not rebuilt</h2><ul>' + refused.map(r => `<li>${esc(r.file)}: ${esc(r.why)}</li>`).join('') + '</ul>' : ''}</html>`;
}
