// Strings of coloured lights along the edges of the roofs, and curtains of them down the walls, at Christmas, and in gold and silver at New Year (docs/christmas.md). Where the roofs are in each picture is known
// from the snow (snow.ts); the bulbs hang where a roof ends. They are all drawn from one tiny picture, so a city full of them takes no memory to speak of.
import type * as Phaser from 'phaser';
import { HALF, unpackRoof } from '../../shared/city/roofs.ts';
import { edgesOf, SCREENS } from '../../shared/city/stands.ts';
import { iso, TILE_W } from '../iso.ts';
import { heartOf } from '../../shared/city/ornaments.ts';
import { shownAt, turnOf, type Feast } from '../../shared/city/season.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { CityView } from '../../shared/city/view.ts';
import { noise } from '../../shared/noise.ts';
import type { Snow } from './snow.ts';

const APART = 5, LEAST = 26, FEWER = 5; // small pixels from bulb to bulb, and the shortest edge that has any; from afar one in so many, bigger
export const COLOURS: Record<Feast, string[]> = { // the last two are for what hangs: warm and icy white
  christmas: ['255,62,62', '255,196,70', '52,214,112', '70,165,255', '255,110,195', '255,222,150', '176,222,255'],
  newyear: ['255,190,70', '255,236,190', '255,206,110', '205,226,255', '255,214,130', '255,205,105', '214,230,255'],
}, MIXED = 5;
const TALL = 50, CURTAIN = 44, ICICLE = 12, DROP = 5; // small pixels: of wall from which a building is tall, how far down its curtains reach at most, how long the short ones of a low house are, and from bulb to bulb down a string
const LIT = { tall: 0.92, low: 0.75 }, HUNG = { tall: 0.6, low: 0.3 }; // the share of the buildings with lights, and of all of them with some that hang
const NEAR = 12, AFAR = 26; //  a bulb with its glow, in the city's pixels
export const NONE = /^(parking|lot|signal|station|platform|airport|apron|fair|roads|made|solar|wind|barn|field|industrial-detail-tank)/;
export const GROUNDS = /^(football|ballpark|arena|stadium|grounds|oval|stands)/; // always lit, always with curtains
const A_FRAME = 12; // roofs looked up in one frame

export class FairyLights {
  private feast?: Feast | undefined;
  private readonly scene: Phaser.Scene;
  private readonly snow: Snow;
  private readonly bulbs = new Map<string, { edge: [number, number][]; walls: Wall[] }>(); // of each picture, in its small pixels
  private left = 0;
  constructor(scene: Phaser.Scene, snow: Snow) { this.scene = scene; this.snow = snow; }

  // luck: what hangs on a building, the same from every side; when: its turn as the lights go up (season.ts).
  private own = new Map<string, { luck: number; when: number }>();
  private up = 1;
  setCity(view: CityView): void {
    const heart = heartOf(view), seed = view.world.seed;
    this.own = new Map(view.sites.map(({ id, rect: { x, y, w, h } }) => [id, { luck: noise(x, y, 1224), when: turnOf(Math.hypot((x + w / 2) * CELL - heart.x, (y + h / 2) * CELL - heart.y) / heart.reach, noise(x, y, seed + 13)) }]));
  }
  luckOf(id: string): number { return this.of(id).luck; }
  private of(id: string): { luck: number; when: number } { return this.own.get(id) ?? this.own.get(id.split('/')[0]!) ?? { luck: 0.99, when: 0 }; }

  // How bright one building's are now: each goes a little up and down in its own time.
  shine(id: string, now: number): number { const { luck, when } = this.of(id); return (this.up < 1 ? shownAt(this.up, when) : 1) * (0.82 + 0.18 * Math.sin(now / 620 + luck * 900)); }
  tick(): void { this.left = A_FRAME; }
  get on(): boolean { return !!this.feast; }
  // The bulbs of all buildings change colour at once: they share one picture.
  wear(feast: Feast | undefined, up: number): void {
    this.up = up;
    if (feast === this.feast) return;
    this.feast = feast;
    for (const size of [NEAR, AFAR]) if (feast && this.scene.textures.exists('city-bulbs-' + size)) this.paint(size);
  }

