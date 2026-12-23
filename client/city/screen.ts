// What the big screen of a stadium shows (docs/events.md): the teams, the score and the minute, or who is on stage.
// Painted flat; audience.ts puts it where the screen is.
import { chanceNow, clockAt, scoreAt, type Show } from '../../shared/city/audience.ts';

export const WIDE = 272, HIGH = 134;
const HOME = '#c8503f', AWAY = '#3d6ea8', DARK = '#0b1220', FONT = 'system-ui, sans-serif';
const short = (name: string) => name.replace(/^The /, '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase();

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
    write('GOAL!', WIDE / 2, 50, 66 + 6 * Math.sin(chance.since * 9), WIDE - 16, flash ? '#ffffff' : by, 900);
    write(`${chance.home ? s.home : s.away}  ${home} - ${away}`, WIDE / 2, 106, 24, WIDE - 24, flash ? '#ffffff' : by);
    return;
  }
  write(clockAt(s), WIDE / 2, 17, 22, WIDE - 20, '#ffd76a');
  for (const [name, colour, x] of [[s.home, HOME, 6], [s.away, AWAY, WIDE - 78]] as const) {
    c.fillStyle = colour; c.fillRect(x, 34, 72, 62);
    c.fillStyle = 'rgba(255,255,255,.18)'; for (let k = 0; k < 3; k++) c.fillRect(x + 8 + k * 22, 34, 11, 62); // their stripes
    write(short(name), x + 36, 66, 32, 66);
    write(name, x + 36, 114, 17, 88, '#dfe7f2', 600);
  }
  write(`${home}-${away}`, WIDE / 2, 66, 60, 108);
}
