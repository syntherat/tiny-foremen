// A game of American football (docs/events.md): every play of two halves, worked out once from the seed, and from
// that where everybody is at any moment. Nothing is saved. Places here are yards from the middle of the field: x along
// it, z across; at the end they become -1 to 1 of the pitch, as in audience.ts. The home team always plays towards +x.
import { noise } from '../noise.ts';
import type { GRID_SHOWS, GridId } from './folk.ts';
import { BOWLS, YARD } from './stands.ts';

type P = { x: number; z: number };
type Kind = 'kickoff' | 'run' | 'pass' | 'incomplete' | 'sack' | 'interception' | 'punt' | 'goal' | 'extra';
export type Play = {
  half: number; at: number; quarter: number; left: number; //      when, in seconds; left: on the clock of that quarter
  home: boolean; kind: Kind; spot: number; to: number; // home: who has the ball, or kicks it; spot, to: yards from the home team's goal line, where it begins and where the ball ends up
  down: number; togo: number; score: [home: number, away: number]; points: number; lane: number; // points: for who has the ball; lane: -1 to 1
};
type Game = { plays: Play[]; halves: { from: number; to: number }[]; pace: number; end: number; score: [number, number] };

const END = 115 * 60, INTRO = 16, BREAK = 720, PLAYS = 88; // seconds: when it is over, before the kickoff, at half time; and plays in a half
const TAIL = 12; //                                           the ball is in play in the last seconds of a play's turn, these at most
const SPEED = 7.5, SIDE = 30.5; //                            yards a second; and how far out the benches are

const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const mix = (a: P, b: P, k: number): P => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
const far = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
const inside = (v: number, most: number) => Math.max(-most, Math.min(most, v));

function play(seed: number): Game {
  for (let go = 0; ; go++) {
    let n = 0;
    const roll = () => noise(n++, seed + go * 7919, 751), plays: Play[] = [], score: [number, number] = [0, 0], starts: number[] = [];
    for (let half = 0; half < 2; half++) {
      starts.push(plays.length);
      let home = half === 0, next: 'kickoff' | 'extra' | 'down' = 'kickoff', spot = 0, down = 1, togo = 10;
      for (let i = 0; i < PLAYS || next === 'extra'; i++) {
        const way = home ? 1 : -1, p: Play = { half, at: 0, quarter: 0, left: 0, home, kind: 'run', spot, to: spot, down: 0, togo: 0, score: [...score], points: 0, lane: roll() * 2 - 1 };
        plays.push(p);
        const turnOver = (at: number) => { home = !home; spot = Math.max(1, Math.min(99, at)); down = 1; togo = 10; next = 'down'; };
        if (next === 'kickoff') { p.kind = 'kickoff'; p.spot = home ? 35 : 65; p.to = Math.round(home ? 82 - roll() * 22 : 18 + roll() * 22); turnOver(p.to); continue; }
        if (next === 'extra') { p.kind = 'extra'; p.spot = home ? 85 : 15; p.to = home ? 100 : 0; p.points = roll() < 0.94 ? 1 : 0; score[home ? 0 : 1] += p.points; next = 'kickoff'; continue; }
        const goal = home ? 100 - spot : spot, r = roll(), much = roll();
        p.down = down; p.togo = Math.min(togo, goal);
        if (down === 4 && goal <= 36) { p.kind = 'goal'; p.points = r < 0.98 - goal * 0.011 ? 3 : 0; p.to = home ? 100 : 0; if (p.points) { score[home ? 0 : 1] += 3; next = 'kickoff'; } else turnOver(spot); continue; }
        if (down === 4 && !(togo <= 2 && goal < 55 && r < 0.4)) { p.kind = 'punt'; const long = Math.min(goal - 8, 34 + much * 14); p.to = Math.round(spot + way * Math.max(5, long)); turnOver(p.to); continue; }
        let gain = 0;
        if (r < 0.43) gain = Math.round(much ** 2.4 * 17 - 1);
        else if (r < 0.78) { p.kind = 'pass'; gain = Math.round(3 + much ** 2.6 * 34); }
        else if (r < 0.95) p.kind = 'incomplete';
        else if (r < 0.98) { p.kind = 'sack'; gain = -Math.round(4 + much * 4); }
        else { p.kind = 'interception'; p.to = Math.max(2, Math.min(98, Math.round(spot + way * (6 + much * 14)))); turnOver(p.to); continue; }
        if (gain >= goal) { p.points = 6; p.to = home ? 104 : -4; score[home ? 0 : 1] += 6; next = 'extra'; continue; }
        p.to = spot = Math.max(1, Math.min(99, spot + way * gain));
        togo -= gain; down++;
        if (togo <= 0) { down = 1; togo = 10; } else if (down > 4) turnOver(spot);
      }
    }
    if (score[0] === score[1]) continue; // no draws
    const pace = (END - INTRO - BREAK) / plays.length, halves: Game['halves'] = [];
    let t = INTRO;
    starts.forEach((first, h) => {
      const from = t, to = starts[h + 1] ?? plays.length;
      for (let i = first; i < to; i++) { const k = (i - first) / (to - first) * 2; Object.assign(plays[i]!, { at: t, quarter: h * 2 + (k < 1 ? 1 : 2), left: Math.round((1 - k % 1) * 900) }); t += pace; }
      halves.push({ from, to: t });
      t += BREAK;
    });
    return { plays, halves, pace, end: halves[1]!.to, score };
  }
}
const known = new Map<number, Game>();
export function gridironOf(seed: number): Game {
  let g = known.get(seed);
  if (!g) { if (known.size > 20) known.clear(); known.set(seed, g = play(seed)); }
  return g;
}
// The play of this moment, or the last one before a break; undefined before the first. t: seconds since the start.
export function playAt(t: number, seed: number): Play | undefined {
  const { plays } = gridironOf(seed);
  let a = 0, b = plays.length;
  while (a < b) { const m = (a + b) >> 1; if (plays[m]!.at <= t) a = m + 1; else b = m; }
  return plays[a - 1];
}

