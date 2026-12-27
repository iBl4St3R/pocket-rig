// Pobrania modów użytkownika z publicznego API Nexusa: bez klucza, bez przeglądarki i bez AI.
import { config, readData, writeData } from './config.js';

const FILE = 'mods.json'; // { counts, gained, total, at }: ostatni stan i ostatni przyrost
const QUERY = 'query($f:ModsFilter){mods(filter:$f,count:100){nodes{modId name downloads game{domainName}}}}';

/** Lista modów autora ze wszystkich gier: [{ id: "gra/numer", name, downloads }] */
export async function fetchMods() {
  if (process.env.POCKET_RIG_MODS) return JSON.parse(process.env.POCKET_RIG_MODS); // testy nie pytają Nexusa
  if (!config.nexusUser) throw new Error('brak numeru konta Nexus (nexusUser) w config.json');
  const res = await fetch('https://api.nexusmods.com/v2/graphql', {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ query: QUERY, variables: { f: { uploaderId: [{ value: String(config.nexusUser), op: 'EQUALS' }] } } }),
  }).catch(() => { throw new Error('Nexus nie odpowiada'); });
  const nodes = (await res.json().catch(() => null))?.data?.mods?.nodes;
  if (!res.ok || !nodes?.length) throw new Error('Nexus nie podał listy modów');
  return nodes.map((m) => ({ id: `${m.game.domainName}/${m.modId}`, name: m.name, downloads: m.downloads }));
}

/** Porównuje z poprzednim stanem. Bez nowych pobrań zostaje ostatni przyrost, żeby lista dalej go pokazywała. */
export function compare(old, mods) {
  const counts = { ...old?.counts };
  const gained = {};
  let fresh = 0;
  for (const m of mods) {
    const n = old ? Math.max(0, m.downloads - (counts[m.id] ?? 0)) : 0; // pierwsze sprawdzenie tylko zapamiętuje
    if (n) { gained[m.id] = n; fresh += n; }
    counts[m.id] = Math.max(m.downloads, counts[m.id] ?? 0); // chwilowy spadek na Nexusie nie policzy się potem drugi raz
  }
  return { fresh, first: !old, total: mods.reduce((s, m) => s + m.downloads, 0), state: { counts, gained: fresh ? gained : old?.gained ?? {}, at: Date.now() } };
}

const byDownloads = (mods) => [...mods].sort((a, b) => b.downloads - a.downloads);
export const rows = (mods, gained) => byDownloads(mods).map((m) => `${m.name}: ${m.downloads}${gained[m.id] ? ` (+${gained[m.id]})` : ''}`);

export function summary({ fresh, first, total, state }, mods) {
  if (first) return `Zapamiętałem stan pobrań. Wszystkie mody mają razem ${total}. Od teraz liczę nowe.`;
  if (!fresh) return `Nie ma nowych pobrań. Razem: ${total}.`;
  const top = mods.filter((m) => state.gained[m.id]).sort((a, b) => state.gained[b.id] - state.gained[a.id]).slice(0, 3);
  return `Nowe pobrania od ostatniego sprawdzenia: ${fresh}. Najwięcej: ${top.map((m) => `${m.name} ${state.gained[m.id]}`).join(', ')}. Razem: ${total}.`;
}

let last = []; // ostatnio pokazana lista, do otwierania stron
let queue = Promise.resolve(); // dwa sprawdzenia naraz policzyłyby te same pobrania dwa razy
/** canSave: false, gdy telefon zdążył się rozłączyć; wtedy nowe pobrania poczekają na następne wejście */
export function checkMods(canSave = () => true) {
  const job = queue.then(async () => {
    const mods = await fetchMods();
    const r = compare(readData(FILE, null), mods);
    if (!canSave()) return null;
    writeData(FILE, r.state);
    last = mods;
    return { ...r, text: summary(r, mods), rows: rows(mods, r.state.gained) };
  });
  queue = job.catch(() => {});
  return job;
}
/** Wiersz listy z telefonu -> strona moda */
export function modPage(row) {
  const m = last.find((x) => row.startsWith(`${x.name}: `));
  if (!m) throw new Error('nie znam tego moda, otwórz listę jeszcze raz');
  const [game, id] = m.id.split('/');
  return { kind: 'url', name: m.name, url: `https://www.nexusmods.com/${game}/mods/${id}` };
}

// t: tekst po simplify
export const asksForMods = (t) => /^(?:(?:pokaz|otworz|sprawdz|wyswietl|wlacz) )?(?:(?:liste|karte|status|stan|statystyki) )?(?:moje|moich|wszystkie moje|wszystkich moich)?(?: ?(?:mody|modow))$/.test(t) && t !== 'modow'
  || /^(?:(?:pokaz|sprawdz|powiedz|podaj) )?(?:ile (?:jest |mam |bylo |przybylo |doszlo )?|liczbe |liczba )?(?:nowych |nowe |moje |moich )*(?:pobran|pobrania|sciagniec|sciagniecia)(?: (?:mam|jest|bylo|przybylo|doszlo))?(?: (?:maja |na |w |we )?(?:moje |moich |wszystkich |wszystkie )*(?:mody|modow|modach|nexusie))?$/.test(t);
