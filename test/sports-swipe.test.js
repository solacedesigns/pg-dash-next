import {test} from 'node:test';
import assert from 'node:assert/strict';

test('phone carousel swipes advance once and preserve taps, scrolling, and canceled gestures', async () => {
  const elements = new Map();
  globalThis.HTMLElement = class {};
  globalThis.customElements = {get: name => elements.get(name), define: (name, ctor) => elements.set(name, ctor)};
  globalThis.window = {};
  globalThis.PG_DASH_VERSION = 'test';
  await import('../src/index.js');
  const dash = Object.create(elements.get('pg-dash-solace').prototype);
  dash._layoutInfo = {name: 'phone'};
  dash._profile = {locked: false};
  const steps = [];
  dash._stepHomeCarousel = step => steps.push(step);
  const section = {dataset: {hold: 'card.sports', sec: 'home-cards'}};
  const slide = {closest: () => section, setPointerCapture() {}};
  const target = {closest: selector => selector === '.home-carousel-slides' ? slide : null};
  const event = (x, y) => ({target, clientX: x, clientY: y, pointerId: 1, button: 0, isPrimary: true});
  const swipe = (x, y) => {
    dash._down(event(100, 100));
    dash._move(event(x, y));
    dash._up(event(x, y));
  };
  swipe(40, 104);
  swipe(160, 104);
  swipe(110, 170);
  swipe(80, 101);
  dash._down(event(100, 100));
  dash._up(event(100, 100));
  dash._down(event(100, 100));
  dash._move(event(40, 100));
  dash._cancel();
  assert.deepEqual(steps, [1, -1]);
});
