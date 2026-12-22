// The dimensions here drive both the captions and the ground under each model.
import type { Piece } from './scene.ts';

export { districts } from '../../shared/city/designs.ts';

export function vehicles(key: string, version: number, w: number, d: number): Piece[] {
  const cars: Piece[] = [];
  const car = (model: string, x: number, z: number, turn = 0, y = 0.025) => cars.push({ kit: 'cars', model, x, z, turn, y });
  if (['police', 'fire', 'hospital', 'warehouse', 'factory'].includes(key)) {
    const model = { fire: 'firetruck', hospital: 'ambulance', police: 'police', warehouse: 'truck' }[key] ?? 'van';
    car(model, -w * 0.24, d / 2 - 0.39);
    if (version === 2) car(model, -w * 0.24 + 0.57, d / 2 - 0.39);
  }
  if (key === 'lot' || key === 'garage') {
    const garage = key === 'garage';
    const width = w - (garage && version === 2 ? 2 : 0);
    const y = garage ? (version + 3) * 0.43 + 0.095 : 0.04;
    for (const side of [-1, 1]) for (let i = 0; i < width * 2 - 1; i++) {
      if ((i + version + side + 2) % 3 === 0) continue;
      car(['sedan', 'suv', 'van', 'sedan-sports'][(i + side + 1) % 4]!, -w / 2 + 0.5 + i / 2, side * (d / 2 - 0.55), side > 0 ? 2 : 0, y);
    }
  }
  return cars;
}
