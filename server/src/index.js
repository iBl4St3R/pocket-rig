import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { execute, findWindow, currentWindow, short } from './run.js';
import { findCommand, saveCommand, forgetCommand, commands, parseTeach, parseForget, asksForList } from './tools.js';
import { mirror, mirrorOn, onMirror, mirrorSound, setMirrorSound } from './mirror.js';
import { plan, describe, repoList, repoPath, asksForMacro } from './macro.js';
import { limits, setLimit } from './limits.js';
import { serverDir, config, dataDir, readData, writeData, version } from './config.js';
import { certificate, newPairingCode, redeem, authorized, hasDevices, isLocal } from './security.js';
import * as pc from './pc.js';
import * as input from './input.js';
import { addWaker, tickWakers, wakeCount, wakeSockets } from './wake.js';
import { checkMods, modPage } from './mods.js';
import { startWatch, stopWatch, shown } from './watch.js';
import { needsControl, continuesChat, startsVoiceText, startsVoiceEnglish, endsVoiceText, parseMode, parseDictation, matchWindow, matchApp, norm } from './commands.js';
import { Assistant, Translator, deliver, warmCourier, stopCourier, helperSessions, UsageReader } from './claude.js';

const port = Number(process.env.POCKET_RIG_PORT) || config.port;
const { key, cert, fingerprint } = await certificate();
const clients = new Set();
function send(msg) {
  const data = JSON.stringify(msg);
  let n = 0;
  for (const c of clients) if (c.readyState === c.OPEN) { c.send(data); n++; }
  return n > 0;
}
onMirror((on) => send({ type: 'mirror', on, sound: mirrorSound() }));
// Asystent odpowiada na tej karcie, na której go zapytano
let askedOn = '';
const TABBED = new Set(['reply', 'delta', 'delta_reset', 'working', 'image']);
const assistant = new Assistant((m) => send(TABBED.has(m.type) ? { ...m, tab: askedOn } : m), watchAgent, (w) => setDictation(w));
// Odpowiedzi agentów: czekają na telefon, jeśli aplikacja jest akurat zamknięta.
let outbox = [];
const ANSWER_LIMIT = 30 * 60_000;
const watched = new Map(); // id sesji -> czasy wysłania wiadomości bez odpowiedzi
async function watchAgent({ to, at }) {
  const name = to.replace(/\s*\[[0-9a-f]+\]$/, '');
  const target = (await pc.agents().catch(() => [])).find((x) => x.name === name);
  if (target) watch(target, at);
}
function watch({ id, name }, at) {
  if (watched.has(id)) { watched.get(id).push(at); return; }
  watched.set(id, [at]);
  const deliverAnswer = (text, at) => {
    done.push(`agent ${name} odpowiedział: ${text.slice(0, 1500)}`);
    const msg = { type: 'reply', tab: id, at, from: direct?.id === id ? '' : name, text: text.slice(0, 6000), speak: true };
    if (!send(msg)) outbox.push(msg);
  };
  const timer = setInterval(() => {
    const times = watched.get(id);
    let answer = null;
    try { answer = pc.agentAnswer(id, times[0]); } catch (e) { console.error(e.message); }
    if (answer) {
      answered.set(id, answer.at);
      deliverAnswer(answer.text, answer.at);
      watched.set(id, times.filter((t) => t > answer.at)); // jedna odpowiedź na kilka wiadomości = jeden raz
    } else if (Date.now() - times.at(-1) > ANSWER_LIMIT) {
      deliverAnswer('Agent nie skończył w ciągu 30 minut. Zapytaj później, co robi.');
      watched.set(id, []);
    }
    if (!watched.get(id).length) { clearInterval(timer); watched.delete(id); }
  }, 1000);
}
// Z kim rozmawia telefon: null = asystent, inaczej sesja Claude Code na PC
let direct = readData('mode.json', null);
const home = path.basename(path.dirname(serverDir)); // folder tego programu: jego agent ma pierwszą kartę
let agentList = [];
async function refreshAgents() {
  const list = (await pc.agents()).filter((a) => !helperSessions.has(a.id)).map((a) => ({ ...a, main: a.folder === home }));
  if (direct && !list.some((a) => a.id === direct.id)) list.push({ ...direct, folder: '', status: 'closed', main: false });
  list.sort((a, b) => b.main - a.main || (b.minutes ?? 0) - (a.minutes ?? 0));
  const changed = JSON.stringify(list.map(({ minutes, ...a }) => a)) !== JSON.stringify(agentList.map(({ minutes, ...a }) => a));
  agentList = list;
  if (changed) send({ type: 'agents', list });
}
setInterval(() => { if (clients.size || wakeCount()) refreshAgents().then(() => tickWakers(agentList, pc.worksInBackground)).catch((e) => console.error('Agenci:', e.message)); }, 2500);
function sendHistory(to = send) {
  if (direct) try {
    const items = pc.agentHistory(direct.id);
    to({ type: 'history', tab: direct.id, items });
    // Relacja rusza dokładnie od tego miejsca, żeby między historią a nią nic nie zginęło
    live = { id: direct.id, since: items.at(-1)?.at ?? Date.now(), from: Date.now() };
  } catch (e) { console.error('Historia:', e.message); }
}
/** quiet: przełączenie dotknięciem karty, bez komunikatu */
function setMode(agent, quiet = false) {
  if (dictation) setDictation(null);
  direct = agent && { id: agent.id, name: agent.name, other: agent.folder !== home };
  writeData('mode.json', direct);
  send({ type: 'mode', id: direct?.id ?? '', name: direct?.name ?? '' });
  sendHistory();
  if (direct) warmCourier();
  if (quiet) return;
  return reply(direct ? `Rozmawiasz teraz bezpośrednio z agentem ${direct.name}.` : 'Wracam do asystenta.');
}
// Relacja na żywo: telefon czyta, co robi agent, z którym rozmawia
let live = null; // { id, since, from }: śledzona sesja, od której chwili, kiedy zaczęto
const answered = new Map(); // id sesji -> czas odpowiedzi już wysłanej zwykłą drogą
setInterval(() => {
  if (!clients.size || !direct) { live = null; return; }
  if (live?.id !== direct.id) live = { id: direct.id, since: Date.now(), from: Date.now() };
  try {
    for (const p of pc.agentProgress(live.id, live.since)) {
      live.since = Math.max(live.since, p.at);
      // Końcową odpowiedź na wiadomość z telefonu wysyła watch()
      if (p.final && (watched.has(live.id) || answered.get(live.id) === p.at)) continue;
      if (p.step && p.at < live.from) continue; // dawna czynność, agent robi już co innego
      // Wszystko trafia do czatu; czy czytać na głos, decyduje telefon przełącznikiem „Na żywo”
      send({ type: 'live', tab: live.id, at: p.at, text: p.text, english: p.english, step: !!p.step, final: !!p.final });
    }
  } catch (e) { console.error('Relacja:', e.message); }
}, 1500);
// Status wiadomości z telefonu: received = jest na PC, delivered = agent ją dostał, failed = nie doszła
const receipts = new Map(); // ostatnie statusy, wysyłane ponownie po powrocie połączenia
function receipt(id, state) {
  if (typeof id !== 'string' || !id || id.length > 40) return;
  receipts.delete(id); receipts.set(id, state);
  if (receipts.size > 30) receipts.delete(receipts.keys().next().value);
  send({ type: 'receipt', id, state });
}
async function sendDirect(text, msgId) {
  const target = (await pc.agents()).find((x) => x.id === direct.id);
  if (!target) receipt(msgId, 'failed');
  if (!target) return reply(`Sesja ${direct.name} nie jest otwarta na komputerze. Otwórz ją albo powiedz: wróć do asystenta.`);
  const at = Date.now();
  try { await deliver(target.name, text); } catch (e) { receipt(msgId, 'failed'); throw e; }
  receipt(msgId, 'delivered');
  watch(target, at);
  send({ type: 'sent', tab: target.id, name: target.name });
}
// Limity na pasku: przy połączeniu telefonu, co minutę i na żądanie
const usageReader = new UsageReader();
const refreshUsage = async () => assistant.setLimits(await usageReader.read());
setInterval(() => { if (clients.size) refreshUsage().catch((e) => console.error('Limity:', e.message)); else usageReader.stop(); }, 60_000);
let lastMod = null;
let done = []; // szybkie komendy, o których Claude jeszcze nie wie
const reply = (text, speak = true) => send({ type: 'reply', text, speak });

