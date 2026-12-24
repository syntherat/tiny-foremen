// What Claude Code runs as the status line of sessions started in Tiny Foremen (server/terminal/claude.ts): it passes on how
// much of the Claude plan is used, and nothing else, to the server on this computer. If you have a status line of your own,
// that is run as always and its words are shown.
//   node limits.mjs <port>       what Claude Code tells comes in on stdin, as JSON
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const text = fs.readFileSync(0, 'utf8');
let told = {};
try { told = JSON.parse(text) ?? {}; } catch { /* nothing to pass on */ }

const { five_hour, seven_day } = told.rate_limits ?? {};
const sent = five_hour || seven_day ? fetch(`http://127.0.0.1:${Number(process.argv[2])}/hooks/limits`, {
  method: 'POST', body: JSON.stringify({ session_id: told.session_id, five_hour, seven_day }), signal: AbortSignal.timeout(1500),
}).catch(() => {}) : undefined;

const own = ownLine(told.workspace?.project_dir ?? told.cwd ?? process.cwd());
if (own) process.stdout.write(spawnSync(own, { shell: true, input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).stdout ?? '');
await sent;

// The nearest settings win, as in Claude Code.
function ownLine(folder) {
  const user = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  for (const file of [path.join(folder, '.claude', 'settings.local.json'), path.join(folder, '.claude', 'settings.json'), path.join(user, 'settings.json')]) {
    try {
      const line = JSON.parse(fs.readFileSync(file, 'utf8')).statusLine;
      if (line) return line.type === 'command' && typeof line.command === 'string' ? line.command : undefined;
    } catch { /* not there */ }
  }
  return undefined;
}
