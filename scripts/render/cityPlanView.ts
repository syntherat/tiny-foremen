// Draws a world's city plan from above (step 8.6B), for review: zones, buffers, open land,
// reserved sites, roads, rail and plots. Loaded by scripts/render-city-plans.ts.

import { cityPlan, CITY_GROW, OPEN, ROAD, ZONES, type CityPlan, type SiteKind } from '../../shared/city/cityPlan.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { modernWorld } from '../../shared/worldShape.ts';
import { Terrain } from '../../shared/terrain.ts';
import { ZONE_COLOUR } from './cityPlanColours.ts';

const S = 2; // pixels per tile


const SITE_NAME: Record<SiteKind, string> = {
  harbour: 'Harbour', airport: 'Airport', station: 'Station', freightYard: 'Freight yard', stadium: 'Stadium',
  hospital: 'Hospital', university: 'University', powerPlant: 'Power plant', waterTreatment: 'Water works', recycling: 'Recycling',
};

function drawPlan(seed: number): { png: string; text: string; plan: Pick<CityPlan, 'flavour' | 'personality' | 'missing'> } {
  const t0 = performance.now();
  const mw = modernWorld(seed, CITY_GROW);
  const terrain = new Terrain(mw.world, mw.width, mw.height);
  const plan = cityPlan(mw.world, terrain);
  const ms = Math.round(performance.now() - t0);
  const canvas = document.createElement('canvas');
  canvas.width = mw.width * S;
  canvas.height = mw.height * S;
  const ctx = canvas.getContext('2d')!;
  const C = CELL * S;

  // Water and land.
  for (let y = 0; y < mw.height; y++) {
    for (let x = 0; x < mw.width; x++) {
      ctx.fillStyle = terrain.isWater(x, y) ? (terrain.isSea(x, y) ? '#9cc9e4' : '#7db6dc') : terrain.isHill(x, y) ? '#8f9a7a' : '#b7cf98';
      ctx.fillRect(x * S, y * S, S, S);
    }
  }
  // Zones and open land, cell by cell.
  for (let cy = 0; cy < plan.rows; cy++) {
    for (let cx = 0; cx < plan.cols; cx++) {
      const i = cy * plan.cols + cx, z = plan.zone[i]!, open = plan.open[i]!;
      let colour: string | undefined;
      if (open === OPEN.natural && plan.isle[i]! >= 0) colour = '#6f9e5b'; // forest, coast, hills
      else if (open === OPEN.buffer) colour = '#4f8a4c'; //                  green belt
      else if (open === OPEN.park) colour = '#8cc46c';
      else if (z >= 0) colour = ZONE_COLOUR[ZONES[z]!];
      if (!colour || (terrain.isWater(cx * CELL + 1, cy * CELL + 1) && open !== OPEN.reserved)) continue;
      ctx.fillStyle = colour;
      ctx.fillRect(cx * C, cy * C, C, C);
      if (open === OPEN.buffer) { // tree dots in the belts
        ctx.fillStyle = '#2f6b37';
        ctx.fillRect(cx * C + 2, cy * C + 2, 2, 2);
      }
    }
  }
  // Plots.
  for (const p of plan.plots) {
    ctx.strokeStyle = 'rgba(40,30,20,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(p.rect.x * C + 0.5, p.rect.y * C + 0.5, p.rect.w * C - 1, p.rect.h * C - 1);
  }
  // Roads and rail.
  for (let cy = 0; cy < plan.rows; cy++) {
    for (let cx = 0; cx < plan.cols; cx++) {
      const i = cy * plan.cols + cx, r = plan.road[i]!;
      if (!r) continue;
      const pad = r === ROAD.main ? 0 : r === ROAD.street ? C * 0.2 : C * 0.3;
      ctx.fillStyle = r === ROAD.main ? '#2f3138' : r === ROAD.street ? '#6d7079' : '#a5845a';
      const has = (dx: number, dy: number) => {
        const x = cx + dx, y = cy + dy;
        return x >= 0 && y >= 0 && x < plan.cols && y < plan.rows && plan.road[y * plan.cols + x]! > 0;
      };
      const X = cx * C, Y = cy * C;
      ctx.fillRect(X + pad, Y + pad, C - 2 * pad, C - 2 * pad);
      if (has(1, 0)) ctx.fillRect(X + C - pad, Y + pad, pad, C - 2 * pad);
      if (has(-1, 0)) ctx.fillRect(X, Y + pad, pad, C - 2 * pad);
      if (has(0, 1)) ctx.fillRect(X + pad, Y + C - pad, C - 2 * pad, pad);
      if (has(0, -1)) ctx.fillRect(X + pad, Y, C - 2 * pad, pad);
    }
  }
  ctx.fillStyle = '#d9d2c3';
  for (let i = 0; i < plan.rail.length; i++) {
    if (!plan.rail[i]) continue;
    const cx = i % plan.cols, cy = Math.floor(i / plan.cols);
    const overWater = terrain.isWater(cx * CELL + 1, cy * CELL + 1);
    if (overWater) { ctx.fillStyle = '#6b6f78'; ctx.fillRect(cx * C - 1, cy * C - 1, C + 2, C + 2); } // a rail bridge
    ctx.fillStyle = overWater ? '#b9b3a6' : '#d9d2c3';
    ctx.fillRect(cx * C + 1, cy * C + 1, C - 2, C - 2);
    ctx.fillStyle = '#f3e9d2';
    ctx.fillRect(cx * C + C / 2 - 1, cy * C + C / 2 - 1, 2, 2);
    ctx.fillStyle = '#d9d2c3';
  }
  // Railway routes, each in its own colour, side by side where they share track.
  const lineColour = (k: number) => plan.lines[k]!.colour;
  plan.lines.forEach((line, k) => {
    const off = ((k % 4) - 1.5) * 2.2;
    ctx.strokeStyle = lineColour(k);
    ctx.lineWidth = line.kind === 'freight' ? 2.5 : 4;
    ctx.setLineDash(line.kind === 'freight' ? [6, 4] : []);
    ctx.beginPath();
    line.curve.forEach((p, j) => {
      const x = p.x * C + off * 0.4, y = p.y * C + off * 0.4;
      if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  });
  // Reserved sites, labelled (stations below, as stops).
  for (const s of plan.sites) {
    if (s.kind === 'station' && s.name !== 'Central') continue;
    const r = s.rect;
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(r.x * C, r.y * C, r.w * C, r.h * C);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(r.x * C + 1, r.y * C + 1, r.w * C - 2, r.h * C - 2);
    ctx.setLineDash([]);
    if (s.runway) {
      ctx.strokeStyle = '#222';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo((s.runway[0].x + 0.5) * C, (s.runway[0].y + 0.5) * C);
      ctx.lineTo((s.runway[1].x + 0.5) * C, (s.runway[1].y + 0.5) * C);
      ctx.stroke();
    }
    ctx.font = '600 13px -apple-system, system-ui, sans-serif';
    const label = SITE_NAME[s.kind], w = ctx.measureText(label).width + 8;
    const lx = (r.x + r.w / 2) * C - w / 2, ly = (r.y + r.h / 2) * C - 9;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(lx, ly, w, 18);
    ctx.fillStyle = '#111';
    ctx.fillText(label, lx + 4, ly + 13);
  }
  // Stations: a ring per stop, filled where lines change (an interchange), named small.
  plan.sites.forEach((s, k) => {
    if (s.kind !== 'station' || s.name === 'Central') return;
    const using = plan.lines.filter((l) => l.stops.includes(k)).length;
    const x = (s.rect.x + s.rect.w / 2) * C, y = (s.rect.y + s.rect.h / 2) * C;
    ctx.fillStyle = using > 1 ? '#111' : '#fff';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, using > 1 ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = '600 11px -apple-system, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const w = ctx.measureText(s.name ?? '').width + 6;
    ctx.fillRect(x + 8, y - 7, w, 14);
    ctx.fillStyle = '#111';
    ctx.fillText(s.name ?? '', x + 11, y + 4);
  });
  // Centres and villages.
  plan.centres.forEach((c, k) => {
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = k === 0 ? '#c0262d' : '#333';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc((c.cell.x + 0.5) * C, (c.cell.y + 0.5) * C, k === 0 ? 9 : 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  for (const v of plan.villages) {
    ctx.fillStyle = '#5a4a1f';
    ctx.beginPath();
    ctx.arc((v.x + 0.5) * C, (v.y + 0.5) * C, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // The wind.
  const wx = canvas.width - 50, wy = 50;
  ctx.strokeStyle = '#123';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(wx - Math.cos(plan.wind) * 22, wy - Math.sin(plan.wind) * 22);
  ctx.lineTo(wx + Math.cos(plan.wind) * 22, wy + Math.sin(plan.wind) * 22);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(wx + Math.cos(plan.wind) * 22, wy + Math.sin(plan.wind) * 22, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#123';
  ctx.fill();
  ctx.font = '600 12px -apple-system, system-ui, sans-serif';
  ctx.fillText('wind', wx - 14, wy + 40);

  const isles = 1 + (mw.world.isles?.length ?? 0);
  const routes = plan.lines.map((l, k) => `<b style="color:${lineColour(k)}">${l.name}</b> (${l.stops.length} stops)`).join(', ');
  const text = `Seed ${seed} · ${mw.shape}, ${isles} island${isles > 1 ? 's' : ''} · ${plan.flavour} · ${plan.personality} · ${plan.centres.length} centres, ${plan.villages.length} villages · ${plan.plots.length} plots, ${plan.parks.length} parks${plan.missing.length ? ' · no room for: ' + plan.missing.join(', ') : ''} · ${ms} ms`;
  return { png: canvas.toDataURL('image/png'), text: text + (routes ? '<br>Railway: ' + routes : ''), plan: { flavour: plan.flavour, personality: plan.personality, missing: plan.missing } };
}

Object.assign(window, { drawPlan, planReady: true });
