// What the page needs to draw a new city, and how it travels: made by the server from the saved
// plan and city (server/city/view.ts), read by client/city. Nothing is decided here or there.
import type { RoadBridgeSite } from './roadBridges.ts';
import type { ViewAirport } from './airportSite.ts';
import type { Bay } from './bays.ts';
import type { Hydrant } from './hydrants.ts';
import type { HarbourDesign } from '../harbourDesign.ts';
import type { Dir } from '../masterPlan.ts';
import type { World } from '../terrain.ts';
import type { HouseSpot } from './forecourt.ts';
import type { Stage } from './railAge.ts';
import type { Point, Rect, RoadUpgrade } from '../town.ts';
import type { BridgeSite, Zone } from './cityPlan.ts';

export type ViewStation = { name: string; rect: Rect; stage?: Stage; house?: HouseSpot; routes?: number[] }; // no stage: all of it; routes: which lines call there
export type ViewFolder = { path: string; level: number; edits: number; files: number };
export type ViewSite = {
  id: string; use: string; design: string; name: string; kind: string; rect: Rect; front: Dir; door: number; level: number; // door: the street cell it opens onto
  district?: number; //       which it counts with; -1: land of its own
  folders?: ViewFolder[]; //  whose building it is first, then the ones sharing it
  since?: number; //          a large project still going up: when it began, in ms (bigWorks.ts)
  was?: Pick<ViewSite, 'design' | 'rect' | 'front'>; // and the building it takes the place of, which is taken down first
  people?: { residents: number; jobs: number; serves: number; need?: string }; // how many it has room for (capacity.ts)
};
export type Ferry = { from: number; to: number; approach: number[]; water: number[]; exit: number[] }; // from, to: street cells; the rest: tiles

// Where a line's trains run: half a cell between points, in cells. closed: all the way round, or there and back.
export type Way = { points: Point[]; closed: boolean; tracks: 1 | 2 };

const GRIDS = { road: Uint8Array, rail: Uint8Array, open: Uint8Array, zone: Int8Array, district: Int16Array, isle: Int16Array } as const;
type Grids = { road: Uint8Array; rail: Uint8Array; open: Uint8Array; zone: Int8Array; district: Int16Array; isle: Int16Array };

// What the city is called: the user's name for it, else the project's.
export const cityName = (v: Pick<CityView, 'name' | 'called'>): string => v.called || v.name;

export type CityView = Grids & {
  name: string; //    the project's
  called?: string; // the city's own, from the user; only the page puts it here (client/city/view.ts)
  world: World; width: number; height: number; // the land, in tiles
  cols: number; rows: number; //                  the plan's cells
  zones: Zone[]; //                               each district's
  levels: number[]; //                            and its level
  lines: { curve: Point[]; tracks: 1 | 2; path: Point[]; exact?: boolean; laid?: boolean; route?: number }[]; // the railway, in cells (exact, laid: laidTrack.ts; route: whose track it is)
  ends?: { at: Point; to: Point }[]; //         buffer stops, where a line ends for now: in cells, and which way it will go on
  routes?: { name: string; colour: string; stops: number; way?: Way }[]; // its lines, by number; no stops: not open yet; way: for its trains
  stations: ViewStation[]; //                     in the order they open
  later?: { lines: CityView['lines']; stations: ViewStation[]; crossings: CityView['crossings'] }; // of the railway: not there yet (railAge.ts). Its land is kept
  outside: Point[]; // the outside road's cells
  bridges: BridgeSite[];
  ferries: Ferry[];
  roadBridges?: RoadBridgeSite[]; //              over the sea, in the order they were built (roadBridges.ts)
  streets: { built: number[]; upgrades: Record<string, RoadUpgrade> };
  bays?: Bay[]; //                                parking and loading at the kerb
  hydrants?: Hydrant[]; //                        none before its first fire station
  crossings: { cells: number[]; verdict: string; way?: number[]; climb?: [number, number] }[]; // way: a flyover's cells in order, ramps too
  sites: ViewSite[]; // what stands: no reserved land
  harbour?: { landing: Point; out: Point; design: HarbourDesign; level: number };
  townLevel: number;
  savings: number; //   coins (money.ts)
  airport?: ViewAirport; // its land, and how far it has got (airport.ts)
  utilities?: true; //  it builds power, water and recycling when it needs them (utilities.ts)
  unlaid?: true; //     a new city whose railway is still being worked out (server/city/worker.ts): it comes with the next view
  guessed?: true; //    the savings are what it would start with: they aren't kept yet
};
export type Packed = Omit<CityView, keyof Grids> & Record<keyof Grids, string>;

const names = Object.keys(GRIDS) as (keyof Grids)[];

// The grids as text, so a view can go in JSON.
export function pack(view: CityView): Packed {
  const out: Record<string, unknown> = { ...view };
  for (const k of names) {
    const bytes = new Uint8Array(view[k].buffer, view[k].byteOffset, view[k].byteLength);
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    out[k] = btoa(text);
  }
  return out as Packed;
}

export function unpack(packed: Packed): CityView {
  const out: Record<string, unknown> = { ...packed };
  for (const k of names) out[k] = new GRIDS[k](Uint8Array.from(atob(packed[k]), c => c.charCodeAt(0)).buffer);
  return out as CityView;
}
