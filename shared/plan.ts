// A session's to-do list, which the farmland grows (client/farm.ts): one crop
// row per item, sown when it's planned, growing while it's worked on, ripe when
// it's done, withered if it was dropped.
//
// Claude Code keeps the list with one of three tools, depending on where it runs:
//
//   TodoWrite                    { todos: [{ content, status }] }     the whole list each time
//   TaskCreate / TaskUpdate      { subject } / { taskId, status }     one item at a time
//   update_plan (desktop app)    { items: [{ content, status }] }     the whole list, or
//                                { advance: true } / { done: [2], start: 3 }   a step on
//
// The adapter turns a call into a PlanChange; the server's PlanBook applies it
// to the session's list and puts the whole list on the event (`todos`), so a
// page always gets a full list, whichever tool made it.

export type TodoStatus = 'pending' | 'in_progress' | 'completed' | 'dropped';
export type Todo = { text: string; status: TodoStatus };

export type PlanChange =
  | { replace: Todo[] } //                        the whole list
  | { advance: true } //                          the current item is done, the next one starts
  | { done: number[]; start?: number } //         1-based item numbers
  | { start: number }
  | { create: string } //                         one new item, at the end
  | { update: string; status?: TodoStatus; text?: string }; // by task id ("1", "2"...: the order they were made)

const PLAN_TOOLS = new Set(['TodoWrite', 'TaskCreate', 'TaskUpdate', 'mcp__ccd_turn__update_plan']);

export function isPlanTool(tool: string): boolean {
  return PLAN_TOOLS.has(tool);
}

type Raw = Record<string, unknown>;

// What a call to one of the tools above changes, or undefined if we can't tell.
export function planChangeOf(tool: string, input: Raw): PlanChange | undefined {
  if (tool === 'TodoWrite' && Array.isArray(input.todos)) return { replace: itemsOf(input.todos) };
  if (tool === 'TaskCreate') {
    const text = str(input.subject) ?? str(input.description);
    return text ? { create: text } : undefined;
  }
  if (tool === 'TaskUpdate') {
    const id = str(input.taskId) ?? (typeof input.taskId === 'number' ? String(input.taskId) : undefined);
    if (!id) return undefined;
    const status = input.status === 'deleted' ? 'dropped' : statusOf(input.status);
    return { update: id, ...(status ? { status } : {}), ...(str(input.subject) ? { text: str(input.subject)! } : {}) };
  }
  if (tool === 'mcp__ccd_turn__update_plan') {
    if (Array.isArray(input.items)) return { replace: itemsOf(input.items) };
    if (input.advance === true) return { advance: true };
    const done = Array.isArray(input.done) ? input.done.filter((n): n is number => Number.isInteger(n)) : [];
    const start = Number.isInteger(input.start) ? (input.start as number) : undefined;
    if (done.length > 0) return { done, ...(start ? { start } : {}) };
    if (start) return { start };
  }
  return undefined;
}

function itemsOf(list: unknown[]): Todo[] {
  return list.flatMap((item) => {
    const raw = (item ?? {}) as Raw;
    const text = str(raw.content) ?? str(raw.subject) ?? str(raw.text);
    return text ? [{ text, status: statusOf(raw.status) ?? 'pending' }] : [];
  });
}

function statusOf(value: unknown): TodoStatus | undefined {
  return value === 'pending' || value === 'in_progress' || value === 'completed' ? value : undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

// ---------- the lists ----------

type Entry = Todo & { id: string };

// Every session's list, kept as the changes come in.
export class PlanBook {
  private lists = new Map<string, Entry[]>();
  private made = new Map<string, number>(); // tasks created per session, for their ids

  // The session's whole list after this change.
  apply(sessionId: string, change: PlanChange | undefined): Todo[] {
    const before = this.lists.get(sessionId) ?? [];
    const after = change ? this.changed(sessionId, before, change) : before;
    this.lists.set(sessionId, after);
    return after.map(({ text, status }) => ({ text, status }));
  }

  forget(sessionId: string): void {
    this.lists.delete(sessionId);
    this.made.delete(sessionId);
  }

  private changed(sessionId: string, before: Entry[], change: PlanChange): Entry[] {
    const list = before.map((e) => ({ ...e }));
    if ('replace' in change) {
      // Items that were planned but are gone without being done: dropped. They
      // show (withered) until the next new list.
      const kept = new Set(change.replace.map((t) => t.text));
      const dropped = before.filter((e) => e.status !== 'completed' && e.status !== 'dropped' && !kept.has(e.text));
      return [
        ...change.replace.map((t, i) => ({ ...t, id: `r${i + 1}` })),
        ...dropped.map((e) => ({ ...e, status: 'dropped' as const })),
      ];
    }
    if ('create' in change) {
      const n = (this.made.get(sessionId) ?? 0) + 1;
      this.made.set(sessionId, n);
      return [...list, { id: String(n), text: change.create, status: 'pending' }];
    }
    if ('update' in change) {
      const entry = list.find((e) => e.id === change.update);
      if (entry && change.status) entry.status = change.status;
      if (entry && change.text) entry.text = change.text;
      return list;
    }
    const live = list.filter((e) => e.status !== 'dropped'); // numbered as the agent sees them
    if ('advance' in change) {
      const current = live.find((e) => e.status === 'in_progress');
      if (current) current.status = 'completed';
      const next = live.find((e) => e.status === 'pending');
      if (next) next.status = 'in_progress';
      return list;
    }
    for (const n of 'done' in change ? change.done : []) if (live[n - 1]) live[n - 1]!.status = 'completed';
    if (change.start && live[change.start - 1]) {
      for (const e of live) if (e.status === 'in_progress') e.status = 'pending'; // one at a time; not done unless `done` says so
      live[change.start - 1]!.status = 'in_progress';
    }
    return list;
  }
}

// How far through: items done out of those still planned (dropped ones don't count).
export function progressOf(todos: Todo[]): { done: number; total: number } {
  const planned = todos.filter((t) => t.status !== 'dropped');
  return { done: planned.filter((t) => t.status === 'completed').length, total: planned.length };
}
