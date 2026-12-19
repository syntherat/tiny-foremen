// Tiny Foremen's hooks in a Claude Code settings file: what's missing, and adding it
// without touching anything else there (the user may have other hooks).
//
// Our entries are found by their URL. An entry of ours that's there but matches
// fewer tools than ours gets the missing tool names added to its matcher.

export type Hook = { type: string; url?: string; [key: string]: unknown };
export type HookEntry = { matcher?: string; hooks: Hook[] };
export type Settings = { hooks?: Record<string, HookEntry[]>; [key: string]: unknown };

// The hooks file's entries, pointed at `url` (the port can differ from the file's).
export function ourHooks(template: Settings, url: string): Record<string, HookEntry[]> {
  const result: Record<string, HookEntry[]> = {};
  for (const [event, entries] of Object.entries(template.hooks ?? {})) {
    result[event] = entries.map((entry) => ({
      ...entry,
      hooks: entry.hooks.map((hook) => (hook.type === 'http' ? { ...hook, url } : { ...hook })),
    }));
  }
  return result;
}

// What's missing, one line each: "PreToolUse" (no entry), "PreToolUse: WebSearch, WebFetch" (tools).
export function missingHooks(settings: Settings, ours: Record<string, HookEntry[]>): string[] {
  const missing: string[] = [];
  for (const [event, entries] of Object.entries(ours)) {
    for (const entry of entries) {
      const theirs = findOurs(settings.hooks?.[event] ?? [], entry);
      if (!theirs) missing.push(event);
      else {
        const tools = missingTools(theirs.matcher, entry.matcher);
        if (tools.length > 0) missing.push(`${event}: ${tools.join(', ')}`);
      }
    }
  }
  return missing;
}

// A copy of `settings` with our hooks in it. Their other entries stay as they are.
export function mergeHooks(settings: Settings, ours: Record<string, HookEntry[]>): Settings {
  const hooks: Record<string, HookEntry[]> = structuredClone(settings.hooks ?? {});
  for (const [event, entries] of Object.entries(ours)) {
    const list = (hooks[event] ??= []);
    for (const entry of entries) {
      const theirs = findOurs(list, entry);
      if (!theirs) list.push(structuredClone(entry));
      else {
        const tools = missingTools(theirs.matcher, entry.matcher);
        if (tools.length > 0) theirs.matcher = [theirs.matcher, ...tools].join('|');
      }
    }
  }
  return { ...settings, hooks };
}

function urlsOf(entry: HookEntry): string[] {
  return entry.hooks.filter((h) => h.type === 'http' && typeof h.url === 'string').map((h) => h.url as string);
}

function findOurs(list: HookEntry[], ours: HookEntry): HookEntry | undefined {
  const urls = urlsOf(ours);
  return list.find((entry) => urlsOf(entry).some((url) => urls.includes(url)));
}

// Tool names in `wanted` that `matcher` lacks. No matcher (or "*") already matches every tool.
function missingTools(matcher: string | undefined, wanted: string | undefined): string[] {
  if (!matcher || matcher === '*' || !wanted) return [];
  const have = new Set(matcher.split('|'));
  return wanted.split('|').filter((tool) => !have.has(tool));
}
