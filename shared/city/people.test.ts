import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { frameAt, PEOPLE, SHOW_NAMES, SHOWS, turnedTo, whoPlays, type Name, type Sheet } from './people.ts';

const ART = new URL('../../client/public/art/cast/', import.meta.url);
const sheetOf = (name: string) => JSON.parse(fs.readFileSync(new URL(name + '.json', ART), 'utf8')) as Sheet;

test('everybody has every move, and each frame is on their sheet', () => {
  for (const name of PEOPLE) {
    const sheet = sheetOf(name), png = fs.readFileSync(new URL(name + '.png', ART)), wide = png.readUInt32BE(16), high = png.readUInt32BE(20);
    let next = 0;
    for (const show of SHOW_NAMES) {
      const s = sheet.shows[show];
      assert.equal(s.first, next, `${name} ${show}`);
      assert.ok(s.seconds > 0 && s.frames >= 4);
      next += s.frames * SHOWS[show].turns;
    }
    assert.equal(sheet.frames.length, next);
    for (const [x, y, w, h] of sheet.frames) assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= wide && y + h <= high, name);
    assert.deepEqual([wide, high], [2048, 1024], 'powers of two, or it flickers from afar');
  }
});

test('which frame it is: by the time, round and round, and by the direction', () => {
  const sheet = sheetOf('Juno'), { first, frames, seconds } = sheet.shows.walk;
  assert.equal(frameAt(sheet, 'walk', 0, 0), first);
  assert.equal(frameAt(sheet, 'walk', 3, 0), first + 3 * frames);
  assert.equal(frameAt(sheet, 'walk', 0, seconds * 5.51), first + Math.floor(frames * 0.51));
  assert.equal(frameAt(sheet, 'ask', 6, 0), sheet.shows.ask.first); // only drawn towards you
});

test('who plays whom: always the same, nobody twice while others are free, and back again', () => {
  assert.equal(whoPlays('s1:main', []), whoPlays('s1:main', []));
  const out: Name[] = [];
  for (let i = 0; i < 24; i++) out.push(whoPlays('s:' + i, out));
  assert.equal(new Set(out.slice(0, 12)).size, 12);
  assert.ok(PEOPLE.every(p => out.filter(o => o === p).length === 2)); // more agents than people: everybody twice
  assert.equal(whoPlays('s1:main', ['Juno'], 'Otis'), 'Otis');
  assert.notEqual(whoPlays('s1:main', ['Otis'], 'Otis'), 'Otis'); // somebody else plays them now
  assert.ok(PEOPLE.includes(whoPlays('s1:main', [], 'nobody')));
});

test('they turn towards you, and never past you', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(d => turnedTo(d, 1)), [1, 2, 2, 3, 4, 4, 5]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(d => turnedTo(d, 2)), [2, 2, 2, 3, 4, 4, 4]);
  assert.ok([1, 5].includes(turnedTo(7, 2)));
});
