# In VS Code

An extension for VS Code (and editors built on it) shows the city of the open folder in a tab beside the code. Agents started
there run in the editor's own terminal. It is the same page and the same server as in a browser.

Get it from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=syntherat.tiny-foremen), or from [Open VSX](https://open-vsx.org/extension/syntherat/tiny-foremen) for Cursor, VSCodium and others.

| In the editor | Does |
|---|---|
| "City" in the status bar, or "Tiny Foremen: Open the City" | opens the city. In a workspace of several folders it asks which |
| "New agent" in the city, or "Tiny Foremen: New Agent" | Claude Code in a terminal of the editor; the agent walks into the city |
| A click on that agent or its card | shows its terminal |
| "Carry on here" under a chat | goes on with it in a terminal of the editor |
| A building's card, "Show in Visual Studio Code" | selects its folder in the Explorer |
| The editor's shortcuts | work while the city has the keyboard. Copy, paste and the like stay the city's |
| "Tiny Foremen: Stop" | stops the server, if it was started from the editor |

An agent stops when its terminal or the editor closes, or when the window is loaded again; its chat stays and can be carried on.
In a browser or on the phone it is in the city too, and its chat can be read there, but not typed to. Agents started
in the browser run on in the server ([terminal.md](terminal.md)) and open in the city's own panel, in the editor as well.

## The server

If Tiny Foremen runs already, the extension uses it. If not, it asks, and starts the one that is packed into the extension, in the
editor's own Node, so nothing else has to be installed. It goes on when the editor is closed. If the hooks are missing it asks for
those too, and adds them as `tiny-foremen hooks --yes` does, with a backup. What the server says is in
`editor-server.log` in the data folder. The setting `tinyForemen.port` is for a port other than 4000.

Stop, and an update, end only the server that was started from the editor. Its process number may belong to another program by then, so it is
looked at first: on Mac and Linux what it was started with, on Windows whether it is the one that listens at our port (`editor/listener.ts`).

After an update of the extension, the server it started before is replaced by the new one ([releasing.md](releasing.md#after-an-update)).

A new folder's city is there after a few seconds the first time, and its railway within a minute or so (a few minutes in a big project).

## Safety

- The key to the terminals ([terminal.md](terminal.md#safety)) is read from the data folder and given to the page behind the `#`, as in a browser.
- The page can ask the editor for five things (`shared/editor.ts`): say it is ready, start an agent, show a terminal, show a file, open a web link.
  It never says what to run: the extension asks the server for that, with the key (`POST /api/terminals` with `elsewhere`).
  Once the program runs, the extension says so (`/api/terminals/began`), and only then the agent walks in.
- Only files inside the project are shown, also behind links (`editor/inside.ts`).
- The page listens only to an editor's tab, not to any other site that shows it in a frame (`client/editor.ts`).
- The extension is off in folders the user has not trusted, and only for folders on this computer.

## Building it

```bash
npm run build:editor
```

puts it into `editor/dist/`. This makes the file to install, about 15 MB, for a Mac with an Apple chip:

```bash
npm run pack:editor -- darwin-arm64
```

It is in `vsix/` then. In VS Code: Extensions, the three dots, "Install from VSIX". The part that runs terminals in the browser is made for
each kind of computer, so there is a file for each; without a name it makes all six. How they get to the stores: [releasing.md](releasing.md).

## Files

`editor/{extension,frame,inside,listener}.ts` (and a test), `editor/package.json`, `scripts/build-editor.ts`, `shared/editor.ts` (and its test), `client/editor.ts`,
and the places that use it: `client/city/ui/{work,terminalView}.ts`, `client/city/card.ts`, `server/terminal/terminals.ts` (`recipe`), `server/main.ts`.

Tried in VS Code 1.151 on a Mac and on Windows 11 with a made-up project and a pretend `claude`, on Windows also with the real one. Not tried: Cursor, Linux.
