import test from 'node:test';
import assert from 'node:assert/strict';
import { Courier } from '../src/claude.js';
// Udawany Haiku: uses[i] = czy przy i-tym poleceniu wywoła narzędzie
function fake(uses) {
  const sent = [];
  let turns = 0;
  const ask = async function* ({ prompt, options }) {
    for await (const _ of prompt) {
      if (uses[turns++]) {
        const r = await options.hooks.PreToolUse[0].hooks[0]();
        if (r.hookSpecificOutput.permissionDecision === 'allow') sent.push(r.hookSpecificOutput.updatedInput.message);
        yield { type: 'user', message: { content: [{ type: 'tool_result', content: '{"success":true}' }] } };
      }
      yield { type: 'result', result: 'ok' };
    }
  };
  return { sent, turns: () => turns, courier: new Courier(ask) };
}
test('listonosz ponawia, gdy narzędzie nie zostało użyte', async () => {
  const f = fake([false, true, true]);
  await Promise.all([f.courier.send('a', 'pierwsza'), f.courier.send('a', 'druga')]);
  assert.deepEqual(f.sent, ['pierwsza', 'druga']); // każda raz i po kolei
  f.courier.close();
});
test('po dwóch nieudanych próbach zgłasza, że nic nie wyszło', async () => {
  const f = fake([false, false, true]);
  await assert.rejects(f.courier.send('a', 'x'), (e) => e.unsent === true);
  await f.courier.send('a', 'y');
  assert.deepEqual(f.sent, ['y']);
  assert.equal(f.turns(), 3);
  f.courier.close();
});
test('odchodzący listonosz kończy kolejkę', async () => {
  const f = fake([true, true]);
  const both = [f.courier.send('a', '1'), f.courier.send('a', '2')];
  f.courier.retire();
  await Promise.all(both);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(f.sent, ['1', '2']);
  assert.ok(f.courier.closed);
});
