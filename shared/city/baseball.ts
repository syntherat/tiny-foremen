// A game of baseball (docs/events.md): every pitch of nine innings, worked out once from the seed, and from that where
// everybody is at any moment. Nothing is saved. Places here are cells from home plate: x along the line to third
// base, z along the line to first; at the end they become -1 to 1 of the pitch, as in audience.ts.
import { noise } from '../noise.ts';
import type { BALL_SHOWS, BallId } from './folk.ts';
import { BOWLS, DIAMOND as S, homeOf } from './stands.ts';

type P = { x: number; z: number };
type Hit = 'out' | 'ground' | 'single' | 'double' | 'triple' | 'homer'; // out: caught in the air; ground: thrown out at first base
type Runner = { from: number; to: number; out?: true }; //                  bases: 0 the batter at home plate, 1 to 3, 4 home again
export type Pitch = {
  half: number; //               0: the visitors bat first, 1: the home team, and so on
  at: number; balls: number; strikes: number; outs: number; score: [home: number, away: number]; // when, in seconds, and how it stood before
  what: 'ball' | 'strike' | 'foul' | 'hit'; hit?: Hit; to: P; // to: where the ball comes down
  walk?: true; struck?: true; fresh: boolean; //                 fresh: a new batter
  runners: Runner[]; runs: number;
};
type Game = { pitches: Pitch[]; halves: { from: number; to: number }[]; pace: number; end: number; score: [number, number] };

const END = 115 * 60, INTRO = 14, BREAK = 60, LEAST = 18; // seconds: when it is over, before the first pitch, between halves, and the least from pitch to pitch
const THROW = 4, FLY = 0.55, LEG = 2.4, HOLD = 0.5; //      in a pitch: when it is thrown, how long it flies; from base to base; how long a fielder has the ball
const MET = THROW + FLY; //                                  when it meets the bat
const BASES: P[] = [{ x: 0, z: 0 }, { x: 0, z: S }, { x: S, z: S }, { x: S, z: 0 }, { x: 0, z: 0 }];
const MOUND: P = { x: S / 2, z: S / 2 }, CATCHER: P = { x: -0.17, z: -0.17 }, BATTER: P = { x: 0.09, z: -0.09 };
const DUGOUT: [home: P, away: P] = [{ x: -0.5, z: 1.5 }, { x: 1.5, z: -0.5 }];
// Pitcher, catcher, first, second, short stop, third, right, centre and left field.
const FIELD: P[] = [MOUND, CATCHER, { x: 0.22, z: S * 1.1 }, { x: S * 0.68, z: S * 1.24 }, { x: S * 1.24, z: S * 0.68 }, { x: S * 1.1, z: 0.22 }, { x: 1.25, z: 3.6 }, { x: 2.75, z: 2.75 }, { x: 3.6, z: 1.25 }];

const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const mix = (a: P, b: P, k: number): P => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
const far = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
const polar = (r: number, a: number): P => ({ x: Math.cos(a) * r, z: Math.sin(a) * r });

