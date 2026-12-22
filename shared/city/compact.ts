// Approved compact rows in sheet order. Keys are independent of the column.
export const compact = [
  ['Office', [
    ['ledger', 'Ledger House', 1, 1],
    ['fin', 'Copper Fin Offices', 1, 2],
    ['grove', 'Grove Terraces', 2, 2],
  ]],
  ['Workshop or garage', [
    ['lane', 'Lane Garage', 1, 1],
    ['kiln', 'Kiln Works', 1, 2],
    ['fold', 'Sawtooth Yard', 2, 2],
  ]],
  ['Mixed use', [
    ['loft', 'Shopkeeper’s Loft', 1, 1],
    ['balcony', 'Balcony Studios', 1, 2],
    ['court', 'Market Court', 2, 2],
  ]],
] as const;
