// The town's own pictures a new city uses too: streets, yards, structures, docks, plants.
// Only the ones this city needs (shared/city/scenery.ts), from all four sides.
import { ART_AT } from '../artAt.ts';
import type * as Phaser from 'phaser';
import { kindOf } from '../../shared/city/scenery.ts';
import { pictureKey } from '../../shared/modernLooks.ts';
import { loadNature } from '../nature.ts';
import { ART } from './foreman.ts';

export function loadPieces(scene: Phaser.Scene, ids: string[], base = ART_AT): void {
  loadNature(scene);
  ART.from = base;
  for (const kit of new Set(ids.map(kindOf))) scene.load.json(`kenney/${kit}/origins`, `${base}kenney/${kit}/origins.json`);
  for (const id of ids) for (let turn = 0; turn < 4; turn++) scene.load.image(pictureKey(id, turn), `${base}${pictureKey(id, turn)}.png`);
}