function play(seed: number): Game {
  for (let go = 0; ; go++) {
    let n = 0;
    const roll = () => noise(n++, seed + go * 7919, 741), pitches: Pitch[] = [], score: [number, number] = [0, 0], starts: number[] = [];
    let half = 0;
    for (; half < 18; half++) {
      if (half === 17 && score[0] > score[1]) break; // the home team needn't bat again
      starts.push(pitches.length);
      const side = half % 2 ? 0 : 1;
      let outs = 0, balls = 0, strikes = 0, fresh = true, on: number[] = []; // on: the bases somebody stands on
      while (outs < 3 && !(half === 17 && score[0] > score[1])) {
        const p: Pitch = { half, at: 0, balls, strikes, outs, score: [...score], what: 'ball', to: CATCHER, fresh, runners: [], runs: 0 }, r = roll();
        fresh = false;
        const move = (by: (base: number) => number) => { p.runners = [...on, 0].map(from => ({ from, to: Math.min(4, by(from)) })); };
        if (r < 0.36) { if (++balls === 4) { p.walk = true; move(b => [...Array(b).keys()].every(k => !k || on.includes(k)) ? b + 1 : b); } } // pushed on only where the bases behind are full
        else if (r < 0.63) { p.what = 'strike'; if (++strikes === 3) { p.struck = true; outs++; } }
        else if (r < 0.79) { p.what = 'foul'; strikes = Math.min(2, strikes + 1); p.to = polar(3 + roll(), roll() < 0.5 ? -0.75 : Math.PI / 2 + 0.75); }
        else {
          const h = roll(), wide = 0.12 + roll() * (Math.PI / 2 - 0.24), deep = roll();
          p.what = 'hit';
          p.hit = h < 0.36 ? 'out' : h < 0.68 ? 'ground' : h < 0.89 ? 'single' : h < 0.955 ? 'double' : h < 0.965 ? 'triple' : 'homer';
          p.to = polar({ out: 1.9 + deep * 2.5, ground: 1.7 + deep * 0.5, single: 2.7 + deep * 0.9, double: 4.1 + deep * 0.5, triple: 4.65, homer: 5.45 + deep * 0.3 }[p.hit], p.hit === 'triple' ? wide < 0.8 ? 0.2 : 1.37 : wide);
          if (p.hit === 'out') outs++;
          else if (p.hit === 'ground') { outs++; if (outs < 3) move(b => b + 1); else p.runners = [{ from: 0, to: 1 }]; p.runners.find(q => q.from === 0)!.out = true; }
          else { const bases = { single: 1, double: 2, triple: 3, homer: 4 }[p.hit]; move(b => b + bases); }
        }
        if (p.runners.length) on = p.runners.filter(q => !q.out && q.to < 4).map(q => q.to).sort((a, b) => b - a);
        p.runs = p.runners.filter(q => q.to === 4 && !q.out).length;
        score[side] += p.runs;
        if (p.walk || p.struck || p.hit) { balls = strikes = 0; fresh = true; }
        pitches.push(p);
      }
    }
    // Spread over the time there is. No draws, and never so many pitches that a runner couldn't get round in time.
    const pace = (END - INTRO - BREAK * (half - 1)) / pitches.length;
    if (score[0] === score[1] || pace < LEAST) continue;
    let t = 0;
    const halves = starts.map((first, h) => { const from = t += h ? BREAK : INTRO, to = starts[h + 1] ?? pitches.length; for (let i = first; i < to; i++) { pitches[i]!.at = t; t += pace; } return { from, to: t }; });
    return { pitches, halves, pace, end: t, score };
  }
}
const known = new Map<number, Game>();
export function gameOf(seed: number): Game {
  let g = known.get(seed);
  if (!g) { if (known.size > 20) known.clear(); known.set(seed, g = play(seed)); }
  return g;
}

// The pitch of this moment, or the last one before a break; undefined before the first. t: seconds since the start.
export function pitchAt(t: number, seed: number): Pitch | undefined {
  const { pitches } = gameOf(seed);
  let a = 0, b = pitches.length;
  while (a < b) { const m = (a + b) >> 1; if (pitches[m]!.at <= t) a = m + 1; else b = m; }
  return pitches[a - 1];
}

const flight = ({ hit, to }: Pitch) => hit === 'ground' ? 0.9 : hit === 'homer' ? 3 : 1.2 + far(to, BASES[0]!) * 0.3; // seconds
const counts = (p: Pitch) => p.hit === 'homer' ? MET + 2.6 : MET + (p.walk ? 1 : LEG * 1.4); // when a run is on the board

