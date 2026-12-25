import test from 'node:test';
import assert from 'node:assert/strict';
import { usageFrom } from '../src/claude.js';
test('limity z konta', () => {
  const u = usageFrom({ five_hour: { utilization: 2, resets_at: '2026-12-25T22:10:00+00:00' }, seven_day: { utilization: 15, resets_at: null } }, { paid: true }, 5);
  assert.deepEqual(u, { fiveHour: { percent: 2, resetsAt: Date.parse('2026-12-25T22:10:00Z') / 1000 }, week: { percent: 15, resetsAt: 0 }, at: 5, paid: false });
  for (const bad of [null, undefined, {}, { five_hour: null, seven_day: { utilization: null } }]) assert.equal(usageFrom(bad, null), null);
});
