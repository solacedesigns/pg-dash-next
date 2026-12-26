import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('artwork lookup works when modules share the bundle scope', async () => {
  const files = ['tilephotos', 'release-metadata'];
  const source = files.map(name => readFileSync(new URL(`../src/core/${name}.js`, import.meta.url), 'utf8')
    .replace(/^export /gm, '')).join('\n');
  let requested;
  const context = {URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    fetch: async url => {
      requested = String(url);
      return {ok: true, json: async () => ({results: [{
        kind: 'song', collectionId: 1, trackName: 'Song', artistName: 'Artist',
        collectionName: 'Album', artworkUrl100: 'https://is1-ssl.mzstatic.com/cover/100x100bb.jpg',
      }]})};
    }};
  const picture = await runInNewContext(`${source}\nlookupTrackArtwork('Song', 'Artist', 'Album')`, context);
  assert.match(requested, /^https:\/\/itunes\.apple\.com\/search\?/);
  assert.equal(picture, 'https://is1-ssl.mzstatic.com/cover/1000x1000bb.jpg');
});
