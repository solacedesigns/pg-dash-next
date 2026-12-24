import test from 'node:test';
import assert from 'node:assert/strict';
import {buildThemes} from '../scripts/themes.mjs';
import {createThemeFiles, FILE_SKINS} from '../src/core/themefile.js';

test('bundled themes load without network access', () => {
  const version = '3.0.7-solace.2';
  const themes = buildThemes('themes', version);
  const embedded = Object.fromEntries(themes.map(theme => [theme.id, theme]));
  const files = createThemeFiles({version, embedded, fetch: () => { throw new Error('Unexpected network request'); }});
  for (const id of FILE_SKINS) {
    files.load(id);
    assert.equal(files.state(id), 'ready', id);
    assert.equal(files.css(id), embedded[id].css, id);
  }
});
