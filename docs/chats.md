# The chats of a project

A panel left of the city with everything said to Claude Code in this project: look for something, read it, carry on with it. It is shut
until you open it.

| Part | What it does |
|---|---|
| **Chats** in the tools, or `H` | opens and shuts the panel. Beside an open terminal it needs a window 1100 pixels wide; in a smaller one, opening one shuts the other |
| Search | looks through the titles and all that you and Claude said. Every word has to be in the chat; titles come first, then the words side by side, then the rest. The arrow keys go down the list |
| The list | this project's chats, newest first, with those of its worktrees. A letter and a dot: its agent is in the city now, in the colours of the cards ([terminal.md](terminal.md)) |
| A click | shows the chat on the right: what was said, and the steps in between in short lines. If it runs in a terminal here, that opens |
| **Carry on here** | Claude Code goes on with it in the terminal, in the folder it ran in |
| **Go on in a copy** | in its place while the chat's agent is in the city from somewhere else (the Claude app, a terminal of yours): two at once would write into the same conversation. The first one stays as it is |
| This account, All accounts | there if the Claude app has chats of more than one account on this computer |

A chat whose folder is gone (a worktree that was removed) can only be read. Other projects' chats: change the project in the plan drawer.

An agent counts as gone after an hour without a word, so an old chat that is still open in the Claude app gets "Carry on here" too. Don't type in both.

## Accounts

Claude Code keeps the chats of all accounts in one place. The Claude app has a list for each account in its own folder, so the panel can
leave out those of the account that isn't signed in. A chat in no list, one from a terminal for example, is always shown. The lists
are the app's own files: if they can't be read, or the app isn't there, all chats are shown and the switch is gone. Cities don't change with the account.

## Safety

Chats can hold anything, passwords too. So:

- They are given only to a page with the key, on this computer ([terminal.md](terminal.md), "Safety").
- They are read, never changed, and nothing of them is saved or logged: not in the city, not in a file. Their words are in the
  memory of one thread, which ends 5 minutes after the last question.
- Of the app's lists only the chats' ids are used. Nothing about an account reaches the page, only how many chats belong to another one.
- What a tool gave back (files, output) is not taken, and the page puts everything in as text, never as HTML.

## How it works

`~/.claude/projects/<folder>/<session>.jsonl` (or in `CLAUDE_CONFIG_DIR`) is one JSON object a line and is only added to. Nearly all of
it is what tools gave back; those lines are known by how they begin and are never parsed. 32 chats of 1.9 GB take 0.8 s the first time and
22 MB of memory; after that only what is new is read, a list takes 2 ms and a search 5 ms.

| File | Job |
|---|---|
| `server/chats/words.ts` | what was said, out of the lines; the steps in short |
| `server/chats/records.ts` | which chats are a project's, the list, the search, reading in parts of 80 |
| `server/chats/accounts.ts` | the Claude app's lists (macOS, Windows, Linux) |
| `server/chats/{chats,worker}.ts` | the thread it runs in |
| `client/city/ui/{chats,chatView,chatTime}.ts` | the panel, a chat to read, how long ago |
| `client/city/ui/sides.ts` | both panels: which is open, how wide, what fits, and how they slide ([interface.md](interface.md)) |

| Request, only with the key | What |
|---|---|
| `GET /api/chats?project=&find=&all=1` | the list, 200 at most, how many more, and how many of another account (`shared/chats.ts`) |
| `GET /api/chats/read?project=&id=&before=` | 80 messages and steps, the last ones or those before a number |
| `POST /api/terminals` with `{chat, copy}` | carry on: `claude --resume <id>`, a copy with `--fork-session` and a new id |

The page asks again every 5 seconds while the panel is open, and every 4 for a chat that is being read.

Tests: `server/chats/chats.test.ts`, `server/terminal/terminals.test.ts`, `client/city/ui/chatView.test.ts`, all with made-up chats.
