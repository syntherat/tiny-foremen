// What was said in one of Claude Code's records, taken out of its lines:
//
//   ~/.claude/projects/<folder>/<session>.jsonl      one JSON object a line, only ever added to
//
// Nearly all of such a file is what tools gave back. Those lines are known by how they begin, and never read.
import type { ChatItem } from '../../shared/chats.ts';

const LONGEST = 20_000, STEP = 170; //  letters kept of a message, and of a step
const HEAD = 700; //                    bytes that tell what a line is
const TITLES = 80;

export type Talk = {
  items: ChatItem[];
  named: string; //  the name it was given by the user or by Claude
  cwds: string[]; // the folders it ran in, the first ones
  at: number;
  asks: number;
};
export const emptyTalk = (): Talk => ({ items: [], named: '', cwds: [], at: 0, asks: 0 });

const TAKEN = new Set(['user', 'assistant', 'custom-title', 'ai-title', 'summary']);

// Could this line have words in it? Looks only at how it begins.
export function hasWords(line: Buffer): boolean {
  const head = line.toString('latin1', 0, Math.min(HEAD, line.length)), kind = /^\{"type":"([^"]*)"/.exec(head)?.[1];
  if (kind !== undefined && !TAKEN.has(kind)) return false;
  return !/"tool_use_id":|"type":"(tool_result|attachment|system|progress)"/.test(head);
}

type Block = { type?: string; text?: string; name?: string; input?: Record<string, unknown> };
type Line = { type?: string; isMeta?: boolean; isSidechain?: boolean; isCompactSummary?: boolean; origin?: { kind?: string } | null; timestamp?: string; cwd?: string; customTitle?: string; aiTitle?: string; summary?: string; message?: { content?: string | Block[] } };

export function take(talk: Talk, line: Buffer): void {
  let d: Line;
  try { d = JSON.parse(line.toString('utf8')) as Line; } catch { return; } // cut off, or not one of its lines
  if (d === null || typeof d !== 'object') return;
  if (typeof d.cwd === 'string' && talk.cwds.length < 8 && !talk.cwds.includes(d.cwd)) talk.cwds.push(d.cwd);
  const name = d.customTitle ?? d.aiTitle ?? d.summary;
  if (typeof name === 'string' && name.trim()) talk.named = name.trim().slice(0, TITLES);
  const content = d.message?.content;
  if (d.isSidechain || content === undefined || content === null) return;
  const at = Date.parse(d.timestamp ?? '') || talk.at, blocks: Block[] = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : [];
  if (d.type === 'user') {
    if (d.isMeta || d.isCompactSummary || (d.origin?.kind && d.origin.kind !== 'human')) return;
    const text = said(blocks.map(b => b.type === 'text' ? b.text ?? '' : b.type === 'image' ? '[picture]' : '').join('\n'));
    if (!text) return;
    talk.items.push({ who: 'you', text, at }); talk.asks++; talk.at = Math.max(talk.at, at);
  } else if (d.type === 'assistant') {
    for (const b of blocks) {
      if (b.type === 'text' && b.text?.trim()) talk.items.push({ who: 'claude', text: b.text.trim().slice(0, LONGEST), at });
      else if (b.type === 'tool_use' && b.name) talk.items.push({ who: 'did', text: stepOf(b.name, b.input ?? {}, talk.cwds[0] ?? ''), at });
      else continue;
      talk.at = Math.max(talk.at, at);
    }
  }
}

// What the user typed, without what programs put around it.
export function said(text: string): string {
  return text
    .replace(/<(system-reminder|task-notification|artifact-view-context|local-command-[a-z]+|command-message|ide_[a-z_]+|user-prompt-submit-hook)\b[^>]*>[\s\S]*?<\/\1>/g, '')
    .replace(/<command-name>([\s\S]*?)<\/command-name>/g, '$1 ').replace(/<command-args>([\s\S]*?)<\/command-args>/g, '$1')
    .replace(/<\/?pasted_content\b[^>]*>/g, '')
    .replace(/^\[Request interrupted by user[^\]]*\]$/gm, '')
    .replace(/\n{3,}/g, '\n\n').trim().slice(0, LONGEST);
}

// A step in a few words.
export function stepOf(tool: string, input: Record<string, unknown>, cwd: string): string {
  const word = (k: string) => typeof input[k] === 'string' ? (input[k] as string) : '', file = word('file_path') || word('notebook_path') || word('path');
  const short = file && cwd && file.startsWith(cwd) && /[/\\]/.test(file[cwd.length] ?? '') ? file.slice(cwd.length + 1).replaceAll('\\', '/') : file, cut = (s: string) => { const line = s.trim().split('\n')[0]!; return line.length > STEP ? line.slice(0, STEP) + '...' : line; };
  switch (tool) {
    case 'Read': return cut(`Read ${short}`);
    case 'Write': return cut(`Wrote ${short}, ${lines(word('content'))} lines`);
    case 'Edit': { const [less, more] = changed(word('old_string'), word('new_string')); return cut(`Changed ${short}  +${more} -${less}`); }
    case 'MultiEdit': case 'NotebookEdit': return cut(`Changed ${short}`);
    case 'Bash': case 'PowerShell': return cut(`Ran ${word('description') || word('command')}`);
    case 'Grep': case 'Glob': return cut(`Looked for ${word('pattern')}`);
    case 'WebSearch': return cut(`Searched the web for ${word('query')}`);
    case 'WebFetch': return cut(`Opened ${word('url')}`);
    case 'Agent': case 'Task': return cut(`Sent a helper: ${word('description')}`);
    default: return cut(`Used ${tool.replace(/^mcp__.*?__/, '').replaceAll('_', ' ')}`);
  }
}
const lines = (s: string): number => s ? s.replace(/\n$/, '').split('\n').length : 0;

// Lines taken out and put in, without the same ones around them.
export function changed(before: string, after: string): [less: number, more: number] {
  const a = before ? before.split('\n') : [], b = after ? after.split('\n') : [];
  let top = 0, end = 0;
  while (top < a.length && top < b.length && a[top] === b[top]) top++;
  while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return [a.length - top - end, b.length - top - end];
}

export function titleOf(talk: Talk): string {
  const first = talk.named || talk.items.find(i => i.who === 'you')?.text.split('\n').find(l => l.trim())?.trim() || 'Untitled chat';
  return first.length > TITLES ? first.slice(0, TITLES - 3).trimEnd() + '...' : first;
}
