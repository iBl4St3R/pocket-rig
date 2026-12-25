import test from 'node:test';
import assert from 'node:assert/strict';
import { explain, OFFLINE } from '../src/online.js';
test('zrozumiałe błędy Claude', () => {
  assert.match(explain("You've hit your limit · resets 3pm (Europe/Warsaw)"), /wyczerpany\. Odnowi się: 3pm/);
  assert.match(explain('Not logged in · Please run /login'), /nie ma dostępu/);
  assert.equal(explain('getaddrinfo ENOTFOUND api.anthropic.com'), OFFLINE);
  assert.match(explain('coś innego'), /coś innego/);
});
