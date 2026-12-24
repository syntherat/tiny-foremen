// How agents look and what their bubbles say (city/agents.ts).
import type { WorldEvent } from '../shared/events.ts';
import { progressOf } from '../shared/plan.ts';

export type Activity = 'reading' | 'editing' | 'testing' | 'running' | 'docking' | 'flying' | 'planting' | 'tending';
export type Goal = Activity | 'resting';

export const ICON: Record<Activity, string> = {
  reading: '📖', editing: '🔨', testing: '🧪', running: '⌨️', docking: '⚓', flying: '✈️', planting: '🌱', tending: '🐑',
};

export const SHOWS_RESULT = new Set<Goal>(['testing', 'tending', 'docking']); // ✅ when these pass, not just ❌ when they fail

export const ACTIVITY: Partial<Record<WorldEvent['kind'], Activity>> = {
  read: 'reading',
  edit: 'editing',
  test: 'testing',
  build: 'tending',
  install: 'docking',
  research: 'docking',
  flight: 'flying',
  plan: 'planting',
  run: 'running',
};
export const LEAD_COLORS = [0xe0533d, 0x3a86ff, 0xf4a261, 0x8ac926]; // one per session
// Helpers: a colour per type, so you can tell an Explore from a Plan at a glance;
// any other type gets one of the spare colours.
export const HELPER_TYPE_COLORS: Record<string, number> = { Explore: 0x2a9d8f, Plan: 0x7b4fd6, 'general-purpose': 0xffbe0b };
export const HELPER_COLORS = [0xff70a6, 0x6a994e, 0x48cae4, 0xb5838d];
export const DIFF_COLORS = { added: '#7dff8a', removed: '#ff8a80' }; // lines, over an edit

// What its bubble says it's doing.
export function labelFor(event: WorldEvent): string {
  if (event.kind === 'plan') {
    const todos = event.todos ?? [];
    const now = todos.find((t) => t.status === 'in_progress');
    const { done, total } = progressOf(todos);
    const text = now ? now.text : `plan: ${done} of ${total} done`;
    return text.length > 40 ? `${text.slice(0, 39)}…` : text;
  }
  if (['test', 'build', 'install', 'run', 'research', 'flight'].includes(event.kind)) {
    const command = (event.command ?? 'command').replace(/\s+/g, ' '); // one line, even for a heredoc
    return command.length > 40 ? `${command.slice(0, 39)}…` : command;
  }
  if (!event.file) return '(outside project)';
  return event.file.split('/').pop()!;
}

// What a raised hand's bubble says: the tool, and what it acts on.
export function askLabel(event: WorldEvent): string {
  const tool = event.tool ?? 'a tool';
  if (event.command) {
    const command = event.command.replace(/\s+/g, ' ');
    return `${tool} ${command.length > 30 ? command.slice(0, 29) + '…' : command}`;
  }
  if (event.file) return `${tool} ${event.file.split('/').pop()}`;
  return tool;
}
