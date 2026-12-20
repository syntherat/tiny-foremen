# Replay

Play a saved Claude Code session back in the town.

## From transcript to hooks (`server/replay/transcript.ts`, `sessions.ts`)

Saved sessions live in `~/.claude/projects/<project path with dashes>/`. Each
transcript line becomes the hook Claude would have sent: a `tool_use` block a
`PreToolUse`, its `tool_result` a `PostToolUse` (or `PostToolUseFailure` if it
was an error), an end of turn a `Stop`, a subagent's first and last line
`SubagentStart` / `SubagentStop`, plus `SessionStart` / `SessionEnd`.
Permission requests aren't saved, so a replay never raises a hand.

The hooks go through the same path as live ones, so the town treats a replay
as a live session.

## The player (`server/replay/player.ts`)

Plays hooks one at a time; each real gap is capped at 1.5 s, then divided by
the speed (1, 2, 4 or 8x). It can pause, resume, step one hook on (while
paused), change speed, and jump. A jump doesn't play the hooks in between: the
server works out the town and the team at that point and sends them at once
(`event: jump`); nothing walks and nothing gets built.

Each project has its own player (`server/project.ts`), so a replay in one town
doesn't stop another's. A replay's messages go only to the pages showing its
project; the controls send `?project=` like every other call.

## Rebuilding (`server/replay/rebuild.ts`)

Files the session created (its first touch of the file was a Write) are taken
off the map when the replay starts; the town keeps its final layout, so their
lots stand empty. Each comes back when the replay writes it, so you watch the
buildings go up. Buildings carry their final kind and size (`planned`), so a
half-built one never changes type. The real town returns when the replay ends
or stops. Live file changes during a replay are held until then.

Work and levels (`shared/work.ts`) are counted again along the timeline: when the replay
starts, the session's own work is taken off the town's (`workWithout`), and each replayed
edit counts again, so buildings go up a level when the replay reaches the edit that did it
(the crew builds the upgrade). A jump counts the work up to that point. Work counted in a
replay never goes into the real town's.

## The controls (`client/replay.ts`)

"Replay a session..." lists the sessions with their length and tool calls;
pick a speed and a session. While it plays: play/pause, step, speed, Stop,
and a timeline bar to drag anywhere.
