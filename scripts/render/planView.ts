// Draws a modern world and its master plan from above, for checking them by eye
// (scripts/render-plans.ts). One pixel square per tile times SCALE; not the town's view.

import { CELL, ROAD, type Character, type MasterPlan } from '../../shared/masterPlan.ts';
import { masterPlan } from '../../shared/masterPlan.ts';
import { modernWorld } from '../../shared/worldShape.ts';
import { Terrain } from '../../shared/terrain.ts';

const SCALE = 2;

const LAND: Record<Character, string> = {
  farmland: '#e3d28f', village: '#c8dd9c', suburb: '#a9d9a4', city: '#c3c6d0', industrial: '#cdb4dc',
};
const PLOT: Record<Character, string> = {
  farmland: '#a8893a', village: '#5f8a35', suburb: '#3f8a4f', city: '#5c6170', industrial: '#7a5596',
};

function drawPlan(seed: number): { png: string; text: string } {
  const t0 = performance.now();
  const mw = modernWorld(seed);
  const terrain = new Terrain(mw.world, mw.width, mw.height);
  const plan = masterPlan(mw.world, terrain);
  const ms = Math.round(performance.now() - t0);

  const legendH = 54;
  const canvas = document.createElement('canvas');
  canvas.width = mw.width * SCALE;
  canvas.height = mw.height * SCALE + legendH;
  const ctx = canvas.getContext('2d')!;

  // The land: sea, lakes, hills, wild land, and districts by character.
  for (let y = 0; y < mw.height; y++) {
    for (let x = 0; x < mw.width; x++) {
      let colour: string;
      if (terrain.isWater(x, y)) colour = terrain.isSea(x, y) ? '#8ec3e6' : '#6fb0dc';
      else if (terrain.isHill(x, y)) colour = '#9a937f';
      else {
        const id = plan.district[Math.floor(y / CELL) * plan.cols + Math.floor(x / CELL)] ?? -1;
        colour = id >= 0 ? LAND[plan.districts[id]!.character] : '#b4cf98';
      }
      ctx.fillStyle = colour;
      ctx.fillRect(x * SCALE, y * SCALE, SCALE, SCALE);
    }
  }

  // District borders, faintly.
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let cy = 0; cy < plan.rows; cy++) {
    for (let cx = 0; cx < plan.cols; cx++) {
      const id = plan.district[cy * plan.cols + cx]!;
      if (id < 0) continue;
      if (cx + 1 < plan.cols && plan.district[cy * plan.cols + cx + 1]! >= 0 && plan.district[cy * plan.cols + cx + 1] !== id) ctx.fillRect((cx + 1) * CELL * SCALE - 1, cy * CELL * SCALE, 2, CELL * SCALE);
      if (cy + 1 < plan.rows && plan.district[(cy + 1) * plan.cols + cx]! >= 0 && plan.district[(cy + 1) * plan.cols + cx] !== id) ctx.fillRect(cx * CELL * SCALE, (cy + 1) * CELL * SCALE - 1, CELL * SCALE, 2);
    }
  }

  // The harbour's site.
  if (plan.harbour) {
    const r = plan.harbour.rect;
    ctx.fillStyle = 'rgba(40,110,200,0.25)';
    ctx.fillRect(r.x * SCALE, r.y * SCALE, r.w * SCALE, r.h * SCALE);
    ctx.strokeStyle = '#1d5fb8';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(r.x * SCALE, r.y * SCALE, r.w * SCALE, r.h * SCALE);
    ctx.setLineDash([]);
  }

  // Plots, with their front (the side on the street) drawn thicker.
  for (const p of plan.plots) {
    const { x, y, w, h } = p.rect;
    ctx.fillStyle = PLOT[p.character] + '55';
    ctx.fillRect(x * SCALE + 1, y * SCALE + 1, w * SCALE - 2, h * SCALE - 2);
    ctx.strokeStyle = PLOT[p.character];
    ctx.lineWidth = 1;
    ctx.strokeRect(x * SCALE + 1.5, y * SCALE + 1.5, w * SCALE - 3, h * SCALE - 3);
    ctx.fillStyle = PLOT[p.character];
    const t = 3;
    if (p.front === 'N') ctx.fillRect(x * SCALE + 1, y * SCALE + 1, w * SCALE - 2, t);
    if (p.front === 'S') ctx.fillRect(x * SCALE + 1, (y + h) * SCALE - 1 - t, w * SCALE - 2, t);
    if (p.front === 'W') ctx.fillRect(x * SCALE + 1, y * SCALE + 1, t, h * SCALE - 2);
    if (p.front === 'E') ctx.fillRect((x + w) * SCALE - 1 - t, y * SCALE + 1, t, h * SCALE - 2);
  }

  // Roads, by kind, on their cells; over water they're bridges.
  const outside = new Set(plan.outside.map((c) => c.y * plan.cols + c.x));
  const bridged = new Set<number>();
  for (const b of plan.bridges) {
    const dx = Math.sign(b.to.x - b.from.x), dy = Math.sign(b.to.y - b.from.y);
    for (let p = { ...b.from }; ; p = { x: p.x + dx, y: p.y + dy }) {
      bridged.add(p.y * plan.cols + p.x);
      if (p.x === b.to.x && p.y === b.to.y) break;
    }
  }
  for (let cy = 0; cy < plan.rows; cy++) {
    for (let cx = 0; cx < plan.cols; cx++) {
      const i = cy * plan.cols + cx, r = plan.road[i]!;
      if (!r) continue;
      const wide = r === ROAD.main ? 1 : r === ROAD.street ? 0.8 : 0.5;
      ctx.fillStyle = outside.has(i) ? '#d23b3b' : bridged.has(i) ? '#e58a1f' : r === ROAD.main ? '#3d3f47' : r === ROAD.street ? '#6c6f78' : '#9b7b55';
      const pad = ((1 - wide) * CELL * SCALE) / 2;
      // join to neighbouring road cells, so roads run on without gaps
      const has = (dx: number, dy: number) => {
        const x = cx + dx, y = cy + dy;
        return x >= 0 && y >= 0 && x < plan.cols && y < plan.rows && plan.road[y * plan.cols + x]! > 0;
      };
      const X = cx * CELL * SCALE, Y = cy * CELL * SCALE, S = CELL * SCALE;
      ctx.fillRect(X + pad, Y + pad, S - 2 * pad, S - 2 * pad);
      if (has(1, 0)) ctx.fillRect(X + S - pad, Y + pad, pad, S - 2 * pad);
      if (has(-1, 0)) ctx.fillRect(X, Y + pad, pad, S - 2 * pad);
      if (has(0, 1)) ctx.fillRect(X + pad, Y + S - pad, S - 2 * pad, pad);
      if (has(0, -1)) ctx.fillRect(X + pad, Y, S - 2 * pad, pad);
    }
  }

  // Where the town starts.
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#d23b3b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc((plan.start.x + 0.5) * CELL * SCALE, (plan.start.y + 0.5) * CELL * SCALE, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // The legend.
  const count = (list: { character: Character }[]) => {
    const n: Partial<Record<Character, number>> = {};
    for (const d of list) n[d.character] = (n[d.character] ?? 0) + 1;
    return Object.entries(n).map(([k, v]) => `${k} ${v}`).join(', ');
  };
  const text = `seed ${seed}: ${mw.shape}, ${plan.flavour}, ${1 + (mw.world.isles?.length ?? 0)} islands, ${mw.width} by ${mw.height} tiles`;
  const text2 = `districts: ${count(plan.districts)}. plots: ${plan.plots.length} (${count(plan.plots)}). bridges ${plan.bridges.length}, ferry ${plan.ferried.length}. ${ms} ms`;
  ctx.fillStyle = '#f4f4f0';
  ctx.fillRect(0, mw.height * SCALE, canvas.width, legendH);
  ctx.fillStyle = '#223';
  ctx.font = '600 15px -apple-system, system-ui, sans-serif';
  ctx.fillText(text, 10, mw.height * SCALE + 21);
  ctx.font = '13px -apple-system, system-ui, sans-serif';
  ctx.fillText(text2, 10, mw.height * SCALE + 42);
  return { png: canvas.toDataURL('image/png'), text: `${text}\n${text2}` };
}

Object.assign(window, { drawPlan, planReady: true });
