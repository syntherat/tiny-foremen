// One of the twelve on screen (docs/characters.md): plays the moves on their sheet (shared/city/people.ts).
// A sheet is fetched when somebody first plays them; until it's here they can't be seen.
//
//   foreman.show('walk', 2, dt)   goes on with a move, turned one of 8 ways (0 = N, clockwise, as client/art.ts)
import type * as Phaser from 'phaser';
import type { Name, Sheet, Show } from '../../shared/city/people.ts';
import { ART, Moves, SIGNS, UNIT } from './moves.ts';

export { ART, UNIT };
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

export class Foreman extends Moves {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly word: Phaser.GameObjects.Text; // what floats up beside them

  constructor(scene: Phaser.Scene, name: Name) {
    super();
    this.sprite = scene.add.sprite(0, 0, '__DEFAULT').setVisible(false);
    this.word = scene.add.text(0, 0, '', { fontFamily: 'system-ui, sans-serif', fontSize: '11px', fontStyle: 'bold', stroke: '#ffffff', strokeThickness: 3 }).setOrigin(0.5).setResolution(5).setVisible(false).setData('light', 1);
    sheetOf(scene, name).then(sheet => {
      if (!this.sprite.scene) return; // gone already
      this.sheet = sheet;
      this.sprite.setTexture(keyOf(name), 0).setScale(UNIT / sheet.tall).setVisible(true);
      this.draw();
    }, (e: Error) => console.warn(`${name} can't be shown:`, e.message));
  }

  override show(move: Show, dir: number, dt: number): void { super.show(move, dir, dt); this.draw(); }
  private draw(): void {
    const { sheet, word } = this;
    if (!sheet) return;
    const i = this.frame, [, , w, h, left, top] = sheet.frames[i]!;
    this.sprite.setFrame(i, true, false).setOrigin(-left / w, -top / h);
    const { sign } = this;
    word.setVisible(!!sign);
    if (!sign) return;
    const [text, colour] = SIGNS[sign.name]!;
    if (word.text !== text) word.setText(text).setColor(colour).setFontSize(text.length > 3 ? 7 : 11).setStroke('#ffffff', text.length > 3 ? 2 : 3);
    word.setPosition(sign.x, sign.y).setAlpha(sign.alpha);
  }
}
