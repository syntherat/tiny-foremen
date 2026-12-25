// One of the twelve on screen (docs/characters.md): plays the moves on their sheet (shared/city/people.ts).
// A sheet is fetched when somebody first plays them; until it's here they can't be seen.
//
//   foreman.show('walk', 2, dt)   goes on with a move, turned one of 8 ways (0 = N, clockwise, as client/art.ts)
import { ART_AT } from '../artAt.ts';
import type * as Phaser from 'phaser';
import { frameAt, type Name, type Sheet, type Show } from '../../shared/city/people.ts';

export const UNIT = 22; // pixels to a person's height, about
export const ART = { from: ART_AT }; // where the page keeps its art (art.ts)
// What floats up beside them as they feel something (their sheet says what), and in what colour.
const SIGNS: Record<string, [text: string, colour: string]> = { '♥': ['♥\uFE0E', '#e2453c'], '♪': ['♪', '#5a4fa8'], '✦': ['✦', '#e09a12'], '#': ['!!', '#c8433a'], '!': ['!', '#e07a12'], '?': ['?', '#3a6ea8'], '...': ['• • •', '#3c4250'], z: ['z', '#3a6ea8'] };
const FEELS = new Set<Show>(['cheer', 'upset', 'stuck', 'rest', 'emote']);
const sheets = new WeakMap<Phaser.Textures.TextureManager, Map<Name, Promise<Sheet>>>();

function sheetOf(scene: Phaser.Scene, name: Name): Promise<Sheet> {
  const { textures } = scene, all = sheets.get(textures) ?? new Map<Name, Promise<Sheet>>();
  sheets.set(textures, all);
  let sheet = all.get(name);
  if (!sheet) {
    const picture = new Image();
    picture.src = `${ART.from}cast/${name}.png`;
    all.set(name, sheet = Promise.all([fetch(`${ART.from}cast/${name}.json`).then(r => r.json() as Promise<Sheet>), picture.decode()]).then(([sheet]) => {
      const texture = textures.addImage(keyOf(name), picture)!;
      sheet.frames.forEach(([x, y, w, h], i) => texture.add(i, 0, x, y, w, h));
      return sheet;
    }));
    sheet.catch(() => all.delete(name)); // the next one to play them tries again
  }
  return sheet;
}
const keyOf = (name: Name) => 'cast-' + name;

export class Foreman {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly sign: Phaser.GameObjects.Text;
  private sheet?: Sheet;
  private move: Show = 'stand';
  private time = 0;

  constructor(scene: Phaser.Scene, name: Name) {
    this.sprite = scene.add.sprite(0, 0, '__DEFAULT').setVisible(false);
    this.sign = scene.add.text(0, 0, '', { fontFamily: 'system-ui, sans-serif', fontSize: '11px', fontStyle: 'bold', stroke: '#ffffff', strokeThickness: 3 }).setOrigin(0.5).setResolution(5).setVisible(false).setData('light', 1);
    sheetOf(scene, name).then(sheet => {
      if (!this.sprite.scene) return; // gone already
      this.sheet = sheet;
      this.sprite.setTexture(keyOf(name), 0).setScale(UNIT / sheet.tall).setVisible(true);
      this.draw(3);
    }, (e: Error) => console.warn(`${name} can't be shown:`, e.message));
  }

  get ready(): boolean { return !!this.sheet; }
  // How long to show a feeling: whole rounds of the move, for `least` seconds or more.
  lasts(show: Show, least: number): number { const one = this.sheet?.shows[show].seconds ?? least; return Math.ceil(least / one - 0.01) * one; }

  show(move: Show, dir: number, dt: number): void {
    if (move !== this.move) { this.move = move; this.time = 0; } else this.time += dt;
    this.draw(dir);
  }
  private draw(dir: number): void {
    const { sheet } = this;
    if (!sheet) return;
    const i = frameAt(sheet, this.move, dir, this.time), [, , w, h, left, top] = sheet.frames[i]!;
    this.sprite.setFrame(i, true, false).setOrigin(-left / w, -top / h);
    const { sign, seconds } = sheet.shows[this.move], look = FEELS.has(this.move) && sign ? SIGNS[sign] : undefined;
    this.sign.setVisible(!!look);
    if (!look) return;
    if (this.sign.text !== look[0]) this.sign.setText(look[0]).setColor(look[1]).setFontSize(look[0].length > 3 ? 7 : 11).setStroke('#ffffff', look[0].length > 3 ? 2 : 3);
    const round = Math.max(seconds, 1.4), t = this.time % round / round; // it rises beside the head, and is gone
    this.sign.setPosition(10 + t * 2, 8 - this.tall - t * 8).setAlpha(Math.min(1, Math.sin(t * Math.PI) * 1.8));
  }

  // Pixels from the feet to the top of the hat: the same all through a move, so what's over it stays still.
  get tall(): number {
    if (!this.sheet) return 20;
    const { sheet, move } = this, { first } = sheet.shows[move === 'rest' ? 'rest' : 'stand'];
    return -sheet.frames[first]![5] * UNIT / sheet.tall;
  }
}
