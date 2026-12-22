// Which look the page has: the new city, or the town as it was. You choose with a button, and it
// stays that way. Going between the two loads the page again, so neither leaves anything behind.
import { unpack, type CityView, type Packed } from '../../shared/city/view.ts';
import { api } from '../projects.ts';

const KEY = 'tiny-foremen-view';
export type City = { folder: string; version: number; view: CityView };

export const wantsCity = () => localStorage.getItem(KEY) !== 'town';
export function show(view: 'city' | 'town'): void {
  localStorage.setItem(KEY, view);
  location.reload();
}

// A project's new city. 'planning': its first plan is still being made. Undefined: it has none, or isn't started.
// `look`: another project's, without opening it.
export async function fetchCity(folder?: string, look = false): Promise<City | 'planning' | undefined> {
  const url = api('/api/city', folder), res = await fetch(look ? url + '&look=1' : url);
  if (res.status === 202) return 'planning';
  if (res.status === 404) return undefined;
  if (!res.ok || !res.headers.get('Content-Type')?.includes('json')) throw new Error(`the server said ${res.status}`);
  const { view, ...rest } = await res.json() as { folder: string; version: number; view: Packed };
  return { ...rest, view: unpack(view) };
}
