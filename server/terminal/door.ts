// How a page gets to the terminals: only one of this server's own pages, and only with the key (key.ts).
//
//   GET  /api/terminals          what runs in a project, and whether something can be started
//   POST /api/terminals          start Claude Code in a project
//   POST /api/terminals/close    stop one, or put an ended one away
//   POST /api/terminals/key      open the link with the key in the user's browser
//   WebSocket /terminal          one terminal: its screen, and what is typed
import http from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { KEY_HEADER, TERMINAL_PATH, type FromPage, type TerminalState, type ToPage } from '../../shared/terminal.ts';
import type { Phone } from '../phone.ts';
import { openPage } from '../openPage.ts';
import { fits, readKey, withKey } from './key.ts';
import type { PlanLimits } from './limits.ts';
import type { Terminals } from './terminals.ts';

const HELLO_MS = 5000; //              to show the key in
const AGAIN_MS = 3000; //              between two links opened
const LARGEST = 1024 * 1024; //        bytes typed or pasted at once
const BEHIND = 8 * 1024 * 1024; //     bytes a page may lag: then it is cut off, comes back and gets the screen as it is

export class Door {
  private readonly terminals: Terminals;
  private readonly limits: PlanLimits;
  private readonly phone: Phone;
  private readonly key = readKey();
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: LARGEST });
  private opened = 0;

  constructor(terminals: Terminals, limits: PlanLimits, phone: Phone, server: http.Server) {
    this.terminals = terminals; this.limits = limits; this.phone = phone;
    server.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
      if (/^vite/.test(req.headers['sec-websocket-protocol'] ?? '')) return; // Vite's own, from the source
      if (URL.parse(req.url ?? '/', 'http://localhost')?.pathname !== TERMINAL_PATH) { socket.end('HTTP/1.1 404 Not Found\r\n\r\n'); return; }
      const { host, origin } = req.headers;
      if (!phone.who(req) || origin !== `http://${host}`) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
      this.sockets.handleUpgrade(req, socket, head, ws => this.meet(ws, this.keyOf(req)));
    });
  }

  // The phone has a key of its own, which goes when it is locked out (phone.ts).
  private keyOf(req: http.IncomingMessage): string | undefined { const who = this.phone.who(req); return who === 'here' ? this.key : who && this.phone.key; }
  holdsKey(req: http.IncomingMessage): boolean { const key = this.keyOf(req); return !!key && fits(key, req.headers[KEY_HEADER]); }

  state(req: http.IncomingMessage, folder: string): TerminalState {
    const open = this.holdsKey(req), { problem } = this.terminals, limits = this.limits.now;
    return { ...(problem ? { problem } : {}), ...(this.phone.who(req) === 'phone' ? { phone: true } : {}), open, terminals: open ? this.terminals.list(folder) : [], ...(open && limits ? { limits } : {}) };
  }

  // Whoever asks for the key only makes it appear in the user's own browser.
  openLink(host: string, folder: string): void {
    if (Date.now() - this.opened < AGAIN_MS) return;
    this.opened = Date.now();
    openPage(withKey(`http://${host}/?project=${encodeURIComponent(folder)}`, this.key));
  }

  private meet(ws: WebSocket, key: string | undefined): void {
    let id: string | undefined, leave: (() => void) | undefined;
    const late = setTimeout(() => ws.terminate(), HELLO_MS), send = (m: ToPage) => { if (ws.bufferedAmount > BEHIND) ws.terminate(); else ws.send(JSON.stringify(m)); };
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { clearTimeout(late); leave?.(); });
    ws.on('message', raw => {
      let m: FromPage;
      try { m = JSON.parse(String(raw)) as FromPage; } catch { ws.terminate(); return; }
      if (id === undefined) {
        clearTimeout(late);
        if (m?.type !== 'hello' || !key || !fits(key, m.key)) { ws.close(4003, 'no key'); return; }
        id = String(m.id);
        leave = this.terminals.watch(id, send);
        if (!leave) ws.close(4004, 'no such terminal');
      } else if (m.type === 'input' && typeof m.data === 'string') this.terminals.input(id, m.data);
      else if (m.type === 'size') this.terminals.resize(id, m.cols, m.rows, send);
    });
  }
}
