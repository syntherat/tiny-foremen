// Asks for pictures of the airport's buildings and planes (modelShot.ts), each once.
import type { Built, Frame, FrameAsk } from './modelShot.ts';

type Ask = { building: string } | { frame: FrameAsk };
export type Drawn<T> = Omit<T, 'picture'> & { canvas: HTMLCanvasElement };
const HANDS = 2; // workers that draw
let hands: Worker[] = [], count = 0;
const waiting = new Map<number, { done: (got: never) => void; fail: (err: Error) => void }>();
function start(): Worker {
  const w = new Worker(new URL('./modelWorker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data: { n, got, problem } }: MessageEvent<{ n: number; got?: Built | Frame; problem?: string }>) => { const q = waiting.get(n); waiting.delete(n); if (got) q?.done(got as never); else q?.fail(new Error(problem)); };
  w.onerror = e => { for (const q of waiting.values()) q.fail(new Error(e.message || 'the worker stopped')); waiting.clear(); };
  return w;
}
function from<T extends Built | Frame>(ask: Ask): Promise<Drawn<T>> {
  if (!hands.length) hands = Array.from({ length: HANDS }, start);
  return new Promise<T>((done, fail) => { waiting.set(++count, { done, fail }); hands['building' in ask ? count % HANDS : 0]!.postMessage({ n: count, ...ask }); }).then(({ picture, ...rest }) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
    canvas.getContext('2d')!.drawImage(picture, 0, 0); picture.close();
    return { ...rest, canvas };
  });
}
export const buildingOf = (id: string): Promise<Drawn<Built>> => from<Built>({ building: id });
export const frameOf = (frame: FrameAsk): Promise<Drawn<Frame>> => from<Frame>({ frame });
