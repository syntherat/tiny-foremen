// What the server and the page say to each other about terminals (docs/terminal.md).

export type TerminalInfo = { id: string; title: string; ended?: number }; // id: the session's; ended: how it ended, once it has
export type Recipe = { id: string; file: string; args: string[]; cwd: string }; // a session to be run in an editor's terminal: its id, and the command
// used: percent of it. until: ms, when it is full again. The plan's, of the account Claude Code is signed in to.
export type Limit = { used: number; until: number };
export type Limits = { hours?: Limit; week?: Limit; at: number }; // at: when Claude Code said so
export type TerminalState = {
  problem?: 'no-terminal' | 'no-claude' | 'demo'; // nothing can be started: the terminal part doesn't work here, Claude Code isn't installed, or this is `tiny-foremen demo`
  phone?: true; //                          the page is on the user's phone
  open: boolean; //                         this page has the key
  terminals: TerminalInfo[]; //             of this project; none without the key
  limits?: Limits; //                       with the key, once a session started here has had an answer, on a plan that has them
};

export type FromPage =
  | { type: 'hello'; key: string; id: string } // first, else the line is cut
  | { type: 'input'; data: string }
  | { type: 'size'; cols: number; rows: number };
export type ToPage =
  | { type: 'screen'; data: string; cols: number; rows: number } // all of it as it is now, to start with
  | { type: 'size'; cols: number; rows: number } //                 it has this size from here on: what came before was for the old one
  | { type: 'output'; data: string }
  | { type: 'end'; code: number };

export const KEY_HEADER = 'x-tiny-foremen-key';
export const TERMINAL_PATH = '/terminal';
