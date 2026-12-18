import test from 'node:test';
import assert from 'node:assert/strict';
import {detectedNowPlaying, nowPlayingActive, nowPlayingWidget} from '../src/core/now-playing.js';
import {defaultProfile, normalizeProfile} from '../src/core/profiles.js';
import {homeArrangement} from '../src/core/homelayout.js';

const sensor = overrides => ({
  entity_id: 'sensor.now_playing', state: 'Song', attributes: {
    display_owner: 'recognized', playback_state: 'playing', media_type: 'Shazam',
    media_title: 'Song', media_artist: 'Artist', media_album: 'Album', entity_picture: '/local/cover.jpg',
    label: 'Label', release: '2001-05-07', ...overrides,
  },
});

test('listener fallback requires fresh playback and preserves direct Music Assistant playback', () => {
  const match = detectedNowPlaying(sensor(), {state: 'idle', platform: 'music_assistant'}, true);
  assert.equal(match.picture, '/local/cover.jpg');
  assert.deepEqual(match.release, {album: 'Album', label: 'Label', year: '2001'});
  assert.equal(detectedNowPlaying(sensor(), {state: 'playing', platform: 'music_assistant', title: 'Direct track'}, true), null);
  assert.equal(detectedNowPlaying(sensor({display_owner: 'music_assistant'}), null, true), null);
  assert.equal(detectedNowPlaying(sensor({fallback_stale: true}), null, true), null);
  assert.equal(detectedNowPlaying(sensor({playback_state: 'stopped'}), null, true), null);
  assert.equal(detectedNowPlaying(sensor(), null, false), null);
});

test('the actual Listening Habits widget uses per-display options and retains its location', () => {
  const base = defaultProfile('test');
  const p = normalizeProfile({...base, nowPlaying: {compact: false, overlay: true, vinylAlignment: 'sleeve'}});
  assert.deepEqual(nowPlayingWidget('sensor.now_playing', p.nowPlaying), {
    type: 'custom:lh-now-playing-card', entity: 'sensor.now_playing',
    compact: false, artwork_overlay: true, vinyl_alignment: 'sleeve',
  });
  assert.ok(homeArrangement(base, 'wide', true, true)[2].includes('nowplaying'));
  const moved = normalizeProfile({...base, homeLayout: {wide: [['nowplaying', 'clock'], ['room'], ['sc', 'sports']]}});
  assert.equal(homeArrangement(moved, 'wide', true, true)[0][0], 'nowplaying');
});

test('Home can collapse on idle and expand for both direct and listener playback', () => {
  assert.equal(nowPlayingActive(sensor()), true);
  assert.equal(nowPlayingActive(sensor({display_owner: 'music_assistant'})), true);
  assert.equal(nowPlayingActive(sensor({playback_state: 'paused'})), false);
  assert.equal(nowPlayingActive(sensor({fallback_stale: 'true'})), false);
  assert.equal(nowPlayingActive(sensor({media_title: ''})), false);
});
