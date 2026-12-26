// Every plant of a city, in tiles, with how high it stands: the wild ones where nothing is built, and those round the airport.
import type { Biome, Terrain } from '../terrain.ts';
import { wildsOf, type WildKind } from '../wilds.ts';
import { treesAt } from './airportWorks.ts';
import type { Scenery } from './scenery.ts';

export type Wild = { x: number; y: number; kind: WildKind; variant: number; up: number };
const PLANTED: Record<Biome, WildKind> = { meadow: 'tree', autumn: 'tree', boreal: 'pine', desert: 'palm', tropics: 'palm', blossom: 'tree' }; // round the airport

export function plantsOf(terrain: Terrain, { bare, airport }: Pick<Scenery, 'bare' | 'airport'>): Wild[] {
  const wilds = wildsOf(terrain).filter(w => !bare[w.y * terrain.width + w.x]).map(w => ({ ...w, up: terrain.heightAt(w.x + 0.5, w.y + 0.5) }));
  if (airport) for (const [i, t] of treesAt(airport).entries()) wilds.push({ x: t.x - 0.5, y: t.y - 0.5, kind: t.large ? PLANTED[terrain.biome] : i % 2 ? 'bush' : PLANTED[terrain.biome], variant: (i * 389) % 1000, up: 0 });
  return wilds;
}
