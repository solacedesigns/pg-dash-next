import test from 'node:test';
import assert from 'node:assert/strict';
import {updateContext} from '../src/core/selfupdate.js';

test('Solace update notices and refresh status use the Solace entity', () => {
  const states = {
    'update.pg_dash_next': {state: 'off', attributes: {title: 'PG Dash (Next)', installed_version: '3.4.0', latest_version: '3.4.0'}},
    'update.pg_dash_solace': {state: 'on', attributes: {title: 'PG Dash Solace', installed_version: '3.1.2-solace.1', latest_version: '3.1.2-solace.2'}},
  };
  const ctx = updateContext(states, {}, true, 'solace');
  for (const entry of [ctx.update, ctx.updateAny, ctx.updStatus]) assert.equal(entry.id, 'update.pg_dash_solace');
  assert.equal(ctx.updStatus.installed, '3.1.2-solace.1');
  const missing = updateContext({'update.pg_dash_next': states['update.pg_dash_next']}, {}, true, 'solace');
  assert.equal(missing.updStatus, null);
  assert.equal(missing.update, null);
});
