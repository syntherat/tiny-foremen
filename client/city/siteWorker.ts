// Draws the large projects off the page's own thread, so nothing stutters (siteShot.ts).
import { files } from '../../scripts/render/build.ts';
import { SiteShots, type Ask } from './siteShot.ts';

files.url = path => path.replace(/^\/assets\//, '/art/models/');
const shots = new SiteShots();
self.onmessage = ({ data: { n, ask } }: MessageEvent<{ n: number; ask: Ask }>) => {
  shots.draw(ask).then(shot => self.postMessage({ n, shot }, { transfer: [shot.picture] }), (err: unknown) => self.postMessage({ n, problem: String(err) }));
};
