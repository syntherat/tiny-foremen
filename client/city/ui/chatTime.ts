// When something was last said in a chat, in words (chats.ts).
export function ago(at: number, now: number): string {
  const m = Math.floor((now - at) / 6e4);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} h ago`;
  const d = Math.floor(m / 1440);
  return d < 7 ? `${d} day${d > 1 ? 's' : ''} ago` : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d > 300 ? { year: 'numeric' } : {}) });
}
