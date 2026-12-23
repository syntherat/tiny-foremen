import { hasYard } from '../../shared/city/parking.ts';
import { parkingStudy } from '../../shared/city/parkingDesigns.ts';
import { compact } from '../../shared/city/compact.ts';
import { sheets, allDistricts, works } from '../../shared/city/designs.ts';
import { vehicles } from './districtSheet.ts';
import type { Piece } from './scene.ts';

type Entry = { name: string; plot: string; pieces: Piece[] };
type Page = [string, string, { kind: string; zoom: number; options: Entry[] }[]];
export const gallery: Page[] = [
  ...sheets.map(([id, title, rows]): Page => [id, title, rows.map(([kind, zoom, ...variants]) => ({
    kind, zoom, options: variants.map(([name, plot, model, home]) => {
      const pieces: Piece[] = [{ kit: 'made', model }];
      if (home) pieces.push({ kit: 'suburban', model: 'building-type-' + home[0], size: home[1], skin: home[2] });
      return { name, plot, pieces };
    }),
  }))]),
  ...allDistricts.map(([id, title, rows]): Page => [id, title, rows.map(([key, kind, zoom, ...variants]) => ({
    kind, zoom, options: variants.map(([name, w, d, i]) => ({
      name, plot: `${w} × ${d}`, pieces: [{ kit: 'made', model: key + i }, ...(hasYard(key + i) ? [] : vehicles(key, i, w, d))],
    })),
  }))]),
  ['compact', 'Compact workplaces and mixed use', compact.map(([kind, variants]) => ({
    kind, zoom: 2, options: variants.map(([key, name, w, d]) => ({
      name, plot: `${w} × ${d}`, pieces: [{ kit: 'made' as const, model: 'compact-' + key }],
    })),
  }))],
  ['parking-sites', 'Parking and retail sites', parkingStudy.map(([id, kind, row]) => ({
    kind, zoom: id === 'retail' ? 0.35 : id === 'decks' ? 0.84 : 2.1,
    options: row.map(([key,name,w,d,cars]) => ({
      name, plot: `${w} × ${d}`, pieces: parkingPieces(id, 'parking-'+key, w, d, cars),
    })),
  }))],
  ...works.map(([id, title, rows]): Page => [id, title, rows.map(([key, kind, zoom, ...variants]) => ({
    kind, zoom, options: variants.map(([name, w, d, i]) => ({ name, plot: `${w} × ${d}`, pieces: [{ kit: 'made', model: key + i }] })),
  }))]),
];

export function parkingPieces(id: string, model: string, w: number, d: number,
  cars: readonly (readonly [number,number,number])[]): Piece[] {
  return [{ kit: 'made' as const, model }, ...(id === 'decks' ? [-1,1].flatMap(side =>
          Array.from({length:2*w-4},(_,i)=>({kit:'cars' as const, model:i%2?'suv':'sedan',
            x:(i-(2*w-5)/2)*0.46,z:side*(d/2-0.65),y:(w*2-5)*0.48+0.055}))
            .filter((_,i)=>(i+side+1)%3!==0)) : []), ...cars.map(([x,z,turn],i) => ({kit:'cars' as const, model: ['sedan','suv','sedan-sports','van'][i%4]!, x,z,turn,y:0.032}))];
}