export function runsAt(t: number, seed: number): [home: number, away: number] {
  const p = pitchAt(t, seed);
  if (!p) return [0, 0];
  const now = t - p.at >= counts(p) ? p.runs : 0;
  return p.half % 2 ? [p.score[0] + now, p.score[1]] : [p.score[0], p.score[1] + now];
}
// What the board says: the inning, and balls, strikes, outs and the bases with somebody on.
export function countAt(t: number, seed: number): { inning: number; top: boolean; balls: number; strikes: number; outs: number; bases: number[]; over: boolean; pause: boolean } {
  const g = gameOf(seed), p = pitchAt(t, seed) ?? g.pitches[0]!, i = g.pitches.indexOf(p), done = t - p.at > MET + 1, next = done ? g.pitches[i + 1] : p, same = next?.half === p.half ? next : undefined;
  const outs = same ? same.outs : p.outs + (p.struck || p.hit === 'out' || p.hit === 'ground' ? 1 : 0);
  return { inning: Math.floor(p.half / 2) + 1, top: p.half % 2 === 0, balls: same?.balls ?? 0, strikes: same?.strikes ?? 0, outs, bases: same ? standing(g, g.pitches.indexOf(same)) : [], over: t >= g.end, pause: t >= g.halves[p.half]!.to };
}
// Who stands on a base when this pitch is thrown.
function standing(g: Game, i: number): number[] {
  for (let k = i - 1; k >= 0 && g.pitches[k]!.half === g.pitches[i]!.half; k--) { const p = g.pitches[k]!; if (p.runners.length) return p.runners.filter(r => !r.out && r.to < 4).map(r => r.to); }
  return [];
}

// Something to stand up for: a hit, or runs. home: whose it is.
const ROAR = 11, RISE = 3;
export function momentAt(t: number, seed: number): { home: boolean; goal: boolean; since: number; what: Hit | 'walk' } | undefined {
  const p = pitchAt(t, seed);
  if (!p || p.what !== 'hit' && !p.runs) return undefined;
  const out = p.hit === 'out' || p.hit === 'ground', since = t - p.at - (p.runs ? counts(p) : MET + 0.3);
  return since >= 0 && since < (p.runs ? ROAR : RISE) ? { home: p.runs || !out ? p.half % 2 === 1 : p.half % 2 === 0, goal: p.runs > 0, since, what: p.hit ?? 'walk' } : undefined; // an out is a joy for who is in the field
}

// ---------- where everybody is ----------

// Along these places, each reached at its time.
function along(stops: [at: number, p: P][], t: number): P {
  if (t <= stops[0]![0]) return stops[0]![1];
  for (let i = 1; i < stops.length; i++) { const [a, p] = stops[i - 1]!, [b, q] = stops[i]!; if (t < b) return mix(p, q, i === 1 || i === stops.length - 1 ? ease((t - a) / (b - a)) : (t - a) / (b - a)); }
  return stops.at(-1)![1];
}
const chaser = (p: Pitch): number => { let best = 0, least = Infinity; FIELD.forEach((f, i) => { const d = i === 1 || i === 0 && p.hit !== 'ground' ? Infinity : far(f, p.to); if (d < least) { least = d; best = i; } }); return best; };
const target = (p: Pitch, who: number): number => p.hit === 'ground' || p.hit === 'out' ? 2 : who === 3 ? 4 : 3; // who the ball is thrown to: at first base, or at second

