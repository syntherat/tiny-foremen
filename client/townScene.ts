// Draws the town in isometric view and lets you look around it.
//
// The art is Kenney's isometric packs (CC0): see art.ts.
//
// Draw order: flat things (ground, floors) at the very back. Raised things
// (walls, desks) get their tile's diagonal as depth (x + y), so nearer
// diagonals cover farther ones. A worker gets the depth of the tile it stands
// on, so walls in front of it hide it properly.
//
// Live events arrive from the server's /api/events stream (see listen()).

import * as Phaser from 'phaser';
import { castFor } from '../shared/cast.ts';
import { depthOf, drawFlat, insidePolygon, iso, puffScale, tileAt, TILE_W } from './iso.ts';
import {
  DESK_HEIGHT, loadArt, makeAnimations, placePiece, STOREY_HEIGHT, type Facing,
} from './art.ts';
import { buildingHeight, drawBuilding, type BuildingView, type Pane } from './buildings.ts';
import { drawModernBuilding, isModern } from './modernBuildings.ts';
import { drawModernFence, drawModernStructure, drawYardPictures, isModernStructure } from './modernStructures.ts';
import { PASTURE_BACK } from '../shared/modernLooks.ts';
import { drawModernRoads, hasModernRoads, lightStreets, type StreetLamp, streetsChanged } from './modernRoads.ts';
import { Pasture, PlanField } from './farm.ts';
import { Fleet } from './ships.ts';
import { deckAcross, drawBigBridges, Gates, roadsOnLand, type BigBridgesView } from './bigBridges.ts';
import { Rovers } from './rovers.ts';
import { Trucks } from './trucks.ts';
import { drawDepot } from './depot.ts';
import { Ferries } from './ferries.ts';
import { drawHarbours, type HarbourView } from './harbour.ts';
import { hatFor } from './hats.ts';
import { Minimap } from './minimap.ts';
import { SessionTracker, showSummary } from './summary.ts';
import { BUILD_SECONDS, Construction, dropIn, puff } from './construction.ts';
import { Crew } from './crew.ts';
import { Ground } from './ground.ts';
import { Groundwork, GROUNDWORK_SECONDS, type GroundPlan } from './groundwork.ts';
import { FarView } from './farView.ts';
import { drawHills } from './hills.ts';
import { loadNature, placeWild, prepareNature } from './nature.ts';
import { PALETTES } from './palette.ts';
import { drawStructure, STRUCTURE_LABEL, type StructureView } from './structures.ts';
import { drawWays, prepareWays, type Drawn } from './ways.ts';
import { drawModernBridges, roadsOffDecks, type ModernBridgesView } from './modernBridges.ts';
import { bridgeTier, crossingKey, crossingsOf } from '../shared/modernBridges.ts';
import { terrainOf, type Terrain, type World } from '../shared/terrain.ts';
import { BLOCKS_WALKING, type Wild } from '../shared/wilds.ts';
import { decorate, type Decor, type PropKind } from '../shared/decor.ts';
import { Worker, type Activity } from './worker.ts';
import { harbourOf, harboursOf } from '../shared/harbour.ts';
import { endOf, landsOf, planJourney, type Journey } from '../shared/journey.ts';
import { buildGrid, closeTiles, isWalkable, isWay, type Grid } from '../shared/grid.ts';
import { Targets } from '../shared/targets.ts';
import { showReplay } from './replay.ts';
import { lightAt, MODES, type Light, type LightMode } from '../shared/daylight.ts';
import { api, showProjects } from './projects.ts';
import type { Bell } from './bell.ts';
import { StuckWatch } from '../shared/stuck.ts';
import { WEATHER_ICON, weatherOf, weatherTint, WEATHER_MEMORY, type Weather } from '../shared/weather.ts';
import { WeatherView } from './weather.ts';
import { ruinsBetween } from '../shared/ruins.ts';
import { Ruins } from './ruins.ts';
import type { DiffStat } from '../shared/diff.ts';
import type { ReplayJump, ReplayStatus } from '../shared/replay.ts';
import type { WorldEvent } from '../shared/events.ts';
import { progressOf, type Todo } from '../shared/plan.ts';
import { cellOf, cellMiddle, planOf } from '../shared/masterPlan.ts';
import { deckOf, doorstepOf, lotOf, structureStep, yardGate, yardsOf, type Building, type Desk, type Point, type ProjectInfo, type Rect, type TownMap, type YardKind } from '../shared/town.ts';

const FLAT_DEPTH = -1; // ground and floors: behind everything raised
const LABEL_DEPTH = 1_000_000; // labels always on top
const SHADE_DEPTH = LABEL_DEPTH - 3; // day and night: over the town, under puffs, labels and bubbles
const NIGHT_WINDOWS = 0.45; // how bright an idle building's windows are at full night (a busy one: 1)
const NIGHT_PANES = 0.85; //  a modern building's, whose lit windows are only some of them
const LIGHT_EVERY_MS = 60_000; // the light follows the clock, checked once a minute
const LIGHT_MODE_KEY = 'tiny-foremen-light'; // where the N key's choice is kept
const FADED_ALPHA = 0.4; //    a building hiding a worker: see-through, its shape still readable
const FADE_OUT_SPEED = 5; //  alpha per second, going see-through (quick: show the worker)
const FADE_IN_SPEED = 1.2; // alpha per second, coming back (slow, so it doesn't flicker)
const FADE_HOLD_MS = 800; //  stays see-through this long after it last hid someone
const WORKER_HEAD = 24; //    pixels from a worker's feet to the top of its head
const BUILD_STAGGER = 2.5 / BUILD_SECONDS; // several new buildings at once: start them one after another (2.5 s apart)
const GROUNDWORK = GROUNDWORK_SECONDS / BUILD_SECONDS; // clearing the land, as a share of the building time
const UPGRADE_PAUSE = 1.5 / BUILD_SECONDS; // between one level of a building and the next
const HARBOUR_SITE = 'harbour'; // a modern town's harbour, going up or growing, among the sites (progress, crews...)
const STREETS_SITE = 'streets:'; // + district id: its streets re-laid at a new level, among the sites
const BRIDGE_SITE = 'bridge:'; // + crossingKey: a link to another island, going up or upgraded, among the sites
const MAX_BUILDS = 20; //         more than this at once or waiting is a new town, not growth: just show them
const SMOKE_EVERY_MS = 600;
const MINIMAP_EVERY_MS = 100;
const WORK_PUFF_EVERY_MS = 450; // chips, dust or leaves round a worker at work
const WORK_PUFFS: Partial<Record<Activity, { color: number; size: number }>> = {
  editing: { color: 0xd9a066, size: 0.5 }, //  wood chips
  tending: { color: 0xd8c8a4, size: 0.9 }, //   dust kicked up in the pasture
  planting: { color: 0x7a5a38, size: 0.5 }, //   clods of soil
};
const WINDOW_LIGHT = 0xffd27a;
const RESULT_COLORS = { pass: 0x4cd964, fail: 0xff3b30 };
const DIFF_COLORS = { added: '#7dff8a', removed: '#ff8a80' };

const SKIP_EVERY_MS = 100;
const SKIP_MARGIN = 120; // pixels past the screen's edge still drawn: tall things, and quick pans
const FAR_ZOOM = 0.45; //  zoomed out past this, small plants are specks
const BACK_WALL = /_[NW]$/; // wall pieces facing away from you
const FIT_MARGIN = 6; // tiles of wild land round the town when it's fitted to the screen

const MAX_ZOOM = 6;

const ACTIVITY: Partial<Record<WorldEvent['kind'], Activity>> = {
  read: 'reading',
  edit: 'editing',
  test: 'testing',
  build: 'tending',
  install: 'docking',
  research: 'docking',
  plan: 'planting',
  run: 'running',
};
const LEAD_COLORS = [0xe0533d, 0x3a86ff, 0xf4a261, 0x8ac926]; // one per session
// Helpers: a colour per type, so you can tell an Explore from a Plan at a glance;
// any other type gets one of the spare colours.
const HELPER_TYPE_COLORS: Record<string, number> = { Explore: 0x2a9d8f, Plan: 0x7b4fd6, 'general-purpose': 0xffbe0b };
const HELPER_COLORS = [0xff70a6, 0x6a994e, 0x48cae4, 0xb5838d];

export class TownScene extends Phaser.Scene {
  private map: TownMap;
  private deskAt = new Map<string, Desk>(); // "x,y" -> desk, for hover lookups
  private minZoom = 0.05;
  private tooltip = document.getElementById('tooltip')!;

  private grid!: Grid;
  private walkGrid!: Grid; //  the grid with bridges and filled land still being laid closed
  private closedKey: string | null = null; // which tiles walkGrid closes, to redo it only on a change
  private targets!: Targets;
  // One worker per agent: key "session:agent", where agent is 'main' or a subagent id.
  private workers = new Map<string, Worker>();
  private sessionsSeen: string[] = []; // for picking each session's colour
  private helperCount = 0;
  private activeDesks = new Map<string, Point>(); // worker key -> desk it works at
  private highlight!: Phaser.GameObjects.Graphics; // outlines on those desks

  private bell: Bell; // rings when a hand goes up (client/bell.ts)

  private onReady: () => void; // drawn and on screen: the clouds may part
  private frames = 0;

  constructor(map: TownMap, bell: Bell, onReady: () => void) {
    super('town');
    this.onReady = onReady;
    this.map = map;
    this.bell = bell;
  }

  preload(): void {
    loadArt(this);
    loadNature(this);
  }

  create(): void {
    makeAnimations(this);
    this.decor = decorate(this.map); // roads, trees, props: shared with the grid, so walking matches what you see
    this.grid = buildGrid(this.map, this.decor); // before drawing: it says which way desks face
    this.walkGrid = this.grid;
    prepareNature(this, terrainOf(this.map).biome);
    prepareWays(this, terrainOf(this.map).biome);
    this.drawLand();
    this.growWilds(this.decor.wilds);
    this.targets = new Targets(this.map, this.grid);
    this.setFleets();
    this.ferries = new Ferries(this, this.map, (p) => isWalkable(this.walkGrid, p.x, p.y));
    this.gates = new Gates(this.map,
      (tiles) => [...this.workers.values()].some((w) => { const t = tileAt(w.body.x, w.body.y); return isInside(tiles, t.x, t.y); }),
      (t) => isWalkable(this.walkGrid, t.x + (t.w >> 1), t.y + (t.h >> 1)));
    this.rovers = new Rovers(this, this.map, this.gates);
    this.trucks = new Trucks(this, this.map);
    this.drawTown(this.decor);
    this.resetFarView();
    this.highlight = this.add.graphics().setDepth(LABEL_DEPTH - 1);
    this.teamLines = this.add.graphics().setDepth(FLAT_DEPTH + 0.8); // on the ground: walls and trees cover it
    this.setUpCamera();
    this.setUpHover();
    this.minimap = new Minimap((x, y) => {
      this.unfollow(); // you're looking somewhere else now
      this.cameras.main.centerOn(x, y);
    });
    this.minimap.setMap(this.map, this.ground);
    this.setUpLight();
    this.weatherView = new WeatherView(this, SHADE_DEPTH + 0.2); // over the night shade, under puffs and labels
    this.ruins = new Ruins(this);
    this.showWeather();
    this.listen();
  }

  // ---------- coming and going (client/travel.ts) ----------

  // Off to another town: up into the clouds.
  rise(ms: number): void {
    this.unfollow();
    this.cameras.main.zoomTo(Math.max(this.minZoom, this.cameras.main.zoom * 0.4), ms, 'Cubic.easeIn', true);
  }

  // Down out of the clouds, to where the view is now.
  descend(ms: number): void {
    const cam = this.cameras.main, zoom = cam.zoom;
    cam.setZoom(Math.max(this.minZoom, zoom * 0.5));
    cam.zoomTo(zoom, ms, 'Cubic.easeOut', true);
  }

  // Call right before the scene is removed: takes away what it keeps outside
  // itself, and its thousands of images the quick way (see destroyAll).
  close(): void {
    this.minimap?.destroy();
    this.tooltip.style.display = 'none';
    this.bell.setWaiting(0);
    if (!this.farView) return; // still loading: nothing drawn yet
    this.tweens.killAll();
    this.ground.destroy();
    this.farView.destroy();
    this.destroyAll([...this.children.list]);
  }

