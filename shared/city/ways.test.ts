import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import { placesOf } from './parking.ts';
import type { CityView } from './view.ts';

// A street that ends right at a station's front: no room to swing in from one side or out to the other.
const COLS = 24, ROWS = 16;
function town(design: string, kind: string, w: number, end: number) {
  const has = (x: number, y: number) => (y === 8 && x >= 2 && x <= end) || (x === 2 && y >= 2 && y <= 13), at = (x: number, y: number) => y * COLS + x;
  const streets: Street[] = [], ways = new Map<number, number[]>();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 2, piece: { id: 'roads-road-straight', turn: 0 }, props: [] } as unknown as Street);
  }
  const site = { id: design, design, kind, front: 'S', rect: { x: 10, y: 6, w, h: 2 }, door: at(10, 8) };
  const view = { cols: COLS, rows: ROWS, outside: [], sites: [site], bays: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  return placesOf(view, { streets, stations: [] }, new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) }));
}

test('where the street ends at its front, a station\'s car still gets out and home', () => {
  for (const [design, kind, w] of [['hospital0', 'Hospital', 4], ['fire0', 'Fire station', 3], ['police0', 'Police station', 2]] as const) for (let end = 10; end <= 10 + w; end++) {
    const [place] = town(design, kind, w, end).filter(p => p.own);
    assert.ok(place!.spaces.length > 0 && place!.spaces.every(s => s.in && s.out), `${kind}, ${end - 9} cells of street`);
    const { plot } = place!.own!;
    for (const { at } of place!.spaces) assert.ok(at.x > plot.x && at.x < plot.x + plot.w && at.y > plot.y && at.y < plot.y + plot.h, 'on its own land');
  }
});