const until = (sec) => {
  const min = Math.max(0, Math.round((sec * 1000 - Date.now()) / 60_000));
  return min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.floor(min / 60)} godz. ${min % 60} min` : `${Math.round(min / 1440)} dni`;
};
function usageText(u) {
  if (!u) return 'Jeszcze nie znam zużycia. Pojawi się po pierwszym pytaniu do Claude.';
  const now = Date.now() / 1000;
  const one = (label, w) => !w ? null : w.resetsAt < now ? `${label}: okno już się odnowiło` : `${label}: ${w.percent} procent, reset za ${until(w.resetsAt)}`;
  const age = Math.round((Date.now() - u.at) / 60_000);
  return [one('Limit pięciogodzinny', u.fiveHour), one('Limit tygodniowy', u.week)].filter(Boolean).join('. ') + '.' + (age > 5 ? ` Dane sprzed ${until(u.at / 1000 + 2 * age * 60)}.` : '');
}

// ---- Dyktowanie: tekst trafia dosłownie do wskazanego okna, bez udziału AI
let dictation = null; // { id, title, last }
// Głos na tekst: wpisuje tam, gdzie akurat jest kursor. Żadne słowo nie wciska klawisza; Enter ma osobny przycisk.
let voiceMode = false;
let translator = null; // otwarty tylko w trybie "głos na angielski"
let voiceRun = 0; // zmienia się przy każdym włączeniu i anulowaniu
let voiceQueue = Promise.resolve(); // kolejność wypowiedzi musi zostać zachowana
let typing = false;
function setVoiceMode(on, english = false) {
  if (on && assistant.busy) return reply('Asystent jeszcze pracuje. Najpierw go zatrzymaj.');
  if (on && dictation) setDictation(null);
  if (!on && typing) input.stopInput(); // anulowanie przerywa też wpisywanie w połowie
  voiceRun++;
  translator?.close();
  translator = on && english ? new Translator() : null;
  voiceQueue = Promise.resolve();
  voiceMode = on;
  return send({ type: 'voice_mode', on, english: !!translator });
}
function voiceText(text) {
  if (!voiceMode || !text) return;
  if (endsVoiceText(text)) return setVoiceMode(false);
  const run = voiceRun;
  const job = voiceQueue.then(() => typeVoice(text, run));
  voiceQueue = job.catch(() => {});
  return job;
}
async function typeVoice(text, run) {
  if (run !== voiceRun) return;
  const d = parseDictation(text);
  try {
    if (translator && d.kind !== 'erase') {
      if (translator.closed) translator = new Translator();
      text = await translator.translate(text);
      if (run !== voiceRun) return; // anulowano w trakcie tłumaczenia
    }
    typing = true;
    await dictate(text, null, d.kind === 'erase' ? d : { kind: 'text', text });
  } catch (e) { if (run === voiceRun) throw e; } // błąd po anulowaniu jest oczekiwany
  finally { typing = false; }
}
let lastDictation = null;
function setDictation(value) { dictation = value; if (value) lastDictation = value.id; send({ type: 'dictation', title: value?.title ?? '' }); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// target: okno; null = to, które jest akurat na wierzchu (pilot)
async function dictate(text, target, d = parseDictation(text)) {
  if (d.kind === 'end') { setDictation(null); return reply('Koniec dyktowania.'); }
  if (process.env.POCKET_RIG_DRY && d.kind === 'text') return send({ type: 'typed', text: d.text, title: 'test' }); // test nie pisze po ekranie
  const w = target ?? await currentWindow();
  if (d.kind === 'text') {
    const t = input.clean(d.text) + ' ';
    await input.type(w.id, t);
    lastTyped = { id: w.id, length: [...t].length };
    // Tytuł Discorda to nazwa rozmowy: po przełączeniu jej na PC telefon ma pokazać nową
    const now = await input.activeInfo().catch(() => null);
    if (now?.id === w.id && now.title !== w.title) { w.title = now.title; if (dictation?.id === w.id) setDictation(w); }
    return send({ type: 'typed', text: d.text, title: short(w.title) });
  }
  await input.focus(w.id);
  if (d.kind === 'erase') {
    if (lastTyped?.id !== w.id) return reply('Nie mam czego skasować.');
    await input.key('backspace', lastTyped.length);
    lastTyped = null;
    return send({ type: 'typed', text: '(skasowano ostatni tekst)', title: short(w.title) });
  }
  await input.key(d.key);
  lastTyped = null; // po Enterze kasowanie mogłoby usunąć coś innego
  return send({ type: 'typed', text: d.key === 'enter' ? '(Enter)' : `(${d.key})`, title: short(w.title) });
}
let lastTyped = null;
let macroRun = 0; // STOP albo nowe makro przerywa poprzednie
async function runMacro(steps) {
  const run = ++macroRun;
  for (const [i, s] of steps.entries()) {
    if (i) await sleep(700);
    if (run !== macroRun) return;
    if (s.kind === 'wait') { await sleep(s.seconds * 1000); continue; }
    if (s.kind === 'voice') return setVoiceMode(true, s.english);
    // Bez właściwego okna następne kroki trafiłyby gdzie indziej
    if (s.kind === 'focus' && !await findWindow(s.query)) throw new Error(`nie widzę okna: ${s.query}. Makro przerwane.`);
    if (run !== macroRun) return;
    await quick(s);
  }
}

/** Kroki bez AI: wbudowane albo własne polecenie użytkownika; null = trzeba zapytać AI */
function resolve(text, mod = null) {
  const ctx = { config, apps: pc.apps(), lastMod: mod };
  const own = findCommand(text);
  return plan(text, ctx) ?? (own && plan(own.text, ctx));
}
const runSteps = (steps) => steps.length > 1 || steps[0].kind === 'wait' ? runMacro(steps) : quick(steps[0]);

async function quick(cmd) {
  const r = await execute(cmd);
  if (r) {
    if (r.note) done.push(r.note);
    if (r.typed) lastTyped = r.typed;
    if (cmd.mod) lastMod = cmd.mod;
    return reply(r.text, r.speak);
  }
  switch (cmd.kind) {
    case 'dictate': {
      const again = cmd.resume && lastDictation && (await pc.windows()).find((x) => x.id === lastDictation);
      const w = cmd.target ? await findWindow(cmd.target) : again || (cmd.resume && await findWindow('discord')) || await currentWindow();
      if (!w) return reply(`Nie widzę okna: ${cmd.target}.`);
      await input.focus(w.id);
      setDictation(w);
      return reply(`Dyktuj. Piszę w oknie: ${short(w.title)}. Powiedz wyślij albo koniec dyktowania.`);
    }
    case 'gpu': {
      const g = await pc.gpu();
      const list = (a, f) => a.slice(0, 3).map(f).join(', ');
      return reply(`Karta graficzna: ${g.total} procent.` + (g.programs.length ? ` Najmocniej używa jej: ${list(g.programs, (x) => `${x.name} ${x.percent} procent`)}.` : ''));
    }
    case 'usage': await refreshUsage(); return reply(usageText(assistant.usage));
    case 'agents': {
      const list = await pc.agents();
      if (!list.length) return reply('Żaden agent teraz nie działa.');
      return reply(`Działa agentów: ${list.length}.\n` + list.map((a) => `${a.folder}: ${a.status === 'busy' ? 'pracuje' : a.status === 'idle' ? 'czeka' : a.status}`).join('\n'));
    }
    case 'commits': {
      const list = await pc.recentCommits(24);
      if (!list.length) return reply('Brak nowych commitów z ostatniej doby.');
      return reply(`Commity z ostatniej doby: ${list.length}.\n` + list.slice(0, 8).map((c) => `${c.repo}: ${c.subject}`).join('\n'));
    }
    case 'shot': { const jpg = await pc.screenshot(cmd.target); send({ type: 'image', data: jpg.toString('base64') }); return reply('Zrzut ekranu.', false); }
    case 'new': assistant.newConversation(); done = []; return reply('Zaczynamy nową rozmowę.');
    case 'repos': return send({ type: 'pick', title: 'Otwórz repozytorium', action: 'open_repo', items: repoList(config) });
    case 'mirror': return reply(await mirror(cmd.action));
    case 'mods': {
      const r = await checkMods();
      done.push('pokazano pobrania modów: ' + r.text);
      send({ type: 'pick', title: `Moje mody: ${r.total} pobrań`, action: 'open_mod', items: r.rows });
      return reply(r.text);
    }
  }
}

/** Po wejściu do apki: mówi, ile przybyło pobrań. Bez nowych milczy, bo telefon łączy się też po każdym zerwaniu Wi-Fi. */
async function announceMods(ws, unreadChars) {
  if (process.env.POCKET_RIG_DRY && !process.env.POCKET_RIG_MODS) return;
  // Lektor przerywa poprzedni tekst, więc najpierw niech doczyta zaległe odpowiedzi (ok. 14 znaków na sekundę)
  await sleep(1500 + Math.min(unreadChars * 75, 120_000));
  const free = () => ws.readyState === ws.OPEN && !voiceMode && !dictation && !assistant.busy;
  if (!free()) return;
  const r = await checkMods(free);
  if (!r || !(r.fresh || r.first)) return;
  send({ type: 'reply', text: r.text, speak: true, queue: true }); // queue: nie przerywa tego, co lektor już czyta
  if (direct && watched.has(direct.id)) send({ type: 'sent', tab: direct.id, name: direct.name }); // reply gasi na telefonie napis „agent pracuje”
}

async function handle(msg, ws) {
  switch (msg.type) {
    case 'watch': return msg.screen ? startWatch(ws, msg.screen, msg.id) : stopWatch(ws); // screen 0 = koniec podglądu
    case 'watch_ok': return shown(ws, msg.id);
    case 'say': {
      const text = String(msg.text || '').trim().slice(0, 8000);
      if (!text) return;
      receipt(msg.id, 'received');
      if (voiceMode) return voiceText(text);
      if (dictation) return dictate(text, dictation);
      if (startsVoiceEnglish(text)) return setVoiceMode(true, true);
      if (startsVoiceText(text)) return setVoiceMode(true);
      if (/agent|asystent|haiku/i.test(text)) {
        const agents = await pc.agents();
        const mode = parseMode(text, agents);
        if (mode?.ask) return reply('Z którym agentem? Otwarte są: ' + agents.map((x) => x.name).join(', ') + '.');
        if (mode) return setMode(mode.to);
      }
      // Na karcie innego agenta wszystko idzie do niego, bez makr i komend tego programu
      if (direct?.other) return sendDirect(text, msg.id);
      if (asksForList(text)) { const l = commands(); return reply(l.length ? `Twoje polecenia: ${l.map((c) => c.phrase).join(', ')}.` : 'Nie masz jeszcze własnych poleceń.'); }
      const forget = parseForget(text);
      if (forget && forgetCommand(forget)) return reply(`Zapomniałem polecenie: ${forget}.`);
      const known = (x) => plan(x, { config, apps: pc.apps(), lastMod: null });
      const teach = parseTeach(text);
      if (teach && known(teach.text)) { saveCommand(teach.phrase, teach.text, known); return reply(`Zapamiętane. Gdy powiesz: ${teach.phrase}, zrobię to bez AI.`); }
      const makes = asksForMacro(text) || !!teach; // kroków, których program nie zna, poszuka AI
      const steps = !makes && resolve(text, lastMod);
      if (steps) return runSteps(steps);
      // Klikanie i pisanie w programach robi asystent, także w trybie rozmowy z agentem. Haiku bywa do tego za słaby.
      if (makes || needsControl(text) || (continuesChat(text) && Date.now() - (assistant.controlledAt || 0) < 10 * 60_000) || (direct && !/agen/i.test(text) && Date.now() - (assistant.askedAt || 0) < 3 * 60_000)) {
        if (assistant.busy) return reply('Jeszcze pracuję nad poprzednim poleceniem.');
        askedOn = direct?.id ?? '';
        send({ type: 'working', tab: askedOn, tool: makes ? 'save_macro' : 'control' });
        return assistant.say(text, msg.model === 'opus' ? 'opus' : 'sonnet', done.splice(0).slice(-5).join('; '));
      }
      if (direct) return sendDirect(text, msg.id);
      if (assistant.busy) return reply('Jeszcze pracuję nad poprzednim poleceniem. Możesz je przerwać.', true);
      const context = done.slice(-5).join('; ');
      done = [];
      askedOn = '';
      return assistant.say(text, msg.model, context);
    }
    case 'mirror_sound': return reply(await setMirrorSound(msg.on === true));
    case 'shot': return quick({ kind: 'shot', target: msg.target });
    case 'approve': return assistant.answer(msg.id, msg.allow);
    // Pilot: bezpośrednie sterowanie palcem i tekstem z telefonu
    case 'move': return input.move(msg.dx, msg.dy);
    case 'click': return input.click(msg.button);
    case 'scroll': return input.scroll(msg.n);
    case 'key': return input.key(String(msg.key));
    case 'dictate': return dictate(String(msg.text || '').slice(0, 5000), null);
    case 'open_repo': { const target = repoPath(config, String(msg.name)); await pc.launch({ target }); return reply(`Otwieram folder: ${msg.name}.`); }
    case 'open_mod': return quick(modPage(String(msg.name)));
    case 'voice_mode': return setVoiceMode(msg.on === true, msg.english === true);
    case 'voice_text': return voiceText(String(msg.text || '').trim().slice(0, 5000));
    case 'dictation_off': return setDictation(null);
    case 'preview': { const jpg = await pc.screenshot('active', 1280); return send({ type: 'preview', data: jpg.toString('base64') }); }
    case 'stop': macroRun++; return assistant.stop();
    case 'macro': {
      const text = String(msg.text || '').trim().slice(0, 500);
      const steps = !dictation && !voiceMode && resolve(text);
      if (!steps) return handle({ ...msg, type: 'say' }, ws); // tego program nie umie: idzie do AI
      receipt(msg.id, 'received');
      return runMacro(steps);
    }
    case 'live': return; // do apki 1.29: przełącznik działa teraz w samym telefonie
    case 'macro_check': {
      const text = String(msg.text || '').slice(0, 500);
      const steps = resolve(text.trim());
      return send({ type: 'macro_info', text, free: !!steps && !steps.some((s) => s.english), does: steps?.map(describe).join(', potem ') ?? '' });
    }
    case 'limit':
      setLimit(msg.name, msg.on);
      if (!msg.on && assistant.busy) assistant.stop();
      return send({ type: 'limits', ...limits });
    case 'agents': await refreshAgents(); return send({ type: 'agents', list: agentList });
    case 'mode': {
      if (!msg.id) return setMode(null, !!msg.quiet);
      const target = agentList.find((x) => x.id === msg.id && x.status !== 'closed') ?? (await pc.agents()).find((x) => x.id === msg.id);
      return target ? setMode(target, !!msg.quiet) : reply('Ta sesja została już zamknięta.');
    }
    case 'new': assistant.newConversation(); return reply('Pamięć asystenta wyczyszczona.', false);
  }
}

const server = https.createServer({ key, cert, minVersion: 'TLSv1.2' }, (req, res) => {
  if (!isLocal(req.socket.remoteAddress) || req.method !== 'POST' || req.url !== '/pair') { res.writeHead(404).end(); return; }
  let body = '';
  req.on('data', (d) => { body += d; if (body.length > 2000) req.destroy(); });
  req.on('end', () => {
    let token = null;
    try { const b = JSON.parse(body); token = redeem(b.code, b.device); } catch { /* zły format */ }
    if (token) console.log('Sparowano telefon.');
    res.writeHead(token ? 200 : 403, { 'content-type': 'application/json' }).end(JSON.stringify(token ? { token, name: os.hostname() } : { error: 'Kod wygasł lub jest błędny' }));
  });
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
server.on('upgrade', (req, socket, head) => {
  if (!isLocal(socket.remoteAddress) || !/^\/(ws$|wake\?)/.test(req.url) || !authorized(req.headers.authorization)) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
  wss.handleUpgrade(req, socket, head, (ws) => {
    if (req.url !== '/ws') return addWaker(ws, req.url);
    clients.add(ws);
    if (direct) warmCourier();
    ws.alive = true;
    const one = (m) => ws.send(JSON.stringify(m));
    one({ type: 'hello', version, name: os.hostname(), busy: assistant.busy });
    one({ type: 'agents', list: agentList });
    one({ type: 'mode', id: direct?.id ?? '', name: direct?.name ?? '' });
    sendHistory(one);
    refreshAgents().catch(() => {});
    one({ type: 'limits', ...limits });
    one({ type: 'mirror', on: mirrorOn(), sound: mirrorSound() });
    one(assistant.memory());
    one({ type: 'dictation', title: dictation?.title ?? '' });
    one({ type: 'voice_mode', on: voiceMode, english: !!translator });
    one({ type: 'stats', ...pc.stats() });
    if (assistant.usage) one({ type: 'usage', usage: assistant.usage });
    refreshUsage().catch((e) => console.error('Limity:', e.message));
    assistant.pendingRequests().forEach(one);
    receipts.forEach((state, id) => one({ type: 'receipt', id, state }));
    const waiting = outbox.splice(0);
    waiting.forEach(one);
    announceMods(ws, waiting.reduce((n, m) => n + m.text.length, 0)).catch((e) => console.error('Mody:', e.message));
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => { stopWatch(ws); clients.delete(ws); if (!clients.size) { if (assistant.control?.on) assistant.stop(); assistant.denyAll(); dictation = null; if (voiceMode) setVoiceMode(false); } });
    ws.on('message', async (data) => {
      try { await handle(JSON.parse(data), ws); } catch (e) { console.error(e.message); reply('Nie udało się: ' + e.message); }
    });
  });
});
process.on('exit', () => { usageReader.stop(); stopCourier(); input.stopInput(); pc.stopHelpers(); });
setInterval(() => {
  for (const c of [...clients, ...wakeSockets()]) { if (!c.alive) c.terminate(); else { c.alive = false; c.ping(); } }
}, 20_000);
setInterval(() => { if (clients.size) send({ type: 'stats', ...pc.stats() }); }, 3000);
// Makra przygotowane na komputerze trafiają na telefon same. Nieznane tej wersji serwera czekają na nowszą.
setInterval(() => {
  if (!clients.size) return;
  const queue = readData('phone-macros.json', []);
  if (!Array.isArray(queue) || !queue.length) return;
  const left = queue.filter((m) => !plan(String(m.text), { config, apps: pc.apps(), lastMod: null }) || !send({ type: 'macro_add', name: String(m.name).slice(0, 20), text: String(m.text) }));
  if (left.length !== queue.length) writeData('phone-macros.json', left);
}, 3000);

// Adres karty sieciowej, którą komputer wychodzi do sieci domowej.
function lanAddress() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, a]) => a.filter((x) => x.family === 'IPv4' && !x.internal && isLocal(x.address)).map((x) => ({ name, address: x.address })));
  const good = all.filter((a) => !/vethernet|virtual|vpn|wireguard|proton|mudfish|tailscale|wsl/i.test(a.name));
  return (good.find((a) => a.address.startsWith('192.168.')) || good[0] || all[0])?.address;
}
const pairRequest = path.join(dataDir, 'pair.request');
async function showPairing() {
  const link = `pocketrig://pair?h=${lanAddress()}&p=${port}&c=${newPairingCode()}&f=${fingerprint}`;
  const file = path.join(dataDir, 'pair.png');
  await QRCode.toFile(file, link, { width: 700, margin: 3 });
  console.log(`Kod QR do sparowania, ważny 5 minut i tylko raz: ${file}`);
  if (process.env.POCKET_RIG_TEST_CODE) console.log(link);
  if (!process.env.POCKET_RIG_DRY) spawn('explorer.exe', [file], { detached: true, stdio: 'ignore' }).unref();
}
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && process.argv.includes('--pair')) {
    fs.writeFileSync(pairRequest, ''); // serwer już działa: prosimy go o nowy kod
    console.log('Serwer już działa, za chwilę pokaże kod QR.');
    process.exit(0);
  }
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} jest zajęty. Serwer już działa?` : e.message);
  process.exit(1);
});
server.listen(port, '0.0.0.0', async () => {
  console.log(`Pocket Rig ${version} działa: ${lanAddress()}:${port}`);
  fs.rmSync(pairRequest, { force: true });
  setInterval(() => {
    if (!fs.existsSync(pairRequest)) return;
    fs.rmSync(pairRequest, { force: true });
    showPairing().catch((e) => console.error(e.message));
  }, 1000);
  if (process.argv.includes('--pair') || !hasDevices()) await showPairing();
});
