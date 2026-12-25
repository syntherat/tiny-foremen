// Which program listens at a port of this computer, out of what Windows' `netstat -ano` says. The word for "listening" is in
// the user's language; that nobody is at the other end says it too.
export function listener(said: string, port: number): number | undefined {
  for (const line of said.split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (parts[0] === 'TCP' && parts[1] === `127.0.0.1:${port}` && parts[2] === '0.0.0.0:0') return Number(parts.at(-1)) || undefined;
  }
  return undefined;
}
