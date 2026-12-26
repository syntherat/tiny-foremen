// The thread of scanner.ts.
import { parentPort } from 'node:worker_threads';
import { scanProject } from './scan.ts';

parentPort!.on('message', ({ n, project }: { n: number; project: string }) => {
  try { parentPort!.postMessage({ n, found: scanProject(project) }); } catch (err) { parentPort!.postMessage({ n, error: (err as Error).message }); }
});
