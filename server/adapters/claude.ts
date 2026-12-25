// Claude Code adapter: raw hook payload -> WorldEvent.
//
// This is the only file that knows Claude Code's field names.
// Hook payload reference: https://code.claude.com/docs/en/hooks

import path from 'node:path';
import type { WorldEvent, WorldEventKind } from '../../shared/events.ts';
import { installSize, isBuildCommand, isTestCommand } from '../../shared/commands.ts';
import { planChangeOf } from '../../shared/plan.ts';
import { diffStat } from '../../shared/diff.ts';
import { slashed } from '../folders.ts';

// Which tools count as which action. Tools not listed here are ignored.
const ACTION_BY_TOOL: Record<string, WorldEventKind> = {
  Read: 'read',
  Grep: 'read',
  Glob: 'read',
  Edit: 'edit',
  Write: 'edit',
  MultiEdit: 'edit', // older Claude Code versions
  NotebookEdit: 'edit',
  Bash: 'run', // or 'test', 'install' or 'build', see below
  PowerShell: 'run', // the same, on Windows
  WebSearch: 'research',
  WebFetch: 'research',
  TodoWrite: 'plan', // the to-do list tools: see shared/plan.ts
  TaskCreate: 'plan',
  TaskUpdate: 'plan',
  mcp__ccd_turn__update_plan: 'plan',
};

// A connected service's tools (MCP servers, connectors, plugins that bring them) are called
// mcp__<server>__<tool>. A call to one is a flight. The Claude app's own (mcp__ccd_...) aren't services.
export function serviceCall(tool: string): { service: string; what: string } | undefined {
  const [, server, what] = /^mcp__(.+?)__(.+)$/.exec(tool) ?? [];
  if (!server || !what || /^ccd(_|$)/.test(server)) return undefined;
  const words = (s: string) => s.replace(/[-_]+/g, ' ').trim();
  // Some connectors go by a long code instead of a name.
  const name = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(server) ? 'connected service' : words(server.replace(/^claude_ai_/, '').replace(/^plugin_(.+)_\1$/, '$1').replace(/^plugin_/, ''));
  return { service: name, what: words(what) };
}

type RawHook = Record<string, unknown>;

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

// Turn an absolute file path into a path relative to the project,
// or undefined if the file lives outside the project.
function relativeFile(project: string, filePath: string | undefined): string | undefined {
  if (!filePath) return undefined;
  const rel = path.relative(project, filePath);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return undefined;
  return slashed(rel);
}

// Work out which kind of world event a hook is, or null to ignore it.
function kindOf(raw: RawHook): WorldEventKind | null {
  const tool = text(raw.tool_name) ?? '', toolAction = ACTION_BY_TOOL[tool] ?? (serviceCall(tool) ? 'flight' : null);

  switch (raw.hook_event_name) {
    case 'SessionStart':
    case 'SubagentStart':
      return 'enter';
    case 'SessionEnd':
    case 'SubagentStop':
      return 'leave';
    case 'PreToolUse': {
      const command = text((raw.tool_input as RawHook | undefined)?.command);
      if (toolAction !== 'run' || !command) return toolAction;
      if (isTestCommand(command)) return 'test';
      return installSize(command) ? 'install' : isBuildCommand(command) ? 'build' : 'run';
    }
    case 'PostToolUse':
    case 'PostToolUseFailure':
      return toolAction ? 'done' : null;
    case 'PermissionRequest':
      return 'ask';
    case 'Stop':
      return 'idle';
    default:
      return null;
  }
}

// `knownProject` is the session's project folder if the server already knows it.
// Without it we fall back to `cwd`, which moves if Claude runs `cd`.
export function claudeToWorldEvent(
  raw: RawHook,
  knownProject?: string,
  now = Date.now(),
): WorldEvent | null {
  const kind = kindOf(raw);
  const sessionId = text(raw.session_id);
  const project = knownProject ?? text(raw.cwd);
  if (!kind || !sessionId || !project) return null;

  // agent_id is present only when the hook fired inside a subagent.
  const agentId = text(raw.agent_id) ?? 'main';
  const agentType = agentId === 'main' ? 'main' : (text(raw.agent_type) ?? 'subagent');

  const event: WorldEvent = { kind, project, sessionId, agentId, agentType, time: now };

  const input = (raw.tool_input ?? {}) as RawHook;
  if (kind === 'read' || kind === 'edit' || kind === 'ask') {
    // Read/Edit/Write give file_path; Grep/Glob give an optional search path.
    event.file = relativeFile(project, text(input.file_path) ?? text(input.notebook_path) ?? text(input.path));
  }
  if (kind === 'edit') {
    // Line counts for the "+12 / -3" pop over the desk, when the tool input tells us.
    const stat = diffStat(text(raw.tool_name) ?? '', input);
    if (stat) {
      event.added = stat.added;
      event.removed = stat.removed;
    }
  }
  if (kind === 'test' || kind === 'build' || kind === 'install' || kind === 'run' || kind === 'ask') {
    event.command = text(input.command);
  }
  if (kind === 'install') event.cargo = installSize(event.command ?? '') ?? 'medium';
  if (kind === 'research') {
    event.command = text(input.query) ?? text(input.url);
    event.cargo = 'small'; // a search or a page: a fast little boat
  }
  if (kind === 'flight') {
    // Only the service and the tool's name: never what was asked.
    const call = serviceCall(text(raw.tool_name) ?? '')!;
    event.service = call.service;
    event.command = `${call.service}: ${call.what}`;
  }
  if (kind === 'plan') {
    const change = planChangeOf(text(raw.tool_name) ?? '', input);
    if (change) event.plan = change;
  }
  if (kind === 'ask') {
    event.tool = text(raw.tool_name); // which tool wants your OK
  }
  if (kind === 'done') {
    event.ok = raw.hook_event_name !== 'PostToolUseFailure'; // e.g. a command that exited non-zero
  }
  return event;
}
