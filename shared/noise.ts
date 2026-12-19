// A number in [0, 1) that depends only on (x, y, salt): our "random".
// Not Math.random: a tile must look the same on every load, and the server
// and the browser must agree on it.
export function noise(x: number, y: number, salt: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
