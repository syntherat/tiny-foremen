// The key to the terminals. Whoever types into one can run anything on this computer, so a page must have
// the key, and it only comes in a link this server opens itself in the user's browser (docs/terminal.md).
// It is behind the link's '#', which browsers never send anywhere.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DIR } from '../town/saved.ts';

export function readKey(dir = DIR): string {
  const file = path.join(dir, 'terminal-key');
  try {
    const key = fs.readFileSync(file, 'utf8').trim();
    if (key.length >= 32) return key;
  } catch { /* not made yet */ }
  const key = crypto.randomBytes(32).toString('base64url');
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, key + '\n', { mode: 0o600 }); // only this user can read it
  return key;
}

export function fits(key: string, tried: unknown): boolean {
  const mark = (s: string) => crypto.createHash('sha256').update(s).digest();
  return typeof tried === 'string' && crypto.timingSafeEqual(mark(key), mark(tried));
}

export const withKey = (page: string, key: string): string => `${page}#key=${key}`;
