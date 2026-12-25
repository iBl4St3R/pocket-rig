// Czy da się rozmawiać z Claude. Bez tego Claude Code ponawia próby minutami, a telefon czeka w ciszy.
import net from 'node:net';

const [host, port] = (process.env.POCKET_RIG_AI_HOST || 'api.anthropic.com:443').split(':');
let okUntil = 0;
export async function requireAi() {
  // Przy serwerze proxy bezpośrednie połączenie nic nie mówi, więc wtedy nie sprawdzamy
  if (Date.now() < okUntil || (!process.env.POCKET_RIG_AI_HOST && (process.env.HTTPS_PROXY || process.env.https_proxy))) return;
  const ok = await new Promise((resolve) => {
    const s = net.connect({ host, port: Number(port) });
    const end = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(3000, () => end(false));
    s.on('connect', () => end(true)).on('error', () => end(false));
  });
  if (!ok) throw new Error(OFFLINE);
  okUntil = Date.now() + 10_000;
}
export const OFFLINE = 'Nie ma połączenia z Claude, pewnie brak internetu. Programy, makra, Pilot, zrzuty i głos na tekst działają dalej.';
// Angielskie błędy Claude Code na zrozumiałe zdania
export function explain(message) {
  const m = String(message);
  if (m === OFFLINE) return m;
  if (/hit your .*limit|usage limit|limit reached|rate.?limit|out of .*usage/i.test(m)) return `Limit subskrypcji Claude jest wyczerpany. ${/resets?[^.\n]*/i.exec(m)?.[0].replace(/^resets?/i, 'Odnowi się:') ?? ''} Funkcje bez AI działają dalej.`.replace(/\s+/g, ' ');
  if (/\/login|not logged in|log ?in again|authenticat|oauth|unauthorized|subscription|\b40[13]\b/i.test(m)) return 'Claude nie ma dostępu do konta. Sprawdź subskrypcję i zaloguj się w Claude Code na komputerze poleceniem /login. Funkcje bez AI działają dalej.';
  if (/ENOTFOUND|ECONN|ETIMEDOUT|fetch failed|network|connection error|unable to connect/i.test(m)) return OFFLINE;
  return 'Claude nie odpowiedział: ' + m;
}
