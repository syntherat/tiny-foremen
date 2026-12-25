// Versions, "1.4.0": which of two came first, and where it says what is new in one (docs/releasing.md).
const parts = (v: string): number[] | undefined => /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(v)?.slice(1).map(Number);

// Whether `a` came before `b`. Never for something that is no version.
export function older(a: string, b: string): boolean {
  const x = parts(a), y = parts(b);
  if (!x || !y) return false;
  const i = x.findIndex((n, at) => n !== y[at]);
  return i >= 0 && x[i]! < y[i]!;
}

export const newsOf = (version: string): string => `https://github.com/syntherat/tiny-foremen/releases/tag/v${version}`;

// What a server says about itself at /health. One from before 0.2.0 only says that it is there.
export type Health = { ok: true; version?: string; agents?: number }; // agents: how many run in its own terminals, and would stop with it
export const behind = (server: Health, mine: string): boolean => !server.version || older(server.version, mine);
