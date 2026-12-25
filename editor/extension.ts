// Tiny Foremen inside VS Code and editors built on it (docs/editor.md): the open folder's city in a tab, its agents in the
// editor's own terminals. The city is the same page as in a browser, from the same server.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as vscode from 'vscode';
import { fromPage, type FromEditor } from '../shared/editor.ts';
import { KEY_HEADER, type Recipe } from '../shared/terminal.ts';
import { behind, type Health } from '../shared/version.ts';
import { inside } from './inside.ts';
import { listener } from './listener.ts';
import { frame } from './frame.ts';

const DIR = process.env.TINY_FOREMEN_DIR || path.join(os.homedir(), '.claude', 'tiny-foremen');
const WAIT = 30e3; // ms for the server to start

let panel: vscode.WebviewPanel | undefined, shown = '';
const terminals = new Map<string, vscode.Terminal>(); // session -> its terminal here
let log: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext): void {
  const { subscriptions } = context;
  log = vscode.window.createOutputChannel('Tiny Foremen');
  const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
  bar.text = '$(home) City'; bar.tooltip = 'Open the city of this folder'; bar.command = 'tinyForemen.open';
  const seen = () => { if (folders().length) bar.show(); else bar.hide(); };
  seen();
  subscriptions.push(log, bar, vscode.workspace.onDidChangeWorkspaceFolders(seen),
    vscode.commands.registerCommand('tinyForemen.open', () => guarded(() => open(context))),
    vscode.commands.registerCommand('tinyForemen.newAgent', () => guarded(async () => { const folder = shown || await choose(); if (folder && await ready(context, folder)) await start(folder); })),
    vscode.commands.registerCommand('tinyForemen.stop', () => guarded(() => stop(context))),
    vscode.window.onDidCloseTerminal(t => { for (const [id, own] of terminals) if (own === t) { terminals.delete(id); void gone(id); } tellRunning(); }));
  // After an update, as soon as this window is the one in use: several would do it all at once.
  let looked = false;
  const look = ({ focused }: vscode.WindowState) => { if (focused && !looked) { looked = true; void guarded(() => renewed(context)); } };
  subscriptions.push(vscode.window.onDidChangeWindowState(look));
  look(vscode.window.state);
}

const port = (): number => vscode.workspace.getConfiguration('tinyForemen').get<number>('port', 4000);
const server = (): string => `http://127.0.0.1:${port()}`;
const folders = (): string[] => (vscode.workspace.workspaceFolders ?? []).filter(f => f.uri.scheme === 'file').map(f => f.uri.fsPath);

async function guarded(go: () => Promise<unknown>): Promise<void> {
  try { await go(); } catch (err) { log.appendLine(String((err as Error).stack ?? err)); void vscode.window.showErrorMessage(`Tiny Foremen: ${(err as Error).message}`); }
}

async function choose(): Promise<string | undefined> {
  const all = folders();
  if (!all.length) { void vscode.window.showInformationMessage('Open a folder first: each folder has a city of its own.'); return undefined; }
  return all.length === 1 ? all[0] : (await vscode.window.showWorkspaceFolderPick({ placeHolder: 'Which folder\'s city?' }))?.uri.fsPath;
}

// ---------- the server ----------

async function started(): Promise<{ folder: string }[] | undefined> {
  try { const all = await (await fetch(`${server()}/api/projects`, { signal: AbortSignal.timeout(2000) })).json() as unknown; return Array.isArray(all) ? all as { folder: string }[] : undefined; } catch { return undefined; }
}
const running = async (): Promise<boolean> => !!await started();

function key(): string {
  try { return fs.readFileSync(path.join(DIR, 'terminal-key'), 'utf8').trim(); } catch { throw new Error('its key is missing: stop Tiny Foremen and start it again'); }
}

