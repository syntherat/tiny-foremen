import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEATHER_ICON, WEATHER_MEMORY, weatherOf, weatherTint } from './weather.ts';

test('no results yet is sunny', () => {
  assert.equal(weatherOf([]), 'sunny');
});

test('all passing is sunny', () => {
  assert.equal(weatherOf([true, true, true]), 'sunny');
});

test('the last one failed is rain', () => {
  assert.equal(weatherOf([false]), 'rain');
  assert.equal(weatherOf([true, true, false]), 'rain');
});

test('two or more failures in a row is a storm', () => {
  assert.equal(weatherOf([true, false, false]), 'storm');
  assert.equal(weatherOf([false, false, false, false]), 'storm');
});

test('failed then passed is cloudy', () => {
  assert.equal(weatherOf([false, true]), 'cloudy');
  assert.equal(weatherOf([true, false, false, true, true]), 'cloudy');
});

test('a failure older than the memory is forgotten', () => {
  const passes = Array<boolean>(WEATHER_MEMORY).fill(true);
  assert.equal(weatherOf([false, ...passes]), 'sunny');
  assert.equal(weatherOf([false, ...passes.slice(1)]), 'cloudy');
});

test('sunny leaves the tint alone', () => {
  assert.equal(weatherTint(0xffffff, 'sunny'), 0xffffff);
  assert.equal(weatherTint(0x4a5590, 'sunny'), 0x4a5590);
});

test('worse weather is darker, and leans blue', () => {
  const brightness = (c: number) => ((c >> 16) & 0xff) + ((c >> 8) & 0xff) + (c & 0xff);
  const sunny = weatherTint(0xffffff, 'sunny');
  const cloudy = weatherTint(0xffffff, 'cloudy');
  const rain = weatherTint(0xffffff, 'rain');
  const storm = weatherTint(0xffffff, 'storm');
  assert.ok(brightness(sunny) > brightness(cloudy));
  assert.ok(brightness(cloudy) > brightness(rain));
  assert.ok(brightness(rain) > brightness(storm));
  for (const c of [cloudy, rain, storm]) assert.ok((c & 0xff) > (c >> 16), c.toString(16));
});

test('black stays black', () => {
  assert.equal(weatherTint(0x000000, 'storm'), 0x000000);
});

test('every weather has an icon', () => {
  assert.deepEqual(Object.keys(WEATHER_ICON).sort(), ['cloudy', 'rain', 'storm', 'sunny']);
});
