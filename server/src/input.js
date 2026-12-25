import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { serverDir } from './config.js';

// Klawiatura i mysz przez jeden stały proces, żeby ruch kursora był płynny.
let proc = null;
let waiting = [];
function start() {
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(serverDir, 'src', 'input.ps1')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  proc = p;
  const mine = waiting = [];
  readline.createInterface({ input: p.stdout }).on('line', (l) => {
    if (l === 'ready') return;
    const w = mine.shift();
    if (l.startsWith('ok')) w?.resolve(l.slice(3)); else w?.reject(new Error(l.replace(/^err /, '')));
  });
  const lost = () => { if (proc === p) proc = null; mine.splice(0).forEach((w) => w.reject(new Error('Sterowanie zostało przerwane'))); };
  p.on('exit', lost); p.on('error', lost); p.stdin.on('error', lost);
}
function command(...parts) {
  if (process.env.POCKET_RIG_DRY) return Promise.resolve('0');
  if (!proc) start();
  return new Promise((resolve, reject) => { waiting.push({ resolve, reject }); proc.stdin.write(parts.join(' ') + '\n'); });
}
export const stopInput = () => proc?.kill();

export const KEYS = {
  enter: [0x0D], new_line: [0x10, 0x0D], escape: [0x1B], tab: [0x09], backspace: [0x08], delete: [0x2E], space: [0x20],
  up: [0x26], down: [0x28], left: [0x25], right: [0x27], page_up: [0x21], page_down: [0x22], home: [0x24], end: [0x23],
  copy: [0x11, 0x43], paste: [0x11, 0x56], undo: [0x11, 0x5A], select_all: [0x11, 0x41],
  new_tab: [0x11, 0x54], refresh: [0x74], back: [0x12, 0x25], address_bar: [0x11, 0x4C],
};
// Poza KEYS, żeby AI nie zamykało kart bez pytania
const BROWSER_KEYS = { close_tab: [0x11, 0x57], reopen_tab: [0x11, 0x10, 0x54], next_tab: [0x11, 0x22], previous_tab: [0x11, 0x21], forward: [0x12, 0x27], find: [0x11, 0x46] };
const EDIT_KEYS = { cut: [0x11, 0x58], save: [0x11, 0x53], copy: KEYS.copy, paste: KEYS.paste, undo: KEYS.undo, select_all: KEYS.select_all };
export const editKey = (name) => command('keys', 1, EDIT_KEYS[name].join(','));
export const browserKey = (name) => command('keys', 1, BROWSER_KEYS[name].join(','));
const int = (v, max) => Math.max(-max, Math.min(max, Math.round(Number(v) || 0)));
export function key(name, times = 1) {
  if (!Object.hasOwn(KEYS, name)) return Promise.reject(new Error('Nieznany klawisz'));
  return command('keys', Math.max(1, int(times, 2000)), KEYS[name].join(','));
}
export const move = (dx, dy) => command('move', int(dx, 4000), int(dy, 4000));
export const click = (button) => command('click', button === 'right' ? 'right' : 'left');
export const scroll = (n) => command('scroll', int(n, 30));
export const focus = (id) => command('focus', int(id, Number.MAX_SAFE_INTEGER));
export const activeWindow = async () => Number(await command('active'));
// Enter nigdy nie jest wciskany przy okazji: znaki nowej linii zamieniamy na spacje.
export const clean = (text) => String(text).replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 5000);
export const type = (id, text) => command('text', int(id, Number.MAX_SAFE_INTEGER), Buffer.from(clean(text), 'utf8').toString('base64'));

const info = (line) => { const [id, program, title] = line.split(' '); const d = (s) => Buffer.from(s || '', 'base64').toString('utf8'); return { id: Number(id), program: d(program), title: d(title) }; };
export const activeInfo = async () => info(await command('info'));
export const windowAt = async (x, y) => info(await command('at', int(x, 30000), int(y, 30000)));
export const moveTo = (x, y) => command('to', int(x, 30000), int(y, 30000));
