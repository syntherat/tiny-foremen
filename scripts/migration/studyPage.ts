import { CELL } from '../../shared/city/cityPlan.ts';
import { terrainOf } from '../../shared/terrain.ts';
import type { Rect } from '../../shared/town.ts';
import type { study } from './study.ts';
import { EARNED_BRIDGE } from '../../shared/city/cityPlan.ts';

type Study = ReturnType<typeof study>;
const rect = (r: Rect, fill: string) =>
  `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${fill}" stroke="#fff" stroke-width=".08"/>`;

function mapBase({review}: Study) {
  const {plan:p,world} = review, t = terrainOf(world);
  const paths = ['', '', '', ''];
  for (let i=0;i<p.road.length;i++) {
    const x=i%p.cols,y=Math.floor(i/p.cols);
    const k=p.road[i] ? 2 : p.rail[i] ? 3 : t.isWater(x*CELL+1,y*CELL+1) ? 0 : 1;
    if (k) paths[k]+='M'+x+' '+y+'h1v1h-1Z';
  }
  return paths.map((path,i) => `<path fill="${['none','#e0e6cf','#abb8a6','#9287a7'][i]}" d="${path}"/>`).join('') +
    p.sites.map(s=>rect(s.rect,'#d1c6ab')).join('');
}

function scenario(data: Study, index: number) {
  const {review,stages} = data, last = index === stages.length-1, name = stages[index]![0];
  const s = last ? data.carried.final : stages[index]![1]; // the last row after the railway rule
  const {city,parkingReview:park} = s;
  const {cols,rows} = review.plan;
  const point = (i:number) => [i%cols+.5,Math.floor(i/cols)+.5];
  const width = review.world.width;
  const tiles = (path:number[]) => path.map(i=>[(i%width+.5)/CELL,(Math.floor(i/width)+.5)/CELL].join(',')).join(' ');
  const ferries = index === stages.length-1 ? data.carried.links : s.links;
  const crossings = ferries.map(l=>`<polyline points="${tiles([...l.approach,...l.water,...l.exit])}" stroke="#12629c" stroke-width=".75" fill="none"/>`).join('');
  const lots = [...(park?.lots ?? [])];
  const carriedIds = new Set(data.carried.places.map(p=>p.id));
  const sites = [...city.sites].filter(([id])=>!last || !carriedIds.has(id)).map(([id,c])=>rect(c.rect,park?.integrated.has(id)?'#d6338a':park?.lots.has(id)?'#ef9c23':city.infill.has(c.lot)?'#128778':'#223d51')).join('');
  const entries = s.folders.map(f=>{
    const host = city.sites.get(f.host)!;
    const link = park?.links.find(l=>l.building===f.host);
    const integrated = park?.integrated.has(f.host);
    const lot = integrated ? host : link && park!.lots.get(link.lot)!;
    const label = integrated ? 'Integrated · '+host.design.name : link && lot ? 'P'+(lots.findIndex(([id])=>id===link.lot)+1)+' · '+lot.design.name+' · '+(link.route.length-1)+(link.route.length===2?' cell':' cells') :
      park?.waiting.has(f.host) ? 'Unmet · no edits, shares only' : park?.missing.includes(f.host) ? 'Unmet' : 'No request';
    const centre = (r:Rect)=>[r.x+r.w/2,r.y+r.h/2];
    const path = link && lot ? [centre(lot.rect),...link.route.map(point),centre(host.rect)].map(p=>p.join(',')).join(' ') : '';
    return { id:f.id, folder:f.path || 'Project root', label, suite:f.suite || f.status, name:host.design.name,
      edits:f.edits,level:f.level,door:point(host.door),path, box:host.rect, lot:lot?.rect,
      host:s.folders.find(g=>g.id===f.host)?.path || 'Project root', district:f.target };
  });
  const summary = [name,s.own,s.suites,s.overflow,park ? park.lots.size : '·',park ? park.integrated.size : '·',park ? park.links.length : '·',park ? park.missing.length : '·'];
  return {entries,summary,sites,crossings,cols,rows,losses:s.progress.losses};
}

