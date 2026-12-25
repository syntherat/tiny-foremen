// Draws the large projects off the page's own thread, so nothing stutters (siteShot.ts).
import { ART_AT } from '../artAt.ts';
import { files } from '../../scripts/render/build.ts';
import { SiteShots, type Ask } from './siteShot.ts';

files.url = path => path.replace(/^\/assets\//, ART_AT + 'models/');
const shots = new SiteShots();
const fail = (n: number) => (err: unknown) => self.postMessage({ n, problem: String(err) });
self.onmessage = ({ data: { n, ask } }: MessageEvent<{ n: number; ask: Ask | { sheet: number } }>) => {
  if ('sheet' in ask) shots.sheet(ask.sheet).then(got => self.postMessage({ n, got }, { transfer: [got.picture] }), fail(n));
  else shots.draw(ask).then(got => self.postMessage({ n, got }, { transfer: [got.picture, ...(got.over ? [got.over.picture] : [])] }), fail(n));
};