// ---------- one play ----------

// Times count from the snap, or from the kick at a kickoff.
const KICKED = { goal: 1.3, extra: 1.3, punt: 1.6, kickoff: 0 } as const, THROWN = 2.1;
const isKick = (k: Kind): k is keyof typeof KICKED => k in KICKED;
type Made = { line: P[]; paths: [at: number, p: P][][]; over: number; ball: (v: number) => P & { up: number }; carrier: number }; // of the 22: those with the ball first, then the others; over: when it ends; carrier: who has the ball then, or -1
const OFFENCE: [back: number, z: number][] = [[-5, 0], [-7.5, 1.8], [-1, -5.4], [-1, -2.7], [-1, 0], [-1, 2.7], [-1, 5.4], [-1, 8.1], [-1, -21], [-1, 21], [-2.4, -14]]; // quarterback, runner, the line, tight end, receivers
const DEFENCE: [ahead: number, z: number][] = [[1.4, -4.2], [1.4, -1.4], [1.4, 1.4], [1.4, 4.2], [5, -6], [5, 0.6], [5, 6.5], [6, -21], [6, 21], [13, -9], [13, 9]];
const onPath = (path: [number, P][], v: number): P => {
  if (v <= path[0]![0]) return path[0]![1];
  for (let i = 1; i < path.length; i++) { const [a, p] = path[i - 1]!, [b, q] = path[i]!; if (v < b) return mix(p, q, (v - a) / (b - a)); }
  return path.at(-1)![1];
};

