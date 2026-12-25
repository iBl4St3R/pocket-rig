// Te same polecenia bez AI co z telefonu, dla agenta w terminalu (żeby nie pisał skryptów i nie zużywał limitu):
//   node rig.mjs "puść lofi na YouTube, potem głośniej"
//   node rig.mjs --plan "..."     tylko pokazuje, co by zrobił
// Działa na prawdziwym ekranie: używaj na prośbę użytkownika. Kod wyjścia 2 = program tego nie umie.
import * as pc from './src/pc.js';
import { stopInput } from './src/input.js';
import { config } from './src/config.js';
import { limits } from './src/limits.js';
import { plan, describe } from './src/macro.js';
import { findCommand } from './src/tools.js';
import { execute, findWindow } from './src/run.js';
const args = process.argv.slice(2), dry = args[0] === '--plan';
const text = args.slice(dry ? 1 : 0).join(' ');
const ctx = { config, apps: pc.apps(), lastMod: null };
const own = findCommand(text);
const steps = plan(own?.text ?? text, ctx);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let code = 0;
try {
  if (!steps) { console.log('Program tego nie umie.'); code = 2; }
  else if (dry) console.log(steps.map(describe).join(', potem '));
  else if (!limits.control) { console.log('Sterowanie PC jest wyłączone na telefonie.'); code = 1; }
  else for (const [i, s] of steps.entries()) {
    if (i) await sleep(700);
    if (s.kind === 'wait') { await sleep(s.seconds * 1000); continue; }
    if (s.kind === 'focus' && !await findWindow(s.query)) throw new Error('nie widzę okna: ' + s.query);
    const r = await execute(s);
    if (!r) throw new Error('ten krok działa tylko z telefonu: ' + describe(s));
    console.log(r.text);
  }
} catch (e) { console.log('Nie udało się: ' + e.message); code = 1; }
pc.stopHelpers(); stopInput();
process.exitCode = code;