// What the older town had, where it went, and its marks on the map.
function carriedOver({carried:c,review}: Study) {
  const {world,town} = review;
  const rows: {item:string,old:string,now:string,ok:boolean,box?:Rect}[] = [];
  const tally = (t: Record<string,number>) => Object.entries(t).map(([k,n])=>n+' '+(k==='mini'?'mini roundabout':k)).join(', ') || 'None';
  let marks = Object.keys(c.streets.at).map(k=>{const [x,y]=k.split(',').map(Number);return rect({x:x!,y:y!,w:1,h:1},'#d9a400');}).join('');
  if (town.harbourAt) {
    const h = c.harbour, size = (s?: {piers:number,berths:number}) => s ? s.piers+' piers, '+s.berths+' berths' : 'No room';
    const tiles = h ? [...h.taken].map(i=>[i%world.width,Math.floor(i/world.width)] as const) : [];
    const box = h && (([x,y,X,Y])=>({x:x!/CELL,y:y!/CELL,w:(X!-x!+1)/CELL,h:(Y!-y!+1)/CELL}))(
      [Math.min(...tiles.map(t=>t[0])),Math.min(...tiles.map(t=>t[1])),Math.max(...tiles.map(t=>t[0])),Math.max(...tiles.map(t=>t[1]))]);
    rows.push({item:'Harbour, level '+town.levels!.harbour,old:size(h?.old[0]),now:size(h?.now[0]),ok:!!h && !h.lost,box});
    rows.push({item:'Harbour, grown to level 4',old:size(h?.old[1]),now:size(h?.now[1])+(h?.moved?'. Ferry goes round it':''),ok:!!h && !h.lost,box});
    if (box) marks += rect(box,'#5b8fb0');
  }
  for (const [i,isles] of c.bridges.old.entries()) {
    const b = c.bridges.now[i], same = b && b.isles.every(k=>isles.includes(k));
    const box = b && {x:Math.min(b.from.x,b.to.x),y:Math.min(b.from.y,b.to.y),w:Math.abs(b.from.x-b.to.x)+1,h:Math.abs(b.from.y-b.to.y)+1};
    rows.push({item:'Bridge',old:'Built, home to island '+isles[1],now:b ? (same?'Same island, ':'Another island, ')+(box!.w+box!.h-3)+' cells of water' : 'Lost. No crossing within '+EARNED_BRIDGE+' cells',ok:!!b,box});
    if (box) marks += rect(box,'#8b2fc9');
  }
  if (Object.keys({...c.streets.old,...c.streets.now}).length) rows.push({item:'Street upgrades',old:tally(c.streets.old),now:tally(c.streets.now),ok:Object.entries(c.streets.old).every(([k,n])=>(c.streets.now[k] ?? 0) >= n)});
  for (const m of c.moved) rows.push({item:m.name,old:'Under the drawn railway',now:m.to ? 'Moved to district '+m.to.lot.district : 'No room, still there',ok:!!m.to,box:m.to?.rect});
  for (const {name,old,site} of c.places) {
    rows.push({item:name,old:old+' cells',now:site ? (site.lot.zone==='farmland'?'Farmland':site.lot.zone[0]!.toUpperCase()+site.lot.zone.slice(1).replace(/([A-Z])/g,' $1').toLowerCase()+' land')+', district '+site.lot.district : 'No room',ok:!!site,box:site?.rect});
    if (site) marks += rect(site.rect,'#8b2fc9');
  }
  return {rows,marks};
}