const madeOf = new WeakMap<Play, Made>();
function made(p: Play): Made {
  const had = madeOf.get(p);
  if (had) return had;
  const d = p.home ? 1 : -1, b = p.spot - 50, end = p.to - 50, at = (ahead: number, z: number): P => ({ x: b + d * ahead, z });
  let line: P[], over: number, carrier = -1, ball: Made['ball'];
  const fly = (from: P, to: P, t0: number, long: number, high: number, v: number, up = 0.1) => { const k = Math.min(1, Math.max(0, (v - t0) / long)); return { ...mix(from, to, k), up: up + 4 * high * k * (1 - k) }; };
  const paths: [number, P][][] = [], stay = (i: number) => paths[i] ??= [[0, line[i]!]];
  if (p.kind === 'kickoff') line = [at(-7, 1), ...Array.from({ length: 10 }, (_, i) => at(-1, (i - 4.5) * 4.8)), ...Array.from({ length: 5 }, (_, i) => at(14, (i - 2) * 8)), ...Array.from({ length: 4 }, (_, i) => at(32, (i - 1.5) * 11)), at(56, p.lane * 12), at(44, -p.lane * 9)];
  else if (p.kind === 'goal' || p.kind === 'extra') line = [at(-8.5, -1.6), at(-7, 0.6), ...Array.from({ length: 9 }, (_, i) => at(-1, (i - 4) * 2.5)), ...Array.from({ length: 8 }, (_, i) => at(1.4, (i - 3.5) * 2.5)), at(6, -5), at(6, 5), at(9, 0)];
  else { line = [...OFFENCE.map(([a, z]) => at(a, z)), ...DEFENCE.map(([a, z]) => at(a, z))]; if (p.kind === 'punt') { line[0] = at(-13, 0); line[1] = at(-5, 3); line[20] = { x: end + d * 5, z: p.lane * 14 }; } }
  line = line.map(q => ({ x: inside(q.x, 59), z: q.z }));
  const run = (from: P, to: P) => Math.min(6.5, Math.max(0.6, far(from, to) / SPEED));
  const goal: P = { x: end, z: p.lane * (isKick(p.kind) ? 15 : 9) };
  if (p.kind === 'kickoff' || p.kind === 'punt') {
    const kick = KICKED[p.kind], long = 3.4, catcher = p.kind === 'punt' ? 20 : 20, got = line[catcher]!, foot = p.kind === 'punt' ? line[0]! : at(0, 0);
    over = kick + long + run(got, goal); carrier = catcher;
    if (p.kind === 'kickoff') paths[0] = [[-1.2, line[0]!], [0, at(-0.5, 0)]];
    paths[catcher] = [[kick + long, got], [over, goal]];
    ball = v => v < kick ? p.kind === 'punt' ? { ...fly(at(0, 0), line[0]!, 0, 0.5, 0.05, v) } : { ...at(0, 0), up: 0.02 } : v < kick + long ? fly(foot, got, kick, long, 0.8, v) : { ...onPath(paths[catcher]!, v), up: 0.1 };
  } else if (isKick(p.kind)) {
    const kick = KICKED[p.kind], posts: P = { x: d * 62, z: p.points ? p.lane * 1.8 : p.lane > 0 ? 7 : -7 };
    over = kick + 1.7;
    paths[0] = [[0.3, line[0]!], [kick, at(-7.3, 0)]];
    ball = v => v < kick ? { ...fly(at(0, 0), at(-7, 0), 0, 0.5, 0.03, v, 0.04) } : fly(at(-7, 0), posts, kick, 1.7, 0.3, v, 0.04 + 0.42 * Math.min(1, (v - kick) / 1.7));
  } else if (p.kind === 'run') {
    const hole = at(0.5, p.lane * 4);
    carrier = 1; over = 1.4 + run(hole, goal);
    paths[1] = [[0.3, line[1]!], [1.4, hole], [over, goal]];
    ball = v => v < 0.7 ? fly(at(0, 0), line[0]!, 0, 0.25, 0, v) : v < 0.95 ? fly(line[0]!, onPath(paths[1]!, 0.95), 0.7, 0.25, 0, v) : { ...onPath(paths[1]!, v), up: 0.1 };
  } else if (p.kind === 'sack') {
    goal.z = p.lane * 3; carrier = 0; over = 2.6;
    paths[0] = [[0.2, line[0]!], [over, goal]];
    ball = v => v < 0.25 ? fly(at(0, 0), line[0]!, 0, 0.25, 0, v) : { ...onPath(paths[0]!, v), up: 0.1 };
  } else {
    // A pass: he drops back, one runs free, and it is caught there, or it isn't.
    const got = p.kind === 'interception', to = [8, 9, 10, 7][Math.floor((p.lane + 1) * 1.999)]!, gain = Math.abs(p.to - p.spot), air = got ? gain : p.kind === 'pass' ? Math.max(1, gain * 0.7) : 14, spot: P = { x: inside(b + d * air, 58), z: line[to]!.z * 0.72 }, back = at(-8, 0), long = 0.55 + far(back, spot) / 32, lands = THROWN + long;
    goal.z = spot.z * 0.9;
    paths[0] = [[0.2, line[0]!], [1.6, back]];
    paths[to] = [[0, line[to]!], [lands, got ? { x: spot.x - d * 1.8, z: spot.z } : spot]];
    over = lands + (p.kind === 'pass' ? run(spot, goal) : 0.7);
    if (p.kind === 'pass') { carrier = to; paths[to]!.push([over, goal]); }
    if (got) { carrier = 11 + (to === 9 ? 8 : 7); paths[carrier] = [[0, line[carrier]!], [lands, spot]]; }
    ball = v => v < THROWN ? v < 0.25 ? fly(at(0, 0), line[0]!, 0, 0.25, 0, v) : { ...onPath(paths[0]!, v), up: 0.12 } : v < lands ? fly(back, spot, THROWN, long, 0.12 + long * 0.1, v, 0.12) : carrier >= 0 ? { ...onPath(paths[carrier]!, v), up: 0.1 } : { ...spot, up: Math.max(0.02, 0.1 - (v - lands) * 0.3) };
  }
  // The others: the line pushes, receivers run their way, and whoever is after the ball goes where it ends.
  const chasing = carrier >= 11 ? (i: number) => i < 11 : (i: number) => i >= 11;
  for (let i = 0; i < 22; i++) {
    if (paths[i]) continue;
    const from = line[i]!, k = i % 11;
    let to: P;
    if (p.kind === 'goal' || p.kind === 'extra') to = { x: from.x + (i > 10 ? -d * 0.4 : d * 0.3), z: from.z };
    else if (chasing(i) && carrier >= 0) { const a = k * 2.4 + 0.5, r = 1.9 + (k % 4) * 1.5; to = { x: goal.x + Math.cos(a) * r, z: goal.z + Math.sin(a) * r }; }
    else if (isKick(p.kind) || carrier >= 11) to = { x: from.x + (goal.x - from.x) * 0.55, z: from.z * 0.8 };
    else to = { x: from.x + d * (k >= 2 && k <= 6 ? 1.6 : i > 10 ? 2 : 11), z: from.z * 0.9 };
    const s = Math.min(1, SPEED * 0.92 * over / Math.max(0.01, far(from, to))), stop = mix(from, to, s);
    paths[i] = [[0, from], [over, { x: inside(stop.x, 59), z: inside(stop.z, 26) }]];
  }
  for (let i = 0; i < 22; i++) stay(i);
  const out = { line, paths, over, ball, carrier };
  madeOf.set(p, out);
  return out;
}

