// Podgląd monitora na żywo: klatki JPEG przez to samo szyfrowane połączenie.
import { frame, stopFrames } from './pc.js';

const AHEAD = 2; // tyle klatek może czekać na telefon; przy słabym Wi-Fi spada płynność, a nie rośnie opóźnienie
const active = new Set();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function stopWatch(ws) {
  const w = ws.watch;
  if (!w) return;
  ws.watch = null;
  w.wake?.();
  active.delete(ws);
  if (!active.size) stopFrames();
}
/** Telefon pokazał klatkę, więc można wysłać następną. */
export function shown(ws, id) {
  const w = ws.watch;
  if (!w || w.id !== id) return;
  w.sent = Math.max(0, w.sent - 1);
  w.wake?.();
}
/** id: numer podglądu nadany przez telefon, pierwszy bajt każdej klatki. Po nim telefon odrzuca klatki poprzedniego monitora. */
export async function startWatch(ws, screen, id, { grab = frame, pause = 40, retry = 1000 } = {}) {
  if (!Number.isInteger(screen) || screen < 1 || screen > 99 || !Number.isInteger(id) || id < 0 || id > 255) throw new Error('Nieznany ekran');
  if (ws.watch) { const old = ws.watch; ws.watch = null; old.wake?.(); } // zmiana monitora: proces zostaje
  const w = ws.watch = { id, sent: 0, wake: null };
  active.add(ws);
  const on = () => ws.watch === w && ws.readyState === ws.OPEN;
  let seen = 0, screens = 0, error = '';
  while (on()) {
    if (w.sent >= AHEAD) { await new Promise((r) => { w.wake = r; }); w.wake = null; continue; }
    const start = Date.now();
    try {
      const f = await grab(screen, seen);
      if (!on()) break;
      if (f.screens !== screens || error) { screens = f.screens; error = ''; ws.send(JSON.stringify({ type: 'watch', id, screens, error })); }
      if (f.jpg) { seen = f.version; w.sent++; ws.send(Buffer.concat([Buffer.from([id]), f.jpg])); }
    } catch (e) {
      // Np. zablokowany komputer albo okno zgody Windows: próbujemy dalej, aż obraz wróci
      if (!on()) break;
      if (e.message !== error) { error = e.message; ws.send(JSON.stringify({ type: 'watch', id, screens, error })); }
      seen = 0;
      await sleep(retry);
      continue;
    }
    await sleep(Math.max(0, pause - (Date.now() - start)));
  }
}
