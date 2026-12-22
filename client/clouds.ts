// Soft clouds, for the projects nobody has started on the map of all projects (client/atlas.ts).
import { noise } from '../shared/noise.ts';

const SPRITES = 3;

// A few soft clouds, painted once and used everywhere as CSS images: --cloud0, --cloud1...
let painted = false;
export function setUpSprites(): void {
  if (painted) return;
  painted = true;
  for (let i = 0; i < SPRITES; i++) document.documentElement.style.setProperty(`--cloud${i}`, `url(${paintCloud(i).toDataURL()})`);
}

function paintCloud(which: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 300;
  const g = canvas.getContext('2d')!;
  // Many round lumps: the lower ones first and bluer, the upper ones over them and whiter.
  const lumps = Array.from({ length: 34 }, (_, n) => {
    const a = noise(n, which, 311) * Math.PI * 2, far = Math.sqrt(noise(n, which, 312));
    return { x: 240 + Math.cos(a) * far * 150, y: 160 + Math.sin(a) * far * 62, r: 44 + noise(n, which, 313) * 40 };
  }).sort((a, b) => b.y - a.y);
  for (const { x, y, r } of lumps) {
    const high = 1 - Math.min(1, Math.max(0, (y - 95) / 130)); // 1 at the top
    const tone = `${Math.round(212 + 40 * high)}, ${Math.round(224 + 28 * high)}, ${Math.round(234 + 18 * high)}`;
    const fill = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
    fill.addColorStop(0, `rgba(${tone}, 0.95)`);
    fill.addColorStop(0.55, `rgba(${tone}, 0.7)`);
    fill.addColorStop(1, `rgba(${tone}, 0)`);
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return canvas;
}
