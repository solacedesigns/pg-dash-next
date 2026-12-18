import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseCatalogRelease, chooseITunesRelease, loadPlayerRelease, matchITunesSongs, playerRelease} from '../src/core/release-metadata.js';

const player = {
  id: 'media_player.room', platform: 'music_assistant', title: 'Slush Puppy',
  trackArtist: 'Tommy Lefroy', duration: 166,
  release: playerRelease({media_album_name: 'The Precariat'}),
};
test('recording lookup matches the artist, edition, and duration before using release details', () => {
  const album = {id: 'album', title: 'The Precariat', date: '2026-10-23', status: 'Official'};
  const single = {id: 'single', title: 'Slush Puppy', date: '2026-07-01', status: 'Official'};
  const recording = {title: player.title, 'artist-credit': [{name: player.trackArtist}], length: 166000, releases: [single, album]};
  assert.equal(chooseCatalogRelease([recording], player), album);
  assert.equal(chooseCatalogRelease([recording], {...player, trackArtist: 'Another Artist'}), undefined);
  assert.equal(chooseCatalogRelease([{...recording, length: 192000}], player), undefined);
});

test('the matching Music Assistant queue item fills missing fields without overwriting local album metadata', async () => {
  const hass = {
    services: {music_assistant: {get_queue: {}}},
    connection: {sendMessagePromise: async req => {
      assert.equal(req.service, 'get_queue');
      assert.deepEqual(req.target, {entity_id: player.id});
      return {response: {[player.id]: {current_item: {media_item: {
        media_type: 'track', name: player.title, album: {name: 'The Precariat', label: 'Some Vague Hope', year: 2026},
      }}}}};
    }},
  };
  assert.deepEqual(await loadPlayerRelease(player, hass, false), {album: 'The Precariat', label: 'Some Vague Hope', year: '2026'});
  assert.deepEqual(await loadPlayerRelease({...player, release: playerRelease({media_album_name: 'Different edition'})}, hass, false),
    {album: 'Different edition', label: '', year: ''});
});

test('iTunes uses the matching album edition and its collection date and recording credit', () => {
  const album = {kind: 'song', collectionId: 1, trackName: player.title, artistName: player.trackArtist,
    collectionName: 'The Precariat', releaseDate: '2026-07-01', trackTimeMillis: 166000};
  const single = {...album, collectionId: 2, collectionName: 'Slush Puppy - Single'};
  const compilation = {...album, collectionId: 3, collectionName: 'Greatest Hits', releaseDate: '2025-01-01'};
  const otherArtist = {...album, artistName: 'Someone Else'};
  const collections = [{wrapperType: 'collection', collectionId: 1, collectionName: album.collectionName,
    releaseDate: '2026-10-23', copyright: '℗ 2026 Some Vague Hope'}];
  const matches = matchITunesSongs([single, compilation, otherArtist, album], player);
  assert.deepEqual(matches, [album]);
  assert.deepEqual(chooseITunesRelease(matches, collections, player.release.album),
    {album: 'The Precariat', label: 'Some Vague Hope', year: '2026'});
  assert.deepEqual(chooseITunesRelease([compilation, album], collections, ''),
    {album: 'The Precariat', label: 'Some Vague Hope', year: '2026'});
});

test('listener tracks can fill missing album details without a reported duration', async t => {
  const result = {kind: 'song', collectionId: 1530957891, artistName: 'Pearl Jam',
    trackName: 'Alive (Live MTV Unplugged)', collectionName: 'MTV Unplugged (Live)', releaseDate: '2020-10-22'};
  const request = t.mock.method(globalThis, 'fetch', async url => ({ok: true, json: async () =>
    ({results: url.pathname === '/search' ? [result] : [{...result, wrapperType: 'collection', copyright: '℗ 2020 Epic Records'}]})}));
  const detected = {id: 'sensor.now_playing', mediaType: 'track', title: result.trackName, trackArtist: result.artistName,
    release: playerRelease({})};
  assert.deepEqual(await loadPlayerRelease(detected, {}, true), {album: result.collectionName, label: 'Epic Records', year: '2020'});
  assert.deepEqual(request.mock.calls.map(call => call.arguments[0].pathname), ['/search', '/lookup']);
});

test('radio uses the parsed track for release lookup even when the queue contains a station', async t => {
  const song = {kind: 'song', collectionId: 7, artistName: 'Julia Jacklin',
    trackName: "Get Away From Me (I Think I'll Love You Soon)", collectionName: 'Test Album', releaseDate: '2025-01-01'};
  const hass = {
    services: {music_assistant: {get_queue: {}}},
    connection: {sendMessagePromise: async () => ({
      response: {[player.id]: {current_item: {media_item: {media_type: 'radio', name: 'The Current'}}}},
    })},
  };
  const request = t.mock.method(globalThis, 'fetch', async url => ({ok: true, json: async () =>
    ({results: url.pathname === '/search' ? [song] : [{...song, wrapperType: 'collection', copyright: '℗ 2025 Test Records'}]})}));
  const radio = {...player, mediaType: 'radio', duration: null, release: playerRelease({}),
    radioTrack: true, title: song.trackName, trackArtist: song.artistName};
  assert.deepEqual(await loadPlayerRelease(radio, hass, true), {album: 'Test Album', label: 'Test Records', year: '2025'});
  assert.deepEqual(await loadPlayerRelease({...radio, radioTrack: false, title: 'The Current'}, hass, true), radio.release);
  assert.equal(request.mock.callCount(), 2);
});
