# Tiny Foremen for VS Code

Your project as a city, beside your code. Each folder has a building, and your Claude Code agents walk to the one they work in and build it up.

- **City** in the status bar, or "Tiny Foremen: Open the City", opens the city of your folder.
- **New agent** starts Claude Code in a terminal of the editor. It walks into the city. A click on it, or on its card, shows its terminal.
- Click a building, then **Show in Visual Studio Code**, to find its folder in the Explorer.

Tiny Foremen itself is part of this extension. It asks before it starts, and before it adds its hooks to your Claude Code settings; without them the city doesn't hear what your agents do. It runs on your computer only, at `127.0.0.1:4000`, and goes on when the editor is closed, so a browser shows the same city. "Tiny Foremen: Stop" ends it.

You need [Claude Code](https://claude.com/claude-code). An agent in the editor's terminal stops when you close the editor; its chat stays, and can be carried on from "Chats" in the city.

Website, films and docs: [tiny-foremen.sounakpal.dev](https://tiny-foremen.sounakpal.dev). Source and credits: [github.com/syntherat/tiny-foremen](https://github.com/syntherat/tiny-foremen).

Made by [syntherat](https://github.com/syntherat).
