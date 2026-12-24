#!/usr/bin/env node
// Stands in for the `claude` command in tests and pictures: it sets a title, sends hooks as the real one does, repeats
// what is typed and shows a made-up change. TINY_FOREMEN_CLAUDE=scripts/pretend-claude.mjs uses it (docs/terminal.md).
import { spawn } from 'node:child_process';

const after = name => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const old = after('--resume'), id = after('--session-id') ?? old, out = s => process.stdout.write(s);
const hook = (event, more = {}) => process.env.PORT && fetch(`http://127.0.0.1:${process.env.PORT}/hooks/claude`, { method: 'POST', body: JSON.stringify({ session_id: id, cwd: process.cwd(), hook_event_name: event, ...more }) }).catch(() => {});
// "limits 38 27": that much used of the 5 hours and the week, told through the status line as the real one does.
const told = () => { try { return JSON.parse(after('--settings') ?? '{}').statusLine?.command; } catch { return undefined; } };
const limits = (hours, week) => new Promise(done => {
  const command = told(), now = Math.floor(Date.now() / 1000);
  if (!command) return done();
  const p = spawn(command, { shell: true, stdio: ['pipe', 'ignore', 'ignore'] });
  p.on('close', done);
  p.stdin.end(JSON.stringify({ session_id: id, cwd: process.cwd(), rate_limits: { five_hour: { used_percentage: hours, resets_at: now + 12000 }, seven_day: { used_percentage: week, resets_at: now + 4 * 86400 } } }));
});
const line = () => out('\r\n\x1b[90m' + '─'.repeat(Math.max(10, (process.stdout.columns || 80) - 2)) + '\x1b[0m\r\n> ');
let typed = '';

process.stdin.setRawMode?.(true);
out((old ? '' : '\x1b]0;✳ New conversation\x07') + '\x1b[38;5;209m✻\x1b[0m \x1b[1mClaude Code\x1b[0m (pretend)\r\n  ' + process.cwd() + '\r\n' + (old ? `  goes on with ${old}${process.argv.includes('--fork-session') ? ' in a copy' : ''}\r\n` : ''));
await hook('SessionStart');
line();
process.stdin.on('data', async data => {
  for (const key of String(data)) {
    if (key === '\x03' || key === '\x04') { await hook('SessionEnd'); process.exit(0); }
    if (key === '\x7f') { if (typed) { typed = typed.slice(0, -1); out('\b \b'); } continue; }
    if (key !== '\r') { typed += key; out(key); continue; }
    const asked = typed;
    typed = '';
    if (asked === 'size') { out(`\r\n${process.stdout.columns}x${process.stdout.rows}`); line(); continue; }
    if (asked.startsWith('limits ')) { await limits(...asked.split(' ').slice(1).map(Number)); line(); continue; }
    if (asked === 'crash') process.exit(3);
    out(`\x1b]0;✳ ${asked}\x07\r\n\r\n\x1b[32m●\x1b[0m \x1b[1mUpdate\x1b[0m(src/a.ts)\r\n  ⎿ 2 additions and 1 removal\r\n`);
    for (const [colour, text] of [['48;5;52', '   84 - <AddToCart product={product} />'], ['48;5;22', '   84 + <SizePicker sizes={product.sizes} />'], ['48;5;22', '   85 + <AddToCart product={product} size={size} />']]) out(`\x1b[${colour}m${text}\x1b[K\x1b[0m\r\n`);
    const edit = { tool_name: 'Edit', tool_input: { file_path: process.cwd() + '/src/a.ts', old_string: 'a', new_string: 'b' } };
    await hook('PreToolUse', edit); await hook('PostToolUse', edit);
    if (asked === 'ask') await hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npm test' } });
    line();
  }
});