export function studyPage(data: Study, menu: string[]) {
  const {review,stages} = data;
  const scenarios = stages.map((_,i)=>scenario(data,i));
  const carried = carriedOver(data);
  const base = review.overlay.folders.filter(f=>!f.needsSite).length;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${review.town.name} | Access review</title>
<style>
*{box-sizing:border-box}body{font:15px system-ui;background:#f7f7ef;color:#193e39;margin:24px auto;padding:0 26px;max-width:1480px}
nav,header,.tools{display:flex;gap:14px;align-items:center;justify-content:space-between}nav{border-bottom:2px solid;padding-bottom:12px;font:600 14px monospace;letter-spacing:1px}a{color:#266458}h1{font-size:37px;margin:13px 0}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{padding:7px 10px;text-align:left;border-bottom:1px solid #c5d3ca}
thead{background:#204b45;color:white}button,select{font:inherit;padding:6px 10px;border:1px solid #548477;border-radius:5px;background:white;color:inherit;cursor:pointer}
button[aria-pressed=true]{background:#205b50;color:white}tr.active{background:#d8ebdf}main{display:grid;grid-template-columns:1.3fr 1fr;gap:18px;margin-top:18px}
svg{width:100%;height:475px;background:#c8e3e9;border-radius:8px}p{line-height:1.55;margin:9px 0}.tools{margin-bottom:10px}
#list{height:475px;overflow:auto}#list thead{position:sticky;top:0}#list tbody tr{cursor:pointer}#list tbody tr:hover{background:#ffebc9}
#carried tbody tr{cursor:pointer}#carried tbody tr:hover{background:#ffebc9}#list td{font-size:14px}small{display:block;color:#4c675f;margin-top:3px}details{margin-top:10px}summary{cursor:pointer}strong{color:#994515}
@media(max-width:950px){main{display:block}header,nav{flex-wrap:wrap}svg{height:350px}}
</style>
<nav>8.6D / GENERATED WORLDS <span>${menu.map(n=>'<a href="'+n+'.html">'+n+'</a>').join(' &nbsp; ')}</span></nav>
<header><h1>${review.town.name}</h1><b>${review.overlay.folders.length} folders · ${base} original separate sites · ${review.overlay.work.total} edits</b></header>
<table><thead><tr><th>Comparison</th><th>Own sites</th><th>Suites</th><th>At parent</th><th>Lots</th><th>Integrated</th><th>Linked buildings</th><th>Unmet</th></tr></thead><tbody>
${scenarios.map(({summary},i)=>'<tr><td><button data-stage="'+i+'">'+summary[0]+'</button></td><td>'+summary.slice(1).join('</td><td>')+'</td></tr>').join('')}
</tbody></table>
<p>Choose a comparison above. The last two rows keep the same addresses, except buildings moved off the railway. Links show access only. Capacity comes later.</p>
<main><section><div class="tools"><b>Street access</b><button id="reset">Whole world</button></div>
<svg id="map"><g>${mapBase(data)}</g><g id="sites"></g><g id="focusSite"></g></svg>
<p>Teal marks extra frontage. Navy marks existing plots. Blue traces ferry connections. Orange marks separate parking. Pink marks integrated parking. Muted purple shows the railway. Red traces the selected walk.</p></section>
<section><div class="tools"><b>Choose a folder to inspect</b><select id="filter"><option>All folders</option><option>Linked</option><option>Unmet</option><option>Suites</option></select></div>
<div id="list"><table><thead><tr><th>Folder and level</th><th>Destination</th><th>Parking</th></tr></thead><tbody id="entries"></tbody></table></div>
<p id="caption"></p></section></main>
<h2>Carried over from the older town</h2>
<p>${carried.rows.filter(r=>r.ok).length} of ${carried.rows.length} kept in full. Shown on the map with the last comparison: purple for yards, depot, structures and bridges, blue for the harbour, gold for upgraded streets. Choose a row to find it. Folders and parking do not move, except a building the drawn railway ran over.</p>
<table id="carried"><thead><tr><th>Already earned</th><th>Older town</th><th>New plan</th><th>Result</th></tr></thead><tbody>${carried.rows.map((r,i)=>'<tr data-row="'+i+'" tabindex="0"><td>'+r.item+'</td><td>'+r.old+'</td><td>'+r.now+'</td><td>'+(r.ok?'Kept':'<strong>Lost</strong>')+'</td></tr>').join('')}</tbody></table>
<p><b>Separate mall fit test</b> · ${data.retail.map(({design:d,fits})=>d.width+' × '+d.depth+' '+(fits?'fits':'no fit')).join(' &nbsp; / &nbsp; ')}. Each test includes the store and lot. No mall was added.</p>
<details><summary id="lossTitle"></summary><p id="losses"></p></details>
<script>
const runs=${JSON.stringify(scenarios).replaceAll('<','\\u003c')};
const carried=${JSON.stringify(carried).replaceAll('<','\\u003c')};
const el=id=>document.getElementById(id);
let current;
function view(x,y,w,h){el('map').setAttribute('viewBox',[x,y,w,h].join(' '))}
function reset(){view(0,0,current.cols,current.rows);el('focusSite').innerHTML='';el('caption').textContent='';document.querySelectorAll('#entries tr').forEach(tr=>tr.classList.remove('active'))}
function selectSite(f,tr){
  reset();tr.classList.add('active');
  const [x,y]=f.door;
  view(x-11,y-9,22,18);
  const outline=r=>'<rect x="'+r.x+'" y="'+r.y+'" width="'+r.w+'" height="'+r.h+'" stroke="#b63732" stroke-width=".12" fill="none"/>';
  el('focusSite').innerHTML=outline(f.box)+(f.lot?outline(f.lot):'')+'<polyline points="'+f.path+'" stroke="#b63732" stroke-width=".16" fill="none"/><circle cx="'+x+'" cy="'+y+'" r=".21" fill="#b63732"/>';
  el('caption').textContent=f.folder+' · '+f.suite+' · Host '+f.host+' · District '+f.district+' · '+f.label;
}
function list(){
  reset();el('entries').replaceChildren();
  for(const f of current.entries){
    if(![true,!!f.lot,f.label.startsWith('Unmet'),f.suite.includes('Suite ')][el('filter').selectedIndex])continue;
    const tr=document.createElement('tr');tr.tabIndex=0;
    for(const [a,b] of [[f.folder,'Level '+f.level+' · '+f.edits+' edits'],[f.name,f.suite],[f.label,'']]){
      const td=document.createElement('td');td.textContent=a;
      const small=document.createElement('small');small.textContent=b;td.append(small);tr.append(td);
    }
    tr.onclick=tr.onfocus=()=>selectSite(f,tr);el('entries').append(tr);
  }
}
function show(i){
  current=runs[i];el('filter').selectedIndex=0;
  document.querySelectorAll('[data-stage]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.stage===i)));
  el('sites').innerHTML=(i===runs.length-1?carried.marks:'')+current.crossings+current.sites;
  el('lossTitle').textContent=current.losses.length+' lower district comparisons to review';
  el('losses').textContent=current.losses.join(' · ');list();
}
document.querySelectorAll('[data-stage]').forEach(b=>b.onclick=()=>show(+b.dataset.stage));
document.querySelectorAll('#carried tbody tr').forEach(tr=>tr.onclick=()=>{
  const r=carried.rows[+tr.dataset.row];if(!r.box)return;
  show(runs.length-1);const b=r.box,n=Math.max(24,b.w+10,b.h+10);
  view(b.x+b.w/2-n/2,b.y+b.h/2-n/2,n,n);
  el('focusSite').innerHTML='<rect x="'+b.x+'" y="'+b.y+'" width="'+b.w+'" height="'+b.h+'" stroke="#b63732" stroke-width=".25" fill="none"/>';
  el('caption').textContent=r.item+' · '+r.now;el('map').scrollIntoView({block:'center'});
});
el('filter').onchange=list;el('reset').onclick=reset;show(runs.length-1);
</script></html>`;
}
