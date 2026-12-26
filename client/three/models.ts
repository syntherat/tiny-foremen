// What drives, sails, flies or rolls in the 3D city, by name: its model, as its pictures were made from. Only off the page's
// own thread (siteWorker.ts).
import * as THREE from 'three';
import '../../scripts/render/airportModels.ts';
import { MADE } from '../../scripts/render/made.ts';
import { plane, type PlaneKind } from '../../scripts/render/planeModels.ts';
import { ship } from '../../scripts/render/shipModels.ts';
import { MOVING } from '../../scripts/render/siteModels.ts';
import { TRAINS } from '../../scripts/render/trainModels.ts';
import type { ShipKind } from '../../shared/city/ships.ts';

const KINDS: Record<string, (id: string) => THREE.Object3D> = {
  made: id => MADE[id]!(),
  ship: id => { const [kind, paint] = id.split(':'); return ship(kind as ShipKind, Number(paint)); },
  // A helper on the airport's field has the name of its model.
  plane: id => { const [kind, colour, gear] = id.split(':'); return colour === undefined ? MADE[kind!]!() : plane(kind as PlaneKind, Number(colour), gear === 'still' ? { still: true } : { gear: gear as 'up' | 'down' }); },
  train: id => { const [train, car, colour] = id.split(':').map(Number) as [number, number, number]; return TRAINS[train]!.cars[car]!.make(colour); },
  site: id => { const [make, size] = MOVING[id as keyof typeof MOVING], g = new THREE.Group(), o = make(); o.scale.setScalar(size); return g.add(o); },
};
// name: its kind, and which one of them, as 'ship/ferry:2'.
export const modelOf = (name: string): THREE.Object3D => { const at = name.indexOf('/'); return KINDS[name.slice(0, at)]!(name.slice(at + 1)); };
