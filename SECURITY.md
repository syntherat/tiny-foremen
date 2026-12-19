# Security

## Reporting a problem

Please don't open a public issue. Use
[private vulnerability reporting](https://github.com/syntherat/tiny-foremen/security/advisories/new)
instead: only the maintainer sees it. Say what you found, how to reproduce it, and
what someone could do with it.

This is a project run in spare time, so there is no promised response time. Fixes go
to the latest version on `main`; older versions aren't patched.

## What Tiny Foremen can see

| What | Why |
|---|---|
| Claude Code hook payloads (file paths, edits, commands) | to show what each agent is doing |
| File names in the projects you start | to build the town |
| Saved sessions in `~/.claude/projects/` | for replays, and to list projects on the map |

The server listens on `127.0.0.1` only, refuses requests addressed to any other name, and sends
none of this to another machine. It has no login: any program running on your computer can talk to it. Don't expose its port to a
network, through a tunnel or a proxy.
