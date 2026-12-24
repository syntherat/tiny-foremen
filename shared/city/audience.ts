// What goes on inside a stadium (docs/events.md): who sits where, what they do from moment to moment, and the match
// itself. All from the clock and the city's seed: the same for everybody who looks, and nothing is saved. The audience
// and the players go by the same goals.
import { noise } from '../noise.ts';
import { countAt, gameOf, momentAt, runsAt } from './baseball.ts';
import { gridironOf, pointsAt, quarterAt, thrillAt } from './gridiron.ts';
import type { FairKind } from './concert.ts';
import type { FAN_SHOWS, PLAYER_SHOWS, PlayerId } from './folk.ts';
import type { Seat } from './stands.ts';

export type Show = { kind: 'match' | 'concert' | 'fair'; fair?: FairKind; sport?: 'baseball' | 'gridiron'; // no sport: football
   minute: number; length: number; crowd: number; here: number; seed: number; name: string; home: string; away: string }; // minute: since it began, before that less than 0; here: how many of them are in, 0 to 1; name: who plays at a concert; home, away: the teams
export type Doing = { show: keyof typeof FAN_SHOWS; t: number; jump: number }; // t: how far in the move, in rounds; jump: 0 to 1

const FULLEST = 0.97, EMPTIEST = 0.86;
const at = (v: number) => v - Math.floor(v), smooth = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

// Is somebody in this seat? They come and go one by one, the best seats fill first.
export const taken = (i: number, seats: number, s: Show): boolean => noise(i, s.seed, 721) < Math.min(FULLEST, Math.max(EMPTIEST, s.crowd / seats)) * s.here;

// ---------- the match ----------

const SPELL = 75, STEP = 2.5, GOAL = 50, ROAR = 11, OOH = 3; // seconds: from one chance to the next, from pass to pass, when in it the chance comes, how long they cheer for a goal, and stand up for a miss
const inPlay = (minute: number) => minute >= 0 && minute < 47 || minute >= 62 && minute < 109; // two halves
export const playing = ({ kind, minute, sport, seed }: Show): boolean => kind === 'match' && (sport ? minute >= 0 && minute * 60 < (sport === 'baseball' ? gameOf(seed) : gridironOf(seed)).end + 14 : inPlay(minute)); // at the end they walk off

// The chance of this spell: whose it is (home plays towards +x), and whether it goes in: about four in a match.
export function chanceOf(spell: number, seed: number): { home: boolean; goal: boolean } { return { home: noise(spell, seed, 722) < 0.6, goal: noise(spell, seed, 723) < 0.055 && inPlay((spell * SPELL + GOAL) / 60) }; }
// The last chance: seconds since then, and whose it was. t: seconds since the match began, here and below.
export function chanceNow(t: number, s: Show): { home: boolean; goal: boolean; since: number } | undefined {
  if (s.sport) return playing(s) ? (s.sport === 'baseball' ? momentAt : thrillAt)(t, s.seed) : undefined;
  const spell = Math.floor(t / SPELL), since = t - spell * SPELL - GOAL, c = chanceOf(spell, s.seed);
  return playing(s) && since >= 0 && since < (c.goal ? ROAR : OOH) ? { ...c, since } : undefined;
}
export function scoreAt(t: number, s: Show): [home: number, away: number] {
  if (s.sport) return (s.sport === 'baseball' ? runsAt : pointsAt)(t, s.seed);
  const out: [number, number] = [0, 0];
  for (let k = 0; k * SPELL + GOAL <= t && k * SPELL < s.length * 60; k++) { const c = chanceOf(k, s.seed); if (c.goal) out[c.home ? 0 : 1]++; }
  return out;
}
// What the clock on the board says.
export const clockAt = ({ minute: m, length, sport, seed }: Show): string => sport ? (sport === 'baseball' ? inningOf : quarterAt)(m, length, seed) : m < 0 ? 'SOON' : m < 47 ? `${Math.min(45, Math.floor(m) + 1)}'` : m < 62 ? 'HALF TIME' : m < 109 ? `${Math.min(90, Math.floor(m) - 16)}'` : m < length + 60 ? 'FULL TIME' : '';