const tailOf = (p: Play) => Math.min(TAIL, made(p).over + 3.5); // a short play begins later, rather than leave them standing about
const overAt = (p: Play, pace: number) => p.at + pace - tailOf(p) + made(p).over;
export function pointsAt(t: number, seed: number): [home: number, away: number] {
  const p = playAt(t, seed);
  if (!p) return [0, 0];
  const now = t >= overAt(p, gridironOf(seed).pace) ? p.points : 0;
  return [p.score[0] + (p.home ? now : 0), p.score[1] + (p.home ? 0 : now)];
}
// Something to stand up for: points, a long run, or the ball won. home: whose joy it is.
const ROAR = 11, RISE = 3.5;
export function thrillAt(t: number, seed: number): { home: boolean; goal: boolean; since: number; what: 'touchdown' | 'goal' | 'extra' | 'play' } | undefined {
  const { plays, pace } = gridironOf(seed), now = playAt(t, seed);
  if (!now) return undefined;
  for (const p of [now, plays[plays.indexOf(now) - 1]]) {
    if (!p) continue;
    const since = t - overAt(p, pace), won = p.kind === 'sack' || p.kind === 'interception', long = (p.to - p.spot) * (p.home ? 1 : -1) >= 15 && (p.kind === 'run' || p.kind === 'pass');
    if ((p.points || won || long) && since >= 0 && since < (p.points > 1 ? ROAR : RISE)) return { home: won ? !p.home : p.home, goal: p.points > 0, since, what: p.points === 6 ? 'touchdown' : p.points === 3 ? 'goal' : p.points ? 'extra' : 'play' };
  }
  return undefined;
}

