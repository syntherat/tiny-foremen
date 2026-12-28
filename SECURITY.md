# Security

## Reporting a problem

Please don't open a public issue. Use
[private vulnerability reporting](https://github.com/syntherat/tiny-foremen/security/advisories/new)
instead: only the maintainer, [@syntherat](https://github.com/syntherat), sees it. Say what you found, how to reproduce it, and
what someone could do with it.

This is a project run in spare time, so there is no promised response time.

## Supported versions

| Version | Gets fixes |
|---|---|
| latest `main` | yes |
| anything older | no, please update |

## What counts

- Another website or computer reading your cities, file names or sessions
- Reading or writing files outside the projects you started and Tiny Foremen's own data folder
- Running commands through a hook payload, a file name or a saved session
- Script injection (XSS) in the page, for example through a file name
- Damage to your Claude Code settings when the hooks are added

Other programs already running on your computer can reach the server: that is a known
limit, not a vulnerability.

## What Tiny Foremen can see

| What | Why |
|---|---|
| Claude Code hook payloads (file paths, edits, commands) | to show what each agent is doing |
| File names in the projects you start | to build the city |
| Saved sessions in `~/.claude/projects/` | to list your projects, to count the work done before, and to show a project's chats when you open them |

The server listens on `127.0.0.1` only, refuses requests addressed to any other name, and sends
none of this to another machine. It has no login: any program running on your computer can
talk to it. Don't expose its port to a network, through a tunnel or a proxy.
Installed from npm, the command asks npm's registry at the start for the newest version number, and sends nothing along (`NO_UPDATE_CHECK=1` stops that).
The one way in from another device is your own phone over Tailscale, which you switch on yourself: [docs/phone.md](docs/phone.md#safety).
