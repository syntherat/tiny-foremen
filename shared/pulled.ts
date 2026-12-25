// What the server tells the page of teammates' work that was pulled (server/town/pulled.ts, docs/pulled-work.md).
export type Crews = Record<string, { level: number; name: string }>; // by folder: whose work took its building to that level
export type PulledNews = {
  last?: { id: string; commits: number; names: string[]; files: number; raised: string[] }; // the newest pull; names: who did most first; raised: folders whose buildings go up for it
  crews: Crews;
  ask: { who: string; name: string; address: string; commits: number }[]; // are these the user too?
};
export const noNews: PulledNews = { crews: {}, ask: [] };
