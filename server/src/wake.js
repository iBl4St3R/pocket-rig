// Budzik "Wakeup": telefon czeka w tle na koniec pracy wybranego agenta.
// Osobne połączenie /wake, żeby nie zabierało wiadomości przeznaczonych dla otwartej apki.
const QUIET_MS = 10_000; // między turami agent bywa wolny przez chwilę, to jeszcze nie koniec

/** Jeden krok obserwacji. Zwraca 'busy', 'idle' albo raz 'done'. */
export function step(w, status, now) {
  if (status === 'busy') { w.worked = true; w.freeSince = null; return 'busy'; }
  if (!w.worked) return 'idle';
  w.freeSince ??= now;
  if (now - w.freeSince < QUIET_MS) return 'busy';
  w.worked = false; w.freeSince = null;
  return 'done';
}
const wakers = new Map(); // połączenie -> { id, worked, freeSince, sent }
export const wakeCount = () => wakers.size;
export const wakeSockets = () => wakers.keys();
/** url: /wake?id=SESJA&worked=1 (worked: telefon już wie, że agent pracował, np. po zerwaniu Wi-Fi) */
export function addWaker(ws, url) {
  const q = new URL(url, 'https://x').searchParams;
  wakers.set(ws, { id: q.get('id') || '', worked: q.get('worked') === '1', freeSince: null, sent: '' });
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('close', () => wakers.delete(ws));
}
/** background(agent): czy mimo wolnej sesji działa jeszcze shell albo podagent. Dopiero bez nich agent naprawdę skończył. */
export async function tickWakers(agents, background = async () => false, now = Date.now()) {
  for (const [ws, w] of [...wakers]) {
    const a = agents.find((x) => x.id === w.id);
    let status = a?.status ?? 'closed';
    if (status !== 'busy' && status !== 'closed' && await background(a)) status = 'busy';
    if (!wakers.has(ws)) continue;
    const state = step(w, status, now);
    if (state !== w.sent) ws.send(JSON.stringify({ type: 'wake', state, name: a?.folder || a?.name || '', closed: !a || a.status === 'closed' }));
    w.sent = state;
  }
}
