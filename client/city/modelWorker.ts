// Makes the airport's pictures off the page's own thread, so nothing stutters (modelShot.ts).
import { ModelShots, type FrameAsk, type LiftAsk, type SpanAsk } from './modelShot.ts';

let shots: ModelShots | undefined;
self.onmessage = ({ data: { n, building, frame, span, lift } }: MessageEvent<{ n: number; building?: string; frame?: FrameAsk; span?: SpanAsk; lift?: LiftAsk }>) => {
  try {
    shots ??= new ModelShots();
    if (span) { const got = shots.span(span); self.postMessage({ n, got }, { transfer: got.map(p => p.picture) }); return; }
    if (lift) { const got = shots.lift(lift); self.postMessage({ n, got }, { transfer: got.map(p => p.picture) }); return; }
    const got = building ? shots.building(building) : shots.frame(frame!);
    self.postMessage({ n, got }, { transfer: [got.picture] });
  } catch (err) { self.postMessage({ n, problem: String(err) }); }
};