  // Those of a picture that lies here, over these upright slices of it (structures.ts). Undefined: not known yet.
  // luck: 0 to 1, a building's own: what hangs on it. ground: the middle of its plot in the picture, and the picture's height.
  over(id: string, slices: { from: number; to: number; depth: number }[], at: { left: number; top: number; sharp: number }, afar: boolean, luck: number, ground: Ground): Phaser.GameObjects.Blitter[] | undefined {
    let all = this.bulbs.get(id);
    if (!all) {
      if (!this.snow.known || this.left-- <= 0) return undefined;
      const cut = id.lastIndexOf('-'), rims = edgesOf(id.slice(0, cut)), text = NONE.test(id) || rims.length ? undefined : this.snow.roofOf(id), roof = text ? unpackRoof(text) : undefined;
      const found = roof ? bulbsOf(roof) : rims.length ? alongRim(rims, Number(id.slice(cut + 1)), ground, SCREENS[id.slice(0, cut)]) : { edge: [], walls: [] }, dx = roof?.x ?? 0, dy = roof?.y ?? 0;
      this.bulbs.set(id, all = { edge: found.edge.map(([x, y]) => [x + dx, y + dy]), walls: found.walls.map(w => ({ ...w, x: w.x + dx, y: w.y + dy })) });
    }
    const mine = GROUNDS.test(id) ? luck * HUNG.low : luck;
    if (mine >= (isTall(all.walls, ground) ? LIT.tall : LIT.low)) return [];
    const strung: Bulb[] = [...all.edge.map(([x, y], n): Bulb => [x, y, n % MIXED]), ...hanging(all.walls, mine, ground)];
    const drawn = afar ? thinned(strung) : strung, size = afar ? AFAR : NEAR, key = this.picture(size), out: Phaser.GameObjects.Blitter[] = [];
    for (const s of slices) {
      const own = drawn.filter(([x]) => x * HALF >= s.from && x * HALF < s.to);
      if (!own.length) continue;
      const strings = this.scene.add.blitter(at.left, at.top, key).setData('light', 1).setDepth(s.depth + 0.004);
      for (const [x, y, colour] of own) strings.create((x + 0.5) * HALF / at.sharp - size / 2, (y + 0.5) * HALF / at.sharp - size / 2, colour);
      out.push(strings);
    }
    return out;
  }

  // The bulbs, one of each colour side by side.
  private picture(size: number): string {
    const key = 'city-bulbs-' + size;
    if (this.scene.textures.exists(key)) return key;
    const t = this.scene.textures.createCanvas(key, size * (MIXED + 2), size)!;
    for (let i = 0; i < MIXED + 2; i++) t.add(i, 0, i * size, 0, size, size);
    this.paint(size);
    return key;
  }
  private paint(size: number): void {
    const t = this.scene.textures.get('city-bulbs-' + size) as Phaser.Textures.CanvasTexture, c = t.context, r = size / 2;
    c.clearRect(0, 0, t.width, size);
    COLOURS[this.feast ?? 'christmas'].forEach((colour, i) => {
      const x = (i + 0.5) * size, g = c.createRadialGradient(x, r, 0, x, r, r);
      for (const [at, alpha] of [[0, 1], [0.2, 1], [0.32, 0.42], [0.6, 0.12], [1, 0]] as const) g.addColorStop(at, `rgba(${colour},${alpha})`);
      c.fillStyle = g; c.fillRect(i * size, 0, size, size);
    });
    t.refresh();
  }
}

type Bulb = [x: number, y: number, colour: number];
// One in FEWER of them, the colours in turn again: they too come round every few bulbs, so all that are left would have the same.
export const thinned = (all: Bulb[]): Bulb[] => all.filter((_, n) => n % FEWER === 0).map(([x, y, colour], n) => [x, y, colour < MIXED ? n % MIXED : colour]);
export type Wall = { x: number; y: number; room: number }; // where a string can hang from a roof's front edge, and how far down it is to the next roof
type Ground = { originX: number; originY: number; height: number };
const wallOf = (w: Wall, { originX, height }: Ground): number => height / HALF - Math.abs(w.x - originX / HALF) / 2 - w.y; // how far down it is to the ground
const isTall = (walls: Wall[], ground: Ground): boolean => walls.some(w => wallOf(w, ground) > TALL);
// What hangs on this building: a curtain in waves or strings of all lengths on a tall one, short icicles on a low one, or nothing.
export function hanging(walls: Wall[], luck: number, ground: Ground): Bulb[] {
  const tall = isTall(walls, ground), share = tall ? HUNG.tall : HUNG.low;
  if (luck >= share) return [];
  const kind = luck / share, colour = kind < 0.45 ? MIXED : kind < 0.75 ? MIXED + 1 : -1, waves = kind * 10 % 1 < 0.6; // warm, icy, or of all colours
  return walls.flatMap(w => {
    const n = Math.round(w.x / APART), wall = wallOf(w, ground), high = tall && wall > TALL / 2;
    if (high && n % (waves ? 2 : 3)) return []; // room between them: the building must still be seen
    const long = Math.min(w.room - 4, high ? Math.min(wall * 0.5, CURTAIN) * (waves ? 0.35 + 0.65 * Math.abs(Math.cos(n * 0.21)) : [1, 0.45, 0.75, 0.3, 0.9][Math.floor(n / 3) % 5]!) : Math.min(wall * 0.4, ICICLE * (n % 2 ? 1 : 0.5))), out: Bulb[] = [];
    for (let d = DROP, k = 0; d <= long; d += DROP, k++) out.push([w.x, w.y + d, colour < 0 ? (n + k) % MIXED : colour]);
    return out;
  });
}

