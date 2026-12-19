import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectLabel, type ProjectInfo } from './town.ts';

const p = (folder: string): ProjectInfo => ({ folder, name: folder.split('/').at(-1)!, workers: 0, asking: 0 });

test('projectLabel: the folder name, with its parent when two share a name', () => {
  const all = [p('/a/work/app'), p('/a/play/app'), p('/a/site')];
  assert.equal(projectLabel(all[0]!, all), 'work/app');
  assert.equal(projectLabel(all[1]!, all), 'play/app');
  assert.equal(projectLabel(all[2]!, all), 'site');
});
