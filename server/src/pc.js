import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { config, serverDir } from './config.js';

const run = promisify(execFile);
const opts = { windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 20_000 };
const powershell = (args) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', ...args], opts);

// ---- RAM i procesor
const cpuTimes = () => os.cpus().reduce((s, c) => {
  const total = Object.values(c.times).reduce((a, b) => a + b, 0);
  return { idle: s.idle + c.times.idle, total: s.total + total };
}, { idle: 0, total: 0 });
let last = cpuTimes();
let cpu = 0;
export function stats() {
  const now = cpuTimes();
  const total = now.total - last.total;
  if (total > 0) { cpu = Math.round(100 * (1 - (now.idle - last.idle) / total)); last = now; }
  const gb = (b) => Math.round(b / 2 ** 30 * 10) / 10;
  return { cpu, ramUsed: gb(os.totalmem() - os.freemem()), ramTotal: gb(os.totalmem()) };
}
export async function topProcesses() {
  const { stdout } = await powershell(['-Command',
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{ name=$_.Name; count=$_.Count; ramMB=[int](($_.Group | Measure-Object WorkingSet64 -Sum).Sum/1MB) } } | Sort-Object ramMB -Descending | Select-Object -First 12 | ConvertTo-Json -Compress']);
  return JSON.parse(stdout);
}

export async function gpu() {
  const { stdout } = await powershell(['-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $names=@{}; Get-Process | ForEach-Object { $names[[string]$_.Id]=$_.ProcessName }
$u=@{}; $e=@{}; Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object { $_.UtilizationPercentage -gt 0 -and $_.Name -match 'pid_(\\d+)_.*(luid_\\w+_phys_\\d+_eng_\\d+)' } | ForEach-Object { $n=$names[$Matches[1]]; if(-not $n){$n='?'}; $u[$n]+=[int]$_.UtilizationPercentage; $e[$Matches[2]]+=[int]$_.UtilizationPercentage }
$m=@{}; Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory | Where-Object { $_.DedicatedUsage -gt 50MB -and $_.Name -match 'pid_(\\d+)_' } | ForEach-Object { $n=$names[$Matches[1]]; if($n){ $m[$n]+=[long]$_.DedicatedUsage } }
[pscustomobject]@{ total=[int][Math]::Min(100,($e.Values | Measure-Object -Maximum).Maximum); programs=@($u.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 5 | ForEach-Object { [pscustomobject]@{ name=$_.Key; percent=[Math]::Min(100,$_.Value) } }); memory=@($m.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 5 | ForEach-Object { [pscustomobject]@{ name=$_.Key; gb=[Math]::Round($_.Value/1GB,1) } }) } | ConvertTo-Json -Depth 4 -Compress`]);
  return JSON.parse(stdout);
}

// ---- Gry i programy
// Domyślna przeglądarka Windows
export const openBrowser = () => openUrl('https://www.google.com');
const JUNK = /uninstall|odinstaluj|usuń |remove|readme|read me|license|licence|changelog|release notes|documentation|manual|website|help|pomoc|faq|\.(bat|cmd|txt|lua|ps1)\b/i;
function walk(dir, out, depth = 0) {
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const i of items) {
    const p = path.join(dir, i.name);
    if (i.isDirectory() && depth < 4) walk(p, out, depth + 1);
    else if (/\.(lnk|url)$/i.test(i.name)) {
      const name = i.name.replace(/\.(lnk|url)$/i, '').replace(/\s*[—-]\s*skrót.*$/i, '').trim();
      if (!JUNK.test(name)) out.push({ name, target: p });
    }
  }
}
let cache = { at: 0, list: [] };
export function apps() {
  if (Date.now() - cache.at < 60_000) return cache.list;
  const found = [];
  const steam = 'C:\\Program Files (x86)\\Steam';
  let libs = [];
  try {
    libs = [...fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8').matchAll(/"path"\s+"(.+?)"/g)].map((m) => m[1].replaceAll('\\\\', '\\'));
  } catch { /* brak Steama */ }
  for (const lib of libs) {
    let files = [];
    try { files = fs.readdirSync(path.join(lib, 'steamapps')).filter((f) => /^appmanifest_\d+\.acf$/.test(f)); } catch { continue; }
    for (const f of files) {
      let text;
      try { text = fs.readFileSync(path.join(lib, 'steamapps', f), 'utf8'); } catch { continue; }
      const id = /"appid"\s+"(\d+)"/.exec(text)?.[1];
      const name = /"name"\s+"(.+?)"/.exec(text)?.[1];
      if (id && name && !/redistributable/i.test(name)) found.push({ name, target: `steam://rungameid/${id}`, game: true });
    }
  }
  walk(path.join(process.env.ProgramData, 'Microsoft\\Windows\\Start Menu\\Programs'), found);
  walk(path.join(process.env.APPDATA, 'Microsoft\\Windows\\Start Menu\\Programs'), found);
  walk(path.join(os.homedir(), 'Desktop'), found, 4);
  walk('C:\\Users\\Public\\Desktop', found, 4);
  const seen = new Set();
  cache = { at: Date.now(), list: found.filter((a) => { const k = a.name.toLowerCase(); return !seen.has(k) && seen.add(k); }) };
  return cache.list;
}

function shellOpen(target) {
  if (process.env.POCKET_RIG_DRY) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const [file, args] = /^[a-z]+:\/\//i.test(target)
      ? ['rundll32.exe', ['url.dll,FileProtocolHandler', target]]
      : ['explorer.exe', [target]];
    const p = spawn(file, args, { detached: true, stdio: 'ignore' });
    p.once('error', reject);
    p.once('spawn', () => { p.unref(); resolve(); });
  });
}
export const launch = (app) => shellOpen(app.target);
export function openUrl(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Dozwolone są tylko adresy http i https');
  return shellOpen(u.href);
}