  update(time: number, deltaMs: number): void {
    if (++this.frames === 3) this.onReady(); // the first frames are slow: pictures are still going to the graphics card
    const uiScale = 1 / this.cameras.main.zoom;
    for (const worker of this.workers.values()) {
      worker.update(deltaMs / 1000);
      worker.setUiScale(uiScale);
    }
    this.highlight.setAlpha(0.6 + 0.4 * Math.sin(time / 150)); // pulse
    this.fadeBuildings(deltaMs / 1000);
    this.build(deltaMs / 1000);
    this.ground.update(deltaMs / 1000, this.cameras.main.worldView);
    for (const view of this.structures) view.update(time, this.light.glow);
    this.harbourViews.forEach((view, port) => {
      for (const v of view.frontage) v.setBusy(this.fleets[port]?.unloading ?? false);
      view.update(time, this.light.glow);
    });
    this.gates.update(deltaMs / 1000);
    this.bigBridges?.update(this.light.glow, (i) => this.gates.openness(i));
    this.modernBridges?.update(this.light.glow);
    lightStreets(this.streetLamps, this.light.glow);
    this.rovers.update(deltaMs / 1000, [...this.fleets.flatMap((f) => f.places()), ...this.ferries.places()], this.cameras.main.worldView);
    this.trucks.update(deltaMs / 1000, (key) => {
      const worker = this.workers.get(key);
      return worker?.working === 'docking' ? worker.destination() : null;
    });
    for (const fleet of this.fleets) {
      fleet.update(deltaMs / 1000, (key) => {
        const worker = this.workers.get(key);
        return worker?.working === 'docking' ? worker.destination() : null;
      });
    }
    this.ferries.update(deltaMs / 1000, [...this.workers.values()], this.cameras.main.worldView);
    this.skipUnseen(time);
    this.smoke(time);
    this.workPuffs(time);
    this.glow(time);
    this.shadeView(time);
    this.drawTeamLines(time);
    const now = Date.now(); // events carry wall-clock times
    for (const [key, worker] of this.workers) worker.setStorm(worker.isLeaving ? null : this.stuck.reason(key, now));
    this.weatherView.update(deltaMs / 1000, this.cameras.main.worldView, this.cameras.main.zoom);
    this.ruins.update(now);
    if (time - this.lastMinimap > MINIMAP_EVERY_MS) {
      this.lastMinimap = time;
      const dots = [...this.workers.values()].map((w) => ({ x: w.body.x, y: w.body.y, color: w.color }));
      this.minimap.draw(dots, this.cameras.main.worldView);
    }
  }

  // ---------- speed: don't draw what can't be seen ----------
  //
  // A big town is tens of thousands of little images. A few times a second,
  // leave out those off screen, the small plants and floors when they'd be specks,
  // and what's inside a building while its roof is closed. Done with the camera's
  // filter, not setVisible, which the building stages use.
  private lastSkip = -Infinity;

  private skipUnseen(now: number): void {
    if (now - this.lastSkip < SKIP_EVERY_MS) return;
    this.lastSkip = now;
    const cam = this.cameras.main, view = cam.worldView;
    if (this.farView.usableAt(cam.zoom)) return this.useFarView();
    if (this.farShown) {
      // Back from far out: show everything again; what follows leaves out what it can.
      for (const o of this.farObjects()) o.cameraFilter = 0;
      this.farView.show(false);
      this.farShown = false;
    }
    const left = view.x - SKIP_MARGIN, right = view.right + SKIP_MARGIN, top = view.y - SKIP_MARGIN, bottom = view.bottom + SKIP_MARGIN;
    const draw = (o: Phaser.GameObjects.Image, wanted: boolean) => {
      o.cameraFilter = wanted && o.x > left && o.x < right && o.y > top && o.y < bottom ? 0 : cam.id;
    };
    const far = cam.zoom < FAR_ZOOM;
    for (const { wild, image } of this.wildImages.values()) draw(image, !far || BLOCKS_WALKING.has(wild.kind));
    // Ways and filled land by their tile: some are Graphics, which have no position of their own.
    for (const tiles of [this.wayTiles, this.fillTiles]) {
      for (const [key, objects] of tiles) {
        const [tx, ty] = tileOf(key), at = iso(tx, ty);
        const seen = at.x > left && at.x < right && at.y > top && at.y < bottom;
        for (const o of objects) o.cameraFilter = seen ? 0 : cam.id;
      }
    }
    for (const b of this.views) {
      const closed = b.roof.alpha === 1 && !this.sites.has(b);
      for (const tile of b.floor) draw(tile, !(closed && far));
      for (const item of b.items) draw(item.image, !closed);
      for (const wall of b.walls) draw(wall, !closed || !BACK_WALL.test(wall.texture.key)); // a closed roof hides the back walls
      const at = iso(b.building.rect.x, b.building.rect.y);
      b.roof.cameraFilter = at.x > left - 200 && at.x < right + 200 && at.y > top - 200 && at.y < bottom + 200 ? 0 : cam.id;
    }
  }

  // Far out, one baked picture of the town instead of all its images (client/farView.ts).
  private farView!: FarView;
  private farShown = false;
  private farStale = true; // the town changed since the picture was made

  private useFarView(): void {
    const cam = this.cameras.main;
    this.farView.show(true);
    if (this.farShown && !this.farStale) return; // the picture is up to date and everything is hidden
    const objects = this.farObjects();
    if (this.farStale) {
      // What the live view shows this far out (see above): no small plants, and
      // nothing inside a building with its roof on.
      const hide = new Set<Phaser.GameObjects.GameObject>();
      for (const { wild, image } of this.wildImages.values()) if (!BLOCKS_WALKING.has(wild.kind)) hide.add(image);
      for (const b of this.views) {
        if (b.roof.alpha !== 1 || this.sites.has(b)) continue;
        for (const o of [...b.floor, ...b.items.map((i) => i.image), ...b.walls.filter((w) => BACK_WALL.test(w.texture.key))]) hide.add(o);
      }
      this.farView.bake(objects.filter((o) => !hide.has(o)));
      this.farStale = false;
    }
    for (const o of objects) o.cameraFilter = cam.id;
    for (const lamp of this.streetLamps) lamp.glow.cameraFilter = 0;
    for (const o of this.bigBridges?.live ?? []) o.cameraFilter = 0; // the parts that lift: still seen, even if they were off screen
    this.farShown = true;
  }

  // What the picture is made of: the town and the wild things. Not labels (they
  // stay sharp), the parts of structures that move or glow (they keep at it), or
  // building sites: they change all the time, so they stay live until they're
  // done, and then the picture is made again (endSite).
  private farObjects(): Phaser.GameObjects.GameObject[] {
    const live = new Set<Phaser.GameObjects.GameObject>([...this.structures.flatMap((v) => v.live), ...this.harbourViews.flatMap((v) => v.live), ...(this.bigBridges?.live ?? []), ...(this.modernBridges?.live ?? [])]);
    for (const lamp of this.streetLamps) live.add(lamp.glow);
    for (const [view, site] of this.sites) for (const o of [...view.all, ...site.objects]) live.add(o);
    for (const view of this.structureSites.values()) for (const o of view.objects) live.add(o);
    for (const key of this.bridgeUpgrades) for (const { g } of this.modernBridges?.links.get(key.slice(BRIDGE_SITE.length))?.parts ?? []) live.add(g);
    for (const plan of this.plans.values()) {
      for (const p of plan.way) for (const o of this.wayTiles.get(`${p.x},${p.y}`) ?? []) live.add(o);
      for (const p of plan.fills) for (const o of this.fillTiles.get(`${p.x},${p.y}`) ?? []) live.add(o);
    }
    const town = this.townObjects.filter((o) => o.type !== 'Text' && !live.has(o));
    return [...this.hills, ...town, ...[...this.wildImages.values()].map((w) => w.image)];
  }

  // A new or changed map: a new picture (and a new size, if the map grew).
  private resetFarView(): void {
    const sameSize = this.farView && this.farView.width === this.map.width && this.farView.height === this.map.height;
    if (!sameSize) {
      this.farView?.destroy();
      this.farView = new FarView(this, this.map, FLAT_DEPTH - 0.5, FAR_ZOOM);
    }
    this.farStale = true;
    this.lastSkip = -Infinity; // now, not in 100 ms: new objects would show for a moment
  }

  private minimap!: Minimap;
  private tracker = new SessionTracker(); // what each session did, for its card when it ends
  private lastMinimap = 0;

  // A dashed line on the ground from each helper to its lead, in the helper's
  // colour, marching towards the lead: who's working for whom.
  private teamLines!: Phaser.GameObjects.Graphics;

