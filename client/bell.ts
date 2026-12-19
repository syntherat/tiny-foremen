// The bell tower: when a worker raises its hand (it needs your OK), you hear a
// chime and, if you allow it, get a desktop notification, even with the tab in
// the background. The tab title also blinks with the number still waiting.
//
// Nothing here touches the DOM or window at import time, so the pure helpers
// can be tested under plain node.

export type BellMode = 'off' | 'sound' | 'notify';

const STORAGE_KEY = 'tiny-foremen-bell';

const LABELS: Record<BellMode, string> = {
  off: '🔕 bell off',
  sound: '🔔 bell',
  notify: '🔔 bell + alerts',
};

/** The mode a click on the button moves to: off, sound, notify, then round again. */
export function nextMode(mode: BellMode): BellMode {
  if (mode === 'off') return 'sound';
  if (mode === 'sound') return 'notify';
  return 'off';
}

/** The tab title for a number of raised hands; blink alternates two forms so it catches the eye. */
export function titleFor(base: string, waiting: number, blink: boolean): string {
  if (waiting <= 0) return base;
  return blink ? `✋ ${waiting} waiting · ${base}` : `(${waiting}) ${base}`;
}

function isMode(value: unknown): value is BellMode {
  return value === 'off' || value === 'sound' || value === 'notify';
}

export class Bell {
  private mode: BellMode;
  private readonly baseTitle: string;
  private audio: AudioContext | null = null;
  private waiting = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private blink = false;

  constructor() {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch {
      // Storage can be blocked (private mode, strict settings); the default is fine.
    }
    this.mode = isMode(saved) ? saved : 'sound';
    this.baseTitle = document.title;
  }

  /** A new hand went up: chime, and notify if the tab is hidden and alerts are on. */
  ring(label: string): void {
    if (this.mode === 'off') return;
    this.chime();
    if (
      this.mode === 'notify' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      document.hidden
    ) {
      const note = new Notification('Tiny Foremen: needs your OK', { body: label });
      note.onclick = () => {
        window.focus();
        note.close();
      };
    }
  }

  /** How many hands are up now; the title blinks while any are. */
  setWaiting(count: number): void {
    if (count === this.waiting) return; // same count: keep the running timer as it is
    this.waiting = count;
    if (count <= 0) {
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
      document.title = this.baseTitle;
      return;
    }
    // Show the new count right away rather than up to a second later.
    document.title = titleFor(this.baseTitle, count, this.blink);
    if (this.timer === null) {
      this.timer = setInterval(() => {
        this.blink = !this.blink;
        document.title = titleFor(this.baseTitle, this.waiting, this.blink);
      }, 1000);
    }
  }

  /** The HUD button: shows the mode and cycles it on click. */
  button(): HTMLButtonElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = LABELS[this.mode];
    el.title = 'When a worker needs your OK: off, chime, or chime plus a desktop notification';
    el.addEventListener('click', async () => {
      let mode = nextMode(this.mode);
      // Permission must be asked inside a click; browsers ignore it otherwise.
      if (mode === 'notify') {
        if (typeof Notification === 'undefined') {
          mode = 'sound';
        } else if (Notification.permission !== 'granted') {
          const answer = await Notification.requestPermission();
          if (answer !== 'granted') mode = 'sound';
        }
      }
      // If notify fell back to sound, the next click would loop to notify again,
      // so skip straight to off to keep the cycle moving.
      if (mode === this.mode) mode = nextMode(nextMode(mode));
      this.mode = mode;
      try {
        localStorage.setItem(STORAGE_KEY, mode);
      } catch {
        // Not saved; the mode still holds for this visit.
      }
      el.textContent = LABELS[mode];
      if (mode !== 'off') this.chime();
    });
    return el;
  }

  /** A soft two-note chime, made on the fly so there are no audio files to ship. */
  private chime(): void {
    const Ctx = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    // Created on first use: browsers only allow audio after a user gesture anyway.
    if (!this.audio) this.audio = new Ctx();
    const ctx = this.audio;
    if (ctx.state === 'suspended') void ctx.resume();

    const start = ctx.currentTime;
    // E6 then the C6 below it: a gentle falling "ding dong".
    const notes = [
      { freq: 1318.5, at: 0 },
      { freq: 1046.5, at: 0.18 },
    ];
    for (const { freq, at } of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      // Quick attack, exponential decay: sounds like a struck bell, not a beep.
      const t = start + at;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.15, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.65);
    }
  }
}