export const searchWeb = (text) => openUrl('https://www.google.com/search?q=' + encodeURIComponent(text));

// ---- Okna, głośność i multimedia
const win = (action, id = 0, key = 0, times = 1) => frames.ask(`${action} ${id} ${key} ${times}`);
export const windows = async () => JSON.parse(await win('list'));
export const windowAction = (action, id) => win(action, id);
// Zwraca liczbę okien folderów; w testach tylko liczy
export const closeFolders = async () => Number(await win(process.env.POCKET_RIG_DRY ? 'folders' : 'closefolders'));
export const showDesktop = () => win('desktop');
export const MEDIA = { mute: 0xAD, down: 0xAE, up: 0xAF, next: 0xB0, previous: 0xB1, stop: 0xB2, play_pause: 0xB3 };
export const media = (key, times = 1) => win('key', 0, MEDIA[key], times);

// ---- Zrzut ekranu: "all", "active" albo numer monitora (1 = główny)
// Stały proces PowerShella: jedna linia pytania, jedna linia odpowiedzi. Uruchamianie go za każdym
// razem trwało dłużej niż sam zrzut.
function lineProcess(script, label, ...args) {
  let current = null;
  const start = () => {
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(serverDir, 'src', script), ...args], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const me = current = { proc, waiting: [] };
    readline.createInterface({ input: proc.stdout }).on('line', (l) => {
      const w = me.waiting.shift();
      if (l.startsWith('err ')) w?.reject(new Error(`${label}: ${l.slice(4)}`)); else w?.resolve(l);
    });
    const lost = () => { if (current === me) current = null; me.waiting.splice(0).forEach((w) => w.reject(new Error(label))); };
    proc.on('exit', lost); proc.on('error', lost); proc.stdin.on('error', lost);
  };
  return {
    stop() { const old = current; current = null; old?.proc.kill(); }, // następne pytanie uruchomi nowy proces
    ask(line) {
      if (!current) start();
      const me = current;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => me.proc.kill(), 15_000); // zawieszony proces: następne pytanie uruchomi nowy
        const end = (f) => (v) => { clearTimeout(timer); f(v); };
        me.waiting.push({ resolve: end(resolve), reject: end(reject) });
        me.proc.stdin.write(line + '\n');
      });
    },
  };
}
const shots = lineProcess('shot.ps1', 'Zrzut ekranu się nie udał');
const frames = lineProcess('windows.ps1', 'Sterowanie oknem się nie udało', 'serve');
const eyes = lineProcess('see.ps1', 'Odczyt okna się nie udał');
const film = lineProcess('shot.ps1', 'Podgląd na żywo się nie udał'); // osobny proces, żeby podgląd nie blokował zrzutów
/** Klatka podglądu. seen: wersja, którą telefon już ma; jpg = null, gdy obraz się nie zmienił. */
export async function frame(screen, seen = 0) {
  const [screens, version, data] = (await film.ask(`live ${screen} ${seen}`)).split(' ');
  return { screens: Number(screens), version: Number(version), jpg: data ? Buffer.from(data, 'base64') : null };
}
export const stopFrames = () => film.stop();
export const stopHelpers = () => { film.stop(); shots.stop(); eyes.stop(); frames.stop(); };
export const screenshot = async (target, maxWidth) => (await capture(target, maxWidth)).jpg;
export async function capture(target = '1', maxWidth = 0) {
  const t = String(target);
  if (!/^(all|active|\d{1,2})$/.test(t)) throw new Error('Nieznany ekran: ' + t);
  const [x, y, width, height, outWidth, data] = (await shots.ask(`${t} ${Math.round(maxWidth)}`)).split(' ');
  return { jpg: Buffer.from(data, 'base64'), x: Number(x), y: Number(y), width: Number(width), height: Number(height), scale: outWidth / width };
}
/** Zrzut do schowka albo do pliku PNG. region: full, left, right, top, bottom, center, cursor */
export const clip = (target, region, file) => shots.ask(`${target} 0 ${region} ${file ? Buffer.from(file, 'utf8').toString('base64') : 'clipboard'}`);
// Nazwa elementu pod punktem, np. "Button: Wyślij"; '' = program jej nie podaje
export const elementAt = async (x, y) => JSON.parse(await eyes.ask(`at ${x} ${y}`)).text;
export const passwordFocused = async () => JSON.parse(await eyes.ask('password')).text === 'True';
// Treść okna jako tekst, bez obrazu. Tylko odczyt.
export async function readWindow(id, limit = 6000) {
  if (!Number.isSafeInteger(id)) throw new Error('Zły identyfikator okna');
  return JSON.parse(await eyes.ask(`${id} ${Math.round(limit)}`));
}

