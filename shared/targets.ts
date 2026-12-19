// Where a worker should go for each kind of event.
//
//   read / edit a file  ->  stand next to that file's desk
//   file not on the map ->  just inside its folder's building (e.g. a brand-new file)
//   run tests           ->  anywhere inside the testing ground's fence
//   build               ->  anywhere in the pasture, among the animals
//   install, web search ->  on the pier, beside where its ship ties up (shared/harbour.ts)
//   or fetch
//   to-do list          ->  anywhere in the farmland, among the crops
//   any other command   ->  nowhere: the worker runs it where it stands
//   town gate           ->  where workers walk in and out (the end of the pier)
//   home                ->  where a session's main worker goes on arrival: outside the
//                           project's root building (or by the testing ground)
//   near(p)             ->  tiles around p: where a subagent joins its lead
//
// Each returns a list of tiles; the worker walks to the nearest free one.

import { isWalkable, type Grid } from './grid.ts';
import { dockSpots, harboursOf, waitingSpots, type Harbour } from './harbour.ts';
import type { Building, Point, Rect, TownMap } from './town.ts';
import type { WorldEvent } from './events.ts';

export class Targets {
  private map: TownMap;
  private grid: Grid;
  private deskByFile = new Map<string, Point>();
  private buildingByFolder = new Map<string, Building>();
  private harbour: Harbour | undefined;

  constructor(map: TownMap, grid: Grid) {
    this.map = map;
    this.grid = grid;
    this.harbour = harboursOf(map)[0];
    for (const b of map.buildings) {
      this.buildingByFolder.set(b.folder, b);
      for (const d of b.desks) this.deskByFile.set(d.file, d);
    }
  }

  gate(): Point {
    return this.map.gate;
  }

  // Every way out of the world: the gate, and the pier's end on each island without a bridge.
  gates(): Point[] {
    return [this.map.gate, ...(this.map.ports ?? []).map((p) => p.gate)];
  }

  home(): Point[] {
    const root = this.buildingByFolder.get('');
    if (root) return this.near({ x: root.door.x, y: root.door.y + 1 }, 1);
    const t = this.map.testingGround;
    return this.near({ x: t.x + Math.floor(t.w / 2), y: t.y + t.h }, 1);
  }

  // Walkable tiles within `radius` steps (in a square) of p, p itself included.
  near(p: Point, radius = 2): Point[] {
    const spots: Point[] = [];
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        if (isWalkable(this.grid, p.x + dx, p.y + dy)) spots.push({ x: p.x + dx, y: p.y + dy });
      }
    }
    return spots;
  }

  // Tiles the worker may stand on for this event (it walks to the nearest one).
  spotsFor(event: WorldEvent): Point[] {
    if (event.kind === 'test') return this.insideFence(this.map.testingGround);
    if (event.kind === 'build') return this.insideFence(this.map.pasture);
    if (event.kind === 'plan') return this.insideFence(this.map.farmland);
    if ((event.kind === 'install' || event.kind === 'research') && this.harbour) {
      const open = (spots: Point[]) => spots.filter((p) => isWalkable(this.grid, p.x, p.y));
      const beside = open(dockSpots(this.harbour, this.harbour.berths[0]!, event.cargo ?? 'small')); // the scene picks the real berth
      return beside.length > 0 ? beside : open(waitingSpots(this.harbour));
    }
    if ((event.kind === 'read' || event.kind === 'edit') && event.file) {
      return this.spotsForFile(event.file);
    }
    return [];
  }

  // A yard's tiles inside its fence (the fence stands on the edge tiles).
  private insideFence(t: Rect): Point[] {
    const spots: Point[] = [];
    for (let x = t.x + 1; x < t.x + t.w - 1; x++) {
      for (let y = t.y + 1; y < t.y + t.h - 1; y++) if (isWalkable(this.grid, x, y)) spots.push({ x, y });
    }
    return spots;
  }

  // The desk this event is about, if it has one (to highlight it).
  deskFor(event: WorldEvent): Point | undefined {
    return event.file ? this.deskByFile.get(event.file) : undefined;
  }

  private spotsForFile(file: string): Point[] {
    const desk = this.deskByFile.get(file);
    if (desk) {
      const around = [
        { x: desk.x, y: desk.y + 1 }, { x: desk.x, y: desk.y - 1 },
        { x: desk.x - 1, y: desk.y }, { x: desk.x + 1, y: desk.y },
      ];
      return around.filter((p) => isWalkable(this.grid, p.x, p.y));
    }
    // Not on the map: go to the nearest folder above it that has a building.
    let folder = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '';
    while (true) {
      const b = this.buildingByFolder.get(folder);
      if (b) return [{ x: b.door.x, y: b.door.y - 1 }]; // just inside the door
      if (folder === '') return [];
      folder = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '';
    }
  }
}
