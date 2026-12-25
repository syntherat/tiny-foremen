# Claude Code beside the city

A panel beside the city with the real Claude Code in it: start an agent, type to it, answer it. It is shut until you open it.

| Part | What it does |
|---|---|
| **New agent**, bottom left | starts Claude Code in this project and opens the panel; the agent walks into the city like any other |
| **Terminal** in the tools, or `A` | opens and shuts the panel. Shutting it stops nothing |
| Cards, right | one for each session: blue works, red needs your OK, green is your turn, grey has ended. A click opens it. A click on the agent in the city, or "Go there" on an alert, does the same if it runs here |
| The panel | the agent's own terminal. Shift and Enter makes a new line. Pull its left edge to make it wider |
| The map, the plan drawer | get the whole window: the panel goes out of the way, and comes back as it was when you close them |
| **Stop agent** | asks once more, then ends that Claude Code. The conversation stays with Claude Code |

An agent that runs in the Claude app or in a terminal of yours has a card too. You can't type to it from here, but read what is said, and go
on in a copy. Earlier conversations: [chats.md](chats.md).

## What it needs

- The `claude` command ([Claude Code](https://code.claude.com/docs)). The panel says so if it isn't there. It has a sign-in of its own.
  On Windows both kinds are found: `claude.exe`, and npm's `claude.cmd`, of which the program behind it is started (`programOf`).
- The hooks ([installation.md](installation.md)), for the agent to be seen in the city.
- `@lydell/node-pty`, the part that makes a real terminal. npm installs it for macOS, Linux and Windows; it is optional, and
  without it the rest of Tiny Foremen works as before.

## The plan's limits

A water tower for the 5 hours and a storage tank for the week, in the bar at the top, show what is left of your Claude plan: blue, yellow from
35%, red from 15%. A click, or `L`, says when they are full again and how old the numbers are.

- Claude Code tells these numbers only to a status line, on a Pro or Max plan, after an answer. Agents started here get one on
  their command line (`--settings`); your own settings stay as they are, and a status line of your own is still shown (`hooks/limits.mjs` runs it).
- They count for the whole account Claude Code is signed in to, also what was used elsewhere. But sessions elsewhere don't pass them on: the tanks
  change with the next answer of an agent here. Before the first one there are no tanks.
- Only the two percentages and their times are passed on, to this computer's server, and kept in `~/.claude/tiny-foremen/limits.json`. A page gets them with the key only.
- On Windows it needs `node` in the PATH. Claude Code runs status lines in Git Bash there, or in PowerShell if there is none; yours is run in the same one.

`server/terminal/limits.ts` keeps them, `client/city/ui/tanks.ts` draws them. Of what two sessions say the newer counts: an idle one repeats its old numbers.

## By keyboard

| Key | Does |
|---|---|
| `H`, `A`, `L` | chats, terminal, the plan's limits |
| `F6`, `Shift` and `F6` | to the next part: chats, city, terminal. In the terminal it is the way out, as Tab and Esc are Claude Code's there |
| `Ctrl` and `V`, `Ctrl` and `C` | on Windows, in the terminal: paste, and copy what is marked. With nothing marked `Ctrl` and `C` goes to Claude Code |
| Arrows up and down, Enter | in the chats: from the search down the list, and open one |
| Arrows left and right | on the panel's left edge: wider, narrower |
| `Esc` | shuts the panel you are in, but not a terminal |

## Safety

Whoever types into a terminal can run anything on your computer. So:

| Rule | How |
|---|---|
| Only this computer | the server listens on `127.0.0.1` and answers only to that name (`server/localHost.ts`). Your own phone too, once you let it in, with a key of its own ([phone.md](phone.md)) |
| Only our own page | requests and lines that come from another site's page are refused |
| Only with the key | made once, in `~/.claude/tiny-foremen/terminal-key`, readable by you only. A page gets it from a link that Tiny Foremen opens in your browser: when it starts, or when you press Unlock (also if it was started with `NO_OPEN=1`). It is behind the link's `#`, which browsers send nowhere, and is taken out of the address at once |
| Nothing skipped | Claude Code starts with your own settings and asks for permission as always |

To make every page need a new key: stop Tiny Foremen, delete that file, start it again.

## How it works

```
page (xterm.js) ──WebSocket /terminal──> server ──a terminal without a window──> claude --session-id <id>
     ▲                                     │                                             │
     └── the whole screen, then every change                                hooks with the same id ──> the city
```

- `server/terminal/terminals.ts` runs them, 12 at most. It keeps each screen (`@xterm/headless`), so a reload or a second page
  gets it as it is. A page that can't keep up is cut off, comes back and gets the screen afresh.
- A terminal has one size: with several pages open, that of the page you click in. A page only asks for a size. The server tells every page the new one,
  the asking one too, at its place in the text, so all of them wrap the same text in the same places.
- What a program asks its terminal, such as where the cursor is, the server's own screen answers, once; the pages keep quiet.
- On Windows the terminals run in the console part that comes with node-pty (`useConptyDll`). Windows' own writes the whole screen again at every new size, and lines
  were then there twice, or gone.
- The session's id is chosen by the server, so its hooks tell which agent in the city it is. Its files go by the folder its own first hook names: a project opened through a link has another name there. When it ends, however it ends, the
  agent leaves.
- What a Claude session left in the server's surroundings is not passed on (`claudeEnv`), or an agent would take itself for a part of it.
- The agents run inside the server: stopping Tiny Foremen stops them, and once it is stopping no new one starts.
- `client/city/ui/work.ts` is the panel, the cards and the buttons; `terminalView.ts` (with xterm.js) loads with the first terminal.
  The page's parts go by the width the panel leaves them (`@container city` in `city.css`), not by the window's.

| Request | What |
|---|---|
| `GET /api/terminals` | what runs in a project (only with the key), and what is missing to start one |
| `POST /api/terminals` | start one: `{id}`; with `{chat, copy}` carry on an old one ([chats.md](chats.md)) |
| `POST /api/terminals/close` | `{id}`: stop it, or put an ended one away |
| `POST /api/terminals/began`, `/ended` | `{id}`: from the editor, that an agent in one of its own terminals runs, or is over |
| `POST /api/terminals/key` | open the link with the key in the user's browser |
| `POST /hooks/limits` | the plan's limits, from the status line |
| `event: terminals` on the event stream | the list, or the limits, are other ones now |

## Trying it without Claude

`TINY_FOREMEN_CLAUDE=scripts/pretend-claude.mjs npm start` uses a stand-in that repeats what you type, sends hooks and shows a
made-up change; type `limits 38 27` for tanks with that much used. The tests use it: `server/terminal/{terminals,limits}.test.ts`, `client/city/ui/tanks.test.ts`, `client/city/ui/work.test.ts`.

The idea of a terminal beside the agents, and much of how to do it safely, comes from
[Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents) (MIT). No code of theirs is used.