  private drawTeamLines(time: number): void {
    const g = this.teamLines.clear();
    for (const [key, helper] of this.workers) {
      const [session, agent] = key.split(':') as [string, string];
      const lead = this.workers.get(`${session}:main`);
      if (agent === 'main' || !lead || helper.isLeaving || lead.isLeaving) continue;
      const a = helper.body, b = lead.body;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 12) continue;
      const dash = 5, gap = 4, shift = (time / 60) % (dash + gap);
      g.lineStyle(2.5, helper.color, 0.8);
      for (let d = shift - gap; d < length; d += dash + gap) {
        const from = Math.max(0, d) / length, to = Math.min(length, d + dash) / length;
        if (to <= from) continue;
        g.lineBetween(a.x + (b.x - a.x) * from, a.y + (b.y - a.y) * from, a.x + (b.x - a.x) * to, a.y + (b.y - a.y) * to);
      }
    }
  }

  // ---------- activity: lit windows, work puffs, test results ----------

  // Windows shine: bright in a building where someone works at a desk, and,
  // at night, a little in every building (see shared/daylight.ts).
  private busy = new Set<BuildingView>(); // buildings with someone at a desk
  private windowLights = new Map<BuildingView, { g: Phaser.GameObjects.Graphics; busy: boolean }>();

  private relight(): void {
    const desks = [...this.activeDesks.values()];
    this.busy = new Set(this.views.filter((view) => {
      const r = view.building.rect;
      return desks.some((d) => d.x >= r.x && d.x < r.x + r.w && d.y >= r.y && d.y < r.y + r.h);
    }));
  }

  // Every frame: how bright each building's windows are. Busy lamps flicker a
  // little, and stay bright when the building goes see-through (it does
  // whenever someone works inside), so you can still tell from afar which
  // buildings are busy. After dark the lights sit above the night shade, so
  // they glow instead of being darkened with everything else.
  private glow(time: number): void {
    for (const view of this.views) {
      const busy = this.busy.has(view);
      // No lights in a building still going up (its roof comes last), or they'd float over the lot.
      const level = !view.roof.visible || this.sites.has(view) ? 0 : busy ? 1 : (view.panes ? NIGHT_PANES : NIGHT_WINDOWS) * this.light.glow;
      let lights = this.windowLights.get(view);
      if (lights && (level < 0.01 || lights.busy !== busy)) {
        lights.g.destroy();
        this.windowLights.delete(view);
        lights = undefined;
      }
      if (level < 0.01) continue;
      if (!lights) {
        lights = { g: this.drawLights(view, busy), busy };
        this.windowLights.set(view, lights);
      }
      const { g } = lights;
      g.setDepth(this.light.glow > 0 ? SHADE_DEPTH + 0.1 : view.roof.depth + 0.01);
      const flicker = busy ? 0.85 + 0.15 * Math.sin(time / 90 + view.frontDepth) : 1;
      g.setAlpha(level * flicker * Math.max(0.7, view.roof.alpha));
    }
  }

  // Every window of a busy building is lit; of an idle modern one, some (Pane.late).
  private drawLights(view: BuildingView, busy: boolean): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    if (view.panes) {
      const inFront = this.paintedOver(view);
      for (const pane of view.panes) {
        if ((!busy && !pane.late) || inFront(pane)) continue;
        g.lineStyle(3, WINDOW_LIGHT, 0.2).strokePoints(pane.points, true); // halo
        g.fillStyle(WINDOW_LIGHT, 0.95).fillPoints(pane.points, true);
      }
      return g;
    }
    g.setBlendMode(Phaser.BlendModes.ADD);
    for (const w of view.windows) {
      g.fillStyle(WINDOW_LIGHT, 0.35).fillEllipse(w.x, w.y, 9, 11); // halo
      g.fillStyle(WINDOW_LIGHT, 0.9).fillEllipse(w.x, w.y, 3.5, 6); // the opening
    }
    return g;
  }

  // The lights are drawn over everything (they must be brighter than the night), so a window
  // behind another building or a tree has to be left out: is something painted in front of it?
  private paintedOver(view: BuildingView): (pane: Pane) => boolean {
    const own = view.all.filter((o): o is Phaser.GameObjects.Image => o instanceof Phaser.GameObjects.Image);
    const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    for (const pane of view.panes ?? []) for (const p of pane.points) {
      box.left = Math.min(box.left, p.x); box.right = Math.max(box.right, p.x);
      box.top = Math.min(box.top, p.y); box.bottom = Math.max(box.bottom, p.y);
    }
    const others = this.views.filter((v) => v !== view && v.pictures && !this.sites.has(v)).flatMap((v) => v.walls);
    const near = [...own, ...others, ...[...this.wildImages.values()].map((w) => w.image)].filter((i) => {
      const left = i.x - i.displayOriginX * i.scaleX, top = i.y - i.displayOriginY * i.scaleY;
      return left < box.right && left + i.displayWidth > box.left && top < box.bottom && top + i.displayHeight > box.top;
    });
    return ({ points, image }) => {
      const x = points.reduce((sum, p) => sum + p.x, 0) / points.length, y = points.reduce((sum, p) => sum + p.y, 0) / points.length;
      return near.some((i) => {
        if (i.depth <= image.depth) return false;
        const px = Math.floor((x - i.x) / i.scaleX + i.displayOriginX), py = Math.floor((y - i.y) / i.scaleY + i.displayOriginY);
        if (px < 0 || py < 0 || px >= i.frame.width || py >= i.frame.height) return false;
        return (this.textures.getPixelAlpha(px, py, i.texture.key, i.frame.name) ?? 0) > 128;
      });
    };
  }

  // Put out the lights, to draw them afresh (something new stands in front of them).
  private clearLights(): void {
    for (const { g } of this.windowLights.values()) g.destroy();
    this.windowLights.clear();
  }

  // ---------- weather: follows how test runs and builds went ----------
  //
  // Only what this page saw counts: a page opened fresh starts sunny.

  private results: boolean[] = []; // test runs and builds, oldest first, true = passed
  private weather: Weather = 'sunny';
  private weatherView!: WeatherView;

  private recordResult(ok: boolean): void {
    this.results = [...this.results, ok].slice(-WEATHER_MEMORY);
    const weather = weatherOf(this.results);
    if (weather === this.weather) return;
    this.weather = weather;
    this.showWeather();
  }

  private showWeather(): void {
    this.weatherView.set(this.weather);
    this.lastLight = -Infinity; // re-tint now: the weather darkens the light
    const hud = document.getElementById('weather');
    if (hud) hud.textContent = `${WEATHER_ICON[this.weather]} ${this.weather}`;
  }

  // ---------- stuck workers: a storm cloud over the head (shared/stuck.ts) ----------

  private stuck = new StuckWatch();

  // ---------- ruins: deleted files leave rubble for a while (client/ruins.ts) ----------

  private ruins!: Ruins;

  // ---------- diff pop: "+12 -3" over a desk when an edit lands ----------

  private pendingDiffs = new Map<string, DiffStat>(); // worker key -> its edit in progress
  private installing = new Set<string>(); // worker keys waiting on an install (its result counts for the weather)

  // The harbour's ships (client/ships.ts), and the farmland sown with the latest to-do list.
  private fleets: Fleet[] = []; //              the ships at each harbour (harboursOf() in shared/harbour.ts),
  private harbourViews: HarbourView[] = []; //  and the harbours themselves
  private ferries!: Ferries;

  private setFleets(): void {
    const count = harboursOf(this.map).length;
    while (this.fleets.length > count) this.fleets.pop()!.destroy();
    for (const fleet of this.fleets) fleet.setMap(this.map);
    while (this.fleets.length < count) this.fleets.push(new Fleet(this, this.map, this.fleets.length));
  }

  // The harbour on the land a worker is on (or is going to land on), so that it
  // needn't cross the sea to meet its ship; else the first.
  private fleetFor(worker: Worker): Fleet | undefined {
    const lands = landsOf(this.grid), at = worker.planFrom();
    const landAt = (p: Point) => lands[p.y * this.grid.width + p.x];
    const port = this.targets.gates().findIndex((gate) => landAt(gate) === landAt(at));
    return this.fleets[Math.max(0, port)];
  }

  // Its job is over, whichever harbour its ship is at.
  private releaseShip(key: string, ok: boolean): void {
    for (const fleet of this.fleets) fleet.release(key, ok);
    this.trucks.release(key);
  }
  private field: PlanField | null = null;
  private todoLists = new Map<string, Todo[]>(); // session -> its to-do list
  private shownPlan = ''; //                     the session whose list the farmland shows

  private showDiff(desk: Point, diff: DiffStat): void {
    const top = iso(desk.x + 0.5, desk.y + 0.5);
    const style = { fontFamily: 'system-ui, sans-serif', fontSize: '11px', fontStyle: 'bold', stroke: '#1d1d1d', strokeThickness: 3 };
    const parts = [
      diff.added > 0 || diff.removed === 0 ? this.add.text(0, 0, `+${diff.added}`, { ...style, color: DIFF_COLORS.added }).setResolution(4) : null,
      diff.removed > 0 ? this.add.text(0, 0, `-${diff.removed}`, { ...style, color: DIFF_COLORS.removed }).setResolution(4) : null,
    ].filter((t): t is Phaser.GameObjects.Text => t !== null);
    let x = 0;
    for (const t of parts) {
      t.setOrigin(0, 1).setX(x);
      x += t.width + 3;
    }
    for (const t of parts) t.x -= x / 2; // centred over the desk
    const k = puffScale(this.cameras.main.zoom); // readable zoomed out, like work puffs
    const pop = this.add.container(top.x, top.y - DESK_HEIGHT - 4, parts).setDepth(LABEL_DEPTH).setScale(k);
    this.tweens.add({ targets: pop, y: pop.y - 26 * k, alpha: 0, delay: 900, duration: 1300, onComplete: () => pop.destroy() });
  }

  // ---------- day and night ----------

  private shade!: Phaser.GameObjects.Rectangle; // one colour over the whole view, multiplied in
  private light: Light = lightAt(new Date());
  private lightMode: LightMode = 'auto';
  private lastLight = -Infinity; // so the first frame sets the light

  private setUpLight(): void {
    const saved = localStorage.getItem(LIGHT_MODE_KEY) as LightMode | null;
    if (saved && MODES.includes(saved)) this.lightMode = saved;
    this.shade = this.add.rectangle(0, 0, 1, 1, 0xffffff).setOrigin(0).setDepth(SHADE_DEPTH)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.input.keyboard?.on('keydown-N', () => {
      this.lightMode = MODES[(MODES.indexOf(this.lightMode) + 1) % MODES.length]!;
      localStorage.setItem(LIGHT_MODE_KEY, this.lightMode);
      this.lastLight = -Infinity; // show it now, not in a minute
    });
  }

  // The shade covers what the camera sees, wherever it looks.
  private shadeView(now: number): void {
    if (now - this.lastLight >= LIGHT_EVERY_MS) {
      this.lastLight = now;
      this.light = lightAt(new Date(), this.lightMode);
      const tint = weatherTint(this.light.tint, this.weather); // clouds darken the day too
      this.shade.setFillStyle(tint).setVisible(tint !== 0xffffff);
      const hint = document.getElementById('light');
      if (hint) hint.textContent = `N light: ${this.lightMode === 'auto' ? `auto (${this.light.phase})` : this.lightMode}`;
    }
    const view = this.cameras.main.worldView;
    // Well past the edges: `worldView` is from the last frame, so while the camera zooms out it's too small.
    const x = view.width / 2, y = view.height / 2;
    this.shade.setPosition(view.x - x, view.y - y).setSize(view.width + 2 * x, view.height + 2 * y);
  }

  private lastWorkPuff = 0;
  private workPuffs(now: number): void {
    if (now - this.lastWorkPuff < WORK_PUFF_EVERY_MS) return;
    this.lastWorkPuff = now;
    for (const worker of this.workers.values()) {
      const look = worker.working && WORK_PUFFS[worker.working];
      if (!look) continue;
      const { x, y } = worker.body;
      // Readable when zoomed out, and drawn over the town like chimney smoke,
      // so the roof of the building the worker is in doesn't hide them.
      const k = puffScale(this.cameras.main.zoom);
      puff(this, x + (Math.random() - 0.5) * 10 * k, y - 2, LABEL_DEPTH - 2, look.color, 6 * k, 600, look.size * k);
    }
  }

  // A test run or a build finished: its yard flashes green or red, and a big ✅ or ❌ floats up.
  private showResult(rect: Rect, ok: boolean): void {
    const flash = this.add.graphics().setDepth(FLAT_DEPTH + 0.6);
    drawFlat(flash, rect.x, rect.y, rect.x + rect.w, rect.y + rect.h, ok ? RESULT_COLORS.pass : RESULT_COLORS.fail);
    flash.setAlpha(0);
    this.tweens.add({ targets: flash, alpha: 0.45, duration: 250, yoyo: true, repeat: 2, onComplete: () => flash.destroy() });

    const centre = iso(rect.x + rect.w / 2, rect.y + rect.h / 2);
    const mark = this.add.text(centre.x, centre.y, ok ? '✅' : '❌', { fontSize: '28px' })
      .setOrigin(0.5).setDepth(LABEL_DEPTH).setResolution(4);
    this.tweens.add({ targets: mark, y: centre.y - 40, alpha: 0, delay: 600, duration: 1400, onComplete: () => mark.destroy() });
  }

  // ---------- construction: new buildings go up stage by stage ----------

  // How far along each building is, 0 to 1 (below 0: waiting its turn).
  // It advances with the replay's speed, so at 8x a building goes up 8x as fast
  // and keeps up with the workers.
  //
  // Before that, below 0, the land is made ready (client/groundwork.ts): from
  // -GROUNDWORK to 0 a crew cuts down the trees, fills in water, and lays the way.
  private progress = new Map<string, number>(); // building or structure ("x,y") -> progress
  private sites = new Map<BuildingView, Construction>();
  private structureSites = new Map<string, StructureView>();
  private plans = new Map<string, SitePlan>(); //       what each site's groundwork changes
  private groundworks = new Map<string, Groundwork>();
  private crews = new Map<string, Crew>();
  private leavingCrews: Crew[] = [];
  private buildSpeed = 1; // the replay's speed, or 1 when live
  private upgrades = new Map<string, Upgrade>(); // buildings going up, level by level
  private harbourBefore: Set<string> | null = null; // the harbour's site: what it had before (empty: it's new)
  private bridgeLevel: number | null = null; // the town's level the links to other islands are drawn at (null: the map's)
  private bridgeTarget: number | null = null; // the level they go up to when the crew starts on them
  private bridgeUpgrades = new Set<string>(); // the sites that are links being upgraded (not new ones)
  private streetLevels: Record<number, number> | null = null; // the districts' levels the streets are drawn at (null: the map's)
  private streetJobs = new Map<string, { district: number; level: number; started: boolean; extra: Point[] }>(); // STREETS_SITE sites
  private streetLamps: StreetLamp[] = [];
  private roadTiles = new Map<string, Drawn[]>(); // what drawModernRoads drew, by tile (also in wayTiles)

  private build(dt: number): void {
    const viewAt = new Map([...this.sites.keys()].map((v) => [rectKey(v.building.rect), v]));
    const unlaid: Point[] = [];
    for (const [key, before] of this.progress) {
      const progress = before + (dt * this.buildSpeed) / BUILD_SECONDS;
      this.progress.set(key, progress);

      const ready = (progress + GROUNDWORK) / GROUNDWORK; // the groundwork's own 0 to 1
      const streets = this.streetJobs.get(key);
      if (streets && !streets.started && ready >= 0) this.startStreets(key, streets);
      const groundwork = this.groundworks.get(key);
      if (groundwork?.update(ready)) this.endGroundwork(key);
      else if (groundwork) for (const t of groundwork.unlaid(ready)) unlaid.push(t, ...deckAcross(this.map, t)); // a big bridge's whole width
      if (streets && ready >= 1) { // the streets are all laid: the crew goes
        this.endSite(key);
        continue;
      }
      this.moveCrew(key, dt, progress, groundwork?.job(ready) ?? null);

      const view = viewAt.get(key), structure = this.structureSites.get(key);
      if (view) this.sites.get(view)!.update(progress);
      structure?.build(Math.max(0, progress));
      if (key === HARBOUR_SITE) this.harbourViews[0]?.build(Math.max(0, progress), this.harbourBefore ?? undefined);
      if (this.bridgeUpgrades.has(key)) this.buildLink(key, progress);
      const upgrade = this.upgrades.get(key);
      if (upgrade?.stage === 'waiting' && progress >= 0) this.startUpgrade(key, upgrade);
      if (progress < 1) continue;
      if (view) this.sites.delete(view);
      this.structureSites.delete(key);
      if (upgrade && upgrade.left.length > 0) {
        // One level done, the next one after a breather: the crew stays.
        upgrade.stage = 'waiting';
        this.progress.set(key, -UPGRADE_PAUSE);
        const plan = this.plans.get(key);
        if (plan) this.plans.set(key, { ...plan, felled: [], fills: [], way: [] }); // the land is ready already
        this.redrawBuilding(key);
      } else this.endSite(key);
    }
    this.closeUnlaid(unlaid);
    for (const crew of this.leavingCrews) crew.update(dt, null);
    for (const crew of this.leavingCrews.filter((c) => c.gone)) crew.destroy();
    this.leavingCrews = this.leavingCrews.filter((c) => !c.gone);
  }

  // A building that went up several levels is built up through each of them, so you see every
  // look on the way. It's drawn at `shown` until its crew starts on the next.
  private startUpgrade(key: string, upgrade: Upgrade): void {
    upgrade.shown = upgrade.left.shift()!;
    upgrade.stage = 'building';
    this.redrawBuilding(key);
  }

  // Draw one building again, at the level it shows now.
  private redrawBuilding(key: string): void {
    const i = this.views.findIndex((v) => rectKey(v.building.rect) === key);
    const b = this.map.buildings.find((x) => rectKey(x.rect) === key);
    if (i < 0 || !b) return;
    const old = this.views[i]!, label = this.labelOf.get(old);
    const going = [...old.all, ...(this.sites.get(old)?.objects ?? []), ...(label ? [label] : [])];
    this.sites.delete(old);
    this.views.splice(i, 1);
    this.destroyAll(going);
    const gone = new Set<Phaser.GameObjects.GameObject>(going);
    this.townObjects = this.townObjects.filter((o) => !gone.has(o));
    this.labels = this.labels.filter((l) => !gone.has(l));
    if (this.hovered === old) this.hovered = null;
    this.lastHid.delete(old);
    this.drawOneBuilding(b);
    this.clearLights();
    this.relight();
    this.farStale = true;
    this.lastSkip = -Infinity;
  }

  // Workers can't walk on a bridge or filled land before it's laid.
  private closeUnlaid(tiles: Point[]): void {
    const key = tiles.map((t) => `${t.x},${t.y}`).sort().join(' ');
    if (key === this.closedKey) return;
    this.closedKey = key;
    this.walkGrid = tiles.length > 0 ? closeTiles(this.grid, tiles) : this.grid;
  }

  // May a worker step onto this tile now? Not onto one still being laid: it
  // waits on the last finished one. (A tile that's no way at all, say a bridge
  // whose building was called off, doesn't hold it up for ever.)
  private mayStep(p: Point): boolean {
    if (this.gates.isShut(p)) return false; // a bridge is up for a ship
    return isWalkable(this.walkGrid, p.x, p.y) || !isWalkable(this.grid, p.x, p.y);
  }

  // The builders: they come when their site's turn comes, work where the
  // groundwork is, then go round the building as it rises.
  private moveCrew(key: string, dt: number, progress: number, job: ReturnType<Groundwork['job']>): void {
    const plan = this.plans.get(key);
    if (!plan || progress < -GROUNDWORK) return;
    let crew = this.crews.get(key);
    if (!crew) {
      crew = new Crew(this, plan.way[0] ?? plan.doorstep);
      this.crews.set(key, crew);
    }
    const ring = [[0, 1], [1, 0], [0.5, 1], [1, 0.6]] as const; // the sides you can see
    const [fx, fy] = ring[Math.floor(Math.max(0, progress) * 12) % ring.length]!;
    const { x, y, w, h } = plan.lot;
    // The harbour: along the stones being laid, then at the warehouses going up.
    const atHarbour = key === HARBOUR_SITE && progress >= 0 ? this.harbourViews[0]?.crewJob(progress, this.harbourBefore ?? undefined) : null;
    // A link being upgraded: along its deck, where the new bridge has got to.
    const atBridge = this.bridgeUpgrades.has(key) ? this.modernBridges?.crewAt(key.slice(BRIDGE_SITE.length), progress) : null;
    crew.update(dt * Math.max(1, this.buildSpeed), job ?? atHarbour ?? atBridge ?? { x: x + Math.round(fx * (w - 1)), y: y + Math.round(fy * (h - 1)), task: 'build' });
  }

  // A link to another island being upgraded: it shows its old look until its crew starts, then
  // the new one goes up over the open deck from one end to the other.
  private buildLink(key: string, progress: number): void {
    if (progress >= 0 && this.bridgeTarget !== null) {
      this.bridgeLevel = this.bridgeTarget;
      this.bridgeTarget = null;
      this.redrawBridges();
    }
    if (this.bridgeTarget === null) this.modernBridges?.build(key.slice(BRIDGE_SITE.length), progress);
  }

  // Draw the modern bridges again, at the level they show now (the rest of the town stays).
  private redrawBridges(): void {
    const old = this.modernBridges;
    if (!old) return;
    const gone = new Set<Phaser.GameObjects.GameObject>([...old.objects, ...[...old.tiles.values()].flat()]);
    for (const key of old.tiles.keys()) this.wayTiles.set(key, (this.wayTiles.get(key) ?? []).filter((o) => !gone.has(o)));
    this.destroyAll([...gone]);
    this.townObjects = this.townObjects.filter((o) => !gone.has(o));
    const terrain = terrainOf(this.map);
    this.modernBridges = drawModernBridges(this, crossingsOf(this.map, terrain, this.linkLevel()), terrain, this.map, FLAT_DEPTH);
    for (const [key, objects] of this.modernBridges.tiles) {
      this.wayTiles.set(key, [...(this.wayTiles.get(key) ?? []), ...objects]);
      this.townObjects.push(...objects);
    }
    this.townObjects.push(...this.modernBridges.objects);
    for (const key of this.bridgeUpgrades) this.modernBridges.build(key.slice(BRIDGE_SITE.length), this.progress.get(key) ?? 1);
    this.clearLights();
    this.relight();
    this.farStale = true;
    this.lastSkip = -Infinity;
  }

  private linkLevel(): number {
    return this.bridgeLevel ?? this.map.levels?.town ?? 0;
  }

  // A district's streets, re-laid at its new level: drawn at it from now, and the cells that changed laid
  // again by the crew, from the first.
  private startStreets(key: string, job: { district: number; level: number; started: boolean; extra: Point[] }): void {
    job.started = true;
    const shown = this.streetLevels ?? { ...(this.map.levels?.districts ?? {}) };
    const tiles = streetsChanged(this.map, this.wetAt(), shown, { ...shown, [job.district]: job.level });
    this.streetLevels = { ...shown, [job.district]: job.level };
    const plan = this.plans.get(key);
    if (plan) plan.way = [...new Map([...tiles, ...job.extra].map(p => [`${p.x},${p.y}`, p])).values()];
    this.redrawRoads();
  }

  // Draw the streets again, at the levels they show now (the rest of the town stays). Groundwork under
  // way is set up again on the new pictures.
  private redrawRoads(): void {
    if (!hasModernRoads(this, this.map)) return;
    const gone = new Set<Phaser.GameObjects.GameObject>([...this.roadTiles.values()].flat());
    for (const key of this.roadTiles.keys()) this.wayTiles.set(key, (this.wayTiles.get(key) ?? []).filter((o) => !gone.has(o)));
    this.destroyAll([...gone]);
    this.townObjects = this.townObjects.filter((o) => !gone.has(o));
    this.streetLamps = [];
    this.roadTiles = drawModernRoads(this, this.map, this.wetAt(), FLAT_DEPTH, this.streetLamps, this.streetLevels ?? undefined);
    for (const [key, objects] of this.roadTiles) {
      this.wayTiles.set(key, [...(this.wayTiles.get(key) ?? []), ...objects]);
      this.townObjects.push(...objects);
    }
    for (const groundwork of this.groundworks.values()) groundwork.destroy();
    this.groundworks.clear();
    this.resumeGroundwork();
    this.farStale = true;
    this.lastSkip = -Infinity;
  }

  // Open water at a tile, not filled in: where a bridge carries a street.
  private wetAt(): (x: number, y: number) => boolean {
    const terrain = terrainOf(this.map), filled = new Set(this.decor.filled.map((p) => `${p.x},${p.y}`));
    return (x, y) => terrain.isWater(x, y) && !filled.has(`${x},${y}`);
  }

  private endGroundwork(key: string): void {
    this.groundworks.get(key)?.destroy();
    this.groundworks.delete(key);
    const plan = this.plans.get(key);
    for (const f of plan?.felled ?? []) f.image.destroy();
    if (plan) plan.felled = [];
  }

  // Finished, or called off (a replay jumped, or its folder was deleted again).
  private endSite(key: string): void {
    this.endGroundwork(key);
    this.farStale = true; // into the far view's picture with it
    this.clearLights();
    this.plans.delete(key);
    this.progress.delete(key);
    this.upgrades.delete(key);
    if (key === HARBOUR_SITE) this.harbourBefore = null;
    if (this.bridgeUpgrades.delete(key)) this.buildLink(key, 1);
    const streets = this.streetJobs.get(key);
    if (streets) {
      this.streetJobs.delete(key);
      // more work while it was laid: up to that too (one called off before it began just goes)
      if (streets.started && streets.level > (this.streetLevels?.[streets.district] ?? 0)) {
        this.streetLevels = { ...(this.streetLevels ?? {}), [streets.district]: streets.level };
        this.redrawRoads();
      }
    }
    for (const image of this.lateObjects.get(key) ?? []) if (image.scene) image.setVisible(true);
    this.lateObjects.delete(key);
    const crew = this.crews.get(key);
    if (crew) {
      crew.leave();
      this.leavingCrews.push(crew);
      this.crews.delete(key);
    }
  }

  // Share out what changed between the new sites: every tree that goes, every
  // water tile to fill, every new stretch of way belongs to the site nearest to it.
  private planSites(sites: { key: string; rect: Rect; doorstep: Point }[], old: Decor, gone: Felled[], now: Decor): void {
    for (const s of sites) this.plans.set(s.key, { lot: lotOf(s.rect), doorstep: s.doorstep, felled: [], fills: [], way: [] });
    const nearest = (x: number, y: number) => {
      let best = sites[0]!, score = Infinity;
      for (const s of sites) {
        const d = Math.abs(x - s.doorstep.x) + Math.abs(y - s.doorstep.y);
        if (d < score) [best, score] = [s, d];
      }
      return this.plans.get(best.key)!;
    };
    for (const f of gone) nearest(f.x, f.y).felled.push(f);
    const wasFilled = new Set(old.filled.map((p) => `${p.x},${p.y}`));
    for (const p of now.filled) if (!wasFilled.has(`${p.x},${p.y}`)) nearest(p.x, p.y).fills.push(p);
    const isOld = (k: string) => old.road.has(k) || old.path.has(k);
    for (const k of [...now.road, ...now.path]) if (!isOld(k)) nearest(...tileOf(k)).way.push(pointOf(k));
    // The way is laid from the far end, where it joins the old one, to the door.
    for (const s of sites) {
      const plan = this.plans.get(s.key)!;
      const steps = stepsFrom(s.doorstep, new Set(plan.way.map((p) => `${p.x},${p.y}`)));
      const far = (p: Point) => steps.get(`${p.x},${p.y}`) ?? 0;
      plan.way.sort((a, b) => far(b) - far(a));
    }
  }

  // The town was just (re)drawn: groundwork under way carries on, on the new images.
  private resumeGroundwork(): void {
    for (const [key, plan] of this.plans) {
      const progress = this.progress.get(key);
      if (progress === undefined || progress >= 0) continue;
      for (const f of plan.felled) f.image.cameraFilter = 0; // skipUnseen no longer looks after these
      for (const f of plan.felled) f.image.setPosition(f.home.x, f.home.y).setScale(f.home.scaleX, f.home.scaleY).setAngle(0).setAlpha(1).setVisible(true);
      const objects = (from: Map<string, Drawn[]>, p: Point) => from.get(`${p.x},${p.y}`) ?? [];
      const groundwork = new Groundwork(this, {
        lot: plan.lot,
        felled: plan.felled,
        fills: plan.fills.map((p) => ({ ...p, objects: objects(this.fillTiles, p) })),
        way: plan.way.map((p) => {
          const c = cellOf(p), kind = this.map.streetUpgrades?.[`${c.x},${c.y}`]?.kind;
          return { ...p, raised: kind === 'flyover' || kind === 'ramp', bridge: this.decor.bridge.has(`${p.x},${p.y}`), objects: objects(this.wayTiles, p) };
        }),
      });
      groundwork.update((progress + GROUNDWORK) / GROUNDWORK);
      this.groundworks.set(key, groundwork);
    }
  }

  // Chimneys smoke, now and then (only the ones on screen).
  private lastSmoke = 0;
  private smoke(now: number): void {
    if (now - this.lastSmoke < SMOKE_EVERY_MS) return;
    this.lastSmoke = now;
    const visible = this.cameras.main.worldView;
    for (const view of this.views) {
      const top = view.smoke[Math.floor(Math.random() * view.smoke.length)]; // one of its chimneys at a time
      if (!top || this.sites.has(view) || !visible.contains(top.x, top.y)) continue;
      puff(this, top.x, top.y, LABEL_DEPTH - 2, 0xd8d8d8, 26, 2600);
    }
  }

  // A building goes see-through while a worker is inside or behind it, or
  // while the mouse is over it; otherwise it stands complete.
  //
  // "Behind" is by footprint: on this view, a tile is in front of a building
  // only if it's past its right side (x) or its front side (y). A worker in
  // front still gets drawn over the roof (one big shape at the building's
  // front depth, which would otherwise cover its head), so a lead waiting at
  // the hall's door doesn't make the whole hall see-through.
  // A building goes see-through only while its drawn walls or roof would
  // cover a worker: some part of the worker (feet to head) is inside the
  // building's outline on screen, and the worker is inside or behind it.
  // It fades quickly, then waits a moment and comes back slowly, so a worker
  // walking past doesn't make it flicker.
  private lastHid = new Map<BuildingView, number>(); // when each last hid someone

  private fadeBuildings(dt: number): void {
    const now = this.time.now;
    const workers = [...this.workers.values()].map((w) => ({ body: w.body, tile: tileAt(w.body.x, w.body.y) }));
    for (const view of this.views) {
      const r = view.building.rect;
      for (const w of workers) {
        const { x, y } = w.body;
        const covered = [2, WORKER_HEAD / 2, WORKER_HEAD].some((up) => insidePolygon({ x, y: y - up }, view.outline));
        if (!covered) continue;
        const inFront = w.tile.x >= r.x + r.w || w.tile.y >= r.y + r.h;
        if (!inFront) this.lastHid.set(view, now);
        else if (w.body.depth <= view.roof.depth) w.body.setDepth(view.roof.depth + 0.05);
      }
      if (this.sites.has(view)) continue; // being built: it shows its own stages
      const hiding = now - (this.lastHid.get(view) ?? -Infinity) < FADE_HOLD_MS;
      const target = hiding || view === this.hovered ? FADED_ALPHA : 1;
      const speed = target < view.roof.alpha ? FADE_OUT_SPEED : FADE_IN_SPEED;
      const alpha = view.roof.alpha + Math.sign(target - view.roof.alpha) * Math.min(Math.abs(target - view.roof.alpha), speed * dt);
      if (alpha === view.roof.alpha) continue;
      view.roof.setAlpha(alpha);
      for (const wall of view.walls) wall.setAlpha(alpha);
    }
  }

  // ---------- live events ----------

  private listen(): void {
    const live = document.getElementById('live');
    const source = new EventSource(api('/api/events')); // reconnects by itself
    source.onopen = () => live && (live.textContent = '● live');
    source.onerror = () => live && (live.textContent = '○ reconnecting…');
    source.onmessage = (message) => this.handleEvent(JSON.parse(message.data) as WorldEvent);
    source.addEventListener('map', (message) => this.setMap(JSON.parse(message.data) as TownMap));
    source.addEventListener('jump', (message) => this.jumpTo(JSON.parse(message.data) as ReplayJump));
    source.addEventListener('snapshot', (message) => this.restore(JSON.parse(message.data) as WorldEvent[]));
    source.addEventListener('projects', (message) => showProjects(JSON.parse(message.data) as ProjectInfo[]));
    source.addEventListener('replay', (message) => {
      const status = JSON.parse(message.data) as ReplayStatus;
      this.buildSpeed = status?.speed ?? 1;
      showReplay(status);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => source.close());
  }

  //   enter  -> walk in from the gate: the lead to its home, a subagent to its lead
  //   read / edit / test -> walk to the desk or testing ground and work
  //   run    -> any other command: work where it stands
  //   done   -> finish up
  //   ask    -> raise a hand
  //   idle   -> the lead rests: your turn
  //   leave  -> walk out to the gate (the lead takes its whole team)
  //
  // `instant`: replaying the snapshot, so workers appear where they are
  // instead of walking there.
  private handleEvent(event: WorldEvent, instant = false): void {
    const key = `${event.sessionId}:${event.agentId}`;
    const isLead = event.agentId === 'main';
    this.tracker.record(event, instant);
    this.stuck.record(key, event);

    switch (event.kind) {
      case 'enter': {
        const worker = this.workerFor(event);
        this.send(worker, this.arrivalSpots(event, worker), 'resting', isLead ? 'arrived' : 'joining to help', instant);
        this.noticed(worker);
        break;
      }
      case 'leave': {
        if (isLead) {
          const summary = this.tracker.finish(event.sessionId); // what it did: a card, unless we're only catching up
          if (summary && !instant) showSummary(summary);
        }
        const leaving = isLead
          ? [...this.workers.keys()].filter((k) => k.startsWith(`${event.sessionId}:`))
          : [key];
        for (const k of leaving) this.sendHome(k);
        if (isLead) this.forgetPlan(event.sessionId);
        break;
      }
      case 'done': {
        const worker = this.workers.get(key);
        const ok = event.ok !== false;
        if (worker?.activity === 'testing') this.showResult(this.map.testingGround, ok);
        if (worker?.activity === 'tending') this.showResult(this.map.pasture, ok);
        if (worker?.activity === 'docking') this.releaseShip(key, ok);
        const counts = worker?.activity === 'testing' || worker?.activity === 'tending' || this.installing.has(key);
        if (!instant && counts) this.recordResult(ok);
        this.installing.delete(key);
        const desk = this.activeDesks.get(key), diff = this.pendingDiffs.get(key);
        this.pendingDiffs.delete(key);
        if (ok && desk && diff && !instant) this.showDiff(desk, diff);
        worker?.finish(ok);
        this.setDesk(key, undefined);
        break;
      }
      case 'ask': {
        const worker = this.workerFor(event);
        const wasAsking = worker.isAsking;
        worker.raiseHand(`needs your OK: ${askLabel(event)}`);
        if (!instant && !wasAsking) this.bell.ring(askLabel(event));
        this.noticed(worker);
        break;
      }
      case 'idle':
        this.workers.get(key)?.sleep('💤 your turn');
        break;
      default: {
        const activity = ACTIVITY[event.kind];
        if (!activity) return;
        if (event.kind === 'edit' && event.added !== undefined) {
          this.pendingDiffs.set(key, { added: event.added, removed: event.removed ?? 0 });
        } else {
          this.pendingDiffs.delete(key);
        }
        const isNew = !this.workers.get(key) || this.workers.get(key)!.isLeaving;
        const worker = this.workerFor(event);
        if (worker.activity === 'docking' && activity !== 'docking') this.releaseShip(key, true); // off to something else
        if (event.kind === 'install') this.installing.add(key);
        else this.installing.delete(key);
        if (event.kind === 'plan') this.showPlan(event.sessionId, event.todos ?? []);
        if (activity === 'docking') {
          // Its ship sails in; it waits on the pier beside where the ship ties up, facing it.
          // With no harbour yet (a modern town), a truck goes out on the outside road instead,
          // and it waits at the depot's gate for it to come back. So it does for a small job
          // (a search or fetch) when every berth is taken: no ship would tie up for a while.
          const fleet = this.fleetFor(worker);
          this.releaseShip(key, true); // one ship per worker: an older one goes
          const byRoad = this.trucks.usable && (!fleet || ((event.cargo ?? 'small') === 'small' && fleet.full));
          if (!byRoad) fleet?.call(key, event.cargo ?? 'small', event.command ?? '', instant);
          if (byRoad) {
            this.trucks.call(key, event.cargo ?? 'small', instant);
            this.send(worker, this.targets.atDepot(), activity, labelFor(event), instant, this.map.depot!.gate, '🚚');
            this.setDesk(key, undefined);
            this.noticed(worker);
            break;
          }
          const ship = fleet?.shipOf(key);
          const beside = (fleet?.dockSpotsOf(key) ?? []).filter((p) => isWalkable(this.grid, p.x, p.y));
          const spots = beside.length > 0 ? beside : this.targets.spotsFor(event);
          this.send(worker, spots, activity, labelFor(event), instant, ship && { x: Math.floor(ship.x), y: Math.floor(ship.y) });
          this.setDesk(key, undefined);
          this.noticed(worker);
          break;
        }
        // A plain command: carry on to wherever it was heading, and type it there
        // (a worker we've never seen, e.g. a session older than the server: where it would arrive).
        // No route (e.g. a file outside the project): work where it stands.
        const spots = event.kind !== 'run' ? this.targets.spotsFor(event)
          : isNew ? this.arrivalSpots(event, worker)
          : [worker.destination()];
        this.send(worker, spots, activity, labelFor(event), instant, this.targets.deskFor(event));
        this.setDesk(key, this.targets.deskFor(event));
        this.noticed(worker);
      }
    }
    this.refreshHud();
  }

  // Where a worker goes when it arrives: a lead to its home, a helper to its lead.
  private arrivalSpots(event: WorldEvent, worker: Worker): Point[] {
    const lead = this.workers.get(`${event.sessionId}:main`);
    if (event.agentId === 'main' || !lead || lead === worker) return this.targets.home();
    return this.targets.near(lead.destination());
  }

  // A replay jumped: its team vanishes and reappears where it is at that point,
  // and the town is as it was then, all at once (nothing walks, nothing gets built).
  private jumpTo(jump: ReplayJump): void {
    this.tracker.forget(jump.sessionId); // counts from before the jump no longer add up
    for (const [key, worker] of this.workers) if (key.startsWith(`${jump.sessionId}:`)) this.removeWorker(key, worker);
    this.setMap(jump.map, true);
    for (const event of jump.events) this.handleEvent(event, true);
    this.refreshHud();
  }

  // Walk to the nearest free spot, or (instant) just be there.
  // `desk`: what it works at, to face it.
  private send(worker: Worker, spots: Point[], goal: Activity | 'resting', label: string, instant: boolean, desk?: Point, icon?: string): void {
    const journey = this.journeyFor(worker, spots);
    if (instant) {
      worker.placeAt(endOf(journey) ?? worker.destination());
      worker.goTo({ path: [] }, goal, label, desk, icon);
    } else {
      worker.goTo(journey, goal, label, desk, icon);
    }
  }

  // The page just connected (or reconnected): the server says who is here now.
  // Workers it doesn't list are gone; the rest are put where they are.
  private restore(events: WorldEvent[]): void {
    const present = new Set(events.map((e) => `${e.sessionId}:${e.agentId}`));
    for (const [key, worker] of this.workers) if (!present.has(key)) this.removeWorker(key, worker);
    for (const event of events) this.handleEvent(event, true);
    this.refreshHud();
  }

  // The way to the nearest spot no other worker is heading for.
  private journeyFor(worker: Worker, spots: Point[]): Journey {
    const taken = new Set<string>();
    for (const other of this.workers.values()) {
      if (other === worker) continue;
      const d = other.destination();
      taken.add(`${d.x},${d.y}`);
    }
    const free = spots.filter((s) => !taken.has(`${s.x},${s.y}`));
    return this.route(worker.planFrom(), free.length > 0 ? free : spots);
  }

  // Around a bridge or filled land still being laid if there's another way;
  // if not, over it all the same, and the worker waits at its edge (mayStep).
  // Over the sea, by ferry (shared/journey.ts).
  private route(from: Point, goals: Point[]): Journey {
    return planJourney(this.grid, this.walkGrid, this.ferries.stops, from, goals) ?? { path: [] };
  }

  private workerFor(event: WorldEvent): Worker {
    const key = `${event.sessionId}:${event.agentId}`;
    let worker = this.workers.get(key);
    if (worker && !worker.isLeaving) return worker;

    const isLead = event.agentId === 'main';
    if (!this.sessionsSeen.includes(event.sessionId)) this.sessionsSeen.push(event.sessionId);
    const color = isLead
      ? LEAD_COLORS[this.sessionsSeen.indexOf(event.sessionId) % LEAD_COLORS.length]!
      : HELPER_TYPE_COLORS[event.agentType] ?? HELPER_COLORS[this.helperCount++ % HELPER_COLORS.length]!;
    const name = isLead ? 'lead' : event.agentType;
    worker = new Worker(this, this.targets.gate(), color, name, !isLead, hatFor(isLead, event.agentType), {
      mayStep: (p) => this.mayStep(p),
      isOpen: (x, y) => isWalkable(this.grid, x, y),
      isWay: (x, y) => isWay(this.grid, x, y) && !this.decor.bridge.has(`${x},${y}`), // bridges run straight
    }, castFor(key));
    this.workers.set(key, worker);
    return worker;
  }

  // The farmland shows the latest list any session wrote.
  private showPlan(sessionId: string, todos: Todo[]): void {
    this.todoLists.set(sessionId, todos);
    this.shownPlan = sessionId;
    this.field?.setPlan(todos);
  }

  // A session ended: its list goes; the field shows another's, or lies fallow.
  private forgetPlan(sessionId: string): void {
    this.todoLists.delete(sessionId);
    if (this.shownPlan !== sessionId) return;
    this.shownPlan = [...this.todoLists.keys()].at(-1) ?? '';
    this.field?.setPlan(this.todoLists.get(this.shownPlan) ?? []);
  }

  private sendHome(key: string): void {
    const worker = this.workers.get(key);
    if (!worker || worker.isLeaving) return;
    this.setDesk(key, undefined);
    const journey = this.route(worker.planFrom(), this.targets.gates()); // the nearest pier: no need to go back first
    worker.leave(journey, () => this.removeWorker(key, worker));
  }

  private removeWorker(key: string, worker: Worker): void {
    worker.destroy();
    this.releaseShip(key, true);
    this.installing.delete(key);
    this.stuck.forget(key);
    this.pendingDiffs.delete(key);
    this.setDesk(key, undefined);
    if (this.workers.get(key) === worker) this.workers.delete(key);
    if (this.followed === worker) {
      this.cameras.main.stopFollow(); // stay where it left; follow mode stays on for the next worker
      this.followed = null;
    }
    if (this.lastActive === worker) this.lastActive = null;
    this.refreshHud();
  }

  // A worker did something: the camera goes to it (unless you've taken over).
  private noticed(worker: Worker): void {
    this.lastActive = worker;
    if (this.followMode) this.follow(worker);
  }

  private refreshHud(): void {
    const status = document.getElementById('workers');
    const all = [...this.workers.values()].filter((w) => !w.isLeaving);
    const asking = all.filter((w) => w.isAsking).length;
    this.bell.setWaiting(asking); // the tab title blinks while anyone waits
    if (!status) return;
    status.textContent = all.length === 0
      ? 'no workers'
      : `${all.length} worker${all.length === 1 ? '' : 's'}${asking ? ` · ✋ ${asking} waiting for you` : ''}`;
  }

  // ---------- follow camera ----------
  //
  // On by default: the view glides after whichever worker acted last.
  // Dragging or F (fit) turns it off; W turns it back on.

  private followMode = true;
  private followed: Worker | null = null;
  private lastActive: Worker | null = null;

  private follow(worker: Worker): void {
    if (this.followed === worker) return;
    const cam = this.cameras.main;
    if (!this.followed && cam.zoomEffect.isRunning) cam.zoomTo(Math.max(1.5, cam.zoomEffect.destination), 900, 'Cubic.easeOut', true); // still coming down from the clouds
    else if (!this.followed && cam.zoom < 1.5) cam.setZoom(1.5); // close enough to see it work
    cam.startFollow(worker.body, false, 0.2, 0.2); // lerp: glide, don't snap, but keep up with sprints
    this.followed = worker;
  }

  private unfollow(): void {
    this.followMode = false;
    this.followed = null;
    this.cameras.main.stopFollow();
  }

  // ---------- desk highlights ----------

  private setDesk(key: string, desk: Point | undefined): void {
    if (desk) this.activeDesks.set(key, desk);
    else this.activeDesks.delete(key);
    this.highlight.clear().lineStyle(2, 0xffe066);
    for (const d of this.activeDesks.values()) outlineDesk(this.highlight, d);
    this.relight();
  }

  // ---------- the town grows: new files and folders ----------
  //
  // The server never moves what is built (see server/town/grow.ts), so we can
  // redraw the town under the workers and they stay exactly where they are.

  // `instant`: show the new town as it is (a replay jumped), without building or dropping anything in.
  private setMap(map: TownMap, instant = false): void {
    if (instant) { // a jump: whatever is going up is up
      for (const key of this.progress.keys()) this.progress.set(key, 1);
      this.build(0);
      this.ruins.clear();
    }
    if (JSON.stringify(map) === JSON.stringify(this.map)) return; // e.g. sent on connect, nothing new
    // Deleted files leave rubble. Not when a replay starts or ends (its town
    // leaves out files it will build: they weren't deleted), nor on a jump.
    if (!instant && !isReplayTown(this.map) && !isReplayTown(map)) this.ruins.add(ruinsBetween(this.map, map), Date.now());
    const oldFiles = new Set(this.map.buildings.flatMap((b) => b.desks.map((d) => d.file)));
    const oldBuildings = new Set(this.map.buildings.map((b) => rectKey(b.rect)));

    // New buildings go up one after another (see client/construction.ts).
    const added = map.buildings.filter((b) => !oldBuildings.has(rectKey(b.rect)));
    const oldStructures = new Set(this.map.structures.map((s) => rectKey(s.rect)));
    const sites = [
      ...added.map((b) => ({ key: rectKey(b.rect), rect: b.rect, doorstep: doorstepOf(b) })),
      ...map.structures.filter((s) => !oldStructures.has(rectKey(s.rect)))
        .map((s) => ({ key: rectKey(s.rect), rect: s.rect, doorstep: structureStep(s) })),
    ];
    // A modern town's harbour, new or grown: the crew builds it, from its landing (not on a replay's start or end).
    const harbourNow = map.world.modern ? harbourOf(map) : undefined;
    const harbourGrew = !!harbourNow && (map.levels?.harbour ?? 0) > (this.map.levels?.harbour ?? 0) && isReplayTown(this.map) === isReplayTown(map);
    if (harbourGrew && !this.progress.has(HARBOUR_SITE)) {
      const { landing } = harbourNow;
      sites.push({ key: HARBOUR_SITE, rect: { x: landing.x, y: landing.y, w: 1, h: 1 }, doorstep: landing });
      this.harbourBefore = harbourOf(this.map) ? new Set(this.harbourViews[0]?.paved ?? []) : new Set();
    }
    const sameWorld = isSameWorld(this.map.world, map.world); // else it was laid out afresh: another island
    // Links to other islands (step 7): a new one is built by the crew; when the town's level calls
    // for a grander one, the crew rebuilds each, and they keep their old look until it starts.
    const level = map.levels?.town ?? 0, linkKeys = (t: TownMap, l: number) => crossingsOf(t, terrainOf(t), l).filter((c) => c.link).map(crossingKey);
    const watchLinks = map.world.modern && !instant && sameWorld && isReplayTown(this.map) === isReplayTown(map);
    // Streets (step 8): a district that went up a level keeps its old streets until its crew comes to re-lay them.
    if (!watchLinks) this.streetLevels = null;
    else {
      const shown = this.streetLevels ?? { ...(this.map.levels?.districts ?? {}) }, next = { ...shown };
      const terrain = terrainOf(map), wet = (x: number, y: number) => terrain.isWater(x, y);
      let at = this.progress.size > 0 ? Math.min(-GROUNDWORK, ...this.progress.values()) - BUILD_STAGGER : -GROUNDWORK;
      // New sites can qualify long after level 4, as more streets open.
      const additions = new Map<number, Point[]>();
      const add = (d: number, p: Point) => {
        if (!additions.has(d)) additions.set(d, []);
        additions.get(d)!.push(p);
      };
      const master = planOf(map, terrain);
      for (const k of Object.keys(map.streetUpgrades ?? {})) {
        if (this.map.streetUpgrades?.[k]) continue;
        const [x, y] = tileOf(k);
        add(master.district[y * master.cols + x]!, cellMiddle({ x, y }));
      }
      for (const way of map.roads.slice(this.map.roads.length)) {
        if (way.connector !== undefined) for (const p of way.points) add(way.connector, cellMiddle(cellOf(p)));
      }
      for (const [d, level] of Object.entries(map.levels?.districts ?? {})) {
        const district = Number(d), key = STREETS_SITE + d;
        const extra = additions.get(district) ?? [];
        if (level <= (shown[district] ?? 0) && !extra.length) continue;
        const job = this.streetJobs.get(key);
        if (job) {
          job.level = Math.max(job.level, level);
          job.extra.push(...extra);
          continue;
        }
        const tiles = [...extra, ...streetsChanged(map, wet, shown, { ...shown, [district]: level })];
        if (tiles.length === 0) {
          next[district] = level; // nothing to see: up at once
          continue;
        }
        this.streetJobs.set(key, { district, level, started: false, extra });
        this.progress.set(key, at);
        this.plans.set(key, { lot: lotOf({ x: tiles[0]!.x, y: tiles[0]!.y, w: 1, h: 1 }), doorstep: tiles[0]!, felled: [], fills: [], way: [] });
        at -= BUILD_STAGGER;
      }
      this.streetLevels = next;
    }
    if (!watchLinks) {
      this.bridgeLevel = null;
      this.bridgeTarget = null;
    } else {
      const shown = this.linkLevel(), before = new Set(linkKeys(this.map, shown)), now = linkKeys(map, shown);
      for (const key of now.filter((k) => !before.has(k))) {
        const [x, y] = key.split(',').map(Number) as [number, number];
        if (!this.progress.has(BRIDGE_SITE + key)) sites.push({ key: BRIDGE_SITE + key, rect: { x, y, w: 1, h: 1 }, doorstep: { x, y } });
      }
      const old = now.filter((k) => before.has(k) && !this.progress.has(BRIDGE_SITE + k));
      if (bridgeTier(level) > bridgeTier(this.bridgeTarget ?? shown) && old.length > 0) {
        this.bridgeTarget = level;
        let at = this.progress.size > 0 ? Math.min(0, ...this.progress.values()) - BUILD_STAGGER : 0;
        for (const key of old) {
          this.progress.set(BRIDGE_SITE + key, at);
          this.bridgeUpgrades.add(BRIDGE_SITE + key);
          const [x, y] = key.split(',').map(Number) as [number, number];
          this.plans.set(BRIDGE_SITE + key, { lot: lotOf({ x, y, w: 1, h: 1 }), doorstep: { x, y }, felled: [], fills: [], way: [] });
          at -= BUILD_STAGGER;
        }
      } else if (this.bridgeTarget !== null) this.bridgeTarget = Math.max(this.bridgeTarget, level); // more work while waiting: higher still
      else if (bridgeTier(level) === bridgeTier(shown) || old.length === 0) this.bridgeLevel = level;
    }
    const watching = sites.length > 0 && sites.length + this.progress.size <= MAX_BUILDS && !instant && sameWorld;
    if (!instant) for (const b of added) this.tracker.built(b.desks.map((d) => d.file));
    if (watching) {
      // Behind the last one in the queue, if any are waiting or going up.
      const first = this.progress.size > 0 ? Math.min(-GROUNDWORK, ...this.progress.values()) - BUILD_STAGGER : -GROUNDWORK;
      sites.forEach((s, i) => this.progress.set(s.key, first - i * BUILD_STAGGER));
    }
    // Buildings that went up a level: the crew comes and builds the upgrade (not when a replay
    // starts or ends, whose town has the levels of another time, nor on a jump).
    const climbs = instant || !sameWorld || isReplayTown(this.map) !== isReplayTown(map) ? [] : climbsBetween(this.map, map, (key) => {
      const u = this.upgrades.get(key);
      return u && (u.left.at(-1) ?? u.shown);
    });
    const hasRoom = climbs.filter((c) => !this.progress.has(c.key)).length + this.progress.size <= MAX_BUILDS;
    let next = this.progress.size > 0 ? Math.min(0, ...this.progress.values()) - BUILD_STAGGER : 0;
    for (const { key, from, levels } of climbs) {
      const under = this.upgrades.get(key), busy = this.progress.has(key);
      if (under) under.left.push(...levels); // more work while it was going up: higher still
      else if (busy || hasRoom) this.upgrades.set(key, { shown: from, left: levels, stage: busy ? 'new' : 'waiting' });
      if (busy || !hasRoom) continue;
      this.progress.set(key, next);
      next -= BUILD_STAGGER;
    }
    const present = new Set([...map.buildings, ...map.structures].map((b) => rectKey(b.rect)));
    if (harbourNow) present.add(HARBOUR_SITE);
    if (map.world.modern) for (const key of linkKeys(map, level)) present.add(BRIDGE_SITE + key);
    if (watchLinks) for (const key of this.streetJobs.keys()) present.add(key);
    for (const key of [...this.progress.keys()]) if (!present.has(key) || instant) this.endSite(key);

    this.destroyAll(this.townObjects);
    this.townObjects = [];
    this.labels = [];
    this.views = [];
    this.sites.clear();
    this.structures = [];
    this.structureSites.clear();
    for (const groundwork of this.groundworks.values()) groundwork.destroy();
    this.groundworks.clear();
    this.wayTiles.clear();
    this.fillTiles.clear();
    this.lateObjects.clear();
    this.clearLights();
    this.busy.clear();
    this.hovered = null;
    this.lastHid.clear();
    this.deskAt.clear();

    const oldDecor = this.decor;
    this.map = map;
    this.decor = decorate(map);
    this.grid = buildGrid(map, this.decor);
    this.walkGrid = this.grid;
    this.closedKey = null; // closeUnlaid() redoes it for the new grid (drawTown calls build)
    this.targets = new Targets(map, this.grid);
    this.setFleets();
    this.ferries.setMap(map);
    this.gates.setMap(map);
    this.rovers.setMap(map);
    this.trucks.setMap(map);
    this.drawLand();
    const gone = this.growWilds(this.decor.wilds);
    if (watching) this.planSites(sites, oldDecor, gone, this.decor);
    else for (const f of gone) f.image.destroy();
    for (const b of map.buildings) {
      const key = rectKey(b.rect);
      if (this.upgrades.has(key) && !this.plans.has(key)) this.plans.set(key, { lot: lotOf(b.rect), doorstep: doorstepOf(b), felled: [], fills: [], way: [] });
    }
    this.drawTown(this.decor);
    this.resetFarView();

    // Desks that are gone can't be worked at.
    for (const [key, d] of this.activeDesks) if (!this.deskAt.has(`${d.x},${d.y}`)) this.activeDesks.delete(key);
    this.setDesk('', undefined);

    // New items in buildings that are already up: dropped in, with a green outline that fades.
    const flash = this.add.graphics().setDepth(LABEL_DEPTH - 1).lineStyle(2, 0x7dff8a);
    for (const view of this.views) {
      if (this.sites.has(view) || instant) continue;
      for (const { desk, image } of view.items) {
        if (oldFiles.has(desk.file)) continue;
        dropIn(this, image);
        outlineDesk(flash, desk);
      }
    }
    this.tweens.add({ targets: flash, alpha: 0, delay: 2000, duration: 2000, onComplete: () => flash.destroy() });

    this.ruins.prune(map); // land built on again
    this.minimap.setMap(map, this.ground);
    const counts = document.getElementById('counts');
    if (counts) counts.textContent = `${map.fileCount} files · ${map.buildings.length} buildings`;
  }

  // Destroying an object makes Phaser search its whole display list for it:
  // seconds, for a big town. So give it lists of one, then put back the rest.
  private destroyAll(objects: Phaser.GameObjects.GameObject[]): void {
    const going = new Set(objects);
    const keep = this.children.list.filter((o) => !going.has(o));
    for (const o of objects) {
      this.children.list = [o];
      o.destroy();
    }
    this.children.list = keep;
  }

  // ---------- drawing ----------
  //
  // The island first (drawLand, growWilds: it stays put when the town changes),
  // then (see shared/decor.ts) filled-in land, the worn roads and footpaths
  // and their bridges (client/ways.ts), the fenced yards, the buildings
  // (client/buildings.ts), the structures (client/structures.ts) and props.
  // Flat things sit at the back; raised ones get their tile's depth (x + y),
  // so nearer things cover farther ones.

  private townObjects: Phaser.GameObjects.GameObject[] = []; // all of it, to redraw when the map changes
  private labels: Phaser.GameObjects.Text[] = []; // building and testing ground names
  private views: BuildingView[] = []; //             to fade buildings
  private hovered: BuildingView | null = null;

  private decor!: Decor;
  private ground!: Ground;
  private terrain: Terrain | null = null; // what's drawn now
  private hills: Phaser.GameObjects.GameObject[] = [];
  private wildImages = new Map<string, { wild: Wild; image: Phaser.GameObjects.Image }>(); // "x,y,kind" -> drawn
  private structures: StructureView[] = [];
  private bigBridges: BigBridgesView | null = null;
  private modernBridges: ModernBridgesView | null = null; // a modern town's: the outside road's, and over rivers and lakes
  private gates!: Gates; //   which of them are open for a ship
  private rovers!: Rovers; // ships out at sea, with no job here
  private trucks!: Trucks; // the outside road's, for research and installs while there's no harbour
  private wayTiles = new Map<string, Drawn[]>(); //  what each road, track and bridge tile is drawn with,
  private fillTiles = new Map<string, Drawn[]>(); // and each filled one: the groundwork lays them one by one

  // The painted ground, the water and the hills. Only again if the map got bigger or a new island rose.
  private drawLand(): void {
    const terrain = terrainOf(this.map);
    if (terrain === this.terrain) return;
    if (this.terrain) this.ground.destroy();
    for (const o of this.hills) o.destroy();
    this.terrain = terrain;
    this.ground = new Ground(this, terrain, FLAT_DEPTH - 1);
    this.hills = drawHills(this, terrain);
    this.cameras.main.setBackgroundColor(this.ground.seaColor);
  }

  // Draw the wild things that are new, and hand back the ones that must go
  // (the groundwork fells them; nobody else may keep them).
  private growWilds(wilds: Wild[]): Felled[] {
    const terrain = terrainOf(this.map);
    const wanted = new Set<string>();
    for (const wild of wilds) {
      const key = `${wild.x},${wild.y},${wild.kind},${wild.variant}`;
      wanted.add(key);
      if (this.wildImages.has(key)) continue;
      const lift = terrain.heightAt(wild.x + 0.5, wild.y + 0.5);
      const image = placeWild(this, wild, terrain.biome, depthOf(wild.x, wild.y) + 0.1, lift); // just over the hillside it's on
      this.wildImages.set(key, { wild, image });
    }
    const gone: Felled[] = [];
    for (const [key, { wild, image }] of this.wildImages) {
      if (wanted.has(key)) continue;
      this.wildImages.delete(key);
      const home = { x: image.x, y: image.y, scaleX: image.scaleX, scaleY: image.scaleY };
      gone.push({ x: wild.x, y: wild.y, image, big: BLOCKS_WALKING.has(wild.kind), home });
    }
    return gone;
  }

  private drawTown(decor: Decor): void {
    for (const p of decor.filled) this.drawFill(p);
    // Any open water, not just under the way, so tracks stay narrow along a shore.
    const terrain = terrainOf(this.map), filled = new Set(decor.filled.map((p) => `${p.x},${p.y}`));
    const wet = (x: number, y: number) => terrain.isWater(x, y) && !filled.has(`${x},${y}`);
    const crossings = crossingsOf(this.map, terrain, this.linkLevel()); // a modern town's bridges
    // A modern town's streets are City Kit road pieces and paved footpaths (client/modernRoads.ts).
    this.streetLamps = [];
    this.wayTiles = hasModernRoads(this, this.map)
      ? drawModernRoads(this, this.map, wet, FLAT_DEPTH, this.streetLamps, this.streetLevels ?? undefined)
      : drawWays(this, { roads: roadsOffDecks(roadsOnLand(this.map), crossings), paths: this.map.paths }, wet, FLAT_DEPTH);
    this.roadTiles = new Map(this.wayTiles); // the streets' own, for redrawRoads()
    this.bigBridges = drawBigBridges(this, this.map, terrain, FLAT_DEPTH);
    this.modernBridges = drawModernBridges(this, crossings, terrain, this.map, FLAT_DEPTH);
    for (const view of [this.bigBridges, this.modernBridges]) {
      for (const [key, objects] of view.tiles) this.wayTiles.set(key, [...(this.wayTiles.get(key) ?? []), ...objects]);
      this.townObjects.push(...view.objects);
    }
    for (const objects of this.wayTiles.values()) this.townObjects.push(...objects);
    this.drawYards();
    if (this.map.depot) this.townObjects.push(...drawDepot(this, this.map.depot, FLAT_DEPTH));
    this.harbourViews = drawHarbours(this, this.map, terrainOf(this.map), FLAT_DEPTH, this.progress.has(HARBOUR_SITE) ? this.harbourBefore ?? undefined : undefined);
    for (const view of this.harbourViews) this.townObjects.push(...view.objects);

    for (const b of this.map.buildings) this.drawOneBuilding(b);
    for (const s of this.map.structures) {
      const view = isModernStructure(s) && this.picturesLoaded() ? drawModernStructure(this, s) : drawStructure(this, s, terrainOf(this.map).biome, FLAT_DEPTH);
      this.structures.push(view);
      this.townObjects.push(...view.objects);
      if (this.progress.has(rectKey(s.rect))) this.structureSites.set(rectKey(s.rect), view);
    }
    this.resumeGroundwork();
    this.build(0); // show sites at their stage now, not finished for a frame

    for (const p of decor.props) {
      const image = placePiece(this, PROP_PIECES[p.kind], p.x, p.y, depthOf(p.x, p.y));
      this.townObjects.push(image);
      this.hideUntilBuilt(p, image);
    }
    for (const { wild, image } of this.wildImages.values()) this.hideUntilBuilt(wild, image);
  }

  private labelOf = new WeakMap<BuildingView, Phaser.GameObjects.Text>();

  private drawOneBuilding(building: Building): void {
    const key = rectKey(building.rect), upgrade = this.upgrades.get(key);
    const at = (level: number | undefined): Building => (level === building.level ? building : { ...building, level });
    const draw = (b: Building) => (isModern(this, b, this.map) ? drawModernBuilding(this, b, this.map)
      : drawBuilding(this, b, this.grid, FLAT_DEPTH, terrainOf(this.map).biome, this.map.world));
    const b = at(upgrade ? upgrade.shown : building.level);
    const view = draw(b);
    this.views.push(view);
    this.townObjects.push(...view.all);
    for (const desk of b.desks) this.deskAt.set(`${desk.x},${desk.y}`, desk);
    const top = view.pictures?.middle ?? iso(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2);
    const label = this.addLabel(b.label + stars(b.level), top.x, top.y - (view.pictures?.top ?? buildingHeight(b, terrainOf(this.map).biome, this.map.world)) - 10, (b.rect.w + b.rect.h) * TILE_W * 0.5);
    this.labelOf.set(view, label);
    if (!this.progress.has(key) || upgrade?.stage === 'waiting') return;
    const rising = upgrade?.stage === 'building';
    // A modern building's upgrade starts from its look before (its pictures, till the new one takes over).
    const before = rising && view.pictures ? draw(at(upgrade.shown - 1)).all as Phaser.GameObjects.Image[] : [];
    const site = new Construction(this, view, FLAT_DEPTH, label, rising, before);
    this.townObjects.push(...site.objects);
    this.sites.set(view, site);
    site.update(Math.max(0, this.progress.get(key)!));
  }

  // Hay and flower beds round a building come once it's finished, not while the land is still wild.
  private lateObjects = new Map<string, Phaser.GameObjects.Image[]>(); // site -> what's waiting

  private hideUntilBuilt(tile: Point, image: Phaser.GameObjects.Image): void {
    for (const [key, { lot }] of this.plans) {
      if (tile.x < lot.x || tile.y < lot.y || tile.x >= lot.x + lot.w || tile.y >= lot.y + lot.h) continue;
      image.setVisible(false);
      this.lateObjects.set(key, [...(this.lateObjects.get(key) ?? []), image]);
      return;
    }
  }

  // Filled-in water: a patch of grass with a sandy rim, just over the painted ground.
  private drawFill(p: Point): void {
    const colors = PALETTES[terrainOf(this.map).biome];
    // Ovals a bit bigger than the tile: side by side they melt into one rounded bank, not a row of diamonds.
    if (!this.textures.exists('bank')) {
      const oval = this.make.graphics({}, false).fillStyle(0xffffff).fillEllipse(64, 32, 126, 62);
      oval.generateTexture('bank', 128, 64);
      oval.destroy();
    }
    const { x, y } = iso(p.x + 0.5, p.y + 0.5);
    const rim = this.add.image(x, y, 'bank').setDisplaySize(TILE_W * 1.38, TILE_W * 0.69).setTint(colors.sand).setAlpha(0.6).setDepth(FLAT_DEPTH - 0.8);
    const top = this.add.image(x, y, 'bank').setDisplaySize(TILE_W * 1.25, TILE_W * 0.625).setTint(colors.grass).setDepth(FLAT_DEPTH - 0.7);
    this.fillTiles.set(`${p.x},${p.y}`, [rim, top]);
    this.townObjects.push(rim, top);
  }

  // Are the modern pictures here? (A modern town's yards and structures are drawn with them.)
  private picturesLoaded(): boolean {
    return !!this.map.world.modern && this.cache.json.exists('kenney/made/origins');
  }

  // The yards: what's inside, a fence round the edge with a gap for the gate, and a name.
  // A modern town's: a sports pitch, crops with a tractor by them, a livestock farm (client/modernStructures.ts).
  private drawYards(): void {
    const modern = this.picturesLoaded();
    for (const { kind, rect: t } of yardsOf(this.map)) {
      if (t.w === 0) continue;
      const look = YARDS[kind];
      if (modern) {
        if (kind === 'farmland') {
          this.field?.clear();
          this.field = new PlanField(this, t, FLAT_DEPTH);
          this.townObjects.push(...this.field.objects);
          this.field.setPlan(this.todoLists.get(this.shownPlan) ?? []);
        } else if (kind === 'pasture') {
          const back = Math.round(t.h * PASTURE_BACK); // the shed's: the animals keep in front of it
          this.townObjects.push(...new Pasture(this, { x: t.x, y: t.y + back - 1, w: t.w, h: t.h - back + 1 }, FLAT_DEPTH).objects);
        }
        this.townObjects.push(...drawYardPictures(this, kind, t), ...drawModernFence(this, t, yardGate(t)));
        const top = iso(t.x, t.y);
        const label = this.addLabel(look.label, top.x, top.y - STOREY_HEIGHT, t.w * TILE_W * 0.6);
        if (kind === 'farmland') this.field?.setLabel(label);
        continue;
      }
      if (kind === 'testing') {
        for (let x = t.x; x < t.x + t.w; x++) for (let y = t.y; y < t.y + t.h; y++) {
          this.townObjects.push(placePiece(this, 'kenney/dungeon/planks_S', x, y, FLAT_DEPTH));
        }
      } else if (kind === 'farmland') {
        this.field?.clear();
        this.field = new PlanField(this, t, FLAT_DEPTH);
        this.townObjects.push(...this.field.objects);
        this.field.setPlan(this.todoLists.get(this.shownPlan) ?? []);
      } else {
        this.townObjects.push(...new Pasture(this, t, FLAT_DEPTH).objects);
      }

      const gate = yardGate(t);
      for (let x = t.x; x < t.x + t.w; x++) {
        for (let y = t.y; y < t.y + t.h; y++) {
          if (x === gate.x && y === gate.y) continue;
          const sides: Facing[] = [];
          if (y === t.y) sides.push('N');
          if (x === t.x) sides.push('W');
          if (y === t.y + t.h - 1) sides.push('S');
          if (x === t.x + t.w - 1) sides.push('E');
          for (const side of sides) this.townObjects.push(placePiece(this, `kenney/farm/${look.fence}_${side}`, x, y, depthOf(x, y)));
        }
      }
      const top = iso(t.x, t.y);
      const label = this.addLabel(look.label, top.x, top.y - STOREY_HEIGHT, t.w * TILE_W * 0.6);
      if (kind === 'farmland') this.field?.setLabel(label);
    }
  }

  private addLabel(text: string, centerX: number, centerY: number, maxWidth: number): Phaser.GameObjects.Text {
    const label = this.add
      .text(centerX, centerY, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '11px',
        color: '#ffffff',
        stroke: '#2a1f17',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(LABEL_DEPTH)
      .setResolution(4); // stays sharp when zoomed in
    if (label.width > maxWidth) label.setScale(maxWidth / label.width); // shrink long names to fit
    this.labels.push(label);
    this.townObjects.push(label);
    return label;
  }

  // ---------- camera: drag to pan, wheel to zoom, F to fit, W to follow ----------

  private setUpCamera(): void {
    const cam = this.cameras.main;
    this.fitToTown();
    const onResize = () => !this.followed && this.fitToTown();
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', onResize)); // only ours: the game listens too

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown) return;
      const dx = p.x - p.prevPosition.x, dy = p.y - p.prevPosition.y;
      if (dx === 0 && dy === 0) return;
      if (this.followed) this.unfollow(); // you took the wheel
      cam.scrollX -= dx / cam.zoom;
      cam.scrollY -= dy / cam.zoom;
    });

    this.input.on('wheel', (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      const zoom = Phaser.Math.Clamp(cam.zoom * Math.exp(-dy * 0.0015), this.minZoom, MAX_ZOOM);
      if (this.followed) cam.setZoom(zoom); // keep the worker centred
      else this.zoomAround(p.x, p.y, zoom);
    });

    this.input.keyboard?.on('keydown-F', () => {
      this.unfollow();
      this.fitToTown();
    });
    this.input.keyboard?.on('keydown-W', () => {
      this.followMode = true;
      if (this.lastActive) this.follow(this.lastActive);
    });
  }

  private fitToTown(): void {
    const cam = this.cameras.main;
    // The land in use and a bit round it: the wilds go on past the screen's edge.
    const rects = [...this.map.buildings.map((b) => b.rect), ...yardsOf(this.map).map((y) => y.rect), ...this.map.structures.map((s) => s.rect)];
    const x0 = Math.min(...rects.map((r) => r.x)) - FIT_MARGIN, x1 = Math.max(...rects.map((r) => r.x + r.w)) + FIT_MARGIN;
    const y0 = Math.min(...rects.map((r) => r.y)) - FIT_MARGIN, y1 = Math.max(...rects.map((r) => r.y + r.h)) + FIT_MARGIN;
    const box = this.boxOf(x0, y0, x1, y1);
    const fit = (b: typeof box) => Math.min(cam.width / b.w, cam.height / b.h) * 0.95;
    this.minZoom = fit(this.boxOf(0, 0, this.map.width, this.map.height)) * 0.8; // far enough out to see the whole island
    cam.setZoom(fit(box));
    cam.centerOn(box.x + box.w / 2, box.y + box.h / 2);
  }

  // What an area of tiles covers on screen: it's a diamond, so its corners are the extremes.
  private boxOf(x0: number, y0: number, x1: number, y1: number): { x: number; y: number; w: number; h: number } {
    const x = iso(x0, y1).x, y = iso(x0, y0).y;
    return { x, y, w: iso(x1, y0).x - x, h: iso(x1, y1).y - y };
  }

  // Zoom so the world point under the screen point (sx, sy) stays put.
  //
  // The camera zooms around the middle of the screen, so a screen point maps to:
  //   world = scroll + half + (screen - half) / zoom
  // Solve that for the scroll that keeps `world` fixed at the new zoom.
  private zoomAround(sx: number, sy: number, newZoom: number): void {
    const cam = this.cameras.main;
    const halfW = cam.width / 2, halfH = cam.height / 2;
    const worldX = cam.scrollX + halfW + (sx - halfW) / cam.zoom;
    const worldY = cam.scrollY + halfH + (sy - halfH) / cam.zoom;
    cam.setZoom(newZoom);
    cam.scrollX = worldX - halfW - (sx - halfW) / newZoom;
    cam.scrollY = worldY - halfH - (sy - halfH) / newZoom;
  }

  // ---------- hover: show the file or folder under the mouse ----------

  private setUpHover(): void {
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const world = this.cameras.main.getWorldPoint(p.x, p.y);
      this.hovered = this.buildingUnder(world.x, world.y);
      const text = this.describePoint(world.x, world.y);
      if (!text || p.isDown) {
        this.tooltip.style.display = 'none';
        return;
      }
      this.tooltip.textContent = text;
      this.tooltip.style.display = 'block';
      // Keep it on screen: flip to the left of the cursor near the right edge.
      const fitsRight = p.x + 14 + this.tooltip.offsetWidth < window.innerWidth;
      this.tooltip.style.left = `${fitsRight ? p.x + 14 : p.x - 14 - this.tooltip.offsetWidth}px`;
      this.tooltip.style.top = `${p.y + 14}px`;
    });
    this.input.on('gameout', () => {
      this.tooltip.style.display = 'none';
      this.hovered = null;
    });
  }

  // The building whose walls or roof are under this screen point (the nearest one, if several).
  private buildingUnder(px: number, py: number): BuildingView | null {
    let best: BuildingView | null = null;
    for (const view of this.views) {
      if (insidePolygon({ x: px, y: py }, view.outline) && (!best || view.frontDepth > best.frontDepth)) best = view;
    }
    return best;
  }

  private describePoint(px: number, py: number): string | null {
    // Desks stand up from the floor, so the mouse over a desk's top is a bit
    // above its tile: look a desk-height lower first.
    const raised = tileAt(px, py + DESK_HEIGHT);
    const desk = this.deskAt.get(`${Math.floor(raised.x)},${Math.floor(raised.y)}`);
    if (desk) return desk.file;

    const tile = tileAt(px, py);
    const tx = Math.floor(tile.x), ty = Math.floor(tile.y);
    const ruin = this.ruins.labelAt(tx, ty);
    if (ruin) return ruin;
    for (const ships of [this.ferries, ...this.fleets]) {
      const ship = ships.describe({ x: tx, y: ty });
      if (ship) return ship;
    }
    const rover = this.rovers.describe({ x: tx, y: ty });
    if (rover) return rover;
    const crop = this.field?.describe({ x: tx, y: ty });
    if (crop) return crop;
    for (const view of this.harbourViews) {
      const harbour = view.describe({ x: tx, y: ty });
      if (harbour) return harbour;
    }
    if (this.map.bridges?.some((b) => isInside(deckOf(b), tx, ty))) return 'bridge between islands';
    for (const { kind, rect: t } of yardsOf(this.map)) {
      if (tx >= t.x && tx < t.x + t.w && ty >= t.y && ty < t.y + t.h) return YARDS[kind].tooltip;
    }
    for (const { kind, rect: r } of this.map.structures) {
      if (tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h) return STRUCTURE_LABEL[kind];
    }
    for (const b of this.map.buildings) {
      const r = b.rect;
      if (tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h) {
        const n = b.desks.length;
        return `${b.folder || this.map.name + ' (root)'}/  ·  ${n} ${n === 1 ? 'file' : 'files'}  ·  level ${b.level ?? 0}`;
      }
    }
    return null;
  }
}

