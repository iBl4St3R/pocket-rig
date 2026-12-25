import test from 'node:test';
import assert from 'node:assert/strict';
process.env.POCKET_RIG_DRY = '1';
const m = await import('../src/mirror.js');
test('dźwięk lustra', async () => {
  const seen = []; m.onMirror((on) => seen.push([on, m.mirrorSound()]));
  assert.equal(m.mirrorSound(), false);
  assert.match(await m.setMirrorSound(true), /komputer/);
  await m.mirror('open');
  assert.match(await m.setMirrorSound(false), /telefonie/);
  assert.ok(m.mirrorOn());
  assert.deepEqual(seen.at(-1), [true, false]);
  await m.mirror('close');
});
