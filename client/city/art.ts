// The town's own pictures a new city uses too: streets, yards, structures, docks, boats, plants, the crew.
// Only the ones this city needs (shared/city/scenery.ts), from all four sides.
import type * as Phaser from 'phaser';
import { kindOf } from '../../shared/city/scenery.ts';
import { BUILDER } from '../../shared/cast.ts';
import { pictureKey } from '../../shared/modernLooks.ts';
import { loadNature } from '../nature.ts';
import { loadPeople } from '../people.ts';
import { BOAT } from './boats.ts';
import { ART } from './foreman.ts';

export function loadPieces(scene: Phaser.Scene, ids: string[], base = 'art/'): void {
  loadNature(scene);
  ART.from = base;
  loadPeople(scene, base, [BUILDER]);
  for (let half = 0; half < 4; half++) scene.load.image(`${pictureKey(BOAT, 0)}-h${half}`, `${base}${pictureKey(BOAT, 0)}-h${half}.png`);
  for (const kit of new Set([...ids.map(kindOf), 'ships'])) scene.load.json(`kenney/${kit}/origins`, `${base}kenney/${kit}/origins.json`);
  for (const id of ids) for (let turn = 0; turn < 4; turn++) scene.load.image(pictureKey(id, turn), `${base}${pictureKey(id, turn)}.png`);
}