// The same land, perhaps with new islands beside it.
function isSameWorld({ isles: before = [], ...a }: World, { isles: after = [], ...b }: World): boolean {
  return JSON.stringify([a, before]) === JSON.stringify([b, after.slice(0, before.length)]);
}

function isInside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
}

// A building going up: the level it shows, those still to build (lowest first), and what its crew is at:
// building it in the first place, waiting to start on the next level, or building that level.
type Upgrade = { shown: number; left: number[]; stage: 'new' | 'waiting' | 'building' };

// A wild thing being cleared away, and how it stood (a redraw half way starts from there).
type Felled = GroundPlan['felled'][number] & { home: { x: number; y: number; scaleX: number; scaleY: number } };

// What a new building or structure changes in the land before it goes up.
type SitePlan = { lot: Rect; doorstep: Point; felled: Felled[]; fills: Point[]; way: Point[] };

function tileOf(key: string): [number, number] {
  return key.split(',').map(Number) as [number, number];
}

function pointOf(key: string): Point {
  const [x, y] = tileOf(key);
  return { x, y };
}

// How many steps each of these tiles is from `start`, going only over them.
function stepsFrom(start: Point, tiles: Set<string>): Map<string, number> {
  const steps = new Map([[`${start.x},${start.y}`, 0]]);
  const queue = [start];
  for (const { x, y } of queue) {
    for (const p of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
      const key = `${p.x},${p.y}`;
      if (!tiles.has(key) || steps.has(key)) continue;
      steps.set(key, steps.get(`${x},${y}`)! + 1);
      queue.push(p);
    }
  }
  return steps;
}

