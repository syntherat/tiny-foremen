import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLabel, NAME_MOST, projectLabel, tidyName, type ProjectInfo } from './town.ts';

const p = (folder: string): ProjectInfo => ({ folder, name: folder.split('/').at(-1)!, workers: 0, asking: 0 });

test('projectLabel: the folder name, with its parent when two share a name', () => {
  const all = [p('/a/work/app'), p('/a/play/app'), p('/a/site')];
  assert.equal(projectLabel(all[0]!, all), 'work/app');
  assert.equal(projectLabel(all[1]!, all), 'play/app');
  assert.equal(projectLabel(all[2]!, all), 'site');
});

test('a city goes by its own name, and by its project without one', () => {
  const all = [{ ...p('/a/work/app'), city: 'Rivertown' }, p('/a/play/app')];
  assert.equal(cityLabel(all[0]!, all), 'Rivertown');
  assert.equal(projectLabel(all[0]!, all), 'work/app');
  assert.equal(cityLabel(all[1]!, all), 'play/app');
});

test('a name is one line without odd signs, and not too long', () => {
  assert.equal(tidyName('  New \n\t  York\u0000 '), 'New York');
  assert.equal(tidyName('São Paulo 🏙️'), 'São Paulo 🏙️');
  assert.equal(tidyName('abc\u202edef'), 'abc def');
  assert.equal([...tidyName('🏙'.repeat(99))].length, NAME_MOST);
  assert.equal(tidyName(' \n '), '');
});
