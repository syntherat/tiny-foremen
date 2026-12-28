# Installation

## What you need

| | |
|---|---|
| [Node.js](https://nodejs.org) | 24 or newer (`node --version`) |
| git | to list a project's files (and to leave out the ignored ones) |
| A modern browser | the city is drawn there |
| [Claude Code](https://claude.com/claude-code) | for real workers |

Developed on macOS; the tests also run on Linux. Tried on Windows 11 (Intel/AMD) from the source, as the npm package in PowerShell, cmd and Git Bash,
and as the VS Code extension, with a pretend `claude` and with the real one (2.1.358, from npm). Not tried on Windows: an ARM computer, the phone.

On Windows a folder has one city however its name is written: `C:\Dev\Shop` and `c:\dev\shop` are the same (`server/folders.ts`).
A city saved under another spelling by an older version is taken over at the next start (`server/oldNames.ts`). A name in a link is only compared with the started projects, never looked up on the disk.

## Install

Try it without installing, from your project's folder:

```bash
npx tiny-foremen
```

Or install the `tiny-foremen` command, for any folder:

```bash
npm install -g tiny-foremen
```

In PowerShell, Windows may say that "running scripts is disabled on this system": that is so for every command of npm's. Add `.cmd` to it
(`npx.cmd tiny-foremen`, `tiny-foremen.cmd`), or use the Command Prompt.

### The demo

```bash
npx tiny-foremen demo
```

It opens Corner Shop, an invented web shop whose city is finished, with a pretend crew at work: they read, edit, plan, call helpers and services,
run tests (some fail, and are mended) and rest. Soon after you open the page one of them starts a new folder, for which an office tower goes up in ten
minutes, and asks for your OK. Nobody has to answer: it goes on after 20 seconds.

| | |
|---|---|
| What it needs | Node.js 24 or newer. No project, git or Claude Code |
| Where it runs | http://127.0.0.1:4040, or a free port if that one is taken. `PORT` and `NO_OPEN` work here too |
| What it leaves alone | your projects, cities, chats, hooks and settings: it has a temporary folder and a home of its own, deleted when you stop it (Ctrl+C) |
| Its day | always the same clear morning in May. Take `&date=...` out of the address for today's light and weather |
| "New agent" and the terminal | only say that this is the demo. No Claude Code is ever started |

A folder of yours called `demo` still opens with `tiny-foremen ./demo`.

The city is in `demo/`: a saved city like any other, so later versions bring it up to date when they open it. `scripts/pack-demo.ts` makes those files from a
saved city of an invented project (never a real one: its folder names go to everybody), and `cli/demoCrew.ts` is what the crew does.

### From the source

To work on the code:

```bash
git clone https://github.com/syntherat/tiny-foremen.git
cd tiny-foremen
npm install
npm start
```

## Start

| Command | What it does |
|---|---|
| `tiny-foremen` | start for the folder you're in |
| `tiny-foremen /path/to/project` | start for another project |
| `tiny-foremen demo` | look at a finished city with a pretend crew first ([the demo](#the-demo)) |
| `tiny-foremen hooks` | only check and add the Claude Code hooks |
| `tiny-foremen fresh [path]` | forget a project's saved town and lay it out again (stop the server first) |
| `tiny-foremen backup` | copy every saved town into `~/.claude/tiny-foremen/backups/`, checked, without changing them (safe while running) |
| `tiny-foremen city railway` | lay every city's railway again, round its buildings, with a checked backup first (stop the server; asks first; takes a few minutes); add `undo` to go back |
| `tiny-foremen city bays` | give the cities kerb parking and loading bays ([bays.md](bays.md); stop the server; asks first); add `undo` to take them away |
| `tiny-foremen city goods` | give the cities the farms, food plants, warehouses and factories their people need ([goods.md](goods.md); stop the server; asks first); add `undo` to take them away |
| `tiny-foremen city services` | give the cities power, water and recycling, police and fire stations and hydrants ([utilities.md](utilities.md); stop the server; asks first); add `undo` to take them away |
| `tiny-foremen city land` | let new homes, gardens and works of the cities go by the air and the land value ([land.md](land.md); stop the server; asks first); add `undo` to choose as before |
| `tiny-foremen city stadium` | make the round stadiums bigger, where there is empty land for it ([events.md](events.md#the-stadiums); stop the server; asks first); add `undo` to go back |
| `tiny-foremen city airport` | keep land for an airport in every city, and open it where the project's size or work has earned it ([airport.md](airport.md); stop the server; asks first); add `undo` to take it away |
| `tiny-foremen city rebuild [path]` | plan one project's city again from the start: its work stays, its buildings and streets stand in other places, on the land and by the rules of today. It happens the next time the project is opened, in a minute or two (stop the server; asks first; keeps a copy). `city rebuild undo [path]` puts the old city back |
| `tiny-foremen city money` | keep the savings of cities from before ([money.md](money.md); stop the server; asks first); add `undo` to forget them |
| `tiny-foremen city people` | let the cities build homes, shops and schools as work earns them (stop the server; asks first); add `undo` to take them away |
| `tiny-foremen restore <backup folder>` | put a backup of the saved towns back (stop the server; asks first) |

Running from the source, use `npm start --` in place of `tiny-foremen`, from the cloned folder.

| Setting | What it does |
|---|---|
| `PORT=5000` | another port (default 4000); the hooks are pointed there too |
| `NO_OPEN=1` | don't open the browser |
| `NO_UPDATE_CHECK=1` | don't ask npm at the start whether there is a newer version |
| `TINY_FOREMEN_DIR=/some/folder` | keep towns somewhere other than `~/.claude/tiny-foremen` |

## Claude Code hooks

Tiny Foremen hears about Claude through hooks in `~/.claude/settings.json`. On start it
lists any that are missing and asks before adding them. It keeps your other hooks, and saves
a backup as `settings.json.bak-tinyforemen`. To do it by hand, merge in
[hooks/claude-settings.json](../hooks/claude-settings.json).

Start a new Claude Code session afterwards: running ones don't pick hooks up. If the server isn't
running, the hooks fail quietly and Claude carries on.

## Leaving files out of the town

Git-ignored files are left out already. For others, add an `.tinyforemenignore` file at the
project's root: one path per line, a folder ends in `/`, `#` starts a comment.

## Update

```bash
npm install -g tiny-foremen@latest
```

Restart the server afterwards. `tiny-foremen` says at the start when npm has a newer version. From the source: `git pull`, then `npm install`,
and restart. The VS Code extension updates itself, and its server too ([releasing.md](releasing.md)).

## Uninstall

1. Remove the hooks whose URL ends in `/hooks/claude` from `~/.claude/settings.json`.
2. Run `npm uninstall -g tiny-foremen`, or delete the cloned folder.
3. Delete `~/.claude/tiny-foremen/` (your saved towns).

## Troubleshooting

| Problem | Try |
|---|---|
| `Unknown file extension ".ts"` or a syntax error on start | Node is too old: install 24 or newer |
| The city shows but no workers come | run `tiny-foremen hooks`, then start a new Claude Code session in a project you started |
| The page says "Planning the city" | a project's first plan takes a few seconds, once. Its railway follows, within a minute or so, in a big project a few minutes; you can use the city meanwhile |
| A project doesn't show workers | only started projects do: run `tiny-foremen` in its folder, or press `C` and pick it under "Not started yet" |
| `EADDRINUSE` | another program uses port 4000: set `PORT`, and let it update the hooks |
| Some files are missing | a town shows at most 5,000 files; leave out what you don't need with `.tinyforemenignore` |
