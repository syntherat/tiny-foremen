// Teammates' crews (docs/pulled-work.md): the building sites that somebody's pulled work began have builders in red
// helmets (townspeople.ts), and a board with that person's name at the front.
import type * as Phaser from 'phaser';
import type { Crews } from '../../shared/pulled.ts';
import type { ViewSite } from '../../shared/city/view.ts';
import type { Rect } from '../../shared/town.ts';
import { iso } from '../iso.ts';
import { shade } from './night.ts';
import type { Side } from './side.ts';

export const guests = new Map<string, string>(); // whose, by the site that goes up now

// Whose work took this building to where it is, if a teammate's did.
export const guestOf = (site: ViewSite, crews: Crews): string | undefined => {
  const own = site.folders?.[0], crew = own && crews[own.path];
  return crew && crew.level === own.level ? crew.name : undefined;
};

export const SHARP = 4;
const HIGH = 21, POSTS = 9, MOST = 68, FONT = 'system-ui, sans-serif', RED = '#d63c2f', INK = '#1f1d18';

export function drawBoard(name: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!;
  // The whole name, or as "Alex P.", or the first name alone, in smaller letters if need be.
  const [first = '', ...rest] = name.split(/\s+/), set = (size: number) => { pen.font = `700 ${size}px ${FONT}`; }, fits = (s: string) => pen.measureText(s).width <= MOST - 10;
  let text = first, size = 9.5;
  set(size);
  if (fits(name)) text = name; else if (rest.length && fits(`${first} ${rest.at(-1)![0]}.`)) text = `${first} ${rest.at(-1)![0]}.`;
  while (!fits(text) && size > 7) set(size -= 0.5);
  while (!fits(text)) text = text.replace(/…$/, '').slice(0, -1).trimEnd() + '…';
  const wide = Math.ceil(Math.max(44, pen.measureText(text).width + 12));
  canvas.width = (wide + 2) * SHARP; canvas.height = (HIGH + POSTS + 2) * SHARP;
  pen.scale(SHARP, SHARP); pen.translate(1, 1);
  pen.fillStyle = '#6f5a44';
  for (const x of [5, wide - 7]) pen.fillRect(x, HIGH - 2, 2, POSTS + 2);
  pen.beginPath(); pen.roundRect(0, 0, wide, HIGH, 2.5); pen.fillStyle = '#fffdf6'; pen.fill();
  pen.save(); pen.clip(); pen.fillStyle = RED; pen.fillRect(0, 0, wide, 7.5); pen.restore();
  pen.textAlign = 'center'; pen.textBaseline = 'middle';
  pen.fillStyle = '#fff'; pen.font = `600 5px ${FONT}`; pen.fillText('BUILT BY', wide / 2, 4.1);
  pen.fillStyle = INK; set(size); pen.fillText(text, wide / 2, 14.3);
  pen.beginPath(); pen.roundRect(0, 0, wide, HIGH, 2.5); pen.strokeStyle = INK; pen.lineWidth = 0.9; pen.stroke();
  return canvas;
}
// Drawn once for each name.
function boardOf({ textures }: Phaser.Scene, name: string): string {
  const key = 'guests-board:' + name;
  if (!textures.exists(key)) textures.addCanvas(key, drawBoard(name));
  return key;
}

export class Boards {
  private readonly scene: Phaser.Scene;
  private readonly all = new Map<string, { image: Phaser.GameObjects.Image; side: Side; name: string }>();
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  // This side's boards: `rect`, a site's land in tiles as this side has it.
  update(side: Side, tint: number, rect: (id: string) => Rect | undefined): void {
    for (const [id, name] of guests) {
      const had = this.all.get(id), r = had?.side === side && had.name === name ? undefined : rect(id);
      if (!r) continue;
      had?.image.destroy();
      // Outside its front corner, where it hides little of the site.
      const at = iso(r.x + r.w + 0.3, r.y + r.h + 0.3), image = this.scene.add.image(at.x, at.y, boardOf(this.scene, name)).setOrigin(0.5, 1).setScale(1 / SHARP).setDepth(r.x + r.w + r.y + r.h + 0.3);
      side.take([image]);
      this.all.set(id, { image, side, name });
    }
    for (const [id, b] of this.all) if (!guests.has(id)) { b.image.destroy(); this.all.delete(id); } else shade(b.image, tint);
  }
}
