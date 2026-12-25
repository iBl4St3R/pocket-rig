// Podgląd komputera jako tekst, dla agentów w terminalu. Tylko odczyt.
//   node see.mjs              lista okien (pierwsze = na wierzchu)
//   node see.mjs discord      treść okna
import * as pc from './src/pc.js';
import { matchWindow } from './src/commands.js';
const windows = await pc.windows();
const query = process.argv.slice(2).join(' ');
if (!query) for (const w of windows) console.log(`${w.program}${w.minimized ? ' (zminimalizowane)' : ''}: ${w.title}`);
else {
  const w = matchWindow(query, windows);
  if (!w) console.log('Nie ma okna: ' + query);
  else { const r = await pc.readWindow(w.id); console.log(`${w.program}: ${w.title}\n(${r.method})\n\n${r.text}`); }
}
pc.stopHelpers();