async function ask<T>(where: string, body: object): Promise<T> {
  const res = await fetch(server() + where, { method: 'POST', headers: { [KEY_HEADER]: key(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const answer = await res.json() as T & { error?: string };
  if (!res.ok) throw new Error(answer.error ?? `the server said ${res.status}`);
  return answer;
}

// The server runs in the editor's own Node, by itself: it goes on when the editor is closed, for a browser and the phone.
const env = (): NodeJS.ProcessEnv => ({ ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(port()), NO_OPEN: '1' });

const commandOf = (context: vscode.ExtensionContext): string => path.join(context.extensionPath, 'app', 'cli', 'main.js');
const versionOf = (context: vscode.ExtensionContext): string => (context.extension.packageJSON as { version: string }).version;

async function ready(context: vscode.ExtensionContext, folder: string): Promise<boolean> {
  await renewed(context, folder);
  const mine = versionOf(context);
  if (!await running()) {
    if (await vscode.window.showInformationMessage('Tiny Foremen is not running.', { modal: true, detail: 'Start it? It runs on this computer only, and goes on when the editor is closed ("Tiny Foremen: Stop" ends it).' }, 'Start') !== 'Start') return false;
    await hooks(commandOf(context));
    await launch(context, folder, 'Starting Tiny Foremen');
  } else if (context.globalState.get('hooks') !== mine) await hooks(commandOf(context)); // a new version may need more of them
  await context.globalState.update('hooks', mine);
  await ask('/api/projects', { folder });
  return true;
}

async function launch(context: vscode.ExtensionContext, folder: string, title: string): Promise<void> {
  fs.mkdirSync(DIR, { recursive: true });
  const out = fs.openSync(path.join(DIR, 'editor-server.log'), 'w', 0o600);
  const child = spawn(process.execPath, [commandOf(context), folder], { env: env(), cwd: os.homedir(), detached: true, windowsHide: true, stdio: ['ignore', out, out] });
  fs.closeSync(out);
  child.unref();
  let ended = false;
  child.once('exit', () => { ended = true; }); child.once('error', err => { ended = true; log.appendLine(String(err)); });
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title }, async () => {
    for (const until = Date.now() + WAIT; !await running();) {
      if (ended || Date.now() > until) throw new Error(`it did not start: ${path.join(DIR, 'editor-server.log')} says why`);
      await new Promise(done => setTimeout(done, 200));
    }
  });
  await context.globalState.update('server', child.pid);
}

// The server goes on when the editor closes, so after an update of the extension the old one still runs, from a folder the editor
// will delete. The new one takes its place: at once if no agent runs in it, else when the user says so. Only one that was started
// here, and never for an older one (two editors can have different versions).
let renewing: Promise<void> | undefined, later = false;
function renewed(context: vscode.ExtensionContext, opening?: string, sure = false): Promise<void> { return renewing ??= renew(context, opening, sure).finally(() => { renewing = undefined; }); }
async function renew(context: vscode.ExtensionContext, opening: string | undefined, sure: boolean): Promise<void> {
  const all = later ? undefined : await started(), mine = versionOf(context);
  if (!all) return;
  const there = await (await fetch(`${server()}/health`, { signal: AbortSignal.timeout(2000) })).json() as Health;
  if (!behind(there, mine)) return;
  const pid = await own(context), folder = all.map(p => p.folder).find(f => fs.existsSync(f)) ?? opening;
  if (!pid) {
    if (opening) { later = true; void vscode.window.showInformationMessage(`An older Tiny Foremen is running that was not started from this editor. Stop it and open the city again for version ${mine}.`); }
    return;
  }
  if (!folder) return;
  if (there.agents !== 0 && !sure) {
    const detail = `${there.agents === undefined ? 'Agents' : there.agents === 1 ? 'The agent' : `The ${there.agents} agents`} in terminals of a browser or the phone would stop. Their chats stay, and can be carried on.`;
    const text = `Tiny Foremen was updated to ${mine}. Restart it now?`;
    if (!opening) { // nobody waits for it: a note in the corner, for whenever it suits
      void vscode.window.showInformationMessage(`${text} ${detail}`, 'Restart').then(answer => { if (answer) void guarded(() => renewed(context, undefined, true)); });
      return;
    }
    if (await vscode.window.showInformationMessage(text, { modal: true, detail }, 'Restart') !== 'Restart') { later = true; return; }
  }
  process.kill(pid, 'SIGTERM');
  for (const until = Date.now() + WAIT; await running();) {
    if (Date.now() > until) throw new Error('the old version did not stop');
    await new Promise(done => setTimeout(done, 200));
  }
  await launch(context, folder, `Updating Tiny Foremen to ${mine}`);
}

// Without them Claude Code tells the city nothing. The command itself says what is missing, and keeps a backup.
async function hooks(command: string): Promise<void> {
  const run = (...args: string[]) => new Promise<string>((done, fail) => execFile(process.execPath, [command, 'hooks', ...args], { env: env(), windowsHide: true }, (err, out, wrong) => { if (err) fail(new Error(wrong || err.message)); else done(out); }));
  if (!/missing/i.test(await run())) return;
  const answer = await vscode.window.showInformationMessage('Let Claude Code tell the city what it does?', { modal: true, detail: 'This adds Tiny Foremen\'s hooks to your Claude Code settings (~/.claude/settings.json). Your other hooks stay, and a backup is kept.' }, 'Add them', 'Not now');
  if (answer === 'Add them') await run('--yes');
}

// Only one that was started here.
async function stop(context: vscode.ExtensionContext): Promise<void> {
  const pid = await own(context);
  if (!pid || !await running()) { void vscode.window.showInformationMessage('Tiny Foremen was not started from the editor, so it is not stopped from here.'); return; }
  if (await vscode.window.showWarningMessage('Stop Tiny Foremen?', { modal: true, detail: 'Agents in terminals of a browser or the phone stop too. Their chats stay.' }, 'Stop') !== 'Stop') return;
  process.kill(pid, 'SIGTERM');
  await context.globalState.update('server', undefined);
}
async function own(context: vscode.ExtensionContext): Promise<number | undefined> { const pid = context.globalState.get<number>('server'); return pid && await ours(pid) ? pid : undefined; }
// The number may be another program's by now. Windows does not tell what a program was started with, but which one listens at our port.
const ours = (pid: number) => new Promise<boolean>(done => process.platform === 'win32' ? execFile('netstat', ['-ano', '-p', 'TCP'], { windowsHide: true }, (err, out) => done(!err && listener(out, port()) === pid)) : execFile('ps', ['-o', 'command=', '-p', String(pid)], (err, out) => done(!err && out.includes(path.join('app', 'cli', 'main.js')))));

// ---------- the city ----------

async function open(context: vscode.ExtensionContext): Promise<void> {
  const folder = await choose();
  if (!folder || !await ready(context, folder)) return;
  if (!panel) {
    panel = vscode.window.createWebviewPanel('tinyForemen.city', 'City', vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
    panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'icon.png');
    panel.onDidDispose(() => { panel = undefined; shown = ''; });
    panel.webview.onDidReceiveMessage((said: unknown) => guarded(() => heard(said)));
  } else panel.reveal();
  if (shown === folder) return;
  shown = folder;
  panel.title = `City of ${path.basename(folder)}`;
  panel.webview.html = frame(`${server()}/?project=${encodeURIComponent(folder)}&editor#key=${key()}`);
}

const tell = (m: FromEditor): void => { void panel?.webview.postMessage(m); };
const tellRunning = (): void => tell({ type: 'running', ids: [...terminals.keys()], editor: vscode.env.appName });

// What the page may ask for, and nothing else: it never says what to run.
async function heard(said: unknown): Promise<void> {
  const m = fromPage(said);
  if (!m || !shown) return;
  if (m.type === 'ready') tellRunning();
  else if (m.type === 'start') await start(shown, m.chat, m.copy);
  else if (m.type === 'show') terminals.get(m.id)?.show();
  else if (m.type === 'link') await vscode.env.openExternal(vscode.Uri.parse(m.url, true));
  else if (m.type === 'open') await show(shown, m.path);
}

async function start(folder: string, chat?: string, copy?: boolean): Promise<void> {
  const { id, file, args, cwd } = await ask<Recipe>(`/api/terminals?project=${encodeURIComponent(folder)}`, { elsewhere: true, ...chat ? { chat, copy: !!copy } : {} });
  if (!file) throw new Error('it is older than this extension: stop it and start it again');
  const own = terminals.get(id);
  if (own) { own.show(); return; }
  // What a Claude session the editor was started from left behind: the agent would take itself for a part of it.
  const left = Object.fromEntries(Object.keys(process.env).filter(n => n.startsWith('CLAUDE') && n !== 'CLAUDE_CONFIG_DIR').map(n => [n, null]));
  // isTransient: the editor would otherwise start the same session a second time when it opens again.
  const terminal = vscode.window.createTerminal({ name: 'Agent', iconPath: new vscode.ThemeIcon('home'), shellPath: file, shellArgs: args, cwd, env: left, isTransient: true });
  terminals.set(id, terminal); from.set(id, folder);
  terminal.show();
  tellRunning();
  void begun(id, terminal);
}

// The agent walks in once its program really runs.
async function begun(id: string, terminal: vscode.Terminal): Promise<void> {
  const folder = from.get(id);
  if (folder && await terminal.processId && from.has(id)) await say('began', id, folder);
}

// What the server is told of a session goes one after the other: an end that is heard before the beginning would leave its agent in the city.
const saying = new Map<string, Promise<void>>(); // session -> the last that was said of it
function say(what: 'began' | 'ended', id: string, folder: string): Promise<void> {
  const said = (saying.get(id) ?? Promise.resolve()).then(() => ask(`/api/terminals/${what}?project=${encodeURIComponent(folder)}`, { id })).then(() => {}, err => log.appendLine(String(err))); // the server may have stopped before
  saying.set(id, said);
  return said;
}

// Claude Code can't say it itself when its terminal is closed under it: its agent leaves the city.
const from = new Map<string, string>(); // session -> its city
async function gone(id: string): Promise<void> {
  const folder = from.get(id);
  if (!folder) return;
  from.delete(id);
  await say('ended', id, folder);
}

async function show(folder: string, name: string): Promise<void> {
  const file = inside(folder, name);
  if (!file) throw new Error(`${name} is not there any more`);
  const uri = vscode.Uri.file(file);
  if (fs.statSync(file).isDirectory()) await vscode.commands.executeCommand('revealInExplorer', uri);
  else await vscode.window.showTextDocument(uri, { viewColumn: vscode.ViewColumn.One });
}

// The editor closes, and its terminals with it.
export async function deactivate(): Promise<void> { for (const id of [...from.keys()]) void gone(id); await Promise.all(saying.values()); }