const ORDER = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH', '9TH'];
function inningOf(m: number, length: number, seed: number): string {
  if (m < 0) return 'SOON';
  const { inning, top, over, pause } = countAt(m * 60, seed);
  return m >= length + 60 ? '' : over ? 'FINAL' : `${pause ? top ? 'MIDDLE' : 'END' : top ? 'TOP' : 'BOTTOM'} ${ORDER[inning - 1]}`;
}

const CLUBS = ['Harbour Gulls', 'Northgate Miners', 'Old Mill Owls', 'Kingsbridge Knights', 'Eastfield Larks', 'Riverside Otters', 'Stonebridge Rams', 'Westport Whalers']; // of baseball
const TEAMS = ['Harbour Sharks', 'Northgate Bears', 'Old Mill Bulls', 'Kingsbridge Lions', 'Eastfield Hawks', 'Riverside Pikes', 'Stonebridge Giants', 'Westport Storm']; // of American football
const VISITORS = ['Harbour Rovers', 'Northgate', 'Old Mill', 'Kingsbridge', 'Eastfield', 'Riverside', 'Stonebridge', 'Westport'], BANDS = ['The Night Ferries', 'Paper Lanterns', 'Static Garden', 'Blue Tram', 'Tin Orchestra', 'Low Tide'];
export const visitorsOf = (seed: number, sport?: Show['sport']): string => (sport === 'baseball' ? CLUBS : sport ? TEAMS : VISITORS)[Math.floor(noise(seed, 5, 734) * VISITORS.length)]!;
export const bandOf = (seed: number): string => BANDS[Math.floor(noise(seed, 6, 735) * BANDS.length)]!;

type P = { x: number; z: number }; // of the pitch, each -1 to 1
function pass(n: number, seed: number): P {
  const every = SPELL / STEP, spell = Math.floor(n / every), k = n - spell * every, c = chanceOf(spell, seed), way = c.home ? 1 : -1, wide = noise(n, seed, 725) * 2 - 1;
  if (k === GOAL / STEP) return { x: way * 0.99, z: (c.goal ? 0.1 : wide > 0 ? 0.3 : -0.3) * (c.goal ? wide : 1) };
  if (k === GOAL / STEP - 1) return { x: way * 0.72, z: wide * 0.5 };
  if (c.goal && k > GOAL / STEP && k <= GOAL / STEP + 4) return { x: 0, z: 0 }; // back to the middle
  return { x: (noise(n, seed, 724) * 2 - 1) * 0.75, z: wide * 0.8 };
}
export function ballAt(t: number, seed: number): P & { up: number } { // up: how high it flies, 0 to 1
  const n = Math.floor(t / STEP), a = pass(n, seed), b = pass(n + 1, seed), u = Math.min(1, (t / STEP - n) * 1.25), k = smooth(u), far = Math.hypot(b.x - a.x, (b.z - a.z) * 0.6);
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, up: far > 0.5 ? Math.sin(Math.PI * k) * Math.min(1, far) : 0 };
}

const PLACES: [number, number][] = [[-0.62, -0.6], [-0.68, -0.2], [-0.68, 0.2], [-0.62, 0.6], [-0.3, -0.45], [-0.36, 0], [-0.3, 0.45], [0.05, -0.6], [0.12, 0], [0.05, 0.6]]; // of who plays towards +x
export type Player = P & { who: PlayerId; way: P; doing: keyof typeof PLAYER_SHOWS };
function stand(i: number, t: number, seed: number): P {
  const ball = ballAt(t - 0.25, seed);
  if (i === 22) return { x: ball.x * 0.75, z: ball.z * 0.6 + 0.22 }; // the referee
  const home = i < 11, k = i % 11, way = home ? 1 : -1;
  if (k === 10) return { x: way * -0.95, z: ball.z * 0.12 };
  const [px, pz] = PLACES[k]!, roam = (salt: number) => { const u = t / 4 + i * 0.37, n = Math.floor(u); return (noise(n, i, salt) + (noise(n + 1, i, salt) - noise(n, i, salt)) * smooth(u - n)) * 2 - 1; };
  const x = way * px + ball.x * 0.36 + roam(726) * 0.09, z = pz * 0.95 + ball.z * 0.22 + roam(727) * 0.1, d = Math.hypot(ball.x - x, (ball.z - z) * 0.6), to = 0.72 * Math.exp(-((d / 0.3) ** 2)); // those near it go for it
  return { x: Math.max(-0.97, Math.min(0.97, x + (ball.x - way * 0.03 - x) * to)), z: Math.max(-0.95, Math.min(0.95, z + (ball.z + (k % 2 ? 0.05 : -0.05) - z) * to)) };
}
export function playersAt(t: number, s: Show): Player[] {
  const goal = chanceNow(t, s);
  return Array.from({ length: 23 }, (_, i) => {
    const p = stand(i, t, s.seed), was = stand(i, t - 0.2, s.seed), way = { x: p.x - was.x, z: p.z - was.z }, home = i < 11, k = i % 11;
    const who: PlayerId = i === 22 ? 'referee' : k === 10 ? 'keeper' : home ? k % 2 ? 'home' : 'home2' : k % 2 ? 'away' : 'away2';
    return { ...p, who, way, doing: goal?.goal && i < 22 && k !== 10 && goal.home === home ? 'cheer' : Math.hypot(way.x * 2, way.z) > 0.008 ? 'run' : 'stand' };
  });
}

