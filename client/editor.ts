// This page in a tab of VS Code (docs/editor.md). It asks the editor for its terminals and files; everywhere else, nothing here does anything.
import { fromEditor, type FromEditor, type FromPage } from '../shared/editor.ts';

// Only an editor's own page: any other site that shows this one in a frame hears nothing. (No window: a test.)
const HOST = typeof window === 'object' && parent !== window && new URLSearchParams(location.search).has('editor') ? location.ancestorOrigins?.[0] ?? '' : '';
export const EDITOR = HOST.startsWith('vscode-webview://');
export const editor: Omit<FromEditor, 'type'> = { ids: [], editor: 'the editor' }; // the sessions in its terminals, and its name

export function tellEditor(m: FromPage): void { if (EDITOR) parent.postMessage(m, HOST); }

export function onEditor(told: () => void): void {
  if (!EDITOR) return;
  addEventListener('message', e => {
    const m = e.source === parent && e.origin === HOST ? fromEditor(e.data) : undefined;
    if (m) { editor.ids = m.ids; editor.editor = m.editor; told(); }
  });
  // Its shortcuts work while the city has the keyboard. Copying and the like is the page's own.
  addEventListener('keydown', e => {
    if (!(e.metaKey || e.ctrlKey || /^F\d+$/.test(e.key)) || (!e.shiftKey && !e.altKey && /^[acvxz]$/i.test(e.key))) return;
    const { key, code, keyCode, metaKey, ctrlKey, shiftKey, altKey, repeat } = e;
    parent.postMessage({ type: 'key', press: { key, code, keyCode, metaKey, ctrlKey, shiftKey, altKey, repeat } }, HOST);
  });
  tellEditor({ type: 'ready' });
}

export function visit(url: string): void { if (EDITOR) tellEditor({ type: 'link', url }); else window.open(url, '_blank', 'noopener,noreferrer'); }
