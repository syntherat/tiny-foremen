# All your projects

Every project has a city of its own. Press `C` for the plan drawer (`client/city/ui/drawer.ts`): every
city as its own sheet, and below them the projects not started yet. Click one to go there.

## Which projects have a city

| State | In the drawer | Hooks from it | How it gets there |
|---|---|---|---|
| started | its own sheet | shown in its city | `tiny-foremen [path]`, or a click under "Not started yet" |
| fog | under "Not started yet" | ignored | Claude has worked there, but it was never started |
| hidden | left out | ignored | hidden on the old map. No button for it now; `tiny-foremen [path]` starts it |

- The list is kept in `~/.claude/tiny-foremen/projects.json` (`server/registry.ts`). The first
  time there is no list, every town already saved counts as started.
- The ones not started come from Claude Code's own records, `~/.claude/projects/`
  (`server/unexplored.ts`). The real path is the `cwd` in a session file, since the record's
  name can't be turned back into one. Left out: folders that are gone, temporary ones, the home
  folder, and folders inside a started project. A worktree (`.claude/worktrees/...`) counts as
  its project. Nothing inside the projects is read.

## Open and closed

A started project is opened (its files scanned and watched) only when a page shows it or a
session works in it. Once a minute, projects that no page shows and nobody works in are closed
again. Everything is saved, so nothing is lost.

## The trip (`client/blueprint.ts`, `client/main.ts`)

1. A blueprint unrolls over the page, with the next project's name. The page loads again behind it.
2. The city is drawn on it as it loads: the land, then the streets and buildings, then the railway,
   lined up with the city beneath. The name block says the step.
   Something always moves meanwhile, so it never looks stuck: a survey line passes over the paper, and the
   name block has a scale bar with a piece for each step, the one it is at in yellow. While there is no plan yet,
   a sketch of a city is drawn row by row where the plan comes.
3. It rolls up when the city is on screen.

| When | The blueprint says |
|---|---|
| the city's first plan is still being made | "Planning the city", and asks again every 0.4 s. After 3.5 s also "The first time takes longest. After that it opens quicker." |
| any other opening takes more than 7 s | "Big cities take a little longer." |
| there is no city (say, the project isn't started) | "No city here yet", with "Try again" and "Open another city" |
| something failed | "The city could not be opened", with "Try again" |

- The browser moves the roll, the survey line, the bar and the sketch, so they keep going while the page is busy.
  With reduced motion the roll only fades, there is no line, and the sketch stands still.
- The URL keeps the project (`?project=`): reload stays.
