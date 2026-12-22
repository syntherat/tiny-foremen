// Synthetic review only. The plan and the trial overlay are stored separately.
import assert from 'node:assert/strict';
import { inTransaction, openStore } from '../../server/city/persistence/store.ts';
import { claimWorld, eventsOf, loadPlan, recordEvent, savePlan } from '../../server/city/persistence/worlds.ts';
import { cellOf, planOf } from '../../shared/masterPlan.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { modernWorld } from '../../shared/worldShape.ts';
import { cityPlan, CITY_GROW, OPEN, type CityPlan } from '../../shared/city/cityPlan.ts';
import { original117 } from '../../shared/city/catalogue.ts';
import { Placement } from '../../shared/city/placement.ts';
import { develop, start } from '../../shared/city/development.ts';
import { cells, frontage } from '../../shared/city/siteFit.ts';
import { walks } from '../../shared/city/selection.ts';
import { noWork } from '../../shared/work.ts';
import type { TownMap } from '../../shared/town.ts';
import { inventory } from './audit.ts';
import { recount } from '../../server/city/rebuild/districts.ts';
import { rehearsal } from './fixtures.ts';
import { builtBridges } from '../../server/city/rebuild/carry.ts';

function place(town: TownMap) {
  const world = modernWorld(town.world.seed, CITY_GROW);
  const plan = cityPlan(world.world, terrainOf(world), builtBridges(town));
  const old = planOf(town, terrainOf(town));
  const city = new Placement(plan, { dominant: 'traditional', complement: 'contemporary' }, original117);
  const work = town.work ?? noWork();
  // Place all original addresses before spending any of their earned upgrades.
  const pending = town.buildings.map((b, i) => {
    const id = 'folder-' + i;
    const p = cellOf(b.rect);
    const district = old.district[p.y * old.cols + p.x]!;
    const folder = { path: b.folder, files: b.desks.length + b.hiddenFiles };
    const building = start(city, { id, folder, level: 0 });
    return { id, folder, files: b.desks.map(d => d.file), hiddenFiles: b.hiddenFiles, district, level: b.level ?? 0, edits: work.folders[b.folder] ?? 0, building };
  });
  for (const row of pending) if (row.building) develop(city, row.building, row.edits);
  const folders = pending.map(({ building, ...row }) => {
    const host = city.shared.get(row.id) ?? row.id;
    const site = city.sites.get(host);
    return { ...row, host, needsSite: host !== row.id || !site, target: site?.lot.district ?? null, fallback: city.fallbacks.has(row.id),
      history: host === row.id ? building?.history ?? [] : [], children: building?.children ?? [] };
  });
  const sites = Array.from(city.sites, ([id, s]) => ({ id, model: s.design.id, name: s.design.name,
    front: s.lot.front, zone: s.lot.zone, rect: s.rect, door: s.door }));
  const overlay = {
    work, levels: town.levels ?? null, styles: city.styles, folders, sites,
    ...recount(town.levels?.districts ?? {}, folders), inventory: inventory(town, plan),
  };
  return { world, plan, overlay };
}

export function validate({ plan, overlay }: ReturnType<typeof place>) {
  const used = new Set<number>();
  const centre = plan.centres[0]!.cell;
  const distance = walks(plan, centre.y * plan.cols + centre.x);
  for (const { rect, door, front, id } of overlay.sites) {
    assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= plan.cols && rect.y + rect.h <= plan.rows, id);
    assert.ok(cells(frontage(rect, front), plan.cols).includes(door) && distance[door]! >= 0, id);
    for (const i of cells(rect, plan.cols)) {
      assert.ok(!used.has(i) && !plan.road[i] && !plan.rail[i] && plan.open[i] === OPEN.none, id);
      used.add(i);
    }
  }
}

export function trial(input: TownMap) {
  return rehearsal(input, (town, file) => {
    const candidate = place(town);
    validate(candidate);
    const db = openStore(file);
    let id: string;
    try {
      id = inTransaction(db, () => {
        const { project, name } = town;
        const { seed, rules } = candidate.plan;
        const w = claimWorld(db, { project, name, seed, rules });
        savePlan(db, w.id, candidate.plan);
        recordEvent(db, w.id, 'synthetic-review', candidate.overlay);
        return w.id;
      });
    } finally { db.close(); }
    const reopened = openStore(file);
    try {
      const plan = loadPlan<CityPlan>(reopened, id);
      const overlay = eventsOf(reopened, id).find(e => e.kind === 'synthetic-review')?.data;
      assert.ok(plan && overlay);
      assert.deepEqual(plan, candidate.plan);
      assert.deepEqual(overlay, candidate.overlay);
      return { town, world: candidate.world, plan, overlay: overlay as typeof candidate.overlay };
    } finally { reopened.close(); }
  });
}