// ---------- where everybody is ----------

export type Gridder = P & { who: GridId; way: P; doing: keyof typeof GRID_SHOWS; t?: number };
const { pitch } = BOWLS.scaleStadium!, onPitch = ({ x, z }: P): P => ({ x: x * YARD * 2 / pitch.w, z: z * YARD * 2 / pitch.d });
const bench = (home: boolean, k: number): P => ({ x: (k - 5) * 3.4, z: home ? SIDE : -SIDE });
// In a play those with the ball come first; a man keeps his number, home or away, whoever has it.
const placeOf = (p: Play, home: boolean, k: number) => (p.home === home ? k : 11 + k);
const ends = (p: Play, home: boolean, k: number): P => made(p).paths[placeOf(p, home, k)]!.at(-1)![1];

type One = { key: string; who: GridId; at: P; look: P; doing?: 'cheer' | 'set' | 'throw' | 'down'; t?: number };
const judge = (k: number, at: number, home: boolean): P => { const [x, z] = ([[-13, 5], [0, -26], [5, 26]] as const)[k]!; return { x: inside(at + x * (home ? 1 : -1), 57), z }; };
function everybody(t: number, seed: number): One[] {
  const g = gridironOf(seed), last = playAt(t, seed), p = last && t < g.halves[last.half]!.to ? last : undefined, joy = thrillAt(t, seed), out: One[] = [];
  const cheers = (home: boolean) => joy && joy.goal && joy.home === home && joy.since < 7;
  // The benches, who only watch.
  for (const home of [true, false]) for (let k = 0; k < 8; k++) out.push({ key: `b${home}${k}`, who: k % 2 ? home ? 'home' : 'away' : home ? 'home2' : 'away2', at: { x: (k - 3.5) * 4.6 + (k % 3) * 0.7, z: (SIDE + 2 + k % 2) * (home ? 1 : -1) }, look: { x: 0, z: 0 }, ...(cheers(home) ? { doing: 'cheer' as const } : {}) });
  const men = (put: (home: boolean, k: number) => Omit<One, 'key' | 'who'>) => { for (const home of [true, false]) for (let k = 0; k < 11; k++) out.push({ key: `${home}${k}`, who: k % 2 ? home ? 'home' : 'away' : home ? 'home2' : 'away2', ...put(home, k) }); };
  const middle: P = { x: 0, z: 0 };
  if (!p) {
    for (let k = 0; k < 3; k++) { // the judges wait at the side
      const rest: P = { x: (k - 1) * 5, z: 28.5 }, next = g.halves.find(h => h.from > t), first = next && g.plays.find(q => q.at === next.from)!, since = last ? t - g.halves[last.half]!.to : Infinity;
      out.push({ key: `j${k}`, who: 'judge', at: first && next.from - t < 12 ? mix(rest, judge(k, first.spot - 50, first.home), ease((12 - next.from + t) / 11)) : last && since < 11 ? mix(judge(k, last.spot - 50, last.home), rest, ease(since / 10)) : rest, look: middle });
    }
    // Before a half they come on, after it they go to their bench.
    const next = g.halves.find(h => h.from > t), first = next && g.plays.find(q => q.at === next.from)!, gone = last ? t - g.halves[last.half]!.to : Infinity;
    if (last && gone < 11) men((home, k) => ({ at: mix(ends(last, home, k), bench(home, k), ease(gone / 10)), look: middle }));
    else if (next && first && next.from - t < 12) men((home, k) => ({ at: mix(bench(home, k), startOf(first, home, k), ease((12 - next.from + t) / 11)), look: middle }));
    return out;
  }
  const u = t - p.at, snap = g.pace - tailOf(p), v = u - snap, i = g.plays.indexOf(p), before = g.plays[i - 1]?.half === p.half ? g.plays[i - 1] : undefined, m = made(p), ball = m.ball(v), b = p.spot - 50, d = p.home ? 1 : -1, close = p.kind !== 'kickoff';
  men((home, k) => {
    const n = placeOf(p, home, k), line = m.line[n]!, from = before ? ends(before, home, k) : startOf(p, home, k), mine = n < 11, a = k / 11 * Math.PI * 2;
    // They get up, come together, line up, and play.
    const ring: P = close ? { x: inside(b + (mine ? -9 : 9) * d + Math.cos(a) * 3.6, 58), z: Math.sin(a) * 3.6 } : line;
    const at = u < 1.5 ? from : u < 10 ? mix(from, ring, ease((u - 1.5) / 8.5)) : u < snap - 7 ? ring : u < snap - 2.5 ? mix(ring, line, ease((u - snap + 7) / 4.5)) : v < 0 && !(v > -1.3 && p.kind === 'kickoff') ? line : onPath(m.paths[n]!, v);
    const low = close && (n >= 2 && n <= 6 || n >= 11 && n <= 14) && v > -2.4 && v < 0.15, throws = n === 0 && ['pass', 'incomplete', 'interception'].includes(p.kind) && v > THROWN - 0.6 && v < THROWN + 0.5;
    const falls = v > m.over && n === m.carrier && !p.points || u < 1.2 && before && made(before).carrier === placeOf(before, home, k) && !before.points;
    return { at, look: u > 9 && u < snap - 7 && close ? { x: b + (mine ? -9 : 9) * d, z: 0 } : v < 0 ? { x: b + (mine ? 9 : -9) * d, z: line.z } : ball, ...(falls ? { doing: 'down' as const } : cheers(home) ? { doing: 'cheer' as const } : throws ? { doing: 'throw' as const, t: (v - THROWN + 0.6) / 1.1 } : low ? { doing: 'set' as const } : {}) };
  });
  const was = before ? before.spot - 50 : b;
  for (let k = 0; k < 3; k++) out.push({ key: `j${k}`, who: 'judge', at: mix(judge(k, was, before?.home ?? p.home), judge(k, b, p.home), ease((u - 1.5) / 9)), look: ball });
  return out;
}
const startOf = (p: Play, home: boolean, k: number): P => made(p).line[placeOf(p, home, k)]!;

