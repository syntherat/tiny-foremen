// Makes the airport's pictures off the page's own thread, so nothing stutters (modelShot.ts).
import { ModelShots, type FrameAsk } from './modelShot.ts';

let shots: ModelShots | undefined;
self.onmessage = ({ data: { n, building, frame } }: MessageEvent<{ n: number; building?: string; frame?: FrameAsk }>) => {
  try {
    shots ??= new ModelShots();
    const got = building ? shots.building(building) : shots.frame(frame!);
    self.postMessage({ n, got }, { transfer: [got.picture] });
  } catch (err) { self.postMessage({ n, problem: String(err) }); }
};
