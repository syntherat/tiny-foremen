// Which of its looks a house has: by whose it is, so it is the same for everybody and stays as it is.
// The looks themselves: scripts/render/houseModels.ts. The first has the design's own name, the others a number after it.
export const HOUSE_LOOKS: Record<string, number> = { 'cottagePlot-k': 5, 'cottagePlot-a': 4, 'longPlot-b': 2, 'villaPlot-t': 3, 'villaPlot-f': 2, 'broadPlot-n': 2 };

export function lookOf(design: string, id: string): string {
  const many = HOUSE_LOOKS[design]; if (!many) return design;
  let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h ^= h >>> 15; const n = (Math.imul(h, 0x2c1b3c6d) >>> 8) % many;
  return n ? `${design}.${n}` : design;
}
