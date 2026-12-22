// Going from one town to another in the same page:
//
//   the camera rises, a blueprint unrolls over it    (client/blueprint.ts)
//   behind it: the new town is fetched (and built, if its island was in the
//     fog), the old scene is taken down, the new one starts
//   once it's drawn, it rolls up and the camera comes down
//
// The game itself stays, with its pictures loaded, so only the first town waits
// for them. The browser's back and forward buttons travel too.

import * as Phaser from 'phaser';
import { Atlas, type Destination } from './atlas.ts';
import { Blueprint, prefersStill } from './blueprint.ts';
import { currentProject, fetchTown, projectInUrl, setProject, setState } from './projects.ts';
import { TownScene } from './townScene.ts';
import type { Bell } from './bell.ts';
import type { TownMap } from '../shared/town.ts';

const TRIPS_KEY = 'tiny-foremen-trips'; // how often you went to each town
const QUICKEST = 0.5; // the trip's length once you know the way

export class Travel {
  private game: Phaser.Game | null = null;
  private scene: TownScene | null = null;
  private sheet = new Blueprint();
  private atlas = new Atlas((to) => void this.go(to));
  private bell: Bell;
  private showPanel: (map: TownMap) => void;
  private moving = false;
  private last: Destination | null = null; // the town you came from

  // `showPanel`: fills the panel for a town, before its scene starts.
  constructor(bell: Bell, showPanel: (map: TownMap) => void) {
    this.bell = bell;
    this.showPanel = showPanel;
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.key.toLowerCase() === 'm') this.openChart();
      if (e.key.toLowerCase() === 'l' && this.last) void this.go(this.last);
    });
    window.addEventListener('popstate', () => this.followUrl());
  }

  // Back or forward: to the town now in the URL. Pressed during a trip, it waits for the end.
  private followUrl(): void {
    const folder = projectInUrl();
    if (folder) void this.go({ folder, name: nameOf(folder), unexplored: false }, false);
  }

  openChart(): void {
    if (!this.moving) this.atlas.open();
  }

  // The page just opened: the town in its URL, or the first. No town to show: the chart.
  async arrive(): Promise<void> {
    const folder = projectInUrl();
    await this.trip(folder, folder ? nameOf(folder) : 'Tiny Foremen', { over: 'Plan of', pace: 0.8, push: false, atOnce: true });
  }

  async go(to: Destination, push = true): Promise<void> {
    if (this.moving || (this.scene && to.folder === currentProject() && !to.unexplored)) return;
    const from = this.scene ? currentProject() : '';
    const arrived = await this.trip(to.folder, to.name, {
      over: to.unexplored ? 'A new site' : 'Plan of', pace: paceTo(to.folder), push, atOnce: false, explore: to.unexplored,
    });
    if (!arrived) return;
    if (from && from !== to.folder) this.last = { folder: from, name: nameOf(from), unexplored: false };
    if (projectInUrl() !== currentProject()) this.followUrl();
  }

  private async trip(folder: string, name: string, how: { over: string; pace: number; push: boolean; atOnce: boolean; explore?: boolean }): Promise<boolean> {
    this.moving = true;
    let problem = '';
    if (!prefersStill() && !this.atlas.isOpen) this.scene?.rise(700 * how.pace);
    const closed = this.sheet.close(how.over, name, how.pace, how.atOnce);
    try {
      if (how.explore) await setState(folder, 'started');
      const [map] = await Promise.all([fetchTown(folder), closed]);
      if (!map.world) throw new Error('the server is from before this page: stop Tiny Foremen and start it again');
      this.atlas.close(true);
      this.leave();
      setProject(map.project, how.push); // the server may have picked it (no ?project=)
      this.showPanel(map);
      await this.enter(map);
    } catch (err) {
      problem = `Could not get to ${name}: ${(err as Error).message}`;
      await closed;
      if (this.scene) setProject(currentProject(), false); // you're still where you were
      this.atlas.open(problem);
    }
    this.moving = false;
    if (!problem && !prefersStill()) this.scene?.descend(1700 * how.pace);
    await this.sheet.open(how.pace);
    return !problem;
  }

  // The old town goes, with everything it put on the page.
  private leave(): void {
    if (!this.scene || !this.game) return;
    this.scene.close();
    this.game.scene.stop('town'); // closes its event stream
    this.game.scene.remove('town');
    this.scene = null;
    document.getElementById('summaries')?.replaceChildren();
    document.getElementById('sessions')!.hidden = true;
  }

  // Resolves when the new town is on screen.
  private enter(map: TownMap): Promise<void> {
    return new Promise((ready) => {
      this.scene = new TownScene(map, this.bell, ready);
      if (this.game) {
        this.game.scene.add('town', this.scene, true);
        return;
      }
      this.game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: 'game',
        backgroundColor: '#2f6f94', // until the scene knows its sea
        scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
        render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' }, // smooth art when zoomed far out
        scene: this.scene,
      });
    });
  }
}

function nameOf(folder: string): string {
  return folder.split(/[/\\]/).filter(Boolean).at(-1) ?? folder;
}

// The more often you go somewhere, the shorter the trip. Counts this one.
function paceTo(folder: string): number {
  let trips: Record<string, number> = {};
  try {
    trips = JSON.parse(localStorage.getItem(TRIPS_KEY) ?? '{}') as Record<string, number>;
  } catch {
    // unreadable: start counting again
  }
  const before = trips[folder] ?? 0;
  localStorage.setItem(TRIPS_KEY, JSON.stringify({ ...trips, [folder]: before + 1 }));
  return Math.max(QUICKEST, 1 - before * 0.08);
}
