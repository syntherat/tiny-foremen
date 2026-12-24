// The thread that reads conversations, so the server and the cities never wait for it (chats.ts).
import os from 'node:os';
import path from 'node:path';
import { parentPort } from 'node:worker_threads';
import { AccountLists } from './accounts.ts';
import type { Ask } from './chats.ts';
import { Records } from './records.ts';

const home = os.homedir(), records = new Records(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects')), accounts = new AccountLists(home);

parentPort!.on('message', ({ n, ask }: { n: number; ask: Ask }) => {
  try {
    const { folder, started } = ask;
    parentPort!.postMessage({ n, answer: ask.want === 'list' ? records.list(folder, started, ask.find, ask.all, accounts.now()) : ask.want === 'read' ? records.read(folder, started, ask.id, ask.before) : records.where(folder, started, ask.id) });
  } catch (err) { parentPort!.postMessage({ n, error: (err as Error).message }); }
});
