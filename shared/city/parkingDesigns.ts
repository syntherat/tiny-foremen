// Approved parking designs. Car coordinates are illustrative, with the street at +Z.
export const parkingStudy = [
  ['lots', 'Small parking lots', [
    ['pocket', 'Pocket pair', 1, 1, [[-0.21, -0.08, 0]]],
    ['lane', 'Garden lane', 1, 2, [[-0.19, -0.63, 1], [-0.19, 0.18, 1]]],
    ['solar', 'Solar court', 2, 2, [[-0.63, -0.49, 0], [0.21, -0.49, 0], [0.68, 0.5, 2]]],
  ]],
  ['integrated', 'Integrated parking', [
    ['side', 'Office side bay', 2, 1, [[0.62, 0, 0]]],
    ['rear', 'Workshop rear court', 2, 2, [[-0.61, -0.54, 0], [0.22, -0.54, 0]]],
    ['under', 'Parking below studios', 2, 2, [[-0.6, 0.33, 0], [0.32, 0.28, 0]]],
  ]],
  ['decks', 'Multi-storey parking', [
    ['brickDeck', 'Brick ramp · 3 decks', 4, 3, []],
    ['greenDeck', 'Garden garage · 5 decks', 5, 4, []],
    ['sunDeck', 'Solar terminal · 7 decks', 6, 4, []],
  ]],
  ['retail', 'Large retail parking', [
    ['marketLot', 'Supermarket · 8 × 6 lot', 8, 9, retailCars(8,9)],
    ['mallLot', 'Shopping centre · 10 × 8 lot', 10, 11, retailCars(10,11)],
    ['plazaLot', 'Retail park · 12 × 10 lot', 12, 13, retailCars(12,13)],
  ]],
] as const;

// The retail parcel includes a three-cell storefront strip at the back.
export function retailCars(w: number, d: number) {
  const cars: [number,number,number][] = [];
  for (let row=0; row<(d-3)/2; row++) {
    for (const s of [-1,1]) for (let j=0; j<w-3; j++) {
      if ((j*7+row*3+s+2)%5 < 2) continue;
      cars.push([s*(0.63+j*0.5), -d/2+4.26+row*2, row%2 ? 2 : 0]);
    }
  }
  return cars;
}