// A yellow (or any) outline on a desk's top.
function outlineDesk(g: Phaser.GameObjects.Graphics, d: Point): void {
  const up = (tx: number, ty: number) => {
    const p = iso(tx, ty);
    return { x: p.x, y: p.y - DESK_HEIGHT };
  };
  outline(g, [up(d.x + 0.1, d.y + 0.1), up(d.x + 0.9, d.y + 0.1), up(d.x + 0.9, d.y + 0.9), up(d.x + 0.1, d.y + 0.9)]);
}

// A replay's town: its buildings say what they'll become (see server/replay/rebuild.ts).
// Buildings standing in both towns that are higher in the new one, and every level on the way.
// `reaching`: the level one already going up will get to.
function climbsBetween(old: TownMap, now: TownMap, reaching: (key: string) => number | undefined): { key: string; from: number; levels: number[] }[] {
  const was = new Map(old.buildings.map((b) => [rectKey(b.rect), b.level ?? 0]));
  return now.buildings.flatMap((b) => {
    const key = rectKey(b.rect), from = reaching(key) ?? was.get(key);
    const levels = from === undefined ? [] : Array.from({ length: Math.max(0, (b.level ?? 0) - from) }, (_, i) => from + 1 + i);
    return levels.length > 0 ? [{ key, from: from!, levels }] : [];
  });
}

