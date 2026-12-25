import crypto from 'node:crypto';

// The tab's page: the city in a frame, and a few lines that carry messages between it and the editor.
export function frame(address: string): string {
  const nonce = crypto.randomBytes(16).toString('base64'), { origin } = new URL(address), text = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${origin}; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">html, body { height: 100%; margin: 0; padding: 0; overflow: hidden; background: #2f6f94 } iframe { display: block; width: 100%; height: 100%; border: 0 }</style></head>
<body><iframe src="${text(address)}" title="City" allow="clipboard-read; clipboard-write; autoplay; fullscreen"></iframe>
<script nonce="${nonce}">
const editor = acquireVsCodeApi(), city = document.querySelector('iframe'), origin = ${JSON.stringify(origin)};
addEventListener('message', e => {
  if (e.source !== city.contentWindow) { if (e.origin !== origin) city.contentWindow.postMessage(e.data, origin); return; } // from the editor
  if (e.origin !== origin || !e.data) return;
  // The editor's own shortcuts, pressed while the city has the keyboard.
  if (e.data.type === 'key') dispatchEvent(new KeyboardEvent('keydown', { ...e.data.press, bubbles: true })); else editor.postMessage(e.data);
});
addEventListener('focus', () => city.focus());
</script></body></html>`;
}
