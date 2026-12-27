// Of many of one model, those that can be seen in this picture, or whose shadow can.
const SHADOW = 1.75, UP = 1.25, MORE = 0.3; // the sun stands so that a shadow ends this many times as far away as its thing is big; the same for how high it stands; and cells, for the light round its windows

// sees: from the city to the picture, whose edges are at -1 and 1 (projection times view, column by column). all: where each of
// them stands, 16 numbers each. reach: cells from its foot to its farthest corner. Writes which ones into `list`; returns how many.
export function inView(sees: ArrayLike<number>, all: Float32Array, reach: number, list: Int32Array): number {
  const [a, b, , , c, d, , , e, f, , , g, h] = sees as unknown as number[], wide = Math.hypot(a!, c!, e!), high = Math.hypot(b!, d!, f!);
  let n = 0;
  for (let i = 0, k = 0; k < all.length; i++, k += 16) {
    const x = all[k + 12]!, y = all[k + 13]!, z = all[k + 14]!, size = Math.hypot(all[k]!, all[k + 1]!, all[k + 2]!), far = reach * size * SHADOW + Math.abs(y) * UP + MORE;
    if (Math.abs(a! * x + c! * y + e! * z + g!) < 1 + far * wide && Math.abs(b! * x + d! * y + f! * z + h!) < 1 + far * high) list[n++] = i;
  }
  return n;
}
