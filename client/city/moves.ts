// One of the twelve at their moves (docs/characters.md): which picture of their sheet (shared/city/people.ts) shows them now,
// and what floats up beside them. Who draws it: foreman.ts, client/three/people.ts.
import { ART_AT } from '../artAt.ts';
import { frameAt, type Sheet, type Show } from '../../shared/city/people.ts';

export const UNIT = 22; // pixels to a person's height, about
export const ART = { from: ART_AT }; // where the page keeps its art (art.ts)
// What floats up beside them as they feel something (their sheet says what), and in what colour.
export const SIGNS: Record<string, [text: string, colour: string]> = { '♥': ['♥\uFE0E', '#e2453c'], '♪': ['♪', '#5a4fa8'], '✦': ['✦', '#e09a12'], '#': ['!!', '#c8433a'], '!': ['!', '#e07a12'], '?': ['?', '#3a6ea8'], '...': ['• • •', '#3c4250'], z: ['z', '#3a6ea8'] };
const FEELS = new Set<Show>(['cheer', 'upset', 'stuck', 'rest', 'emote']);
export type Sign = { name: string; x: number; y: number; alpha: number }; // from the feet, in pixels

export class Moves {
  sheet?: Sheet;
  dir = 3;
  private move: Show = 'stand';
  private time = 0;

  get ready(): boolean { return !!this.sheet; }
  // How long to show a feeling: whole rounds of the move, for `least` seconds or more.
  lasts(show: Show, least: number): number { const one = this.sheet?.shows[show].seconds ?? least; return Math.ceil(least / one - 0.01) * one; }

  show(move: Show, dir: number, dt: number): void {
    if (move !== this.move) { this.move = move; this.time = 0; } else this.time += dt;
    this.dir = dir;
  }
  get frame(): number { return frameAt(this.sheet!, this.move, this.dir, this.time); }
  get sign(): Sign | undefined {
    const { sign, seconds } = this.sheet!.shows[this.move];
    if (!sign || !SIGNS[sign] || !FEELS.has(this.move)) return undefined;
    const round = Math.max(seconds, 1.4), t = this.time % round / round; // it rises beside the head, and is gone
    return { name: sign, x: 10 + t * 2, y: 8 - this.tall - t * 8, alpha: Math.min(1, Math.sin(t * Math.PI) * 1.8) };
  }

  // Pixels from the feet to the top of the hat: the same all through a move, so what's over it stays still.
  get tall(): number {
    const { sheet, move } = this; if (!sheet) return 20;
    return -sheet.frames[sheet.shows[move === 'rest' ? 'rest' : 'stand'].first]![5] * UNIT / sheet.tall;
  }
}
