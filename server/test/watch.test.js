import test from 'node:test';
import assert from 'node:assert/strict';
import { startWatch, stopWatch, shown } from '../src/watch.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = () => { const s = { OPEN: 1, readyState: 1, frames: [], info: [], send(d) { if (Buffer.isBuffer(d)) s.frames.push(d); else s.info.push(JSON.parse(d)); } }; return s; };
const fast = { pause: 1, retry: 1 };

test('podgląd czeka na telefon i kończy się na żądanie', async () => {
  const ws = phone(); let v = 0;
  const run = startWatch(ws, 1, 7, { ...fast, grab: async () => ({ screens: 3, version: ++v, jpg: Buffer.from([1]) }) });
  await wait(40);
  assert.equal(ws.frames.length, 2);
  assert.equal(ws.frames[0][0], 7);
  assert.deepEqual(ws.info, [{ type: 'watch', id: 7, screens: 3, error: '' }]);
  shown(ws, 6); await wait(20); assert.equal(ws.frames.length, 2); // potwierdzenie z poprzedniego podglądu
  shown(ws, 7); await wait(20); assert.equal(ws.frames.length, 3);
  stopWatch(ws); await run;
});
test('zmiana monitora zostawia jeden podgląd, a stały obraz nic nie wysyła', async () => {
  const ws = phone();
  const grab = async (screen, seen) => ({ screens: 2, version: 5, jpg: seen === 5 ? null : Buffer.from([screen]) });
  const first = startWatch(ws, 1, 1, { ...fast, grab }); await wait(20);
  const second = startWatch(ws, 2, 2, { ...fast, grab }); await wait(30);
  await first;
  assert.deepEqual(ws.frames.map((f) => [...f]), [[1, 1], [2, 2]]);
  ws.readyState = 3; await second; stopWatch(ws);
});
test('błąd obrazu jest zgłaszany raz i podgląd wraca sam', async () => {
  const ws = phone(); let n = 0;
  const run = startWatch(ws, 1, 1, { ...fast, grab: async () => { if (++n < 4) throw new Error('zablokowany'); return { screens: 1, version: 1, jpg: n === 4 ? Buffer.from([1]) : null }; } });
  await wait(100); stopWatch(ws); await run;
  assert.deepEqual(ws.info.map((i) => i.error), ['zablokowany', '']);
  assert.equal(ws.frames.length, 1);
  await assert.rejects(startWatch(ws, 0, 1), /Nieznany ekran/);
});
