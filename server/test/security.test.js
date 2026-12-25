import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.POCKET_RIG_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rig-test-'));
const s = await import('../src/security.js');

test('kod parowania działa raz, a token wpuszcza', () => {
  assert.equal(s.redeem('x', 'a'), null);
  const code = s.newPairingCode();
  const token = s.redeem(code, 'telefon');
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.equal(s.redeem(code, 'inny'), null);
  assert.equal(s.authorized('Bearer ' + token), true);
  assert.equal(s.authorized('Bearer ' + '0'.repeat(64)), false);
  assert.equal(s.authorized(undefined), false);
  assert.ok(!fs.readFileSync(path.join(process.env.POCKET_RIG_DATA, 'devices.json'), 'utf8').includes(token));
});
test('po 5 błędnych próbach kod przepada', () => {
  const code = s.newPairingCode();
  for (let i = 0; i < 5; i++) s.redeem('zle', 'a');
  assert.equal(s.redeem(code, 'a'), null);
});
test('tylko sieć lokalna', () => {
  for (const a of ['192.168.1.5', '::ffff:10.0.0.2', '127.0.0.1', '172.20.1.1']) assert.ok(s.isLocal(a), a);
  for (const a of ['8.8.8.8', '172.32.0.1', '::ffff:1.2.3.4', undefined]) assert.ok(!s.isLocal(a), a);
});
