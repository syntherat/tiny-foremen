import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorldEvent } from '../events.ts';
import { BIOMES, type Biome } from '../terrain.ts';
import { lying, lyingNow, nameOfSky, naturalSky, Results, sampleSky, sayingOfSky, SAMPLES, withResults, type Sky } from './sky.ts';

// Every hour of a year, for a few cities.
const year = (biome: Biome): { sky: Sky; month: number }[] => [3, 71, 905].flatMap(seed => Array.from({ length: 365 * 24 }, (_, h) => {
  const now = new Date(2026, 0, 1, h);
  return { sky: naturalSky(biome, seed, now), month: now.getMonth() };
}));
const share = <T>(list: T[], is: (t: T) => boolean) => list.filter(is).length / list.length;
const event = (kind: WorldEvent['kind'], more: Partial<WorldEvent> = {}): WorldEvent => ({ kind, project: '/p', sessionId: 's', agentId: 'main', agentType: 'main', time: 0, ...more });

test('each climate has its own weather, and never a storm by itself', () => {
  for (const biome of BIOMES) {
    const all = year(biome), falls = share(all, d => d.sky.fall > 0.04), clear = share(all, d => d.sky.cloud < 0.4);
    assert.ok(all.every(d => !d.sky.storm && d.sky.fall <= 0.5 && !d.sky.failed), biome);
    if (biome === 'desert') assert.ok(falls < 0.04 && clear > 0.6, `${biome} falls ${falls} clear ${clear}`);
    else assert.ok(falls > 0.08 && falls < 0.4 && clear > 0.12, `${biome} falls ${falls} clear ${clear}`);
  }
  const cold = year('boreal');
  assert.ok(share(cold.filter(d => [0, 11].includes(d.month)), d => d.sky.snow) > 0.95);
  assert.equal(share(cold.filter(d => [6, 7].includes(d.month)), d => d.sky.snow), 0);
  assert.equal(share([...year('desert'), ...year('tropics')], d => d.sky.snow), 0);
});

test('it is the same for everybody, and changes slowly', () => {
  const at = new Date(2026, 11, 23, 14);
  assert.deepEqual(naturalSky('boreal', 7, at), naturalSky('boreal', 7, new Date(at)));
  for (let m = 0; m < 60 * 24 * 5; m += 5) {
    const a = naturalSky('meadow', 9, new Date(2026, 3, 1, 0, m)), b = naturalSky('meadow', 9, new Date(2026, 3, 1, 0, m + 5));
    for (const k of ['cloud', 'fall', 'fog', 'wind'] as const) assert.ok(Math.abs(a[k] - b[k]) < 0.12, `${k} at ${m}`);
  }
});

test('failed tests take over the whole sky, as snow where it freezes', () => {
  const clear = sampleSky('clear')!, frost = { ...clear, snow: true, warm: -5 };
  assert.equal(withResults(clear, 'sunny'), clear);
  assert.deepEqual([withResults(clear, 'rain'), withResults(clear, 'storm'), withResults(frost, 'rain'), withResults(frost, 'storm')].map(nameOfSky), ['Rain', 'Storm', 'Snow', 'Snowstorm']);
  assert.deepEqual([sayingOfSky(frost), sayingOfSky(withResults(clear, 'cloudy')), sayingOfSky(withResults(clear, 'rain')), sayingOfSky(withResults(frost, 'storm', 'build'))], ['Clear', 'Overcast: tests failed lately', 'Rain: tests failed', 'Snowstorm: build keeps failing']);
  assert.equal(withResults(sampleSky('fog')!, 'rain').fog, 0);
});

test('the results come from tests and builds only, and are forgotten in an hour', () => {
  const r = new Results(), ran = (kind: 'test' | 'build' | 'run', ok: boolean, time: number) => { r.tell(event(kind, { time })); r.tell(event('done', { ok, time })); };
  assert.equal(r.weather(0), 'sunny');
  ran('run', false, 1); assert.equal(r.weather(1), 'sunny');
  ran('test', false, 2); assert.equal(r.weather(2), 'rain');
  ran('build', false, 3); assert.deepEqual([r.weather(3), r.failed], ['storm', 'build']);
  assert.equal(r.weather(3 + 3601e3), 'sunny');
  ran('test', true, 4); assert.equal(r.weather(4), 'cloudy');
  for (let n = 5; n < 11; n++) ran('test', true, n);
  assert.equal(r.weather(11), 'sunny');
  r.tell(event('test', { time: 12 })); r.tell(event('ask', { time: 12 })); r.tell(event('done', { ok: false, time: 13 }));
  assert.equal(r.weather(13), 'rain', 'also when it had to be allowed first');
  ran('test', false, 13); assert.equal(r.weather(13), 'rain', 'told twice, it counts once');
});

test('snow gathers slowly while it falls, and melts slowly after', () => {
  const snows = sampleSky('snow')!, storm = sampleSky('snowstorm')!, thaw = sampleSky('clear')!;
  const after = (sky: Sky, seconds: number, from = 0) => { let n = from; for (let t = 0; t < seconds; t++) n = lying(n, sky, 1); return n; };
  assert.ok(after(snows, 60) > 0.05 && after(snows, 60) < 0.25, 'a little after a minute');
  assert.ok(after(storm, 60) > after(snows, 60) && after(storm, 60) < 0.5);
  assert.equal(after(storm, 600), 1);
  assert.ok(after(thaw, 60, 1) > 0.8);
  assert.equal(after(thaw, 600, 1), 0);
  assert.ok(after({ ...thaw, warm: -5 }, 600, 1) > 0.6, 'it stays longer while it freezes');
  assert.equal(after(sampleSky('rain')!, 600), 0);
  const start = new Date(2026, 6, 1, 12);
  assert.equal(lyingNow('boreal', 3, start), 0);
  const winter = Array.from({ length: 24 * 30 }, (_, h) => lyingNow('boreal', 3, new Date(2026, 0, 1, h)));
  assert.ok(winter.some(n => n > 0.9) && winter.some(n => n === 0));
});

test('every sample has its name', () => {
  assert.deepEqual(Object.keys(SAMPLES).map(n => nameOfSky(sampleSky(n)!)), ['Clear', 'Hot', 'Cloudy', 'Overcast', 'Light rain', 'Rain', 'Fog', 'Storm', 'Light snow', 'Snowstorm']);
  assert.equal(sampleSky('frogs'), undefined);
});
