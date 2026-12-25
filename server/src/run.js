// Wykonuje kroki, które nie potrzebują telefonu ani asystenta. Używa tego serwer i rig.mjs (agent w terminalu).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import * as pc from './pc.js';
import * as input from './input.js';
import { matchApp, matchWindow, norm } from './commands.js';
import { tabKey, closeTabs, windowCommand, findOnPage, isTerminal } from './browser.js';
import { findVideo, youtubeUrl } from './tools.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const short = (title) => title.length > 50 ? title.slice(0, 50) + '…' : title;
export async function findWindow(query) {
  let w = matchWindow(query, await pc.windows());
  if (w) return w;
  const app = matchApp(norm(query), pc.apps()); // program zamknięty albo schowany w zasobniku
  if (!app) return null;
  await pc.launch(app);
  for (let i = 0; i < 16 && !w; i++) { await sleep(500); w = matchWindow(app.name, await pc.windows()); }
  return w;
}
export async function currentWindow() {
  const id = await input.activeWindow();
  const w = (await pc.windows()).find((x) => x.id === id);
  if (!w) throw new Error('na komputerze nie ma aktywnego okna. Powiedz na przykład: dyktuj na Discordzie');
  return w;
}
const say = (text, speak = true, more = {}) => ({ text, speak, ...more });
/** Zwraca { text, speak, note?, typed? } albo null, gdy ten krok obsługuje serwer. note: co przekazać asystentowi */
export async function execute(cmd) {
  switch (cmd.kind) {
    case 'type': {
      // "wpisz na discordzie cześć": pierwsze słowo po "na" to okno tylko wtedy, gdy takie jest otwarte
      const m = /^(?:na|w|do)\s+(\S+?)[:,]?\s+(.+)$/isu.exec(cmd.text);
      const w = m && matchWindow(m[1], await pc.windows());
      const target = w || await currentWindow();
      const t = input.clean(w ? m[2] : cmd.text);
      await input.type(target.id, t);
      return say(`Wpisano w oknie: ${short(target.title)}. Powiedz enter, żeby wysłać.`, true, { typed: { id: target.id, length: [...t].length } });
    }
    case 'focus': {
      const w = await findWindow(cmd.query);
      if (!w) return say(`Nie widzę okna: ${cmd.query}.`);
      await input.focus(w.id);
      return say(`Przełączono na: ${short(w.title)}.`);
    }
    case 'key': await input.key(cmd.key, cmd.times ?? 1); return say('Gotowe.', false);
    case 'edit':
      // W terminalu Ctrl+C przerywa pracę agenta, a Ctrl+Z usypia program
      if (cmd.key !== 'paste' && isTerminal(await input.activeInfo())) return say('Na wierzchu jest terminal, a ten skrót mógłby przerwać pracę agenta. Przełącz najpierw okno.');
      await input.editKey(cmd.key);
      return say('Gotowe.', false);
    case 'find': return say(await findOnPage(cmd.text));
    case 'clip': {
      if (process.env.POCKET_RIG_DRY) return say('Zrzut ekranu (test).', false);
      const dir = path.join(os.homedir(), 'Pictures', 'Pocket Rig');
      const file = path.join(dir, `zrzut ${new Date().toLocaleString('sv').replace(/:/g, '-')}.png`);
      if (cmd.save) fs.mkdirSync(dir, { recursive: true });
      await pc.clip(cmd.target, cmd.region, cmd.save ? file : null);
      return cmd.save ? say('Zapisano zrzut w obrazach, w folderze Pocket Rig.', true, { note: 'zapisano zrzut: ' + file }) : say('Skopiowano. Możesz wkleić.');
    }
    case 'youtube': {
      const url = process.env.POCKET_RIG_DRY ? null : await findVideo(cmd.text);
      await pc.openUrl(url ?? youtubeUrl(cmd.text));
      return say(url ? `Puszczam z YouTube: ${cmd.text}.` : `Otwieram wyniki z YouTube: ${cmd.text}.`, true, { note: 'YouTube: ' + cmd.text });
    }
    case 'search': await pc.searchWeb(cmd.text); return say(`Szukam na komputerze: ${cmd.text}.`, true, { note: `wyszukano w Google na PC: ${cmd.text}` });
    case 'browser': await pc.openBrowser(); return say('Otwieram przeglądarkę.', true, { note: 'otwarto przeglądarkę' });
    case 'media': await pc.media(cmd.key, cmd.times); return say('Gotowe.', false);
    case 'tab': { const r = await tabKey(cmd.key, cmd.times); return say(r.text, !r.ok); }
    case 'close_tabs': return say(await closeTabs());
    case 'window': return say(await windowCommand(cmd.action, cmd.query));
    case 'folders': { const n = await pc.closeFolders(); return say(n ? `Zamykam foldery: ${n}.` : 'Nie ma otwartych folderów.'); }
    case 'desktop': await pc.showDesktop(); return say('Pokazuję pulpit.');
    case 'url': await pc.openUrl(cmd.url); return say(`Otwieram: ${cmd.name}.`, true, { note: `otwarto ${cmd.url}` });
    case 'app': await pc.launch(cmd.app); return say(`Odpalam: ${cmd.app.name}.`, true, { note: `uruchomiono ${cmd.app.name}` });
    case 'stats': { const s = pc.stats(); return say(`RAM: ${s.ramUsed} z ${s.ramTotal} gigabajtów. Procesor: ${s.cpu} procent.`); }
    default: return null;
  }
}
