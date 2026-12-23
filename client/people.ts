// The town's people on screen: one sheet of frames per character (shared/cast.ts, drawn by
// scripts/render-cast.ts), played as Phaser animations. Agents (worker.ts) and the crew (crew.ts)
// are each a Person.
//
//   person.show('walk', 2)   plays a move, turned one of 8 ways (0 = N, clockwise, as art.ts)
//   person.head()            the top of its head now, from its feet (hats and the storm cloud go there)

import * as Phaser from 'phaser';
import { TOWARDS_YOU } from './art.ts';
import { BUILDER, CAST, CAST_MOVES, CELL, frameOf, type CastInfo, type MoveName } from '../shared/cast.ts';

const FOLDER = 'kenney/people/';
const INFO = 'people-cast'; // cast.json, in the scene's json cache
export const PERSON_SCALE = 0.44; // the sheets are drawn big: this makes an agent about 25 pixels tall

const sheetKey = (id: string) => `people-${id}`;
const animKey = (id: string, move: MoveName, dir: number) =>
  CAST_MOVES[move].turns === 8 ? `${id}:${move}:${dir}` : `${id}:${move}`;

// `ids`: only these (the new cities have their own people, and only the crew from here).
export function loadPeople(scene: Phaser.Scene, base: string, ids: readonly string[] = [...CAST, BUILDER]): void {
  scene.load.json(INFO, `${base}${FOLDER}cast.json`);
  for (const id of ids) {
    scene.load.spritesheet(sheetKey(id), `${base}${FOLDER}${id}.png`, { frameWidth: CELL.width, frameHeight: CELL.height });
  }
}

// Once loaded: every move of every character, each way round. They belong to the game, so the
// next town finds them made.
export function makePeopleAnimations(scene: Phaser.Scene, ids: readonly string[] = [...CAST, BUILDER]): void {
  if (scene.anims.exists(animKey(BUILDER, 'walk', 0))) return;
  for (const id of ids) {
    for (const [name, move] of Object.entries(CAST_MOVES) as [MoveName, (typeof CAST_MOVES)[MoveName]][]) {
      const dirs = move.turns === 8 ? [0, 1, 2, 3, 4, 5, 6, 7] : [TOWARDS_YOU];
      for (const dir of dirs) {
        scene.anims.create({
          key: animKey(id, name, dir),
          frames: Array.from({ length: move.frames }, (_, n) => ({ key: sheetKey(id), frame: frameOf(name, dir, n) })),
          frameRate: move.fps,
          repeat: -1,
        });
      }
    }
  }
}

export class Person {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly heads: [number, number][];
  private look = '';
  readonly id: string;

  constructor(scene: Phaser.Scene, id: string) {
    this.id = id;
    this.sprite = scene.add.sprite(0, 0, sheetKey(id), frameOf('stand', TOWARDS_YOU, 0))
      .setOrigin(CELL.feetX / CELL.width, CELL.feetY / CELL.height)
      .setScale(PERSON_SCALE);
    const info = scene.cache.json.get(INFO) as CastInfo | undefined;
    this.heads = info?.heads[id] ?? [];
  }

  // Play `move` facing `dir`; the moves that only face you ignore `dir`. `start`: how far into
  // the move to begin (0 to 1), so a few people doing the same thing aren't all in step.
  show(move: MoveName, dir: number, start = 0): void {
    const key = animKey(this.id, move, dir);
    if (key === this.look) return;
    this.look = key;
    this.sprite.play(key);
    if (start > 0) this.sprite.anims.setProgress(start);
  }

  // Which frame of the move it shows now, from 0.
  get step(): number {
    const { currentAnim, currentFrame } = this.sprite.anims;
    return currentAnim && currentFrame ? Math.max(0, currentAnim.frames.indexOf(currentFrame)) : 0;
  }

  // The top of its head in the frame it shows, in pixels from its feet (before any scale of its container).
  head(): [number, number] {
    const spot = this.heads[Number(this.sprite.frame.name)] ?? [0, -56];
    return [spot[0] * PERSON_SCALE, spot[1] * PERSON_SCALE + this.sprite.y];
  }
}
