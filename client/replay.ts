// Replay controls in the panel: pick a saved session, watch it, and while it
// plays: pause, step one tool call on, change speed, or drag the timeline to
// jump anywhere. Stop ends it.
//
// The server plays the session through the normal hook path, so the town
// needs nothing special: the replayed team walks in and works like a live one.
// (A jump arrives as its own message: see TownScene.jumpTo.) This file only
// draws the controls and asks the server.

import { api } from './projects.ts';
import type { ReplayControl, ReplayStatus, SessionSummary } from '../shared/replay.ts';

const SPEEDS = [1, 2, 4, 8];
let speed = 2;
let dragging = false; // the timeline is in your hand: don't move it under you

// Call once the panel is on the page: it holds a <span id="replay-line">.
export function setUpReplay(): void {
  const line = document.getElementById('replay-line');
  if (!line) return;

  const status = span('');
  status.id = 'replay-status';
  const timeline = document.createElement('input');
  timeline.id = 'replay-timeline';
  timeline.type = 'range';
  timeline.min = '0';
  timeline.addEventListener('pointerdown', () => (dragging = true));
  timeline.addEventListener('pointerup', () => (dragging = false)); // a click without a move sends no change
  timeline.addEventListener('input', () => {
    dragging = true;
    status.dataset.preview = `jump to ${timeline.value}/${timeline.max}`;
    status.textContent = status.dataset.preview;
  });
  timeline.addEventListener('change', () => {
    dragging = false;
    void control({ action: 'jump', index: Number(timeline.value) });
  });

  const controls = document.createElement('div');
  controls.id = 'replay-controls';
  controls.append(
    button('replay-pause', '⏸', () => void control({ action: playing?.paused ? 'resume' : 'pause' })),
    button('replay-step', '⏭', () => void control({ action: 'step' })),
    button('replay-speed', '2×', () => {
      const next = SPEEDS[(SPEEDS.indexOf(playing?.speed ?? 1) + 1) % SPEEDS.length]!;
      void control({ action: 'speed', speed: next });
    }),
    button('replay-stop', '■ Stop', () => void post('/api/replay/stop', {})),
    timeline,
  );

  line.replaceChildren(button('replay-open', '⏵ Replay a session…', openList), status, controls);
  showReplay(null);
}

let playing: ReplayStatus = null;

// The server says what is playing (on connect, and after every step).
export function showReplay(status: ReplayStatus): void {
  playing = status;
  const open = document.getElementById('replay-open');
  const text = document.getElementById('replay-status');
  const controls = document.getElementById('replay-controls');
  const pause = document.getElementById('replay-pause') as HTMLButtonElement | null;
  const step = document.getElementById('replay-step') as HTMLButtonElement | null;
  const speedButton = document.getElementById('replay-speed');
  const timeline = document.getElementById('replay-timeline') as HTMLInputElement | null;
  if (!open || !text || !controls || !pause || !step || !speedButton || !timeline) return;

  open.hidden = status !== null;
  controls.hidden = status === null;
  if (!status) {
    text.textContent = '';
    return;
  }
  pause.textContent = status.paused ? '⏵' : '⏸';
  pause.title = status.paused ? 'Play' : 'Pause';
  step.disabled = !status.paused;
  step.title = 'One tool call on (while paused)';
  speedButton.textContent = `${status.speed}×`;
  speedButton.title = 'Speed';
  timeline.max = String(status.total);
  if (!dragging) {
    timeline.value = String(status.done);
    text.textContent = `⏵ ${status.title} · ${status.done}/${status.total}${status.paused ? ' · paused' : ''} `;
  }
}

function control(body: ReplayControl): Promise<void> {
  return post('/api/replay/control', body);
}

// ---------- the list of sessions ----------

async function openList(): Promise<void> {
  const panel = document.getElementById('sessions')!;
  const hud = document.getElementById('hud')!;
  panel.style.top = `${hud.getBoundingClientRect().bottom + 8}px`;
  panel.hidden = false;
  panel.textContent = 'Loading sessions…';

  const sessions = (await (await fetch(api('/api/sessions'))).json()) as SessionSummary[];
  const header = document.createElement('div');
  header.className = 'row';
  header.append(span('', 'Speed '));
  for (const s of SPEEDS) {
    const b = button('', `${s}×`, () => {
      speed = s;
      for (const other of header.querySelectorAll('button.speed')) other.classList.toggle('on', other === b);
    });
    b.className = s === speed ? 'speed on' : 'speed';
    header.append(b);
  }
  header.append(button('', '✕', () => (panel.hidden = true)));

  const list = sessions.map((s) => {
    const row = button('', '', async () => {
      panel.hidden = true;
      await post('/api/replay', { id: s.id, speed });
    });
    row.className = 'session';
    const helpers = s.subagents ? ` · ${s.subagents} helper${s.subagents === 1 ? '' : 's'}` : '';
    row.append(span('title', s.title), span('meta', `${when(s.started)} · ${minutes(s)} · ${s.toolCalls} tool calls${helpers}`));
    return row;
  });
  panel.replaceChildren(header, ...(list.length ? list : [span('', 'No saved sessions for this project yet.')]));
}

function when(ms: number): string {
  return new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function minutes(s: SessionSummary): string {
  const m = Math.round((s.ended - s.started) / 60_000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

// ---------- small helpers ----------

function button(id: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  if (id) b.id = id;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

function span(className: string, text = ''): HTMLSpanElement {
  const s = document.createElement('span');
  if (className) s.className = className;
  s.textContent = text;
  return s;
}

async function post(url: string, body: object): Promise<void> {
  await fetch(api(url), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
