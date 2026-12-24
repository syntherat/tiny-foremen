// New Year's own lettering (docs/christmas.md), drawn as lines in the manner of the 1920s: tall, narrow, with a low waist.
// The sparks in the sky follow them (client/city/fireworks.ts), and so do the big numbers on the square (scripts/render/newYearModels.ts).
export type Path = [x: number, y: number][]; // y: 0 at the foot, 1 at the top. x: from its left edge
type Glyph = { wide: number; lines: Path[]; twice?: Path[] }; // twice: the stem that has a second line beside it, in letters

const tau = Math.PI * 2;
// Part of an oval: from, to in rounds, 0 to the right and .25 up.
const oval = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = Math.max(8, Math.round(Math.abs(to - from) * 40))): Path =>
  Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * tau; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });

const W = 0.6, M = W / 2;
export const NUMBERS: Glyph[] = [
  { wide: W, lines: [[...oval(M, 0.7, M, 0.3, 0, 0.5), ...oval(M, 0.3, M, 0.3, 0.5, 1), [W, 0.7]]] },
  { wide: 0.26, lines: [[[0, 0.78], [0.26, 1], [0.26, 0]]] },
  { wide: W, lines: [[...oval(M, 0.7, M, 0.3, 0.5, -0.07), [0, 0], [W, 0]]] },
  { wide: W, lines: [[...oval(M, 0.76, M * 0.92, 0.24, 0.47, -0.22), ...oval(M, 0.27, M, 0.27, 0.22, -0.47)]] },
  { wide: W, lines: [[[0.46, 0], [0.46, 1], [0, 0.28], [W, 0.28]]] },
  { wide: W, lines: [[[0.54, 1], [0.08, 1], [0.04, 0.54], ...oval(M, 0.31, M, 0.31, 0.36, -0.43)]] },
  { wide: W, lines: [[[0.47, 1], [0.05, 0.42], ...oval(M, 0.29, M, 0.29, 0.42, -0.58)]] },
  { wide: W, lines: [[[0, 1], [W, 1], [0.18, 0]]] },
  { wide: W, lines: [oval(M, 0.76, M * 0.86, 0.24, 0, 1), oval(M, 0.26, M, 0.26, 0, 1)] },
  { wide: W, lines: [[[0.13, 0], [0.55, 0.58], ...oval(M, 0.71, M, 0.29, -0.08, 0.92)]] },
];
const LOW = 0.34, stem: Path = [[0, 0], [0, 1]];
const LETTERS: Record<string, Glyph> = {
  H: { wide: 0.56, lines: [[[0.56, 0], [0.56, 1]], [[0, LOW], [0.56, LOW]]], twice: [stem] },
  A: { wide: 0.68, lines: [[[0.34, 1], [0.68, 0]], [[0.09, LOW * 0.78], [0.59, LOW * 0.78]]], twice: [[[0, 0], [0.34, 1]]] },
  P: { wide: 0.5, lines: [[[0, 1], [0.2, 1], ...oval(0.2, 0.665, 0.3, 0.335, 0.25, -0.25), [0, 0.33]]], twice: [stem] },
  Y: { wide: 0.64, lines: [[[0.64, 1], [0.32, LOW + 0.04], [0.32, 0]]], twice: [[[0, 1], [0.32, LOW + 0.04]]] },
  N: { wide: 0.6, lines: [[[0, 1], [0.6, 0], [0.6, 1]]], twice: [stem] },
  E: { wide: 0.44, lines: [[[0, 1], [0.44, 1]], [[0, LOW], [0.36, LOW]], [[0, 0], [0.44, 0]]], twice: [stem] },
  W: { wide: 0.92, lines: [[[0.24, 0], [0.46, 0.78], [0.69, 0], [0.92, 1]]], twice: [[[0, 1], [0.24, 0]]] },
  R: { wide: 0.54, lines: [[[0, 1], [0.2, 1], ...oval(0.2, 0.68, 0.3, 0.32, 0.25, -0.25), [0, 0.36]], [[0.2, 0.36], [0.54, 0]]], twice: [stem] },
  ' ': { wide: 0.3, lines: [] },
};

// The same line, so far to its left (over 0) or right, sharp corners kept.
export function beside(path: Path, off: number): Path {
  const way = (i: number): [number, number] => { const a = path[i]!, b = path[i + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const last = path.length - 1, closed = last > 2 && Math.hypot(path[0]![0] - path[last]![0], path[0]![1] - path[last]![1]) < 1e-6;
  return path.map(([x, y], i) => {
    const a = way(i ? i - 1 : closed ? last - 1 : 0), b = way(i < last ? i : closed ? 0 : last - 1), k = 1 + a[0] * b[0] + a[1] * b[1], most = Math.max(k, 0.35);
    return [x + (a[0] + b[0]) / most * off, y + (a[1] + b[1]) / most * off];
  });
}

// All lines of a word, 1 high, and how wide it is. lines: how many beside each other make a stroke of a number.
export function written(text: string, apart: number, { strokes = 1, gap = 0.05 } = {}): { wide: number; lines: { path: Path; edge: boolean }[] } {
  const lines: { path: Path; edge: boolean }[] = [];
  let x = 0;
  for (const c of text) {
    const g = NUMBERS[Number(c)] && c !== ' ' ? NUMBERS[Number(c)]! : LETTERS[c]!, at = (p: Path): Path => p.map(([px, py]) => [px + x, py]);
    for (const p of g.lines) for (let i = 0; i < strokes; i++) { const off = (i - (strokes - 1) / 2) * gap; lines.push({ path: at(off ? beside(p, off) : p), edge: strokes > 1 && (i === 0 || i === strokes - 1) }); }
    for (const p of g.twice ?? []) lines.push({ path: at(p), edge: false }, { path: at(p.map(([px, py]) => [px + 0.11, py])), edge: true });
    x += g.wide + apart;
  }
  return { wide: x - apart, lines };
}

// Points along a line, evenly this far apart.
export function along(path: Path, step: number): Path {
  const out: Path = [];
  let since = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1]!, [bx, by] = path[i]!, long = Math.hypot(bx - ax, by - ay);
    for (; since < long; since += step) out.push([ax + (bx - ax) * since / long, ay + (by - ay) * since / long]);
    since -= long;
  }
  return out;
}
