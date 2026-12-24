// What the big screen of a stadium shows (docs/events.md): the teams, the score and the minute, or who is on stage.
// Painted flat; audience.ts puts it where the screen is.
import { countAt, momentAt, pitchAt } from '../../shared/city/baseball.ts';
import { chanceNow, clockAt, scoreAt, type Show } from '../../shared/city/audience.ts';

export const WIDE = 272, HIGH = 134;
const HOME = '#c8503f', AWAY = '#3d6ea8', DARK = '#0b1220', FONT = 'system-ui, sans-serif';
const short = (name: string) => name.replace(/^The /, '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase();

// How many of this moment's have come in.
const runs = (t: number, s: Show) => pitchAt(t, s.seed)?.runs ?? 0;

// The wall of screens behind a band, in a square from 0 to 1: blocks of colour that go with the music, and now and then the name.
const TONES = [[262, 60, 32], [285, 55, 38], [312, 55, 46], [342, 72, 58], [14, 88, 62], [38, 95, 64]] as const;
export function paintWall(c: CanvasRenderingContext2D, s: Show, t: number): void {
  const on = s.minute >= 0 && s.minute < s.length, across = 17, high = 6, turn = on ? Math.floor(t / 34) * 47 : 0;
  c.fillStyle = '#16141f'; c.fillRect(0, 0, 1, 1);
  for (let i = 0; i < across; i++) for (let k = 0; k < high; k++) {
    const wave = on ? 1.7 * Math.sin(i * 0.75 + t * 1.3) + 0.9 * Math.sin(i * 0.3 - t * 2.1) + 0.8 * Math.abs(Math.sin(t * 3.6)) : 0.8 * Math.sin(i * 0.5), [h, sat, light] = TONES[Math.max(0, Math.min(5, Math.round(k + wave)))]!;
    c.fillStyle = `hsl(${(h + turn) % 360} ${sat}% ${light}%)`; c.fillRect(i / across + 0.002, 1 - (k + 1) / high + 0.006, 1 / across - 0.004, 1 / high - 0.012);
  }
}

export function paintScreen(c: CanvasRenderingContext2D, s: Show, t: number): void {
  const write = (text: string, x: number, y: number, size: number, most: number, colour = '#ffffff', weight = 800) => {
    c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = colour; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, x, y, most);
  };
  c.fillStyle = DARK; c.fillRect(0, 0, WIDE, HIGH);
  if (s.kind === 'concert') {
    // Bars that go with the music, under the name of the band.
    const on = s.minute >= 0 && s.minute < s.length;
    for (let i = 0; i < 17; i++) {
      const high = on ? 10 + 46 * Math.abs(Math.sin(t * (2.1 + i % 5 * 0.7) + i * 1.7)) * (0.6 + 0.4 * Math.abs(Math.sin(t * Math.PI))) : 6;
      c.fillStyle = `hsl(${(i * 14 + t * 40) % 360} 85% 58%)`; c.fillRect(i * 16 + 2, HIGH - high, 12, high);
    }
    write(s.name, WIDE / 2, 36, 34, WIDE - 20);
    write(on ? 'LIVE TONIGHT' : s.minute < 0 ? 'STARTING SOON' : 'GOOD NIGHT!', WIDE / 2, 64, 15, WIDE - 20, '#ffd76a');
    return;
  }
  const chance = chanceNow(t, s), [home, away] = scoreAt(t, s);
  if (chance?.goal && chance.since < 8) {
    const flash = Math.floor(chance.since * 4) % 2 === 0, by = chance.home ? HOME : AWAY;
    c.fillStyle = flash ? by : '#ffffff'; c.fillRect(0, 0, WIDE, HIGH);
    write(s.sport === 'baseball' ? momentAt(t, s.seed)?.what === 'homer' ? 'HOME RUN!' : runs(t, s) > 1 ? `${runs(t, s)} RUNS!` : 'RUN!' : 'GOAL!', WIDE / 2, 50, 66 + 6 * Math.sin(chance.since * 9), WIDE - 16, flash ? '#ffffff' : by, 900);
    write(`${chance.home ? s.home : s.away}  ${home} - ${away}`, WIDE / 2, 106, 24, WIDE - 24, flash ? '#ffffff' : by);
    return;
  }
  if (s.sport === 'baseball') return innings(c, s, t, write);
  write(clockAt(s), WIDE / 2, 17, 22, WIDE - 20, '#ffd76a');
  for (const [name, colour, x] of [[s.home, HOME, 6], [s.away, AWAY, WIDE - 78]] as const) {
    c.fillStyle = colour; c.fillRect(x, 34, 72, 62);
    c.fillStyle = 'rgba(255,255,255,.18)'; for (let k = 0; k < 3; k++) c.fillRect(x + 8 + k * 22, 34, 11, 62); // their stripes
    write(short(name), x + 36, 66, 32, 66);
    write(name, x + 36, 114, 17, 88, '#dfe7f2', 600);
  }
  write(`${home}-${away}`, WIDE / 2, 66, 60, 108);
}

// Baseball: the inning, the runs, who stands on the bases, and balls, strikes and outs as lamps.
function innings(c: CanvasRenderingContext2D, s: Show, t: number, write: (text: string, x: number, y: number, size: number, most: number, colour?: string) => void): void {
  const { balls, strikes, outs, bases } = countAt(t, s.seed), [home, away] = scoreAt(t, s);
  write(clockAt(s), WIDE / 2, 17, 22, WIDE - 20, '#ffd76a');
  for (const [name, colour, score, y] of [[s.away, AWAY, away, 34], [s.home, HOME, home, 68]] as const) {
    c.fillStyle = colour; c.fillRect(8, y, 156, 30);
    write(name, 66, y + 16, 19, 108); write(String(score), 145, y + 16, 28, 34);
  }
  for (const [base, x, y] of [[1, 236, 66], [2, 218, 48], [3, 200, 66]] as const) { c.fillStyle = bases.includes(base) ? '#ffd76a' : '#33415c'; c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x + 14, y); c.lineTo(x, y + 14); c.lineTo(x - 14, y); c.fill(); }
  for (const [letter, n, most, x, colour] of [['B', balls, 3, 22, '#6fd07c'], ['S', strikes, 2, 112, '#ffd76a'], ['O', outs, 3, 184, '#ff6b57']] as const) {
    write(letter, x, 117, 21, 24);
    for (let i = 0; i < most; i++) { c.fillStyle = i < n ? colour : '#33415c'; c.beginPath(); c.arc(x + 20 + i * 18, 116, 7, 0, 7); c.fill(); }
  }
}