// The same for a stadium whose seats lie in the open (stands.ts): along the edge of its roof, and down its walls on this side.
export function alongRim(rims: ReturnType<typeof edgesOf>, turn: number, { originX, originY }: Ground, screen?: { x: number; z: number; half: number }): { edge: [number, number][]; walls: Wall[] } {
  const edge: [number, number][] = [], walls: Wall[] = [], HIGH = 3 * TILE_W * Math.sqrt(3 / 8), turned = (x: number, z: number): [number, number] => { for (let n = turn; n > 0; n--) [x, z] = [z, -x]; return [x, z]; };
  for (const rim of rims) {
    let left = 0;
    for (let i = 1; i < rim.length; i++) {
      const a = rim[i - 1]!, b = rim[i]!, [ax, az] = turned(a.x, a.z), [bx, bz] = turned(b.x, b.z), out = Math.sign((bz - az) * (ax + bx) - (bx - ax) * (az + bz)); // which side of it is away from the pitch
      const seen = ((bz - az) - (bx - ax)) * out > 0, on = (x: number, z: number, up: number): [number, number] => { const p = iso(x * 3, z * 3); return [originX / HALF + p.x * 2 / HALF, originY / HALF + (p.y - up * HIGH) * 2 / HALF]; };
      const [px, py] = on(ax, az, a.up), [qx, qy] = on(bx, bz, b.up), long = Math.hypot(qx - px, qy - py);
      const hidden = (t: number) => !seen && !!screen && a.x < 0 && b.x < 0 && a.x + (b.x - a.x) * t < screen.x && Math.abs(a.z + (b.z - a.z) * t - screen.z) < screen.half + 0.12; // behind the big screen
      for (; left < long; left += APART) if (!hidden(left / long)) edge.push([Math.round(px + (qx - px) * left / long), Math.round(py + (qy - py) * left / long)]);
      left -= long;
      const [from, to] = px < qx ? [px, qx] : [qx, px];
      if (seen) for (let x = Math.ceil(from / APART) * APART; x < to; x += APART) walls.push({ x, y: Math.round(py + (qy - py) * (x - px) / (qx - px)), room: a.up * HIGH * 2 / HALF * 0.62 });
    }
  }
  return { edge, walls };
}

// Round every roof, evenly spaced along its edge; and where strings can hang from it.
export function bulbsOf({ w, h, on }: { w: number; h: number; on: Uint8Array }): { edge: [number, number][]; walls: Wall[] } {
  // Outside: all that is reached from round the picture. Whatever stands on a roof makes no edge.
  const W = w + 2, H = h + 2, out = new Uint8Array(W * H), stack = [0];
  out[0] = 1;
  while (stack.length) {
    const i = stack.pop()!, x = i % W, y = Math.floor(i / W);
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (!out[n] && !(nx > 0 && ny > 0 && nx <= w && ny <= h && on[(ny - 1) * w + nx - 1])) { out[n] = 1; stack.push(n); }
    }
  }
  const edge = new Uint8Array(W * H), steps = [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1], bulbs: [number, number][] = [];
  for (let i = W; i < W * (H - 1); i++) if (!out[i] && (out[i - 1] || out[i + 1] || out[i - W] || out[i + W])) edge[i] = 1;
  for (let i = 0; i < edge.length; i++) {
    if (edge[i] !== 1) continue;
    const line: number[] = [];
    for (let at: number | undefined = i; at !== undefined;) { edge[at] = 2; line.push(at); const from: number = at; at = steps.map(d => from + d).find(n => edge[n] === 1); }
    if (line.length >= LEAST) for (let k = 0; k < line.length - APART / 2; k += APART) bulbs.push([line[k]! % W - 1, Math.floor(line[k]! / W) - 1]);
  }
  const walls: Wall[] = [];
  for (let x = 1; x < w; x += APART) for (let y = 0; y < h; y++) {
    if (!on[y * w + x] || !out[(y + 2) * W + x + 1]) continue;
    let room = 1; while (y + room < h && !on[(y + room) * w + x]) room++;
    if (y + room >= h) room = Infinity;
    if (room > ICICLE) walls.push({ x, y, room });
  }
  return { edge: bulbs, walls };
}
