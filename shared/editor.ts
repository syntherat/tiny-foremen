// What the city's page and an editor it is open in tell each other (docs/editor.md).
export type FromPage =
  | { type: 'ready' }
  | { type: 'start'; chat?: string; copy?: boolean } // a new agent, or a chat carried on
  | { type: 'show'; id: string } //                     the terminal of this session
  | { type: 'open'; path: string } //                   a file or folder of the project
  | { type: 'link'; url: string };
export type FromEditor = { type: 'running'; ids: string[]; editor: string }; // the sessions in its terminals, and its name

const LONGEST = 4096;
const words = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= LONGEST;

// Only what is known, and only its known parts.
export function fromPage(said: unknown): FromPage | undefined {
  if (typeof said !== 'object' || said === null) return undefined;
  const { type, chat, copy, id, path, url } = said as Record<string, unknown>;
  if (type === 'ready') return { type };
  if (type === 'start') return chat === undefined ? { type } : words(chat) ? { type, chat, copy: copy === true } : undefined;
  if (type === 'show') return words(id) ? { type, id } : undefined;
  if (type === 'open') return words(path) ? { type, path } : undefined;
  if (type === 'link') return words(url) && /^https?:\/\//i.test(url) ? { type, url } : undefined;
  return undefined;
}

export function fromEditor(said: unknown): FromEditor | undefined {
  const m = said as Partial<FromEditor> | null;
  return typeof m === 'object' && m?.type === 'running' && Array.isArray(m.ids) && m.ids.every(words) && words(m.editor) ? { type: 'running', ids: m.ids, editor: m.editor } : undefined;
}
