# Releasing and updates

One release on GitHub sends a new version to npm, the VS Code Marketplace and Open VSX.

## How an update reaches people

| Installed from | It arrives |
|---|---|
| VS Code Marketplace, Open VSX | by itself, unless the user switched that off. The editor then asks to restart its extensions |
| `npm install -g` | when the user runs `npm install -g tiny-foremen@latest`. `tiny-foremen` says so at the start when there is a newer one |
| `npx tiny-foremen` | npx may keep an older copy; `npx tiny-foremen@latest` never does |
| a `.vsix` file | when the user installs the next one |

Saved cities are in the data folder, not in the program: every version must read what older ones saved.

## After an update

- **The server.** It goes on when the editor closes, so the old one would still run. The new extension puts its own in its place (`renew` in
  `editor/extension.ts`): at once if no agent runs in the server's own terminals, else it asks first. Agents in the editor's terminals go on.
  It never replaces a newer one, nor one that was started outside the editor: then it only says so.
- **An open page** loads itself again when the server that comes back is another version (`client/city/app.ts`).
- **What is new.** An alert, "Updated to 0.2.0", leads to that release's page on GitHub, until it is read or put away. Each browser is told once.
- **Hooks.** A new version of the extension looks once whether some are missing, and asks.

`GET /health` says which version runs, and how many agents would stop with it.

`tiny-foremen`, installed from npm, asks npm's registry at the start for the newest version number. Nothing is sent along;
`NO_UPDATE_CHECK=1` leaves it out. The source and the extension never ask.

## Making a release

There is one version, in `package.json`; the extension gets the same.

The website, https://tiny-foremen.sounakpal.dev, is the `homepage` in `package.json` and `editor/package.json`. npm and the stores show that, and the READMEs, as they were at the last release.

1. `npm version minor --no-git-tag-version` (or `patch`), and get it onto `main`.
2. Optional: Actions, "Publish", "Run workflow" checks and packs everything and publishes nothing. The files are under "Artifacts".
3. On GitHub: Releases, "Draft a new release", a new tag `v` and the version (`v0.2.0`) on `main`, and what is new as its text: that is what the alert leads to.
4. "Publish release". `.github/workflows/publish.yml` checks the tag, runs the tests, packs, and publishes to all three.

If one store fails, run only the failed job again: versions that are there already are left alone.

## Setting it up, once

No passwords or tokens are kept on GitHub: each store trusts the file `publish.yml` in `syntherat/tiny-foremen`. Renaming either means telling all three.

| Store | To do |
|---|---|
| npm | the package's Settings, "Trusted Publisher", GitHub Actions: `syntherat`, `tiny-foremen`, `publish.yml`, no environment; allow `npm publish`. A new entry lapses if nothing is published within 2 days, so do it on the day of the release. Or, signed in: `npm trust github tiny-foremen --file publish.yml --repo syntherat/tiny-foremen --allow-publish` |
| VS Code Marketplace | at [marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage), make the publisher `syntherat`; then "Trusted Publishing", "Create": the same owner, repository and workflow, no environment |
| Open VSX | an [Eclipse account](https://accounts.eclipse.org/user/register) with the GitHub name in it; log in at [open-vsx.org](https://open-vsx.org) with GitHub, then with Eclipse in the settings, and agree to the publisher agreement. The rest comes after the first release, see below |

The Marketplace took the very first version this way too (0.3.0), but kept only the first of the six files, though the log said "Published" for all. Most likely the other five came while it was still checking the new extension. Running that job again (Actions, the release's run, "marketplace", re-run) sent the missing five; each showed 6 to 10 minutes later. So look at the extension's page after a release: all six kinds have to be there.

Open VSX only trusts a workflow for the owner of a namespace, and gives a namespace an owner only once something is published in it. So its job fails at the first release, and this is done by hand once:

1. Upload the six files, one at a time (all at once, some fail with "Namespace already exists"), from the release page at [open-vsx.org/user-settings/extensions](https://open-vsx.org/user-settings/extensions). That makes the namespace `syntherat`, as it is the GitHub name.
2. Ask to own it: an [issue](https://github.com/EclipseFdn/open-vsx.org/issues) with their namespace template ([their guide](https://github.com/EclipseFdn/open-vsx.org/wiki/Managing-Namespaces)).
3. Once it is yours, add the workflow at [open-vsx.org/user-settings/trusted-publishers](https://open-vsx.org/user-settings/trusted-publishers).

## The files for the stores

`npm run pack:editor` makes one `.vsix` of 74 to 77 MB for each kind of computer (Mac, Linux and Windows, each Intel/AMD and ARM) in `vsix/`, in
about four minutes; `npm run pack:editor -- darwin-arm64` only one. The part that runs terminals differs; it comes from npm as `package-lock.json` has it.

## Files

`.github/workflows/publish.yml`, `scripts/pack-editor.ts`, `shared/version.ts`, `server/version.ts`, `cli/newer.ts` (and tests),
`editor/extension.ts`, `newAlerts` in `client/city/ui/alertBook.ts`.