// A building's level after its name: one star a level.
function stars(level: number | undefined): string {
  return level ? ` ${'★'.repeat(level)}` : '';
}

function isReplayTown(map: TownMap): boolean {
  return map.buildings.some((b) => b.planned);
}

function rectKey(r: Rect): string {
  return `${r.x},${r.y}`;
}

function outline(g: Phaser.GameObjects.Graphics, corners: { x: number; y: number }[]): void {
  g.beginPath().moveTo(corners[0]!.x, corners[0]!.y);
  for (const c of corners.slice(1)) g.lineTo(c.x, c.y);
  g.closePath().strokePath();
}

// What the worker's bubble says.
function labelFor(event: WorldEvent): string {
  if (event.kind === 'plan') {
    const todos = event.todos ?? [];
    const now = todos.find((t) => t.status === 'in_progress');
    const { done, total } = progressOf(todos);
    const text = now ? now.text : `plan: ${done} of ${total} done`;
    return text.length > 40 ? `${text.slice(0, 39)}…` : text;
  }
  if (['test', 'build', 'install', 'run', 'research'].includes(event.kind)) {
    const command = (event.command ?? 'command').replace(/\s+/g, ' '); // one line, even for a heredoc
    return command.length > 40 ? `${command.slice(0, 39)}…` : command;
  }
  if (!event.file) return '(outside project)';
  return event.file.split('/').pop()!;
}

