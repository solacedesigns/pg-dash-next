import test from 'node:test';
import assert from 'node:assert/strict';
import {detectedNowPlaying, nowPlayingActive, nowPlayingWidget, nowPlayingWidgetHass, nowPlayingArtworkKey, needsArtworkFallback} from '../src/core/now-playing.js';
import {defaultProfile, normalizeProfile} from '../src/core/profiles.js';
import {homeArrangement} from '../src/core/homelayout.js';
import {renderNowPlayingHome} from '../src/ui/home.js';
import {renderHomeCarousel} from '../src/ui/custom-pages.js';
import {isLockedAct} from '../src/core/lock.js';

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

test('phone widgets use native fold buttons and remember playing and idle preferences separately', () => {
  const base = normalizeProfile({id: 'phone'});
  const render = (entity, overrides = {}, name = 'phone') => {
    const p = normalizeProfile({...base, ...overrides});
    return renderNowPlayingHome({p, nowPlaying: entity, layout: {name}}, nowPlayingWidget(entity.entity_id, p.nowPlaying), '1');
  };
  const idle = sensor({playback_state: 'idle'});
  assert.match(render(sensor()), /aria-label="Collapse Now Playing"/);
  assert.match(render(idle), /aria-label="Expand Now Playing"/);
  assert.doesNotMatch(render(idle), /data-custom-card/);
  const collapsed = render(sensor(), {nowPlayingOpen: false});
  assert.match(collapsed, /data-k="nowPlayingOpen" data-v="true"/);
  assert.match(collapsed, />Song<\/span>/);
  assert.doesNotMatch(collapsed, /data-custom-card/);
  assert.match(render(idle, {nowPlayingIdleOpen: true}), /data-custom-card/);
  assert.match(render(sensor(), {nowPlayingIdleOpen: true}), /aria-label="Collapse Now Playing"/);
  assert.match(render(sensor(), {nowPlayingOpen: false}, 'wide'), /data-custom-card/);
  for (const key of ['nowPlayingOpen', 'nowPlayingIdleOpen', 'sportsOpen']) assert.equal(isLockedAct('set', key), false);
});

test('phone Sports folds to a native count header and retains desktop controls', () => {
  const page = {title: 'Sports', cards: [{}, {}]};
  const render = (open, name) => renderHomeCarousel(page, '1', 1, false, {layout: {name}, p: normalizeProfile({id: 'display', sportsOpen: open})});
  const collapsed = render(false, 'phone');
  assert.match(collapsed, /aria-label="Expand Sports"/);
  assert.match(collapsed, /aria-label="2 games"/);
  assert.doesNotMatch(collapsed, /home-carousel-slides/);
  const expanded = render(true, 'phone');
  assert.match(expanded, /aria-label="Collapse Sports"/);
  assert.match(expanded, /home-carousel-slides/);
  assert.doesNotMatch(expanded, /data-act="carousel-next"/);
  assert.match(render(false, 'wide'), /data-act="carousel-next"/);
});

const lanArtwork = 'https://192.0.2.10:8095/imageproxy/cover?size=1024';
const playerArtwork = '/api/media_player_proxy/media_player.bathroom?token=test';
const playingPlayer = (overrides = {}, state = 'playing') => ({state, attributes: {
  media_title: 'Song', media_artist: 'Artist', media_album: 'Album', entity_picture: playerArtwork, ...overrides,
}});

test('Home artwork prefers the matching active player proxy over a direct LAN URL', () => {
  const entity = sensor({entity_picture: lanArtwork});
  const hass = {states: {'sensor.now_playing': entity,
    'media_player.remote': playingPlayer({entity_picture: 'https://example.org/cover.jpg'}),
    'media_player.bathroom': playingPlayer({media_title: ' Song ', media_artist: 'ARTIST'}),
  }};
  const result = nowPlayingWidgetHass(hass, entity.entity_id);
  assert.equal(result.states[entity.entity_id].attributes.entity_picture, playerArtwork);
  assert.equal(hass.states[entity.entity_id].attributes.entity_picture, lanArtwork);
  assert.equal(result.states['media_player.bathroom'], hass.states['media_player.bathroom']);
});

test('Home artwork preserves local covers and rejects stale, inactive or different tracks', () => {
  for (const [entity, player] of [
    [sensor(), playingPlayer()],
    [sensor({entity_picture: lanArtwork, fallback_stale: true}), playingPlayer()],
    [sensor({entity_picture: lanArtwork, playback_state: 'paused'}), playingPlayer()],
    [sensor({entity_picture: lanArtwork}), playingPlayer({media_title: 'Other song'})],
    [sensor({entity_picture: lanArtwork}), playingPlayer({media_artist: 'Other artist'})],
    [sensor({entity_picture: lanArtwork}), playingPlayer({media_album: 'Other album'})],
    [sensor({entity_picture: lanArtwork}), playingPlayer({}, 'paused')],
  ]) {
    const hass = {states: {[entity.entity_id]: entity, 'media_player.bathroom': player}};
    assert.equal(nowPlayingWidgetHass(hass, entity.entity_id), hass);
  }
  const entity = sensor({entity_picture: ''});
  const hass = {states: {[entity.entity_id]: entity, 'media_player.bathroom': playingPlayer()}};
  assert.equal(nowPlayingWidgetHass(hass, entity.entity_id).states[entity.entity_id].attributes.entity_picture, playerArtwork);
});


test('private Music Assistant artwork requests a catalog cover and accepts it without a player', () => {
  const entity = sensor({entity_picture: 'https://192.168.0.117:8095/imageproxy/cover'});
  assert.equal(needsArtworkFallback(entity.attributes.entity_picture), true);
  assert.deepEqual(JSON.parse(nowPlayingArtworkKey(entity)), ['Song', 'Artist', 'Album']);
  const hass = {states: {[entity.entity_id]: entity}};
  const cover = 'https://is1-ssl.mzstatic.com/artwork/1000x1000bb.jpg';
  assert.equal(nowPlayingWidgetHass(hass, entity.entity_id, cover).states[entity.entity_id].attributes.entity_picture, cover);
  assert.equal(hass.states[entity.entity_id].attributes.entity_picture, entity.attributes.entity_picture);
});