// ---- Agenci Claude Code
export const claudeExe = path.join(os.homedir(), '.local', 'bin', 'claude.exe');
export async function agents() {
  const stdout = (process.env.POCKET_RIG_AGENTS?.startsWith('@') ? fs.readFileSync(process.env.POCKET_RIG_AGENTS.slice(1), 'utf8') : process.env.POCKET_RIG_AGENTS) || (await run(claudeExe, ['agents', '--json'], opts)).stdout; // zmienna tylko do testów
  return JSON.parse(stdout).map((a) => ({
    id: a.sessionId, name: a.name, folder: path.basename(a.cwd || ''), status: a.status,
    pid: a.pid, startedAt: a.startedAt,
    minutes: a.startedAt ? Math.round((Date.now() - a.startedAt) / 60_000) : null,
  }));
}
const textOf = (c) => typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b.type === 'text').map((b) => b.text).join('\n') : '';
// Logi mają dziesiątki MB, a jeden zrzut ekranu w logu bywa większy niż 1 MB. Dlatego na początku czytamy
// większą końcówkę, a potem tylko to, co przybyło. Dzięki temu żadna wiadomość nie wypada z odczytu.
const FIRST_READ = 8 * 1024 * 1024, KEEP = 2000;
const logs = new Map(); // plik -> { pos, entries }
export function readLog(file) {
  const size = fs.statSync(file).size;
  let log = logs.get(file);
  if (!log || size < log.pos) logs.set(file, log = { pos: Math.max(0, size - FIRST_READ), entries: [], helpers: new Map() });
  if (size === log.pos) return log.entries;
  const buf = Buffer.alloc(size - log.pos);
  const fd = fs.openSync(file, 'r');
  let got;
  try { got = fs.readSync(fd, buf, 0, buf.length, log.pos); } finally { fs.closeSync(fd); }
  const end = buf.lastIndexOf(10, got - 1) + 1; // niedokończona linia poczeka na następny odczyt
  if (got < 1 || !end) return log.entries;
  log.pos += end;
  for (const line of buf.toString('utf8', 0, end).split('\n')) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.toolUseResult?.status === 'async_launched') log.helpers.set(e.toolUseResult.agentId, Date.parse(e.timestamp));
    else if (log.helpers.size && line.includes('<status>')) for (const m of line.matchAll(/<task-id>([^<]+)<\/task-id>/g)) log.helpers.delete(m[1]);
    if (e.isSidechain || e.isMeta || !['user', 'assistant'].includes(e.type)) continue;
    if (e.type === 'user' && Array.isArray(e.message?.content) && !e.message.content.some((x) => x.type === 'text')) continue; // wyniki narzędzi
    log.entries.push({ type: e.type, timestamp: e.timestamp, message: { stop_reason: e.message?.stop_reason, content: Array.isArray(e.message?.content) ? e.message.content.filter((x) => ['text', 'tool_use'].includes(x.type)) : e.message?.content } });
  }
  if (log.entries.length > KEEP) log.entries.splice(0, log.entries.length - KEEP);
  return log.entries;
}
/** Podagenci w tle bez wpisu o zakończeniu, uruchomieni po chwili since */
export const openHelpers = (file, since = 0) => { readLog(file); return [...logs.get(file).helpers.values()].filter((t) => t > since).length; };
const logFiles = new Map(); // id sesji -> plik
function sessionFile(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Zły identyfikator sesji');
  let file = logFiles.get(id);
  if (!file || !fs.existsSync(file)) {
    const root = path.join(os.homedir(), '.claude', 'projects');
    file = fs.readdirSync(root).map((d) => path.join(root, d, id + '.jsonl')).find((f) => fs.existsSync(f));
    if (!file) return null;
    logFiles.set(id, file);
  }
  return file;
}
const sessionLog = (id) => { const file = sessionFile(id); return file && readLog(file); };
/** Czy sesja bez statusu "busy" jednak coś robi: ma włączony shell (np. testy w tle) albo podagenta */
const checked = new Map(); // id sesji -> { at, working }
export async function worksInBackground({ id, pid, startedAt }) {
  const old = checked.get(id);
  if (old && Date.now() - old.at < 5000) return old.working;
  const file = sessionFile(id);
  const working = (!!file && openHelpers(file, startedAt) > 0) || (Number.isSafeInteger(pid) && Number(await win('shells', pid)) > 0);
  checked.set(id, { at: Date.now(), working });
  return working;
}
// Tekst, którym agent zakończył turę po podanej chwili; null, jeśli jeszcze pracuje.
export function finalAnswer(entries, since) {
  const e = entries.find((x) => x.type === 'assistant' && x.message?.stop_reason === 'end_turn' && Date.parse(x.timestamp) > since && textOf(x.message.content).trim());
  return e ? { text: textOf(e.message.content).trim(), at: Date.parse(e.timestamp) } : null;
}
// Relacja na żywo: co agent napisał i co robi po podanej chwili. Opisy czynności bywają po angielsku, więc oznaczamy język.
const isPolish = (t) => /[ąćęłńóśźż]/i.test(t) || /\b(i|w|z|na|do|nie|oraz|dla|pliku|testy)\b/i.test(t);
export function progress(entries, since) {
  const out = [];
  for (const e of entries) {
    const at = Date.parse(e.timestamp);
    if (e.type !== 'assistant' || !(at > since) || !Array.isArray(e.message?.content)) continue;
    const final = e.message.stop_reason === 'end_turn';
    for (const b of e.message.content) {
      if (b.type === 'text' && b.text.trim()) out.push({ at, final, text: b.text.trim().slice(0, 6000), english: false });
      if (b.type !== 'tool_use') continue;
      const file = b.input?.file_path && path.basename(String(b.input.file_path));
      const text = String(b.input?.description || (file ? (b.name === 'Read' ? 'Czytam plik ' : 'Zmieniam plik ') + file : '')).slice(0, 200);
      if (text) out.push({ at, step: true, text, english: !file && !isPolish(text) });
    }
  }
  return out;
}
// Ostatnie wypowiedzi z terminala. at pozwala telefonowi dołożyć tylko to, czego jeszcze nie ma;
// phone: wiadomość z telefonu, którą on sam już pokazuje.
export function history(entries, count = 40) {
  const out = [];
  for (const e of entries) {
    let text = textOf(e.message?.content).trim(), phone = null;
    if (e.type === 'user') {
      phone = /przez Pocket Rig[^:]*: "([\s\S]*)"\s*<\/cross-session-message>/.exec(text);
      if (phone) text = phone[1];
      else if (/^(<|\[Request|This session is being continued|Another Claude session|Caveat:)/.test(text)) continue;
    }
    if (text) out.push({ mine: e.type === 'user', text: text.slice(0, 6000), ...(e.timestamp && { at: Date.parse(e.timestamp) }), ...(phone && { phone: true }) });
  }
  return out.slice(-count);
}
export const agentHistory = (id) => history(sessionLog(id) || []);
export const agentProgress = (id, since) => progress(sessionLog(id) || [], since);
export const agentAnswer = (id, since) => finalAnswer(sessionLog(id) || [], since);
export async function agentActivity(id) {
  const entries = sessionLog(id);
  if (!entries) return 'Brak zapisu tej sesji.';
  const events = [];
  for (const e of entries) {
    const text = textOf(e.message?.content).trim();
    if (text) events.push(`${e.type === 'user' ? 'UŻYTKOWNIK' : 'AGENT'}: ${text.slice(0, 700)}`);
    for (const b of Array.isArray(e.message?.content) ? e.message.content : []) {
      if (b.type === 'tool_use') events.push(`NARZĘDZIE ${b.name}: ${String(b.input?.description || b.input?.file_path || b.input?.command || '').slice(0, 160)}`);
    }
  }
  return events.slice(-14).join('\n') || 'Brak czytelnych wpisów.';
}

// ---- Najnowsze commity ze wszystkich repo
export async function recentCommits(hours = 24) {
  const h = Math.min(Math.max(Number(hours) || 24, 1), 24 * 60);
  const dirs = fs.readdirSync(config.reposDir).filter((d) => !d.includes('kopia') && fs.existsSync(path.join(config.reposDir, d, '.git')));
  const all = await Promise.all(dirs.map(async (repo) => {
    try {
      const { stdout } = await run('git', ['-C', path.join(config.reposDir, repo), 'log', '--all', `--since=${h} hours ago`, '-n', '15', '--format=%ct%x09%h%x09%s'], opts);
      return stdout.trim().split('\n').filter(Boolean).map((l) => { const [t, hash, ...s] = l.split('\t'); return { repo, time: Number(t), hash, subject: s.join(' ') }; });
    } catch { return []; }
  }));
  return all.flat().sort((a, b) => b.time - a.time);
}
