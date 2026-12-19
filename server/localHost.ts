// Is a request meant for this computer? A website can point its own name at
// 127.0.0.1 (DNS rebinding), and the browser then lets its pages read our answers.
// The Host header still has the website's name, so we only answer to local ones.

const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function isLocalHost(host: string | undefined): boolean {
  return host !== undefined && LOCAL.has(host.replace(/:\d+$/, '').toLowerCase());
}