type At = P & { up: number };
function ballIn(p: Pitch, u: number): At | undefined {
  const low = (q: P, up = 0.12): At => ({ ...q, up }), hand = low(MOUND);
  const fly = (a: At, b: At, from: number, long: number, high: number): At => { const k = Math.min(1, Math.max(0, (u - from) / long)); return { ...mix(a, b, k), up: a.up + (b.up - a.up) * k + 4 * high * k * (1 - k) }; };
  if (u < THROW) return hand;
  if (u < MET) return fly(hand, low(p.what === 'ball' || p.what === 'strike' ? CATCHER : BASES[0]!), THROW, FLY, 0.02);
  if (p.what === 'ball' || p.what === 'strike') return u < MET + 1.4 ? low(CATCHER) : fly(low(CATCHER), hand, MET + 1.4, 0.8, 0.12);
  if (p.what === 'foul') return u < MET + 1.8 ? fly(low(BASES[0]!), low(p.to, 1), MET, 1.8, 1.4) : u > MET + 5 ? hand : undefined; // gone: a new one
  const F = flight(p), landed = MET + F;
  if (p.hit === 'homer') return u < landed ? fly(low(BASES[0]!), low(p.to, 0.6), MET, F, 1.7) : u > landed + 8 ? hand : undefined;
  if (u < landed) return fly(low(BASES[0]!), low(p.to, p.hit === 'out' ? 0.14 : 0.02), MET, F, p.hit === 'ground' ? 0.03 : p.hit === 'out' ? 1 : 0.4);
  const who = chaser(p), base = target(p, who), rest = p.hit === 'out' || p.hit === 'ground' ? HOLD : 1.1, thrown = landed + rest, at = low(BASES[base === 2 ? 1 : 2]!);
  if (u < thrown) return low(p.to, 0.1);
  return u < thrown + 1.2 ? fly(low(p.to, 0.1), at, thrown, 0.9, 0.1) : fly(at, hand, thrown + 1.2, 0.9, 0.12);
}
const pitchWas = (t: number, seed: number) => { const g = gameOf(seed), p = pitchAt(t, seed); return p && t < g.halves[p.half]!.to ? p : undefined; };

export type Ballplayer = P & { who: BallId; way: P; doing: keyof typeof BALL_SHOWS; t?: number }; // way: where they face or run; t: how far in the move, where it isn't just the clock
const { pitch } = BOWLS.ballpark0!, plate = homeOf(BOWLS.ballpark0 as Parameters<typeof homeOf>[0]);
const onPitch = ({ x, z }: P): P => ({ x: (plate.x + x) * 2 / pitch.w, z: (plate.z + z) * 2 / pitch.d });
export function baseballAt(t: number, seed: number): P & { up: number; hidden: boolean } { // up: in cells
  const p = pitchWas(t, seed), b = p && ballIn(p, t - p.at);
  return b ? { ...onPitch(b), up: b.up, hidden: false } : { ...onPitch(MOUND), up: 0.12, hidden: true };
}

