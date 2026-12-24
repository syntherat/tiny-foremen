// A project's city, asked of the server.
import { unpack, type CityView, type Packed } from '../../shared/city/view.ts';
import { api } from '../projects.ts';

export type City = { folder: string; version: number; view: CityView };

// 'planning': its first plan is still being made. Undefined: it has none, or isn't started.
// `look`: another project's, without opening it.
export async function fetchCity(folder?: string, look = false): Promise<City | 'planning' | undefined> {
  const url = api('/api/city', folder), res = await fetch(look ? url + '&look=1' : url);
  if (res.status === 202) return 'planning';
  if (res.status === 404) return undefined;
  if (!res.ok || !res.headers.get('Content-Type')?.includes('json')) throw new Error(`the server said ${res.status}`);
  const { view, called, ...rest } = await res.json() as { folder: string; version: number; called?: string; view: Packed };
  return { ...rest, view: { ...unpack(view), ...(called ? { called } : {}) } };
}
