# Contributing

Thanks for wanting to make Tiny Foremen better. Bug reports, ideas, docs, art and code
are all welcome. By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md).

## Before you start

- **Small fix?** Just open a pull request.
- **Something bigger?** Open an issue first, so we agree on the idea before you spend time on it.
- **Security problem?** Report it privately, see [SECURITY.md](SECURITY.md).

## How changes get in

Nobody outside the project can push to `main`. Every contribution goes through a pull request from a fork:

1. Fork the repository on GitHub.
2. Clone your fork and make a branch (use your own GitHub name):

   ```bash
   git clone https://github.com/YOUR-NAME/tiny-foremen.git
   cd tiny-foremen
   git checkout -b my-change
   ```

3. Make the change, then check it:

   ```bash
   npm test
   npm run check
   npm run check:page   # for changes to the page: a made-up city grows in a real browser (needs Chrome, under a minute)
   ```

4. Commit, push to your fork, and open a pull request against `main`.

A pull request can be merged when the CI check passes, the code owner
([@syntherat](https://github.com/syntherat)) has approved it, and review comments are
resolved. A new push after an approval needs a new approval. Pull requests are squashed
into one commit. If it's your first one, CI waits until the maintainer, syntherat, starts it.

## Setting up

You need [Node.js](https://nodejs.org) 24 or newer and git. Claude Code isn't needed: after `npm install`, `npm start -- demo` opens an
invented city with a crew at work ([the demo](docs/installation.md#the-demo)). To work on a city of your own project:

```bash
npm install
npm start
```

Then, in a second terminal, send in some workers:

```bash
npm run demo
```

It writes a `demo-site/` folder to the project shown, and deletes it at the end.

| Change in | To see it |
|---|---|
| `client/` | the page reloads by itself |
| `server/`, `shared/`, `cli/` | stop the server (Ctrl+C) and start it again |

`npm run build` makes the npm package's files in `dist/`; you only need it when changing how the app is packaged.

To keep your test cities away from your real ones, set `TINY_FOREMEN_DIR` to another folder.

## Finding your way around

| Folder | What's in it |
|---|---|
| `client/` | the page: everything you see; the city is drawn in 3D with three.js |
| `server/` | hooks in, towns and cities built and saved, events out to the page |
| `shared/` | code both sides use: formats, the land, paths, rules |
| `cli/` | the `tiny-foremen` command |
| `editor/` | the extension for VS Code |
| `docs/` | how each part works; start with [architecture.md](docs/architecture.md) |

## Style

- Plain, readable code over clever code. Small files, one job each.
- Comments say why, not what.
- Tests sit next to the code (`thing.test.ts`) and use Node's own test runner. Add one for any logic you change.
- Node runs the TypeScript directly, so no syntax that needs compiling (enums, parameter properties).
- Think twice before adding a dependency. What the page uses is bundled into it; the npm package installs only what the terminal needs.
- No em dashes in code or docs; use a comma, a colon or a plain hyphen.
- If behaviour changes, update the matching file in `docs/`.

## Changing the land or the harbour

Saved towns hold only the map; the land is worked out again each time. If you change how
the land or the harbour is shaped, raise `TOWN_VERSION`, or saved towns end up in new lakes. A test
reminds you. See [docs/town.md](docs/town.md), "Saved towns".

## Art

Only add art whose licence allows sharing and changing it (CC0 is best, CC-BY is fine).
Put the licence next to the files, and add the credit to the README and
[client/public/art/README.md](client/public/art/README.md). See [docs/art.md](docs/art.md).

## Licence

Code you contribute is released under the [MIT licence](LICENSE), like the rest of the project.
