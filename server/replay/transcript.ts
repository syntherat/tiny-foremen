// A saved Claude Code session -> the hook payloads Claude Code sent while it
// ran, each with its time. Replaying them through the normal hook path makes
// the town play the session back exactly like a live one.
//
// What we read from each line of a transcript (one JSON object per line):
//
//   assistant message, tool_use block        -> PreToolUse  (tool name + input)
//   user message, tool_result block          -> PostToolUse (matched by tool_use id),
//                                               or PostToolUseFailure if it's an error
//   assistant message, stop_reason end_turn  -> Stop        (main agent only)
//   a subagent's first / last line           -> SubagentStart / SubagentStop
//   the session's first / last line          -> SessionStart / SessionEnd
//
// Permission requests are not saved in transcripts, so a replay never raises a hand.

export type Hook = Record<string, unknown>;
export type TimedHook = { at: number; hook: Hook }; // at: ms since epoch

export type TranscriptFile = {
  text: string; // the .jsonl file
  agentId?: string; // set for a subagent's own file
  agentType?: string; // e.g. 'Explore', from its .meta.json
};

type Line = {
  type?: string;
  timestamp?: string;
  cwd?: string;
  agentId?: string; // older transcripts keep subagent lines in the main file
  message?: { content?: unknown; stop_reason?: string };
};

type Block = { type?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; is_error?: boolean };

export function transcriptHooks(sessionId: string, files: TranscriptFile[]): TimedHook[] {
  const hooks: TimedHook[] = [];
  const toolById = new Map<string, { name: string; input: unknown }>();
  const spanByAgent = new Map<string, { first: number; last: number; type: string }>(); // subagents
  let cwd = '';
  let first = Infinity, last = -Infinity;

  for (const file of files) {
    for (const line of parseLines(file.text)) {
      const at = Date.parse(line.timestamp ?? '');
      if (Number.isNaN(at) || (line.type !== 'assistant' && line.type !== 'user')) continue;
      cwd ||= line.cwd ?? '';
      first = Math.min(first, at);
      last = Math.max(last, at);

      const agentId = file.agentId ?? line.agentId;
      const who: Hook = agentId ? { agent_id: agentId, agent_type: file.agentType ?? 'subagent' } : {};
      if (agentId) {
        const span = spanByAgent.get(agentId) ?? { first: at, last: at, type: file.agentType ?? 'subagent' };
        span.first = Math.min(span.first, at);
        span.last = Math.max(span.last, at);
        spanByAgent.set(agentId, span);
      }

      const blocks = Array.isArray(line.message?.content) ? (line.message.content as Block[]) : [];
      for (const block of blocks) {
        if (block.type === 'tool_use' && block.id && block.name) {
          toolById.set(block.id, { name: block.name, input: block.input });
          hooks.push({ at, hook: { hook_event_name: 'PreToolUse', tool_name: block.name, tool_input: block.input, ...who } });
        }
        const tool = block.type === 'tool_result' && block.tool_use_id ? toolById.get(block.tool_use_id) : undefined;
        if (tool) {
          const event = block.is_error ? 'PostToolUseFailure' : 'PostToolUse';
          hooks.push({ at, hook: { hook_event_name: event, tool_name: tool.name, tool_input: tool.input, ...who } });
        }
      }
      if (line.type === 'assistant' && line.message?.stop_reason === 'end_turn' && !agentId) {
        hooks.push({ at, hook: { hook_event_name: 'Stop' } });
      }
    }
  }
  if (hooks.length === 0) return [];

  for (const [id, span] of spanByAgent) {
    hooks.push({ at: span.first - 1, hook: { hook_event_name: 'SubagentStart', agent_id: id, agent_type: span.type } });
    hooks.push({ at: span.last + 1, hook: { hook_event_name: 'SubagentStop', agent_id: id, agent_type: span.type } });
  }
  hooks.push({ at: first - 2, hook: { hook_event_name: 'SessionStart' } });
  hooks.push({ at: last + 2, hook: { hook_event_name: 'SessionEnd', reason: 'replay' } });

  // In time order (sort is stable: same-time hooks keep the order above),
  // and every hook says which session and folder it belongs to.
  hooks.sort((a, b) => a.at - b.at);
  for (const h of hooks) Object.assign(h.hook, { session_id: sessionId, cwd });
  return hooks;
}

function parseLines(text: string): Line[] {
  const lines: Line[] = [];
  for (const raw of text.split('\n')) {
    if (raw.trim() === '') continue;
    try {
      lines.push(JSON.parse(raw) as Line);
    } catch {
      // a half-written last line, while the session is still running
    }
  }
  return lines;
}
