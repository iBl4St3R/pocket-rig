// Karty przeglądarki i okna: gotowe czynności bez AI. Każdy klawisz idzie dopiero po sprawdzeniu, że przeglądarka jest na wierzchu.
import * as pc from './pc.js';
import * as input from './input.js';
import { matchWindow } from './commands.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DRY = !!process.env.POCKET_RIG_DRY;
export const isBrowser = (w) => /^(vivaldi|chrome|firefox|msedge|brave|opera)$/i.test(w.program || '');
// W terminalu działają agenci i ten serwer, więc głosem go nie zamykamy
export const isTerminal = (w) => /^(windowsterminal|openconsole|conhost|cmd|powershell|pwsh|mintty|wezterm-gui|alacritty|node)$/i.test(w.program || '');
/** Okno do zamknięcia: po programie, a po tytule tylko poza przeglądarką, żeby karta "Discord" nie zamknęła całej przeglądarki. */
export const windowToClose = (query, windows) => matchWindow(query, windows.map((w) => isBrowser(w) ? { ...w, title: '' } : w));

async function focusBrowser() {
  const w = (await pc.windows()).find(isBrowser);
  if (!w) throw new Error('przeglądarka nie jest otwarta');
  await input.focus(w.id);
  return w.id;
}
async function press(id, name) {
  const w = await input.activeInfo();
  if (w.id !== id) throw new Error('przeglądarka przestała być na wierzchu, więc przerywam');
  await input.browserKey(name);
}
async function until(test, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(40)) { const w = await input.activeInfo(); if (test(w)) return w; }
  return null;
}
const SAID = { close_tab: 'Zamykam kartę.', reopen_tab: 'Przywracam kartę.', next_tab: 'Następna karta.', previous_tab: 'Poprzednia karta.', forward: 'Następna strona.' };
export async function tabKey(name, times = 1) {
  if (DRY) return { ok: true, text: SAID[name] };
  const id = await focusBrowser();
  const before = (await input.activeInfo()).title;
  for (let i = 0; i < times; i++) { if (i) await sleep(250); await press(id, name); }
  // Vivaldi może nie mieć skrótu do przywracania, a wtedy klawisze nic nie robią
  if (name === 'reopen_tab' && !await until((w) => w.id !== id || w.title !== before, 2000)) return { ok: false, text: 'Nie widzę, żeby karta wróciła. Sprawdź w ustawieniach przeglądarki, czy przywracanie karty ma skrót Control Shift T.' };
  return { ok: true, text: SAID[name] };
}
/** Wyszukiwanie na otwartej stronie (Ctrl+F) */
export async function findOnPage(text) {
  if (!DRY) {
    const id = await focusBrowser();
    await press(id, 'find');
    await sleep(300);
    if ((await input.activeInfo()).id !== id) throw new Error('przeglądarka przestała być na wierzchu, więc przerywam');
    await input.type(id, text);
  }
  return `Szukam na stronie: ${text}.`;
}
const isGoogle = (title) => /^Google( [-–—] .*)?$/.test(title);
/** Otwiera czyste Google i zamyka wszystkie inne karty tego okna. */
export async function closeTabs() {
  if (DRY) return 'Zamykam karty: 0. Zostało czyste Google.';
  const id = await focusBrowser();
  await pc.openUrl('https://www.google.com/');
  if (!await until((w) => w.id === id && isGoogle(w.title), 6000)) throw new Error('Google się nie otworzyło, więc nie zamykam żadnej karty');
  let closed = 0, same = 0;
  while (closed < 100) {
    let w = await input.activeInfo();
    if (isGoogle(w.title)) {
      await press(id, 'previous_tab');
      w = await until((x) => x.id !== id || !isGoogle(x.title), 700);
      if (!w) return `Zamknięte karty: ${closed}. Zostało czyste Google. Powiedz: przywróć kartę, jeśli któraś była potrzebna.`;
    }
    const title = w.title;
    await press(id, 'close_tab');
    // Ten sam tytuł to druga taka sama karta albo karta, która nie daje się zamknąć
    if (await until((x) => x.id !== id || x.title !== title, 500)) same = 0;
    else if (++same >= 4) return `Nie mogę zamknąć karty: ${title.slice(0, 60)}. Może pyta o niezapisane zmiany albo jest przypięta.`;
    closed++;
  }
  return `Zamknięte karty: ${closed}.`;
}
/** action: close, minimize; query null = okno na wierzchu */
export async function windowCommand(action, query) {
  const list = await pc.windows();
  const active = query ? null : await input.activeWindow();
  const w = query ? (action === 'close' ? windowToClose(query, list) : matchWindow(query, list)) : list.find((x) => x.id === active);
  if (!w) return query ? `Nie widzę okna: ${query}.` : 'Nie ma teraz aktywnego okna.';
  const name = w.title.length > 50 ? w.title.slice(0, 50) + '…' : w.title;
  if (action === 'close' && isTerminal(w)) return 'Terminala nie zamykam, bo może w nim działać agent albo serwer.';
  if (!DRY) await pc.windowAction(action, w.id);
  return action === 'close' ? `Zamykam okno: ${name}.` : `Minimalizuję okno: ${name}.`;
}
