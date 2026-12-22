// One city's page for step 8.7: its people, needs and supporting buildings at several amounts of work.
import { checkCity } from '../../server/city/rebuild/check.ts';
import type { City } from '../../server/city/rebuild/rebuild.ts';
import { EDITS_EACH, peopleOf, support } from '../../server/city/support.ts';
import { CAPACITY } from '../../shared/city/capacity.ts';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { cityMap, esc, style } from './rehearsalPage.ts';

export const n = (v: number) => v.toLocaleString('en-US');
const GROUP: Record<string, string> = { homes: '#d9553b', shops: '#e3a21a', schools: '#2f74c0', health: '#c22f77', entertainment: '#8b4fc4', industry: '#6b6f76' };
const range = (r?: readonly [number, number]) => r ? `${n(r[0])} to ${n(r[1])}` : '0';

export const capacity = `<table><thead><tr><th>Building</th><th>Residents</th><th>Jobs</th><th>Looks after</th><th></th></tr></thead><tbody>${Object.entries(CAPACITY).map(([k, c]) =>
  `<tr><td>${k}</td><td>${range(c.residents)}</td><td>${range(c.jobs)}</td><td>${c.serves ? `${range([c.serves[1], c.serves[2]])} (${c.serves[0]})` : ''}</td><td>${c.approved ? 'Approved' : 'Proposed'}</td></tr>`).join('')}</tbody></table>`;

// One city growing through these amounts of work. The city must have no supporting buildings yet.
export function populationPage({ name, plan, city, folders, total }: { name: string; plan: CityPlan; city: City; folders: Set<string>; total: number }, names: string[], intro: string) {
  const steps = [0, 100, 500, 2000, total].filter((x, i, a) => x <= total && a.indexOf(x) === i).sort((a, b) => a - b);
  let now = city;
  const stages = steps.map(edits => {
    const from = now.sites.length, r = support(plan, now, edits); // one city growing, not a new one each time
    now = r.city;
    checkCity(plan, now, { folders, edits: {} });
    const people = peopleOf(now, edits), built = now.sites.filter(s => s.use === 'support'), kinds = new Map<string, number>();
    for (const s of built) kinds.set(s.kind, (kinds.get(s.kind) ?? 0) + 1);
    return { edits, people, built, added: now.sites.length - from, reasons: r.built, kinds, ways: now.streets.added ?? [] };
  });
  const need = new Map(stages.flatMap(s => s.reasons).map(b => [b.site, b]));
  // What was there before is dark or grey, so the colours are only the new buildings.
  const map = cityMap(plan, city), base = { size: map.size, svg: map.svg.replaceAll('#8b2fc9', '#9aa39c').replaceAll('#b98ad6', '#9aa39c').replaceAll('#ef9c23', '#9aa39c').replaceAll('#d34622', '#000') };
  const dots = now.sites.filter(s => s.use === 'support').map((s, i) =>
    `<rect class="s" data-n="${i}" x="${s.rect.x * 3}" y="${s.rect.y * 3}" width="${s.rect.w * 3}" height="${s.rect.h * 3}" fill="${GROUP[need.get(s.id)!.need]}"/>`).join('');
  // Side streets the city added to its plan, from the step they came with.
  const ways = stages.map((s, i) => `<path class="w" data-from="${i}" fill="#a9b8a9" d="${s.ways.filter(c => !stages[i - 1]?.ways.includes(c)).map(c => `M${c % plan.cols * 3} ${Math.floor(c / plan.cols) * 3}h3v3h-3Z`).join('')}"/>`).join('');
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(name)}, population</title>${style}<style>.wide svg{height:640px}.stage{display:none}.stage.on{display:block}button.on{background:#204b45;color:#fff}.bar{background:#dfe6da;border-radius:4px;height:12px;width:180px}.bar i{display:block;height:12px;border-radius:4px;background:#c9782b}</style>
<nav><b>Population</b><a href="index.html">Capacity table</a>${names.map(x => `<a href="${encodeURI(x)}.html">${esc(x)}</a>`).join('')}</nav>
<h1>${esc(name)}</h1><p>${plan.personality[0]!.toUpperCase() + plan.personality.slice(1)} world, ${city.addresses.length} folders, ${intro}</p>
<div class="tools">${stages.map((s, i) => `<button data-go="${i}">${n(s.edits)} edits</button>`).join('')}</div>
<div class="wide"><svg viewBox="0 0 ${base.size[0]} ${base.size[1]}">${base.svg}${ways}${dots}</svg></div>
<p class="key"><span><i style="background:#143e3b"></i>Folders</span><span><i style="background:#000"></i>Hall</span><span><i style="background:#9aa39c"></i>Yards, structures, parking</span>${Object.entries(GROUP).map(([k, c]) => `<span><i style="background:${c}"></i>${k[0]!.toUpperCase() + k.slice(1)}</span>`).join('')}</p>
${stages.map((s, i) => { const p = s.people, earned = Math.floor(s.edits / EDITS_EACH); return `<section class="stage" data-count="${s.built.length}" data-stage="${i}">
<h2>${n(p.residents)} residents, ${n(p.jobs)} jobs, ${n(p.commuters)} commuters</h2>
<p>${n(earned)} supporting buildings earned, ${n(s.built.length)} built${earned > s.built.length ? `. The other ${n(earned - s.built.length)} are kept for when something is needed and fits` : ''}. ${[...s.kinds].map(([k, c]) => `${k}: ${c}`).join(', ')}</p>
<table><thead><tr><th>Need</th><th>Missing</th><th></th><th>Why</th></tr></thead><tbody>${p.demand.map(d => `<tr><td>${d.need[0]!.toUpperCase() + d.need.slice(1)}</td><td>${Math.round(d.score * 100)}%</td><td><div class="bar"><i style="width:${Math.round(d.score * 100)}%"></i></div></td><td>${d.reason[0]!.toUpperCase() + d.reason.slice(1)}</td></tr>`).join('')}</tbody></table>
<details><summary>What was built at this step, and why (${s.added})</summary><ol>${s.reasons.map(b => `<li>${b.kind} for ${b.need}: ${esc(b.reason)}</li>`).join('')}</ol></details></section>`; }).join('')}
<script>const go=i=>{document.querySelectorAll('.stage').forEach((s,k)=>s.classList.toggle('on',k===i));document.querySelectorAll('[data-go]').forEach((b,k)=>b.classList.toggle('on',k===i));
const c=+document.querySelector('.stage.on').dataset.count;document.querySelectorAll('.s').forEach(r=>r.style.display=+r.dataset.n<c?'':'none');document.querySelectorAll('.w').forEach(w=>w.style.display=+w.dataset.from<=i?'':'none')};
document.querySelectorAll('[data-go]').forEach((b,i)=>b.onclick=()=>go(i));go(${stages.length - 1})</script></html>`;
  return { html, stages };
}
