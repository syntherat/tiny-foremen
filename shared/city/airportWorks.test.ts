import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRANDS, KINDS, now, type AirportLevel } from './airport.ts';
import { sizeOf, placedAt, type ViewAirport } from './airportSite.ts';
import { airportNow, AWAY, GROUND, isMain, REST } from './airportWorks.ts';
import { airportOf } from './airport.ts';

const BEGAN = 1000;
const site = (kind: ViewAirport['kind'], level: AirportLevel, was?: number): ViewAirport => { const { w, h } = sizeOf(airportOf(kind, 'bird')); return { coast: { round: 0, keep: 0 }, kind, shape: 'bird', rect: { x: 10, y: 10, w, h }, turn: 0, level, flights: 0, ...(was === undefined ? {} : { was, since: BEGAN }) } as unknown as ViewAirport; };

test('an airport grows in stages: the old goes, the ground is laid, the middle is built first', () => {
  for (const kind of [...KINDS, ...GRANDS]) for (const level of [1, 2, 3, 4, 5, 6] as const) {
    const s = site(kind, level, level - 1), whole = airportNow(site(kind, level), 0), old = level > 1 ? airportNow(site(kind, (level - 1) as AirportLevel), 0).standing : [], name = `${kind} ${level}`;
    assert.equal(whole.stage, REST);
    let first: string[] = [], t = BEGAN; const stages = [airportNow(s, t).stage];
    for (let n = airportNow(s, t); n.next !== undefined; n = airportNow(s, t)) {
      assert.ok(n.next > t, `${name}: it goes on`); t = n.next; const next = airportNow(s, t); if (next.stage !== stages.at(-1)) stages.push(next.stage);
      const built = next.jobs.filter(j => j.kind === 'new').map(j => j.piece); if (!first.length && built.length) first = built.map(p => p.design);
      assert.ok(t < 3600e3, `${name}: within an hour`);
    }
    assert.deepEqual(stages, [...stages].sort((a, b) => a - b), name);
    assert.deepEqual(new Set(airportNow(s, t).standing.map(p => p.id)), new Set(whole.standing.map(p => p.id)), `${name}: then all of it stands`);
    if (whole.standing.some(p => isMain(p) && !old.includes(p))) assert.ok(first.some(d => isMain({ design: d } as never)), `${name}: ${first}`);
  }
});

test('nothing of the village airstrip is left at the next level, and its strip lies in the middle', () => {
  for (const kind of [...KINDS, ...GRANDS]) {
    const { airport } = placedAt(site(kind, 1)), old = airportNow(site(kind, 1), 0).standing, s = site(kind, 2, 1);
    assert.ok(old.length && old.every(p => !airportNow(s, BEGAN + (AWAY + GROUND) * 1000).standing.includes(p)), kind);
    const strip = airport.runways.find(r => now(r, 1))!, x = (strip.a.x + strip.b.x) / 2 / airport.wide, y = (strip.a.y + strip.b.y) / 2 / airport.deep;
    assert.ok(x > 0.25 && x < 0.75 && y > 0.2 && y < 0.8, `${kind}: ${x} ${y}`);
  }
});
