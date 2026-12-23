// What the user should know about, from what the agents do: somebody waits for an OK, tests or a
// build failed, a session is done. Each goes by itself once it's no longer so.
import type { WorldEvent } from '../../../shared/events.ts';

export type Alert = { id: string; kind: 'asks' | 'failed' | 'done'; agent: string; title: string; detail: string; at: number };
const ORDER = { asks: 0, failed: 1, done: 2 };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const short = (s: string) => { const line = s.replace(/\s+/g, ' ').trim(); return line.length > 60 ? line.slice(0, 59) + '…' : line; };

export const nameOf = (type: string) => type === 'main' ? 'Lead' : type === 'general-purpose' ? 'Helper' : type ? type[0]!.toUpperCase() + type.slice(1) : 'Helper';

export class AlertBook {
  private alerts: Alert[] = [];
  private readonly call: (agent: string, type: string) => string;
  constructor(call: (agent: string, type: string) => string = (_, type) => nameOf(type)) { this.call = call; }
  private readonly last = new Map<string, WorldEvent>(); // each agent's last job
  private readonly edited = new Map<string, Set<string>>(); // each session's files

  // The most pressing first, then the newest.
  get list(): Alert[] { return [...this.alerts].sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || b.at - a.at); }
  putAway(id: string): void { this.alerts = this.alerts.filter(a => a.id !== id); }
  clear(): void { this.alerts = []; this.last.clear(); this.edited.clear(); }

  tell(e: WorldEvent, now: number): void {
    const agent = `${e.sessionId}:${e.agentId}`, name = this.call(agent, e.agentType), lead = e.agentId === 'main';
    const put = (kind: Alert['kind'], title: string, detail: string) => { const id = `${kind}/${agent}`; this.putAway(id); this.alerts.push({ id, kind, agent, title, detail, at: now }); };
    if (e.kind !== 'ask') this.putAway('asks/' + agent); // it goes on, so it was answered
    if (e.kind === 'ask') {
      put('asks', `${name} needs your OK`, e.command ? `Wants to run ${short(e.command)}` : e.file ? `Wants to use ${e.tool ?? 'a tool'} on ${e.file.split('/').pop()}` : `Wants to use ${e.tool ?? 'a tool'}`);
    } else if (e.kind === 'done') {
      const job = this.last.get(agent);
      if (job?.kind === 'test' || job?.kind === 'build') {
        if (e.ok === false) put('failed', job.kind === 'test' ? `${name}'s tests failed` : `${name}'s build failed`, short(job.command ?? ''));
        else this.putAway('failed/' + agent);
      }
    } else if (e.kind === 'idle') {
      const files = this.edited.get(e.sessionId)?.size ?? 0;
      if (lead) put('done', `${name} is done`, `${files ? plural(files, 'file') + ' changed. ' : ''}Your turn`);
    } else if (e.kind === 'leave') {
      if (lead) this.alerts = this.alerts.filter(a => !a.agent.startsWith(e.sessionId + ':') || a.kind === 'done');
      else this.putAway('failed/' + agent);
      this.last.delete(agent);
      if (lead) this.edited.delete(e.sessionId);
    } else {
      this.last.set(agent, e);
      if (lead) this.putAway('done/' + agent); // back at work
      if (e.kind === 'edit' && e.file) this.edited.set(e.sessionId, (this.edited.get(e.sessionId) ?? new Set()).add(e.file));
    }
  }
}
