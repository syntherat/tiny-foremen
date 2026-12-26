// Whoever carries the goods between a lorry and a building (shared/city/freight.ts says where they are): somebody
// in work clothes, with a crate in their hands. By a boat, what they carry stands beside the way.

// One, two or three crates. They look the same from every side.
const BOX = { w: 7, h: 3.5, up: 5.5 }, FINE = 4; // pixels: half as wide, half as deep, as high; drawn so much sharper
const HUES = [['#d9a562', '#b9803f', '#96632d'], ['#e8c07d', '#c79a55', '#a37a3c']];
const W = 32, H = 26;
export const CRATE = { width: W * 3 * FINE, height: H * FINE, w: W * FINE, h: H * FINE, scale: 0.76 / FINE }; // the sheet, one pile on it, and how big that is on the map
export function drawCrates(c: CanvasRenderingContext2D): void {
  c.scale(FINE, FINE);
  const face = (hue: string, ...p: number[]) => { c.fillStyle = hue; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.closePath(); c.fill(); };
  const box = (x: number, y: number, n: number) => { // its lowest corner
    const { w, h, up } = BOX, [top, left, right] = HUES[n % 2]!;
    face(left!, x, y, x - w, y - h, x - w, y - h - up, x, y - up); face(right!, x, y, x + w, y - h, x + w, y - h - up, x, y - up);
    face(top!, x, y - up, x - w, y - h - up, x, y - 2 * h - up, x + w, y - h - up);
    face(right!, x - w, y - h - up * 0.6, x, y - up * 0.6, x, y - up * 0.42, x - w, y - h - up * 0.42);
  };
  for (let n = 0; n < 3; n++) { const x = W * n + W / 2; if (n) box(x + 7, H - 5, 1); box(x - 7 * Number(n > 0), H - 5, 0); if (n > 1) box(x, H - 5 - BOX.up + 0.5, 0); }
}

