import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, rows, summary } from '../src/mods.js';
import { plan } from '../src/macro.js';
import { config } from '../src/config.js';
const mods = (a, b) => [{ id: 'g/1', name: 'A', downloads: a }, { id: 'g/2', name: 'B', downloads: b }];
test('nowe pobrania od ostatniego sprawdzenia', () => {
  const one = compare(null, mods(10, 20));
  assert.ok(one.first && one.fresh === 0 && one.total === 30);
  const two = compare(one.state, mods(13, 21));
  assert.equal(two.fresh, 4);
  assert.match(summary(two, mods(13, 21)), /sprawdzenia: 4\. Najwięcej: A 3, B 1\. Razem: 34/);
  const three = compare(two.state, mods(13, 21));
  assert.equal(three.fresh, 0);
  assert.deepEqual(rows(mods(13, 21), three.state.gained), ['B: 21 (+1)', 'A: 13 (+3)']); // ostatni przyrost nadal widać
  assert.match(summary(three, mods(13, 21)), /Nie ma nowych/);
});
test('ukryty, nowy i chwilowo mniejszy mod', () => {
  const s = compare(null, mods(10, 20)).state;
  const hidden = compare(s, mods(10, 20).slice(0, 1)).state;
  assert.equal(compare(hidden, mods(10, 22)).fresh, 2);
  assert.equal(compare(compare(s, mods(8, 20)).state, mods(11, 20)).fresh, 1);
  assert.equal(compare(s, [...mods(10, 20), { id: 'g/3', name: 'C', downloads: 5 }]).fresh, 5);
});
test('polecenia o modach', () => {
  const k = (t) => plan(t, { config, apps: [], lastMod: null })?.[0].kind;
  for (const t of ['moje mody', 'pokaż moje mody', 'otwórz kartę moje mody', 'sprawdź status modów', 'ile nowych pobrań', 'ile mam pobrań', 'sprawdź pobrania modów', 'Ile jest nowych ściągnięć?', 'ile pobrań mają moje mody']) assert.equal(k(t), 'mods', t);
  for (const t of ['zamknij folder pobrane', 'popraw moje mody', 'napisz ile pobrań ma OXL i dlaczego', 'pokaż pobieranie na Steamie', 'modów']) assert.notEqual(k(t), 'mods', t);
});
