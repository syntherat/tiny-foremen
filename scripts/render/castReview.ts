// The characters as their sheets have them (scripts/render-people.ts): every move of each, then each turned
// all 8 ways. draw(seconds) shows that moment; ?play plays.
import { frameAt, PEOPLE, SHOW_NAMES, YOU, type Sheet, type Show } from '../../shared/city/people.ts';

const ART = '/client/public/art/cast/', W = 132, H = 158, LEFT = 96, TOP = 40;
const LABEL: Record<Show, string> = { stand: 'Stands', walk: 'Walks', carry: 'Carries', work: 'Works', read: 'Reads', type: 'Types', ask: 'Needs you', cheer: 'Tests pass', upset: 'It fails', stuck: 'Is stuck', rest: 'Rests', emote: 'Own emote' };
const cast = await Promise.all(PEOPLE.map(async name => {
  const picture = new Image(); picture.src = `${ART}${name}.png`; await picture.decode();
  return { name, picture, sheet: await (await fetch(`${ART}${name}.json`)).json() as Sheet };
}));
const canvas = (id: string, w: number, h: number) => { const c = document.getElementById(id) as HTMLCanvasElement; c.width = w; c.height = h; return c.getContext('2d')!; };
const moves = canvas('moves', LEFT + W * SHOW_NAMES.length, TOP + H * cast.length), turns = canvas('turns', LEFT + W * 11, TOP + H * cast.length);

function person(pen: CanvasRenderingContext2D, c: (typeof cast)[number], show: Show, dir: number, t: number, x: number, y: number, k = 1): void {
  const [sx, sy, w, h, left, top] = c.sheet.frames[frameAt(c.sheet, show, dir, t)]!;
  pen.fillStyle = 'rgba(40,36,44,0.18)'; pen.beginPath(); pen.ellipse(x, y, 25 * k, 12 * k, 0, 0, 7); pen.fill();
  pen.drawImage(c.picture, sx, sy, w, h, x + left * k, y + top * k, w * k, h * k);
}
function table(pen: CanvasRenderingContext2D, heads: string[], cell: (c: (typeof cast)[number], col: number, x: number, y: number) => void): void {
  const { width, height } = pen.canvas;
  pen.fillStyle = '#e9e4d8'; pen.fillRect(0, 0, width, height); pen.textAlign = 'center'; pen.imageSmoothingQuality = 'high';
  cast.forEach((c, row) => heads.forEach((_, col) => { pen.fillStyle = (row + col) % 2 ? '#dfd8c8' : '#ece7dc'; pen.fillRect(LEFT + col * W, TOP + row * H, W, H); }));
  cast.forEach((c, row) => heads.forEach((_, col) => cell(c, col, LEFT + (col + 0.5) * W, TOP + (row + 1) * H - 26)));
  pen.fillStyle = '#6a6058'; pen.font = '600 16px system-ui'; heads.forEach((h, i) => pen.fillText(h, LEFT + W * (i + 0.5), 26));
  pen.fillStyle = '#2b2630'; pen.font = '700 20px system-ui'; cast.forEach((c, i) => pen.fillText(c.name, LEFT / 2, TOP + H * (i + 0.55)));
}
function draw(t: number): void {
  table(moves, SHOW_NAMES.map(s => LABEL[s]), (c, col, x, y) => person(moves, c, SHOW_NAMES[col]!, YOU, t, x, y));
  // 8 ways round, then as big as the city shows them: zoomed right in, half way, and as it opens.
  table(turns, ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'Close', 'Middle', 'Far'], (c, col, x, y) => col < 8 ? person(turns, c, 'walk', col, t, x, y) : person(turns, c, 'work', YOU, t, x, y, [0.625, 0.4, 0.25][col - 8]!));
}
draw(0.4);
Object.assign(window, { draw, done: true });
if (location.search.includes('play')) { const go = (now: number) => { draw(now / 1000); requestAnimationFrame(go); }; requestAnimationFrame(go); }
