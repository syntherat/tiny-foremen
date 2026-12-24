// Giving the city a name: a line in the place of the name plate (docs/interface.md).
import { NAME_MOST } from '../../../shared/town.ts';
import { button, el } from './parts.ts';

// `save`: an empty name gives the city its project's again. `done`: the plate comes back.
export function naming({ now, project, save, done }: { now: string; project: string; save: (name: string) => Promise<void>; done: () => void }): HTMLFormElement {
  const field = el('input'), says = el('p'), own = now !== project;
  field.value = now; field.maxLength = NAME_MOST; field.placeholder = project; field.spellcheck = false; field.autocomplete = 'off';
  field.setAttribute('aria-label', 'Name of the city');
  says.setAttribute('aria-live', 'polite');
  const usual = () => { says.textContent = `Project: ${project}. That does not change.`; };
  usual();
  let busy = false;
  const send = async (name: string) => {
    if (busy) return;
    busy = true;
    try { await save(name); done(); } catch (err) { says.textContent = `Not saved: ${(err as Error).message}`; } finally { busy = false; }
  };
  const ok = button('check', 'Save', '', () => {});
  ok.type = 'submit';
  const form = el('form', 'city-naming', el('div', '', field, ok, button('close', 'Leave it as it was', 'Esc', done)), says);
  if (own) form.append(button('folder', 'Use the project\'s name', '', () => void send('')));
  form.onsubmit = e => { e.preventDefault(); void send(field.value); };
  field.oninput = usual;
  for (const kind of ['keydown', 'keyup', 'keypress'] as const) form.addEventListener(kind, e => { e.stopPropagation(); if (kind === 'keydown' && e.key === 'Escape') done(); }); // they are not for the city
  return form;
}
