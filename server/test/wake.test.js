import test from 'node:test';
import assert from 'node:assert/strict';
import { step, addWaker, tickWakers, wakeCount } from '../src/wake.js';
test('budzik: dzwoni raz, dopiero po 10 s bez pracy', () => {
  const w = { worked: false, freeSince: null };
  assert.deepEqual([['idle', 0], ['busy', 1], ['idle', 2], ['busy', 9], ['idle', 11], ['idle', 20], ['idle', 21], ['idle', 40], ['busy', 41], ['closed', 42], ['closed', 52]].map(([s, t]) => step(w, s, t * 1000)),
    ['idle', 'busy', 'busy', 'busy', 'busy', 'busy', 'done', 'idle', 'busy', 'busy', 'done']);
});
test('budzik: agent skończył, gdy telefon nie miał połączenia', async () => {
  const sent = []; const on = {};
  addWaker({ on: (n, f) => { on[n] = f; }, send: (m) => sent.push(JSON.parse(m)) }, '/wake?id=a&worked=1');
  const list = [{ id: 'a', folder: 'CrimeCity', status: 'idle' }];
  const none = async () => false;
  for (const t of [0, 5000, 10_000, 12_000]) await tickWakers(list, none, t);
  assert.deepEqual(sent.map((m) => m.state), ['busy', 'done', 'idle']);
  assert.equal(sent[1].name, 'CrimeCity');
  on.close(); assert.equal(wakeCount(), 0);
});
test('budzik: nie dzwoni, dopóki działa shell w tle', async () => {
  const sent = []; const on = {};
  addWaker({ on: (n, f) => { on[n] = f; }, send: (m) => sent.push(JSON.parse(m).state) }, '/wake?id=b&worked=0');
  const run = (status, shell, t) => tickWakers([{ id: 'b', status }], async () => shell, t * 1000);
  await run('busy', false, 0); await run('idle', true, 5); await run('idle', true, 600);
  assert.deepEqual(sent, ['busy']);
  await run('idle', false, 601); await run('busy', false, 605); await run('idle', false, 620); await run('idle', false, 629);
  assert.deepEqual(sent, ['busy']);
  await run('idle', false, 630);
  assert.deepEqual(sent, ['busy', 'done']);
  on.close();
});
