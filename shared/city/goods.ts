// Who makes, stores and sells what the city uses (docs/goods.md): farms feed food plants, which
// supply warehouses, which supply the shops; factories and workshops make the rest. Worked out from
// the buildings alone, like the people (population.ts): nothing here is saved or changes with time.
import type { Design } from './catalogue.ts';
import type { Place, Population } from './population.ts';

export const SUPPLY = ['farms', 'foodPlants', 'warehouses', 'factories'] as const;
export type Supply = typeof SUPPLY[number];
export type SupplyNeed = { need: Supply; wanted: number; have: number; score: number; reason: string };

// A whole farm: its house first, then what stands round it.
export const FARM = ['Farmhouse', 'Barn', 'Silo', 'Greenhouse'] as const;
// People one of each looks after. Starting values, to tune.
export const FEEDS = { farms: 1200, foodPlants: 4000, warehouses: 4000, factories: 5000 };
const VILLAGE = 100; //       residents from which a place has a farm of its own
const WORKSHOPS = 30; //      as many small makers do the work of a factory

export function supplyOf(places: Pick<Place, 'kind'>[], people: Pick<Population, 'residents'>): SupplyNeed[] {
  const { residents } = people, count = (...kinds: string[]) => places.filter(p => kinds.includes(p.kind)).length;
  const need = (need: Supply, wanted: number, have: number, reason: string): SupplyNeed => ({ need, wanted, have, score: wanted > 0 ? Math.max(0, 1 - have / wanted) : 0, reason });
  const whole = (each: number) => Math.round(residents / each), farms = residents < VILLAGE ? 0 : Math.max(1, whole(FEEDS.farms));
  const n = residents.toLocaleString('en-US'), workshops = count('Workshop or garage'), makers = count('Factory', 'Industrial campus') + workshops / WORKSHOPS;
  return [
    need('foodPlants', Math.max(Number(count('Farmhouse') > 0), whole(FEEDS.foodPlants)), count('Food plant'), `food from the farms for ${n} residents`),
    need('farms', farms * FARM.length, count(...FARM), `${n} residents to feed`),
    need('warehouses', whole(FEEDS.warehouses), count('Warehouse'), `goods to store for ${n} residents`),
    need('factories', whole(FEEDS.factories), makers, `goods to make for ${n} residents, beside ${workshops} workshops`),
  ].filter(d => d.wanted - d.have >= 0.5 || !d.score);
}

// Warehouses may also stand at the edge of town, on farmland, where the industrial land is full.
export const outOfTown = (d: Design): Design => d.kind === 'Warehouse' ? { ...d, preferred: [...d.preferred, 'farmland'] } : d;