// Where each is: the nine in the field, two umpires, then who bats and who runs. key: the same one from moment to moment.
type One = { key: string; side: 'home' | 'away' | 'umpire'; at: P; look?: P; doing?: 'pitch' | 'swing' | 'crouch' | 'cheer'; t?: number };
function everybody(t: number, seed: number): One[] {
  const g = gameOf(seed), last = pitchAt(t, seed), p = pitchWas(t, seed), out: One[] = [];
  const fielding = (half: number) => half % 2 ? 1 : 0, sides = ['home', 'away'] as const; // the visitors bat first, so the home team is in the field
  const half = p?.half ?? (last ? last.half + 1 : 0), begun = g.halves[half]?.from, over = last && !p ? t - g.halves[last.half]!.to : undefined;
  out.push({ key: 'u0', side: 'umpire', at: { x: -0.33, z: -0.33 }, look: MOUND }, { key: 'u1', side: 'umpire', at: { x: -0.22, z: S * 0.86 }, look: MOUND });
  if (!p) {
    // Between two halves: one team walks off, the other comes on.
    if (last && over! < 12) { const side = fielding(last.half); FIELD.forEach((f, i) => out.push({ key: `f${last.half}-${i}`, side: sides[side]!, at: mix(f, DUGOUT[side]!, ease((over! - i * 0.3) / 9)) })); }
    if (begun !== undefined && begun - t < 12) { const side = fielding(half); FIELD.forEach((f, i) => out.push({ key: `f${half}-${i}`, side: sides[side]!, at: mix(DUGOUT[side]!, f, ease((12 - (begun - t) - i * 0.25) / 9)), look: BASES[0]! })); }
    return out;
  }
  const u = t - p.at, side = fielding(p.half), field = sides[side]!, bat = sides[1 - side]!, bench = DUGOUT[1 - side]!, i = g.pitches.indexOf(p), ball = ballIn(p, u) ?? { ...MOUND, up: 0 };
  const caught = p.hit && p.hit !== 'homer' ? chaser(p) : -1, base = caught >= 0 ? target(p, caught) : -1, F = p.hit ? flight(p) : 0, back = MET + F + 3.4;
  FIELD.forEach((f, k) => {
    const goes = k === caught ? p.to : k === base ? BASES[base === 2 ? 1 : 2]! : p.what === 'hit' && k > 1 ? mix(f, p.to, 0.12) : undefined;
    const at = goes ? along([[MET + 0.2, f], [MET + Math.max(0.9, F), goes], [back, goes], [back + 3.5, f]], u) : f;
    const threw = k === 0 && u > THROW - 1.1 && u < THROW + 0.4 ? { doing: 'pitch' as const, t: (u - THROW + 1.1) / 1.5 } : k === caught && u > MET + F && u < MET + F + 1.5 ? { doing: 'pitch' as const, t: (u - MET - F) / 1.5 } : {};
    out.push({ key: `f${p.half}-${k}`, side: field, at, look: k === 0 && u < MET ? BASES[0]! : k === 1 && u < MET ? MOUND : ball, ...(k === 1 && u < MET + 1.4 ? { doing: 'crouch' as const } : threw) });
  });
  // Who stood on a base at the start of it, and the batter: they run, or stay.
  const on = standing(g, i), GO = p.walk ? MET + 0.8 : MET + 0.25, leg = p.walk ? LEG * 1.4 : LEG;
  for (const from of [...on, 0]) {
    const r = p.runners.find(q => q.from === from), key = `r${p.half}-${i}-${from}`, start = from ? BASES[from]! : BATTER, stops: [number, P][] = [];
    if (!from) stops.push(...(p.fresh ? [[0, bench], [3, BATTER]] as [number, P][] : [[0, BATTER]] as [number, P][])); else stops.push([0, start]);
    const lastOne = i === g.pitches.length - 1 || g.pitches[i + 1]!.half !== p.half; // then they all go in
    if (r && r.to !== from) { stops.push([GO, start]); for (let b = from + 1; b <= r.to; b++) stops.push([GO + (b - from) * leg, BASES[b]!]); }
    let gone = Infinity;
    const free = r && r.to !== from ? GO + (r.to - from) * leg : MET + 1.2, leaves = !from && (p.struck || p.hit === 'out') || r?.out || r?.to === 4 || lastOne;
    if (leaves) { const start = Math.min(free + 0.3, g.pace - 2.6); if (!(r && r.to !== from)) stops.push([start, from ? BASES[from]! : BATTER]); gone = Math.min(g.pace, start + 4); stops.push([gone, bench]); }
    if (u >= gone) continue;
    const at = along(stops, u), swings = !from && p.what !== 'ball' && u > THROW - 0.1 && u < MET + 0.35, up = !from && u > (p.fresh ? 3 : 0) && u < GO && !(leaves && u > free + 0.3);
    out.push({ key, side: bat, at, look: MOUND, ...(up ? { doing: 'swing' as const, t: swings ? Math.min(0.99, (u - THROW + 0.1) / 1) : 0 } : r?.to === 4 && !r.out && u > free - 1 ? { doing: 'cheer' as const } : {}) });
  }
  return out;
}
export function ballplayersAt(t: number, seed: number): Ballplayer[] {
  const was = new Map(everybody(t - 0.15, seed).map(o => [o.key, o.at]));
  return everybody(t, seed).map(({ key, side, at, look, doing, t: k }, i) => {
    const before = was.get(key) ?? at, runs = far(at, before) > 0.012, way = runs || !look ? { x: at.x - before.x, z: at.z - before.z } : { x: look.x - at.x, z: look.z - at.z };
    return { ...onPitch(at), who: side === 'umpire' ? side : i % 2 ? side : `${side}2`, way, doing: runs && doing !== 'cheer' ? 'run' : doing ?? 'stand', ...(k === undefined || runs ? {} : { t: k }) };
  });
}
