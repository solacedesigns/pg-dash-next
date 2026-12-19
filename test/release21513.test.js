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

test('a custom Sports page can move in the dock and survive loading its display profile', () => {
  const sports = [['custom-sports', 'Sports', 'trophy']];
  const p = defaultProfile('d'), initial = orderedPages(p, sports).map(([id]) => id);
  assert.equal(initial.at(-2), 'custom-sports');
  const moved = ['home', 'custom-sports', 'rooms', 'climate', 'media', 'security', 'calendar', 'tasks', 'alerts'];
  const saved = normalizeProfile({...p, pageOrder: dockOrder(initial, moved)});
  assert.deepEqual(orderedPages(saved, sports).map(([id]) => id), moved);
  assert.equal(orderedPages(saved).some(([id]) => id === 'custom-sports'), false);
});
