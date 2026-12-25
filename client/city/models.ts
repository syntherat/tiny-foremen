// Asks for pictures of the airport's buildings and planes (modelShot.ts), each once.
import { PHONE } from '../device.ts';
import type { Built, Frame, FrameAsk, LiftAsk, LiftPic, SpanAsk, SpanPic } from './modelShot.ts';

type Ask = { building: string } | { frame: FrameAsk } | { span: SpanAsk } | { lift: LiftAsk };
export type Drawn<T> = Omit<T, 'picture'> & { canvas: HTMLCanvasElement };
const HANDS = PHONE ? 1 : 2; // workers that draw
const IDLE = 6000; //          ms: on a phone they are let go when nobody asked for so long, with all their models
let hands: Worker[] = [], count = 0;
const waiting = new Map<number, { done: (got: never) => void; fail: (err: Error) => void }>();
let leave: ReturnType<typeof setTimeout> | undefined;
function rest(): void {
  if (!PHONE || waiting.size) return;
  leave = setTimeout(() => { for (const w of hands) w.terminate(); hands = []; }, IDLE);
}
function start(): Worker {
  const w = new Worker(new URL('./modelWorker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data: { n, got, problem } }: MessageEvent<{ n: number; got?: Built | Frame | SpanPic[] | LiftPic[]; problem?: string }>) => { const q = waiting.get(n); waiting.delete(n); rest(); if (got) q?.done(got as never); else q?.fail(new Error(problem)); };
  w.onerror = e => { for (const q of waiting.values()) q.fail(new Error(e.message || 'the worker stopped')); waiting.clear(); };
  return w;
}
function send<T>(ask: Ask): Promise<T> {
  clearTimeout(leave);
  if (!hands.length) hands = Array.from({ length: HANDS }, start);
  return new Promise<T>((done, fail) => { waiting.set(++count, { done, fail }); hands['frame' in ask || 'lift' in ask ? 0 : count % HANDS]!.postMessage({ n: count, ...ask }); });
}
function from<T extends Built | Frame>(ask: Ask): Promise<Drawn<T>> {
  return send<T>(ask).then(({ picture, ...rest }) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
    canvas.getContext('2d')!.drawImage(picture, 0, 0); picture.close();
    return { ...rest, canvas };
  });
}
export const buildingOf = (id: string): Promise<Drawn<Built>> => from<Built>({ building: id });
export const frameOf = (frame: FrameAsk): Promise<Drawn<Frame>> => from<Frame>({ frame });
export const liftPics = (lift: LiftAsk): Promise<LiftPic[]> => send<LiftPic[]>({ lift });
export const spanOf = (span: SpanAsk): Promise<SpanPic[]> => send<SpanPic[]>({ span });
