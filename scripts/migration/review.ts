import { maps } from './maps.ts';
import type { trial } from './trial.ts';

export function page({ town, world, plan, overlay }: ReturnType<typeof trial>) {
  const [before, after] = maps({ town, world, plan, overlay });
  const waiting = overlay.folders.filter(f => f.id !== f.host).length;
  const unplaced = overlay.folders.filter(f => f.target === null).length;
  const rows = overlay.folders.map(f => {
    const site = overlay.sites.find(s => s.id === f.host);
    const shared = f.host !== f.id;
    const status = !site ? 'Unplaced' : shared ? 'Needs own site' : f.fallback ? 'Alternative' : 'Own site';
    const level = shared || !site ? f.level : f.history.at(-1)?.level;
    return `<tr tabindex="0" data-from="${f.id}" data-to="${f.host}">
      <th>${f.folder.path || 'Project root'}</th><td>${f.folder.files}</td><td>${f.edits}</td>
      <td>${f.level} → ${level}</td><td>${f.district} → ${f.target ?? '?'}</td>
      <td>${site?.name ?? 'No address'}</td><td>${f.children.length}</td><td>${status}</td></tr>`;
  }).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${town.name} | Migration study</title>
<style>
*{box-sizing:border-box}body{background:#f8f7f0;color:#193d38;margin:32px auto;padding:0 30px;max-width:1360px;font:16px system-ui}
header,section{display:flex;justify-content:space-between;gap:20px;align-items:center}header{font:600 14px monospace;text-transform:uppercase;letter-spacing:2px;border-bottom:2px solid;padding-bottom:12px}
h1{font-size:44px;margin:14px 0}h2{font-size:19px;margin:0 0 10px}article{flex:1}svg{width:100%;height:340px;background:#bfdfe5;border-radius:8px}path{shape-rendering:crispEdges}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}td,th{text-align:left;padding:7px;border-bottom:1px solid #ccd5cb}thead{background:#204b45;color:white}tbody tr:hover,tbody tr:focus{background:#ffdfaa}
p{line-height:1.55}b{color:#963e23}.notice{padding:14px 18px;background:#f4e7cd;border-left:4px solid #bd612f}
.scroll{max-height:460px;overflow:auto}thead{position:sticky;top:0}summary{cursor:pointer;font-weight:650;margin:12px 0}
h2{margin-top:16px}details td{max-width:320px}
</style>
<header>Tiny Foremen / 8.6D <b>Generated test world · Seed ${plan.seed}</b></header>
<section><h1>${town.name}</h1><strong>${overlay.folders.length} folders &nbsp; / &nbsp; ${overlay.work.total} edits &nbsp; / &nbsp; ${overlay.work.trips} outside trips</strong></section>
<section><article><h2>Saved streets · ${town.width} × ${town.height} tiles</h2>${before}</article>
<article><h2>Expanded plan · ${world.width} × ${world.height} tiles</h2>${after}</article></section>
<p><b>Orange</b> marks the root. Dark green marks project sites. Gold marks reservations and purple marks rail. Maps fit independently.<br>
The right map includes unbuilt routes. Hover over a folder or focus its row to locate both addresses.</p>
<div class="notice"><b>${waiting} sharing · ${unplaced} unplaced · ${overlay.losses.length} district losses</b> &nbsp; Shared folders keep their levels and await separate sites. Hosts stay unchanged.
${overlay.losses.length ? '<br>Review lower levels &nbsp; ' + overlay.losses.join(' · ') : ''}</div>
<h2>Folder progress</h2><div class="scroll"><table><thead><tr><th>Folder</th><th>Files</th><th>Edits</th><th>Level</th><th>District ID</th><th>New design</th><th>Additions</th><th>Address</th></tr></thead><tbody>${rows}</tbody></table></div>
<p>Saved district levels &nbsp; ${Object.entries(overlay.levels?.districts ?? {}).map(([d,l]) => '#' + d + ' at level ' + l).join(' · ') || 'All at level 0'}. 
Town level ${overlay.levels?.town ?? 0}. Harbour level ${overlay.levels?.harbour ?? 0}.</p>
<p>Recounted districts &nbsp; ${overlay.districts.map(d => '#' + d.id + ' at level ' + d.level + ' (' + d.edits + ' edits)').join(' · ')}</p>
<details open><summary>Infrastructure and supporting sites awaiting review</summary>
<table><thead><tr><th>Area</th><th>Saved town</th><th>Proposed plan</th><th>Review</th></tr></thead>
<tbody>${overlay.inventory.map(row => '<tr><td>' + row.join('</td><td>') + '</td></tr>').join('')}</tbody></table></details>
<script>
for(const row of document.querySelectorAll('tr[data-from]')){
  row.onmouseenter=row.onfocus=()=>document.querySelectorAll('svg').forEach((svg,i)=>{
    const id=i?row.dataset.to:row.dataset.from;
    const box=svg.querySelector('[data-id="'+id+'"]'), pin=svg.querySelector('.pin');
    pin.setAttribute('visibility',box?'visible':'hidden');
    if(!box)return;
    const r=box.getBBox(),pt=new DOMPoint(r.x+r.width/2,r.y+r.height/2).matrixTransform(box.getCTM()).matrixTransform(svg.getCTM().inverse());
    pin.setAttribute('cx',pt.x);pin.setAttribute('cy',pt.y);
  });
}
</script></html>`;
}
