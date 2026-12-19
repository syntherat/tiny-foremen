# The map: travelling between projects

Every project is an island on one sea chart. Press `M` (or "Map" in the panel) to open it,
and click an island to go there, in the same tab.

## Which projects have a world

| State | On the map | Hooks from it | How it gets there |
|---|---|---|---|
| started | its real island and town, small | shown in its town | "start agent world" in a session there, `agent-world [path]`, or a click on its foggy island |
| fog | a grey shape under clouds | ignored | Claude has worked there, but it was never started (or was sent "Back into the fog") |
| hidden | left out ("Show hidden" brings it up) | ignored | "Hide" on a foggy island |

- The list is kept in `~/.claude/agent-world/projects.json` (`server/registry.ts`). The first
  time there is no list, every town already saved counts as started.
- Going back into the fog keeps the saved town: started again, it's the same one.
- Foggy islands come from Claude Code's own records, `~/.claude/projects/`
  (`server/unexplored.ts`). The real path is the `cwd` in a session file, since the record's
  name can't be turned back into one. Left out: folders that are gone, temporary ones, the home
  folder, and folders inside a started project. A worktree (`.claude/worktrees/...`) counts as
  its project. Nothing inside the projects is read.

## Open and closed

A started project is opened (its files scanned and watched) only when a page shows it or a
session works in it. Once a minute, projects that no page shows, with no workers and no replay,
are closed again. The town is saved, so nothing is lost.

## The chart (`client/atlas.ts`)

- Page elements over the game, not Phaser: it scrolls, and the keyboard reaches every island.
- It asks `GET /api/chart` every 4 seconds while open. The pictures come from `GET /api/island`
  (the saved town without its files), and are drawn again only when that town was saved again.
- `client/islandPicture.ts` draws them with the town's own ground painter, cut out of its sea.
  A bigger town has a bigger island.
- Workers there: the island glows. A raised hand: a red flag on it, and ✋ on the panel's Map button.
- Sorted by recent, busy or name (kept in `localStorage`).

## The trip (`client/travel.ts`, `client/clouds.ts`)

1. The camera rises and clouds close over the page.
2. Behind them: a foggy project is started, the town is fetched, the old scene is taken down
   (`TownScene.close()`) and a new one starts. The Phaser game and its pictures stay.
3. The clouds part once the new town has drawn its third frame, and the camera comes down.

- The clouds are moved by the browser (transforms only), so they keep going while the page is
  busy building the town. A trip takes about 2.5 seconds; a huge town (436 buildings) about 5.
- Each trip to the same town is a little shorter, down to half. With reduced motion, the clouds
  only fade.
- The URL keeps the town (`?project=`): reload stays, back and forward travel. `L` goes to the last town.
- A town that can't be reached (say, its project isn't started): the chart opens and says why.