// ---------- the audience ----------

const LAP = 12, WAVE = 0.035; // seconds a wave takes round the ground, and how much of it stands at once
// What goes for all of them at this moment: asked once, then doing() for each.
export type Mood = Pick<Show, 'kind'> & { t: number; on: boolean; spell: number; chance: ReturnType<typeof chanceNow>; wave: number }; // wave: where it is round the ground, 0 to 1; -1: there is none
export function moodAt(t: number, s: Show): Mood {
  const on = s.minute >= 0 && s.minute < s.length, spell = Math.floor(t / SPELL), u = t - spell * SPELL - 8;
  return { kind: s.kind, t, on, spell, chance: chanceNow(t, s), wave: on && s.kind === 'match' && u > 0 && u < LAP * 2 && noise(spell, s.seed, 732) < 0.35 ? at(u / LAP) : -1 };
}
export function doing(i: number, seat: Seat, { kind, t, on, spell, chance, wave }: Mood): Doing {
  const own = noise(i, 3, 728), sit: Doing = { show: 'sit', t: at(t * 0.15 + own), jump: 0 };
  const up = (show: 'cheer' | 'dance', pace: number, hop: number): Doing => { const k = at(t * pace + own); return { show, t: k, jump: Math.abs(Math.sin(k * Math.PI * 2)) * hop }; };
  if (kind === 'concert' && on) {
    const what = noise(i, Math.floor(t / 9 + own), 729), beat = Math.abs(Math.sin(t * Math.PI * 2)); // nearly all on their feet, to the same beat
    return what < 0.6 ? { show: 'dance', t: at(t + own * 0.2), jump: beat * 0.5 } : what < 0.82 ? { show: 'cheer', t: at(t), jump: beat } : { show: 'clap', t: at(t * 2), jump: 0 };
  }
  if (chance && chance.home === seat.away) return sit; // the others' chance
  if (chance?.goal) {
    const { since } = chance;
    if (since >= ROAR - 5 * noise(i, spell, 730)) return { show: 'clap', t: at(t * 2.2 + own), jump: 0 };
    if (since > own * 0.9) return noise(i, spell, 731) < 0.75 ? up('cheer', 1.6, 1) : up('dance', 1.2, 0.6);
  } else if (chance && own < 0.7) return { show: 'cheer', t: 0.25, jump: 0.4 * Math.sin(chance.since / OOH * Math.PI) }; // so close
  if (wave >= 0) { const off = at(wave - seat.round + 0.5) - 0.5; if (Math.abs(off) < WAVE) return { show: 'cheer', t: 0.25, jump: 0.5 * Math.cos(off / WAVE * Math.PI / 2) }; }
  const what = noise(i, Math.floor(t / 7 + own), 733), lively = !on ? 0.3 : seat.away ? 3 : 1; // the visitors sing the most
  if (what < 0.045 * lively) return up('cheer', 1, 0.7);
  if (what < 0.1 * lively) return up('dance', 0.9, 0.3);
  if (what < 0.1 * lively + 0.14) return { show: 'clap', t: at(t * 2 + own), jump: 0 };
  return sit;
}