// What a raised hand's bubble says: the tool, and what it acts on.
function askLabel(event: WorldEvent): string {
  const tool = event.tool ?? 'a tool';
  if (event.command) {
    const command = event.command.replace(/\s+/g, ' ');
    return `${tool} ${command.length > 30 ? command.slice(0, 29) + '…' : command}`;
  }
  if (event.file) return `${tool} ${event.file.split('/').pop()}`;
  return tool;
}

// How each yard looks and what it's for.
const YARDS: Record<YardKind, { label: string; tooltip: string; fence: string }> = {
  testing: { label: 'testing ground', tooltip: 'testing ground (test runs)', fence: 'fenceLow' },
  farmland: { label: 'farmland', tooltip: 'farmland (to-do lists: a crop row per item)', fence: 'fenceLow' },
  pasture: { label: 'pasture', tooltip: 'pasture (builds)', fence: 'fenceHigh' },
};

// Which Kenney piece each prop is (see shared/decor.ts).
const PROP_PIECES: Record<PropKind, string> = {
  hay: 'kenney/farm/hayBales_S',
  hayStack: 'kenney/farm/hayBalesStacked_S',
  sacks: 'kenney/farm/sacksCrate_S',
  crates: 'kenney/dungeon/woodenCrates_S',
  barrel: 'kenney/dungeon/barrel_S',
  barrels: 'kenney/dungeon/barrels_S',
  corn: 'kenney/farm/cornDouble_S',
};
