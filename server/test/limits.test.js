import test from 'node:test';
import assert from 'node:assert/strict';
import { blocked } from '../src/limits.js';
const on = { control: true, write: true };
test('wyłączniki z telefonu', () => {
  for (const t of ['Write', 'Bash', 'SendMessage', 'mcp__rig__click_at']) assert.equal(blocked(t, on), null);
  for (const t of ['Write', 'Edit', 'Bash', 'PowerShell', 'SendMessage']) assert.equal(blocked(t, { ...on, write: false }), 'write');
  for (const t of ['click_at', 'request_control', 'control_type', 'type_text', 'press_key', 'close_window', 'launch_app', 'open_url', 'nowe_narzedzie']) assert.equal(blocked('mcp__rig__' + t, { ...on, control: false }), 'control');
  assert.equal(blocked('PowerShell', { ...on, control: false }), 'control');
  assert.equal(blocked('Read', { control: false, write: false }), null);
  assert.equal(blocked('mcp__rig__system_stats', { control: false, write: false }), null);
});
