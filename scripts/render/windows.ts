// Finds the windows in a rendered picture, so the town can light them at night
// (client/modernBuildings.ts; see docs/art.md, "Windows and footprints").
//
// The page (scripts/render/page.ts) draws the model a second time in its plain texture colours,
// with no light or shadow. Every kit paints its glass from the same light-blue swatches, so a
// pixel is glass if it has that colour. Pixels that touch make one window; it's kept as the
// corners of its outline, in the picture's pixels: [x0, y0, x1, y1, ...].

const SMALLEST = 14; //  pixels: smaller bits are slivers between bars
const ROUGHNESS = 2.5; // square pixels: a corner that adds less than this to the outline is dropped

export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number }; // RGBA

// The kits' glass: clearly blue, and a little green with it (which metal, purple and solar panels lack).
export function isGlass(r: number, g: number, b: number): boolean {
  return b - r > 40 && g - r > 15 && b > g;
}

export function findWindows({ data, width, height }: Pixels): number[][] {
  const glass = new Uint8Array(width * height);
  for (let i = 0; i < glass.length; i++) {
    const p = i * 4;
    if (data[p + 3]! > 200 && isGlass(data[p]!, data[p + 1]!, data[p + 2]!)) glass[i] = 1;
  }
  const windows: number[][] = [];
  for (let start = 0; start < glass.length; start++) {
    if (!glass[start]) continue;
    glass[start] = 0;
    const blob = [start];
    for (let head = 0; head < blob.length; head++) {
      const i = blob[head]!, x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= glass.length || !glass[j]) continue;
        glass[j] = 0;
        blob.push(j);
      }
    }
    if (blob.length >= SMALLEST) windows.push(outlineOf(blob.map((i) => [i % width, Math.floor(i / width)])));
  }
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
