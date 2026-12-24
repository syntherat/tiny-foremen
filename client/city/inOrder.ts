// Keeps a long list in order when only a few things in it have moved, which is nearly always so in a city:
// people, cars and trains move, and thousands of buildings, trees and street pieces do not (docs/city-view.md).

export type Deep = { _depth: number };
const BACK = 8; // how many of those just kept may turn out to stand wrong themselves

let kept = new Int32Array(0); // where each one that stays was, by its place among them

// As a stable sort by depth: those at the same depth keep their order.
export function inOrder<T extends Deep>(list: T[]): void {
  const n = list.length;
  let i = 1;
  while (i < n && list[i - 1]!._depth <= list[i]!._depth) i++;
  if (i >= n) return;
  if (kept.length < n) kept = new Int32Array(Math.ceil(n * 1.5));
  const was = list.slice(), out: number[] = [], most = Math.max(32, n >> 3);
  let k = i;
  for (let j = 0; j < i; j++) kept[j] = j;
  for (; i < n; i++) {
    const depth = was[i]!._depth;
    let back = 0;
    while (back < BACK && k - back > 0 && was[kept[k - 1 - back]!]!._depth > depth) back++;
    if (k - back > 0 && was[kept[k - 1 - back]!]!._depth > depth) { out.push(i); continue; } // this one stands too late
    while (back--) out.push(kept[--k]!); //                                                      those stood too early
    kept[k++] = i;
    if (out.length > most) { list.sort((a, b) => a._depth - b._depth); return; }
  }
  if (out.length > most) { list.sort((a, b) => a._depth - b._depth); return; }
  out.sort((a, b) => was[a]!._depth - was[b]!._depth || a - b);
  // Put both together again.
  for (let at = 0, a = 0, b = 0; at < n; at++) {
    if (b >= out.length) list[at] = was[kept[a++]!]!;
    else if (a >= k) list[at] = was[out[b++]!]!;
    else {
      const x = kept[a]!, y = out[b]!, gap = was[x]!._depth - was[y]!._depth;
      if (gap < 0 || (gap === 0 && x < y)) { list[at] = was[x]!; a++; } else { list[at] = was[y]!; b++; }
    }
  }
}
