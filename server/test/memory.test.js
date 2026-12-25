import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldForget } from '../src/claude.js';
test('automatyczne czyszczenie pamięci asystenta', () => {
  const now = 10 ** 12;
  assert.equal(shouldForget(20_000, now - 60_000, now), false);
  assert.equal(shouldForget(70_000, now - 60_000, now), true);
  assert.equal(shouldForget(5_000, now - 4 * 3600_000, now), true);
  assert.equal(shouldForget(5_000, 0, now), false);
});
