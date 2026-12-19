# Installation

## What you need

| | |
|---|---|
| [Node.js](https://nodejs.org) | 24 or newer (`node --version`): it runs the TypeScript directly, so there is no build step |
| git | to get the code, and to list a project's files |
| A modern browser | the town is drawn there |
| [Claude Code](https://claude.com/claude-code) | for real workers; the demo works without it |

Developed on macOS; the tests also run on Linux. Windows hasn't been tested.

## Install

```bash
git clone https://github.com/syntherat/agent-world.git
cd agent-world
npm install
```

Optional, for an `agent-world` command that works in any folder:

```bash
npm link
```

It isn't on npm: the `agent-world` package there is a different project.

## Start

| Command | What it does |
|---|---|
| `agent-world` | start for the folder you're in |
| `agent-world /path/to/project` | start for another project |
| `agent-world hooks` | only check and add the Claude Code hooks |
| `agent-world fresh [path]` | forget a project's saved town and lay it out again (stop the server first) |

Without `npm link`, use `npm start --` in place of `agent-world`, from the cloned folder.

| Setting | What it does |
|---|---|
| `PORT=5000` | another port (default 4000); the hooks are pointed there too |
| `NO_OPEN=1` | don't open the browser |
| `AGENT_WORLD_DIR=/some/folder` | keep towns somewhere other than `~/.claude/agent-world` |

## Claude Code hooks

Agent World hears about Claude through hooks in `~/.claude/settings.json`. On start it
lists any that are missing and asks before adding them. It keeps your other hooks, and saves
a backup as `settings.json.bak-agentworld`. To do it by hand, merge in
[hooks/claude-settings.json](../hooks/claude-settings.json).

Start a new Claude Code session afterwards: running ones don't pick hooks up. If the server isn't
running, the hooks fail quietly and Claude carries on.

## Leaving files out of the town

Git-ignored files are left out already. For others, add an `.agentworldignore` file at the
project's root: one path per line, a folder ends in `/`, `#` starts a comment.

## Update

```bash
git pull
npm install
```

Then restart the server.

## Uninstall

1. Remove the hooks whose URL ends in `/hooks/claude` from `~/.claude/settings.json`.
2. If you ran `npm link`, run `npm rm -g agent-world`.
3. Delete the cloned folder, and `~/.claude/agent-world/` (your saved towns).

## Troubleshooting

| Problem | Try |
|---|---|
| `Unknown file extension ".ts"` or a syntax error on start | Node is too old: install 24 or newer |
| The town shows but no workers come | run `agent-world hooks`, then start a new Claude Code session in a project you started |
| A project doesn't show workers | only started projects do: run `agent-world` in its folder, or press `M` and click its foggy island |
| `EADDRINUSE` | another program uses port 4000: set `PORT`, and let it update the hooks |
| Some files are missing | a town shows at most 5,000 files; leave out what you don't need with `.agentworldignore` |
