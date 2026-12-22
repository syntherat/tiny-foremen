import { terrainOf, type Terrain } from '../../shared/terrain.ts';
import type { Point, Rect } from '../../shared/town.ts';
import { CELL } from '../../shared/city/cityPlan.ts';
import type { trial } from './trial.ts';

type Review = ReturnType<typeof trial>;

function land(t: Terrain) {
  let d = '';
  for (let y = 0; y < t.height; y += CELL) {
    let start = -1;
    for (let x = 0; x <= t.width + CELL; x += CELL) {
      if (x < t.width && !t.isWater(x + 1, y + 1)) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        d += `M${start} ${y}h${x - start}v${CELL}H${start}Z`;
        start = -1;
      }
    }
  }
  return `<path d="${d}" fill="#e1e9cf"/>`;
}

function line(points: Point[], colour: string, width: number) {
  return `<polyline fill="none" stroke="${colour}" stroke-width="${width}" points="${points.map(p => p.x + ',' + p.y).join(' ')}"/>`;
}

function box(r: Rect, colour: string, id = '') {
  return `<rect data-id="${id}" fill="${colour}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`;
}

export function maps({ town, world, plan, overlay }: Review) {
  function frame(t: Terrain, content: string) {
    return `<svg viewBox="0 0 ${t.width} ${t.height}">${land(t)}${content}<circle class="pin" r="12" fill="none" stroke="#bb2445" stroke-width="3" visibility="hidden"/></svg>`;
  }
  const old = frame(terrainOf(town), town.roads.map(r => line(r.points, '#526963', 2)).join('') +
    town.buildings.map((b, i) => box(b.rect, b.folder ? '#143e3b' : '#d34622', 'folder-' + i)).join(''));
  let roads = '';
  plan.road.forEach((r, i) => {
    if (r) roads += 'M' + i % plan.cols + ' ' + Math.floor(i / plan.cols) + 'h1v1h-1Z';
  });
  const next = frame(terrainOf(world), `<g transform="scale(${CELL})">
    <path fill="#84998a" d="${roads}"/>
    ${plan.sites.map(s => box(s.rect, '#ddaf56')).join('')}
    ${plan.lines.map(l => line(l.curve, '#725594', .65)).join('')}
    ${overlay.sites.map(s => box(s.rect, s.id === overlay.folders.find(f => !f.folder.path)?.id ? '#d34622' : '#143e3b', s.id)).join('')}
    </g>`);
  return [old, next] as const;
}
