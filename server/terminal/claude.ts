// The `claude` command: where it is, and what it is started with.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WINDOWS = process.platform === 'win32';
// Where installers put it. A server started by an app knows few of these from its PATH.
const USUAL = [path.join(os.homedir(), '.local', 'bin'), ...WINDOWS ? [path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'npm')] : ['/opt/homebrew/bin', '/usr/local/bin']];
const NAMES = WINDOWS ? ['claude.exe', 'claude.cmd'] : ['claude']; // .cmd: npm's

// Looked up each time, so it is found as soon as it is installed. TINY_FOREMEN_CLAUDE: another program, for tests.
export function findClaude(env: NodeJS.ProcessEnv = process.env, usual = USUAL): string | undefined {
  if (env.TINY_FOREMEN_CLAUDE) return path.resolve(env.TINY_FOREMEN_CLAUDE);
  const folders = [...(env.PATH ?? '').split(path.delimiter).filter(f => path.isAbsolute(f)), ...usual];
  return folders.flatMap(f => NAMES.map(n => path.join(f, n))).find(isProgram);
}

// What to start for it. On Windows npm's claude.cmd only starts the program that lies beside it, and the quotes in our arguments
// would not get through it whole: so that program is started itself. A script needs Node there.
export function programOf(file: string): { file: string; args: string[] } {
  if (!WINDOWS) return { file, args: [] };
  const beside = /\.cmd$/i.test(file) ? /"%(?:~dp0|dp0%)\\([^"%]*node_modules[^"%]*)"\s+%\*/.exec(fs.readFileSync(file, 'utf8'))?.[1] : undefined;
  const program = beside ? path.join(path.dirname(file), beside) : file;
  return /\.[cm]?js$/i.test(program) ? { file: process.versions.electron ? 'node.exe' : process.execPath, args: [program] } : { file: program, args: [] };
}

// For sessions started here only, on their command line: the user's settings stay as they are (hooks/limits.mjs).
export function statusLine(port: number): { type: 'command'; command: string } {
  // PowerShell takes a quoted program for words. Started from an editor, this is the editor's program, which is Node only if it is told so.
  const node = process.platform === 'win32' ? 'node' : `${process.versions.electron ? 'ELECTRON_RUN_AS_NODE=1 ' : ''}"${process.execPath}"`;
  return { type: 'command', command: `${node} "${fileURLToPath(new URL('../../hooks/limits.mjs', import.meta.url)).replaceAll('\\', '/')}" ${port}` };
}

function isProgram(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

// This server's own surroundings, but not what a Claude session it was started from left in them: the agents
// would take themselves for a part of that session, and use its sign-in.
export function claudeEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const inside = 'CLAUDECODE' in env || 'CLAUDE_CODE_ENTRYPOINT' in env, out: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || name === 'ELECTRON_RUN_AS_NODE' || (name.startsWith('CLAUDE') && name !== 'CLAUDE_CONFIG_DIR') || (inside && name.startsWith('ANTHROPIC_'))) continue;
    out[name] = value;
  }
  if (!out.LC_ALL && !out.LC_CTYPE && !out.LANG) out.LANG = 'en_US.UTF-8';
  return { ...out, TERM: 'xterm-256color', COLORTERM: 'truecolor' };
}
