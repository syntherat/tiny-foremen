// Answers, packed for whoever is not on this computer: the user's phone (phone.ts). Here that would only cost time.
import type http from 'node:http';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { isLocalHost } from './localHost.ts';

const SMALL = 1024; // bytes: not worth it
const gzip = promisify(zlib.gzip);

export const wantsPacked = (req: http.IncomingMessage): boolean => !isLocalHost(req.headers.host) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));

export async function sendText(res: http.ServerResponse, status: number, type: string, text: string): Promise<void> {
  if (text.length < SMALL || !wantsPacked(res.req)) { res.writeHead(status, { 'Content-Type': type }).end(text); return; }
  const packed = await gzip(text);
  res.writeHead(status, { 'Content-Type': type, 'Content-Encoding': 'gzip' }).end(packed);
}
export const sendJson = (res: http.ServerResponse, status: number, data: unknown): Promise<void> => sendText(res, status, 'application/json', JSON.stringify(data));
