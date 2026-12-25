// Art in a few bundles instead of hundreds of files: for a phone, where each request takes its time to come and go
// (docs/phone.md). The packed page's server puts them together (`many` in server/page.ts). A name always goes in the same
// bundle, so when a city needs one picture more, only that bundle is fetched again.
import type * as Phaser from 'phaser';
import { ART_AT } from './artAt.ts';
import { PHONE } from './device.ts';

const BUNDLES = 8;
const USED = PHONE && ART_AT.includes('~');
const coming = new Map<string, Promise<Blob>>(); // address -> its part of a bundle

function bundleOf(name: string): number { let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; return h % BUNDLES; }

// Fetch these now; `artAt` hands them out.
export function bring(urls: string[]): void {
  if (!USED) return;
  const bundles = new Map<number, string[]>();
  for (const url of new Set(urls)) if (url.startsWith(ART_AT) && !coming.has(url)) { const n = bundleOf(url), b = bundles.get(n); if (b) b.push(url); else bundles.set(n, [url]); }
  for (const some of bundles.values()) {
    some.sort();
    const whole = fetch(`${ART_AT}many?${some.map(u => encodeURIComponent(u.slice(ART_AT.length))).join(',')}`).then(async r => {
      if (!r.ok) throw new Error(`the server said ${r.status}`);
      return { all: await r.blob(), sizes: r.headers.get('Art-Sizes')!.split(',').map(Number) };
    });
    some.forEach((url, i) => {
      const part = whole.then(({ all, sizes }) => { const from = sizes.slice(0, i).reduce((a, b) => a + b, 0); return all.slice(from, from + sizes[i]!, url.endsWith('.webp') ? 'image/webp' : 'image/png'); });
      coming.set(url, part.catch(() => alone(url))); // by itself, then
    });
  }
}

const alone = async (url: string): Promise<Blob> => (await fetch(url)).blob();
export const artAt = (url: string): Promise<Blob> => coming.get(url) ?? alone(url);

// What a scene is about to load: its pictures come in bundles.
export function bundle(scene: Phaser.Scene): void {
  if (!USED) return;
  const { load } = scene, files = [...load.list as unknown as Set<Phaser.Loader.File>].filter(f => typeof f.url === 'string' && f.url.startsWith(ART_AT) && /\.(png|webp)$/.test(f.url));
  bring(files.map(f => f.url as string));
  load.maxParallelDownloads = Math.max(load.maxParallelDownloads, files.length + 32); // they are there already, or come together
  const made: string[] = [];
  for (const f of files) {
    const url = f.url as string, start = f.load.bind(f);
    f.load = () => void artAt(url).then(blob => { coming.delete(url); made.push(f.url = URL.createObjectURL(blob)); start(); });
  }
  load.once('complete', () => { for (const u of made) URL.revokeObjectURL(u); });
}
