// Opens a page in the user's browser. NO_OPEN=1 is for the command's own page at the start (cli/main.ts), not for this:
// Unlock is a click of the user's, and must work however the server was started.
import { spawn } from 'node:child_process';

export function openPage(page: string): void {
  const [command, args] =
    process.platform === 'darwin' ? ['open', [page]]
    : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', page]] // not cmd's start: an & ends the link there
    : ['xdg-open', [page]];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => console.log(`Open ${page}`)).unref();
}
