// Finds the windows in a rendered picture, so the town can light them at night
// (client/modernBuildings.ts; see docs/art.md, "Windows and footprints").
//
// The page (scripts/render/page.ts) draws the model a second time in its plain texture colours,
// with no light or shadow. Every kit paints its glass from the same light-blue swatches, so a
// pixel is glass if it has that colour. Pixels that touch make one window; it's kept as the
// corners of its outline, in the picture's pixels: [x0, y0, x1, y1, ...].

const SMALLEST = 14; //  pixels: smaller bits are slivers between bars
const EDGE = 4; //       times smaller than the pane it touches: that pane's own edge
const ROUGHNESS = 2.5; // square pixels: a corner that adds less than this to the outline is dropped

// Of the models made here, by their colour (scale.ts): navy panes in brick walls count, teal roofs, the police's blue paint and a stadium's blue seats don't.
const DARK_PANE = 0x23364b, PAINT = new Set([0x267879, 0x345587, 0x3d6ea8, 0x4f82ba]);
export const isPane = (hex: number): boolean => hex === DARK_PANE || (!PAINT.has(hex) && isGlass(hex >> 16, (hex >> 8) & 255, hex & 255));

export function areaOf(c: number[]): number {
  let sum = 0;
  for (let i = 0; i < c.length; i += 2) { const j = (i + 2) % c.length; sum += c[i]! * c[j + 1]! - c[j]! * c[i + 1]!; }
  return Math.abs(sum) / 2;
}

export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number }; // RGBA

// The kits' glass: clearly blue, and a little green with it (which metal, purple and solar panels lack).
export function isGlass(r: number, g: number, b: number): boolean {
  return b - r > 40 && g - r > 15 && b > g;
}

// The red of a pane says which way it faces (page.ts): two that meet at a corner are two windows, or
// one outline would cover the ledges between them.
const facing = (red: number) => red > 40 ? 2 : 1;

// `filled`: how much of its outline a window must fill: a thin frame round a panel fills little.
export function findWindows({ data, width, height }: Pixels, filled = 0): number[][] {
  const glass = new Uint8Array(width * height);
  for (let i = 0; i < glass.length; i++) {
    const p = i * 4;
    if (data[p + 3]! > 200 && isGlass(data[p]!, data[p + 1]!, data[p + 2]!)) glass[i] = facing(data[p]!);
  }
  const blobs: number[][] = [], whose = new Int32Array(glass.length).fill(-1), beside = (i: number) => [i % width > 0 ? i - 1 : -1, i % width < width - 1 ? i + 1 : -1, i - width, i + width].filter(j => j >= 0 && j < glass.length);
  for (let start = 0; start < glass.length; start++) {
    if (!glass[start] || whose[start]! >= 0) continue;
    const blob = [start], n = blobs.push(blob) - 1;
    whose[start] = n;
    for (let head = 0; head < blob.length; head++) for (const j of beside(blob[head]!)) if (glass[j] === glass[start] && whose[j]! < 0) { whose[j] = n; blob.push(j); }
  }
  const windows: number[][] = [];
  blobs.forEach((blob, n) => {
    if (blob.length < SMALLEST) return;
    // The narrow side of a pane that stands out from its wall is no window of its own.
    if (blob.some(i => beside(i).some(j => whose[j]! >= 0 && whose[j] !== n && blobs[whose[j]!]!.length > blob.length * EDGE))) return;
    const outline = outlineOf(blob.map((i) => [i % width, Math.floor(i / width)]));
    if (blob.length >= filled * areaOf(outline)) windows.push(outline);
  });
  return windows;
}

type P = [number, number];

// The convex outline round these pixels (their outer corners), with only the corners that matter.
function outlineOf(pixels: P[]): number[] {
  const corners = pixels.flatMap(([x, y]): P[] => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]);
  corners.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (points: P[]) => {
    const out: P[] = [];
    for (const p of points) {
      while (out.length >= 2 && cross(out.at(-2)!, out.at(-1)!, p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const hull = [...half(corners), ...half([...corners].reverse())];
  while (hull.length > 4) {
    const added = hull.map((p, i) => Math.abs(cross(hull.at(i - 1)!, p, hull[(i + 1) % hull.length]!)) / 2);
    const least = Math.min(...added);
    if (least > ROUGHNESS && hull.length <= 6) break;
    hull.splice(added.indexOf(least), 1);
  }
  return hull.flat();
}
