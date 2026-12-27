import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { history, progress, finalAnswer, readLog, openHelpers } from '../src/pc.js';
const e = (sec, stop, text) => ({ type: 'assistant', timestamp: new Date(sec * 1000).toISOString(), message: { stop_reason: stop, content: [{ type: 'text', text }] } });
test('odpowiedź agenta: tylko koniec tury i tylko po wysłaniu', () => {
  assert.equal(finalAnswer([e(1, 'end_turn', 'stare')], 5000), null);
  assert.equal(finalAnswer([e(6, 'tool_use', 'pracuję')], 5000), null);
  assert.deepEqual(finalAnswer([e(1, 'end_turn', 'stare'), e(6, 'tool_use', 'pracuję'), e(9, 'end_turn', 'gotowe')], 5000), { text: 'gotowe', at: 9000 });
});

test('relacja na żywo', () => {
  const at = (s, stop_reason, content) => ({ type: 'assistant', timestamp: new Date(s * 1000).toISOString(), message: { stop_reason, content } });
  const log = [at(1, 'tool_use', [{ type: 'text', text: 'stare' }]), at(6, 'tool_use', [{ type: 'text', text: 'Poprawiam mikrofon.' }]),
    at(7, 'tool_use', [{ type: 'tool_use', name: 'Bash', input: { command: 'x', description: 'Add the phone mirror step and button' } }]),
    at(8, 'tool_use', [{ type: 'tool_use', name: 'Bash', input: { command: 'x', description: 'Uruchamiam testy' } }, { type: 'tool_use', name: 'Read', input: { file_path: 'C:/a/Voice.kt' } }, { type: 'thinking', thinking: 'tajne' }]),
    at(9, 'end_turn', [{ type: 'text', text: 'Gotowe.' }])];
  assert.deepEqual(progress(log, 5000).map((p) => [p.text, p.english, !!p.final]), [['Poprawiam mikrofon.', false, false], ['Add the phone mirror step and button', true, false], ['Uruchamiam testy', false, false], ['Czytam plik Voice.kt', false, false], ['Gotowe.', false, true]]);
  assert.deepEqual(progress(log, 9000), []);
});

test('odczyt logu: tylko przyrost, bez gubienia wiadomości', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rig-')), 'a.jsonl');
  const line = (x) => JSON.stringify(x) + '\n';
  fs.writeFileSync(file, line(e(1, 'tool_use', 'zażółć')));
  assert.equal(readLog(file).length, 1);
  const next = line(e(2, 'tool_use', 'gęślą'));
  fs.appendFileSync(file, next.slice(0, 30));
  assert.equal(readLog(file).length, 1); // połowa linii
  fs.appendFileSync(file, next.slice(30) + line({ type: 'user', message: { content: [{ type: 'tool_result', content: 'x'.repeat(3_000_000) }] } }) + line(e(3, 'end_turn', 'jaźń')));
  assert.deepEqual(history(readLog(file)), [{ mine: false, text: 'zażółć', at: 1000 }, { mine: false, text: 'gęślą', at: 2000 }, { mine: false, text: 'jaźń', at: 3000 }]);
  fs.writeFileSync(file, line(e(4, 'end_turn', 'od nowa')));
  assert.equal(readLog(file).length, 1);
  fs.rmSync(path.dirname(file), { recursive: true });
});

test('podagent w tle', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rig-')), 'b.jsonl');
  const add = (x) => fs.appendFileSync(file, JSON.stringify(x) + '\n');
  add({ type: 'user', timestamp: new Date(5000).toISOString(), toolUseResult: { status: 'async_launched', agentId: 'a1' }, message: { content: [{ type: 'tool_result' }] } });
  assert.equal(openHelpers(file), 1);
  assert.equal(openHelpers(file, 6000), 0); // z poprzedniego uruchomienia terminala
  add({ type: 'queue-operation', content: '<task-notification><task-id>a1</task-id><status>completed</status>' });
  assert.equal(openHelpers(file), 0);
  fs.rmSync(path.dirname(file), { recursive: true });
});

test('historia terminala', () => {
  const u = (content) => ({ type: 'user', message: { content } });
  const a = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  const phone = 'Another Claude session sent a message:\n<cross-session-message from="x">\nWiadomość od użytkownika, podyktowana z telefonu przez Pocket Rig (tryb bezpośredni, odpowiedź będzie czytana na głos): "zrób "to" teraz"\n</cross-session-message>\n\nThis came from';
  assert.deepEqual(history([u('cześć'), a('hej'), u('<system-reminder>x</system-reminder>'), u([{ type: 'tool_result', content: 'x' }]), u(phone), a('gotowe')]), [{ mine: true, text: 'cześć' }, { mine: false, text: 'hej' }, { mine: true, text: 'zrób "to" teraz', phone: true }, { mine: false, text: 'gotowe' }]);
  assert.equal(history([a('1'), a('2'), a('3')], 2).length, 2);
});
