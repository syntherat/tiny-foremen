// Letting the user's own phone in (docs/phone.md): what is missing, step by step, and then the code to scan. From the drawer.
import type { PhoneState } from '../../../shared/phone.ts';
import { api } from '../../projects.ts';
import { ask } from '../../terminalKey.ts';
import { button, el } from './parts.ts';
import { qr } from './qr.ts';

const GET = 'https://tailscale.com/download';

export class PhoneSheet {
  readonly root = el('section', 'city-sheet phone-sheet');
  private readonly body = el('div', 'steps');
  private busy = false;

  constructor(leave: () => void) {
    this.root.setAttribute('aria-label', 'Tiny Foremen on your phone');
    this.body.setAttribute('aria-live', 'polite');
    this.root.append(el('header', '', el('h1', '', 'On your phone'), el('p', '', 'Your cities, your agents and their terminals, from anywhere.')), button('close', 'Back', 'Esc', leave, false), this.body);
    void this.get();
  }

  private get(on?: boolean): Promise<void> {
    if (this.busy) return Promise.resolve();
    this.busy = true;
    this.root.setAttribute('aria-busy', 'true');
    return ask<PhoneState>(api('/api/phone'), on === undefined ? undefined : { on }).then(s => this.show(s), (err: Error) => this.say('That did not work', [err.message], button('go', 'Try again', '', () => void this.get())))
      .finally(() => { this.busy = false; this.root.removeAttribute('aria-busy'); });
  }

  private say(title: string, words: (string | Node)[], ...more: HTMLElement[]): void { this.body.replaceChildren(el('h2', '', title), ...words.map(w => el('p', '', w)), ...more); }

  private show({ step, link, problem }: PhoneState): void {
    if (step === 'install') {
      const there = el('a', '', 'tailscale.com/download');
      there.href = GET; there.target = '_blank'; there.rel = 'noreferrer';
      this.say('First, Tailscale', ['It joins your own devices into a private network, so nothing is open to the internet. It is free for one person.', el('span', '', 'Install it on this computer and on your phone: ', there), 'Sign in with the same account on both.'], button('check', 'I did that', '', () => void this.get()));
    } else if (step === 'signed-out') this.say('Tailscale is not connected', ['Open Tailscale on this computer, sign in, and switch it on.'], button('check', 'I did that', '', () => void this.get()));
    else if (step === 'off') this.say('Let your phone in?', ['Only devices signed in to your own Tailscale account can open this page, and only with the code shown next.', 'Whoever holds your unlocked phone can then type to Claude Code on this computer.'], button('check', 'Let my phone in', '', () => void this.get(true)));
    else {
      const off = button('close', 'Lock the phone out', '', () => void this.get(false), false);
      off.classList.add('quiet');
      this.say('Scan this with your phone', [], code(link!), el('p', '', 'Tailscale has to be on there, signed in to the same account. This computer has to be awake.'), el('p', '', 'The code is a key: do not show it to anyone.'), off);
    }
    if (problem) { const p = el('p', 'problem', problem); p.setAttribute('role', 'alert'); this.body.querySelector('h2')!.after(p); }
  }

  focus(): void { this.root.querySelector<HTMLElement>('.city-button')?.focus({ preventScroll: true }); }
}

function code(link: string): HTMLElement {
  const dark = qr(link), n = dark.length + 8, box = el('div', 'code'); // 4 light squares around it
  box.innerHTML = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="The code to scan" shape-rendering="crispEdges"><path d="${dark.flatMap((r, y) => r.map((d, x) => d ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')}"/></svg>`;
  return box;
}
