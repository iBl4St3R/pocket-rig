// Lustro telefonu na komputerze: okno programu scrcpy. Telefon po kablu USB albo po Wi-Fi (debugowanie bezprzewodowe).
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { readData, writeData } from './config.js';

const run = promisify(execFile);

function findScrcpy() {
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  // Po instalacji przez winget PATH działającego serwera jest jeszcze stary
  const packages = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages');
  try {
    for (const p of fs.readdirSync(packages).filter((n) => n.startsWith('Genymobile.scrcpy'))) {
      dirs.push(path.join(packages, p), ...fs.readdirSync(path.join(packages, p)).map((n) => path.join(packages, p, n)));
    }
  } catch {}
  return dirs.map((d) => path.join(d, 'scrcpy.exe')).find((f) => fs.existsSync(f)) ?? null;
}

/** Wynik "adb devices" → gotowy telefon albo { problem } po ludzku. Kabel ma pierwszeństwo, Wi-Fi tylko dla znanego telefonu. */
export function pickPhone(output, known = null, address = null) {
  const all = output.split(/\r?\n/).map((l) => /^(\S+)\s+(device|unauthorized|offline)\b/.exec(l)).filter(Boolean)
    .map(([, serial, state]) => ({ serial, state })).filter((d) => !d.serial.startsWith('emulator-'));
  const wireless = (d) => d.serial.includes(':') || d.serial.includes('._adb-tls');
  const usb = all.filter((d) => !wireless(d));
  const ready = usb.find((d) => d.state === 'device');
  if (ready) return { serial: ready.serial, usb: true };
  if (usb.some((d) => d.state === 'unauthorized')) return { problem: 'Telefon pyta o zgodę na debugowanie. Odblokuj go i dotknij: Zezwól.' };
  const wifi = known && all.find((d) => wireless(d) && d.state === 'device' && (d.serial === address || d.serial.startsWith(`adb-${known}-`)));
  if (wifi) return { serial: wifi.serial, usb: false };
  if (usb.length) return { problem: 'Telefon nie odpowiada. Odłącz kabel i podłącz go ponownie.' };
  return { problem: known ? 'Nie widzę telefonu. Włącz w nim debugowanie bezprzewodowe w opcjach programisty albo podłącz kabel.' : 'Nie widzę telefonu. Za pierwszym razem podłącz go kablem i włącz debugowanie USB w opcjach programisty.' };
}
/** Adres znanego telefonu z wyniku "adb mdns services". */
export function findOnWifi(output, known) {
  for (const l of output.split(/\r?\n/)) {
    const m = /^(\S+)\s+_adb-tls-connect\._tcp\.?\s+(\d+(?:\.\d+){3}:\d+)/.exec(l);
    if (m && known && m[1].startsWith(`adb-${known}-`)) return m[2];
  }
  return null;
}
async function findPhone(adb) {
  const call = async (...args) => (await run(adb, args, { windowsHide: true, timeout: 10_000 })).stdout;
  const known = readData('mirror.json', {}).serial ?? null;
  let phone, address = null;
  // Świeżo uruchomione adb potrzebuje paru sekund, żeby znaleźć telefon w sieci
  for (let i = 0; i < 5; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1000));
    phone = pickPhone(await call('devices'), known, address);
    if (phone.serial || !known) break;
    const found = findOnWifi(await call('mdns', 'services').catch(() => ''), known);
    if (found) { address = found; await call('connect', found).catch(() => {}); }
  }
  if (phone.usb && phone.serial !== known) writeData('mirror.json', { serial: phone.serial });
  return phone;
}

let current = null; // proces scrcpy
let opening = false;
let changed = () => {};
/** Powiadamia o otwarciu i zamknięciu okna, także zamkniętego myszką na komputerze. */
export const onMirror = (f) => { changed = f; };
export const mirrorOn = () => !!current;
function setCurrent(p) { current = p; changed(!!p); }
let soundOnPc = false; // domyślnie dźwięk zostaje w telefonie
export const mirrorSound = () => soundOnPc;
/** Dźwięk telefonu na komputerze (słuchawki) albo w telefonie. Otwarte lustro otwiera się ponownie, bo scrcpy nie zmienia tego w trakcie. */
export async function setMirrorSound(on) {
  if (opening) return 'Lustro telefonu właśnie się otwiera. Spróbuj za chwilę.';
  soundOnPc = on;
  const said = on ? 'Dźwięk telefonu pójdzie na komputer.' : 'Dźwięk zostaje w telefonie.';
  if (!current) { changed(false); return said; }
  const old = current;
  const gone = new Promise((r) => { if (!old.once) return r(); old.once('exit', r); setTimeout(r, 3000); });
  opening = true;
  try {
    setCurrent(null); old.kill?.(); await gone;
    const result = await openMirror();
    return current ? said : result;
  } finally { opening = false; }
}

/** action: 'open', 'close' albo brak = przełącz */
export async function mirror(action) {
  if (opening) return 'Lustro telefonu właśnie się otwiera.';
  if (action === 'close' || (!action && current)) {
    if (!current) return 'Lustro telefonu nie jest otwarte.';
    const p = current;
    setCurrent(null);
    p.kill?.();
    return 'Zamykam lustro telefonu.';
  }
  opening = true;
  try { return await openMirror(); } finally { opening = false; }
}
async function openMirror() {
  if (current) return 'Lustro telefonu jest już otwarte.';
  if (process.env.POCKET_RIG_DRY) { setCurrent({}); return 'Otwieram lustro telefonu.'; }
  const exe = findScrcpy();
  if (!exe) return 'Na komputerze nie ma jeszcze programu scrcpy, który pokazuje ekran telefonu.';
  const beside = path.join(path.dirname(exe), 'adb.exe');
  const adb = fs.existsSync(beside) ? beside : 'adb.exe';
  const { serial, problem, usb } = await findPhone(adb);
  if (problem) return problem;
  // Bez --no-audio scrcpy przenosi dźwięk na komputer i wycisza telefon, więc nie słychać lektora
  const p = spawn(exe, ['--serial', serial, ...(soundOnPc ? [] : ['--no-audio']), '--window-title', 'Telefon', ...(usb ? [] : ['--video-bit-rate', '4M'])], { cwd: path.dirname(exe), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  setCurrent(p);
  let errors = '';
  p.stderr.on('data', (d) => { errors = (errors + d).slice(-2000); });
  // Jeśli okno padnie w pierwszych sekundach, mówimy o tym zamiast udawać sukces
  return new Promise((resolve) => {
    const ok = setTimeout(() => resolve(`Otwieram lustro telefonu na komputerze${usb ? '' : ', po Wi-Fi'}.`), 4000);
    const ended = (why) => { clearTimeout(ok); if (current === p) setCurrent(null); if (why) console.error('Lustro:', why); resolve('Nie udało się otworzyć lustra telefonu.'); };
    p.once('error', (e) => ended(e.message));
    p.once('exit', (code) => ended(code ? errors.trim() : ''));
  });
}