export function gridBallAt(t: number, seed: number): P & { up: number; hidden: boolean } { // up: in cells
  const g = gridironOf(seed), p = playAt(t, seed);
  if (!p || t >= g.halves[p.half]!.to) return { x: 0, z: 0, up: 0, hidden: true };
  const u = t - p.at, i = g.plays.indexOf(p), before = g.plays[i - 1]?.half === p.half ? g.plays[i - 1] : undefined, spot = made(p).ball(-1);
  if (before && u < 9) { const was = made(before).ball(tailOf(before)), k = ease((u - 2) / 6), kicked = before.kind === 'goal' || before.kind === 'extra'; return { ...onPitch(kicked ? spot : mix(was, spot, k)), up: 0.1, hidden: kicked }; } // a judge brings it back
  const b = made(p).ball(u - (g.pace - tailOf(p)));
  return { ...onPitch(b), up: b.up, hidden: false };
}
export function griddersAt(t: number, seed: number): Gridder[] {
  const was = new Map(everybody(t - 0.15, seed).map(o => [o.key, o.at]));
  return everybody(t, seed).map(({ key, who, at, look, doing, t: k }) => {
    const before = was.get(key) ?? at, runs = far(at, before) > 0.2, way = runs ? { x: at.x - before.x, z: at.z - before.z } : { x: look.x - at.x, z: look.z - at.z };
    return { ...onPitch(at), who, way, doing: runs && doing !== 'cheer' && doing !== 'throw' ? 'run' : doing ?? 'stand', ...(k === undefined ? {} : { t: k }) };
  });
}
// What the board says.
export function quarterAt(m: number, length: number, seed: number): string {
  const g = gridironOf(seed), t = m * 60, p = playAt(t, seed);
  if (m < 0 || !p) return m < length ? 'SOON' : '';
  if (t >= g.end) return m < length + 60 ? 'FINAL' : '';
  if (t >= g.halves[p.half]!.to) return 'HALF TIME';
  return `Q${p.quarter} ${Math.floor(p.left / 60)}:${String(p.left % 60).padStart(2, '0')}`;
}
