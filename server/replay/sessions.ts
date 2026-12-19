// Find a project's saved Claude Code sessions on disk.
//
//   ~/.claude/projects/<project path, every non-letter/digit as '-'>/
//     <session>.jsonl                             the main agent's transcript
//     <session>/subagents/agent-<id>.jsonl        each subagent's transcript
//     <session>/subagents/agent-<id>.meta.json    {"agentType": "Explore", ...}
//
// e.g. /Users/me/dev/my_app -> ~/.claude/projects/-Users-me-dev-my-app/
// Sessions started in a subfolder of the project live in that subfolder's own
// folder there, so they are not listed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { transcriptHooks, type TimedHook, type TranscriptFile } from './transcript.ts';
import type { SessionSummary } from '../../shared/replay.ts';

export function transcriptDir(project: string): string {
  return path.join(os.homedir(), '.claude', 'projects', project.replace(/[^a-zA-Z0-9]/g, '-'));
}

// Newest first. Each file is read once and remembered until it changes.
export function listSessions(project: string): SessionSummary[] {
  const dir = transcriptDir(project);
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl'));
  } catch {
    return []; // no sessions for this project yet
  }
  const sessions: SessionSummary[] = [];
  for (const name of names) {
    const summary = summarize(path.join(dir, name), name.slice(0, -'.jsonl'.length));
    if (summary) sessions.push(summary);
  }
  return sessions.sort((a, b) => b.started - a.started);
}

const cache = new Map<string, { mtimeMs: number; summary: SessionSummary | null }>();

function summarize(file: string, id: string): SessionSummary | null {
  const { mtimeMs } = fs.statSync(file);
  const cached = cache.get(file);
  if (cached?.mtimeMs === mtimeMs) return cached.summary;

  const text = fs.readFileSync(file, 'utf8');
  const hooks = transcriptHooks(id, [{ text }]);
  const summary = hooks.length === 0 ? null : {
    id,
    title: titleOf(text) || id.slice(0, 8),
    started: hooks[0]!.at,
    ended: hooks.at(-1)!.at,
    toolCalls: hooks.filter((h) => h.hook.hook_event_name === 'PreToolUse').length,
    subagents: subagentFiles(path.dirname(file), id).length,
  };
  cache.set(file, { mtimeMs, summary });
  return summary;
}

// The session's own name if it has one, else the start of its first prompt.
function titleOf(text: string): string {
  let title = '';
  let firstPrompt = '';
  for (const raw of text.split('\n')) {
    if (!raw.includes('"custom-title"') && (firstPrompt || !raw.includes('"type":"user"'))) continue;
    try {
      const line = JSON.parse(raw) as { type?: string; customTitle?: string; message?: { content?: unknown } };
      if (line.type === 'custom-title' && line.customTitle) title = line.customTitle;
      if (line.type === 'user' && !firstPrompt && typeof line.message?.content === 'string') {
        firstPrompt = line.message.content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      }
    } catch {
      // skip a broken line
    }
  }
  const text60 = (s: string) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);
  return text60(title || firstPrompt);
}

function subagentFiles(dir: string, id: string): string[] {
  try {
    return fs.readdirSync(path.join(dir, id, 'subagents')).filter((n) => /^agent-.+\.jsonl$/.test(n));
  } catch {
    return [];
  }
}

// Every hook of one session, main agent and subagents, in time order.
// `replayId` becomes the session id, so a replay never mixes with a live session.
export function loadSession(projectPath: string, id: string, replayId: string): TimedHook[] | null {
  if (!/^[\w-]+$/.test(id)) return null; // an id, not a path
  const dir = transcriptDir(projectPath);
  const main = path.join(dir, `${id}.jsonl`);
  if (!fs.existsSync(main)) return null;

  const files: TranscriptFile[] = [{ text: fs.readFileSync(main, 'utf8') }];
  for (const name of subagentFiles(dir, id)) {
    const base = path.join(dir, id, 'subagents', name.slice(0, -'.jsonl'.length));
    files.push({
      text: fs.readFileSync(`${base}.jsonl`, 'utf8'),
      agentId: name.slice('agent-'.length, -'.jsonl'.length),
      agentType: readType(`${base}.meta.json`),
    });
  }
  return transcriptHooks(replayId, files);
}

function readType(metaFile: string): string | undefined {
  try {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as { agentType?: unknown };
    return typeof meta.agentType === 'string' ? meta.agentType : undefined;
  } catch {
    return undefined;
  }
}
