// 2.15.13: hold a dock icon to move the dock's icons; a tap outside the dock ends it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {dockOrder, defaultProfile, normalizeProfile, orderedPages} from '../src/core/profiles.js';
import {arrangeBar} from '../src/ui/arrange.js';

test('dragging the dock reorders its pages and leaves pages that are off in place', () => {
  assert.deepEqual(dockOrder(['home', 'climate', 'media', 'security', 'alerts'], ['home', 'security', 'climate', 'alerts']), ['home', 'security', 'media', 'climate', 'alerts']);
});

test('moving the dock has no arranging bar', () => {
  assert.equal(arrangeBar({arrange: 'dock', p: {}, m: {}}), '');
});

test('the old custom Sports page migrates to the built-in page and keeps its dock position', () => {
  const p = defaultProfile('d'), initial = orderedPages(p).map(([id]) => id);
  const moved = ['home', 'sports', ...initial.filter(id => !['home', 'sports'].includes(id))];
  const oldOrder = moved.map(id => id === 'sports' ? 'custom-sports' : id);
  const saved = normalizeProfile({...p, pageOrder: oldOrder, defaultPage: 'custom-sports'});
  assert.deepEqual(orderedPages(saved).map(([id]) => id), moved);
  assert.equal(saved.defaultPage, 'sports');
  assert.equal(orderedPages(saved).some(([id]) => id === 'custom-sports'), false);
});
