// Narzędzia bez AI: YouTube, wycinki ekranu, edycja, przewijanie i własne polecenia użytkownika.
import { norm, simplify, similarity } from './commands.js';
import { readData, writeData } from './config.js';

// ---- YouTube. Zapytanie bierzemy z oryginału, żeby zachować polskie znaki.
const LEAD = /^(?:(?:hej|dobra|ok|okej|proszę|teraz|a|czy|możesz|mógłbyś|mogłabyś|chcę|chciałbym|chciałabym|żebyś|mi)[,\s]+)+/iu;
const YT = '(?:youtube|youtubie|youtuba|youtub|jutubie|jutuba|jutub|yt)';
const VERB = '(odpal|odpalić|odpalił|odpaliła|puść|puścić|puścił|puściła|włącz|włączyć|włączył|włączyła|zagraj|odtwórz|odtworzyć|pokaż|pokazać|otwórz|wyszukaj|wyszukać|poszukaj|znajdź|znaleźć)';
const YT_FORMS = [
  new RegExp(`^(?:wejdź|otwórz|odpal|włącz)\\s+(?:mi\\s+)?(?:na\\s+)?${YT}\\s+i\\s+${VERB}\\s+(?:mi\\s+|tam\\s+)*(.+)$`, 'iu'),
  new RegExp(`^${VERB}\\s+(?:mi\\s+)?(?:na|w)\\s+${YT}\\s+(.+)$`, 'iu'),
  new RegExp(`^${VERB}\\s+(?:mi\\s+)?(.+?)\\s+(?:na|w|z)\\s+${YT}$`, 'iu'),
];
export const youtubeUrl = (text) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(text);
function youtube(raw, t) {
  if (/\b(nie|powiedz|sprawdz|przeczytaj|napisz|wyslij|kliknij|subskrypcj\w*|histori\w*|moj\w*)\b|\ba (potem|nastepnie)\b/.test(t)) return null;
  const s = raw.trim().replace(LEAD, '').replace(/[.!?]+$/, '').replace(/\s+na\s+(?:moim\s+)?(?:komputerze|kompie)$/iu, '');
  const m = YT_FORMS.map((re) => re.exec(s)).find(Boolean);
  if (!m) return null;
  // "puść ..." i jeden film: odtwarza pierwszy wynik; "filmy ..." i "wyszukaj ...": pokazuje listę
  const first = /^(?:(?:jakiś|pierwszy|jeden)\s+)?(?:film|filmik|teledysk)(?=\s)/iu.test(m[2]);
  const play = /^(puść|puści|zagraj|odtw)/iu.test(m[1]) || (first && !/^(wyszuk|poszuk|zna)/iu.test(m[1]));
  const text = m[2].replace(/^(?:(?:jakiś|jakieś|pierwszy|jeden)\s+)?(?:film|filmy|filmik|filmiki)\s+(?:(?:z|ze|o)\s+)?/iu, '').replace(/(^|\s)typu\s+/giu, '$1').trim();
  return text.length < 2 ? null : play ? { kind: 'youtube', text } : { kind: 'url', name: 'YouTube, ' + text, url: youtubeUrl(text) };
}
export const firstVideo = (html) => /"videoRenderer":\{"videoId":"([\w-]{11})"/.exec(html)?.[1] ?? null;
/** Adres pierwszego filmu; null = nie udało się go odczytać */
export async function findVideo(text) {
  try {
    const r = await fetch(youtubeUrl(text), { headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'pl', cookie: 'SOCS=CAI' }, signal: AbortSignal.timeout(6000) });
    const id = firstVideo(await r.text());
    return id && 'https://www.youtube.com/watch?v=' + id;
  } catch { return null; }
}

// ---- Wycinki ekranu do schowka albo do pliku. Każde słowo musi być znane, inaczej to nie jest to polecenie.
const SHOT = /^(zrzut|zrzutu|screen|screena|screenshot|skrin|skrina|ekran|ekranu|okno|okna|monitor|monitora|wycinek|fragment|polowe|polowa|srodek)$/;
const SHOT_EXTRA = /^(caly|calego|cale|aktywne|aktywnego|tego|to|ten|pierwszy|pierwszego|drugi|drugiego|trzeci|trzeciego|[1-9]|lewa|lewej|prawa|prawej|gorna|gornej|dolna|dolnej|przy|pod|wokol|kursora|kursorze|kursorem|myszki|myszce|myszka|do|na|w|jako|z|schowka|pliku|plik|dysk|dysku)$/;
function shot(t) {
  const m = /^(skopiuj|kopiuj|zapisz) (.+)$/.exec(t);
  const words = m?.[2].split(' ') ?? [];
  if (!words.some((w) => SHOT.test(w)) || !words.every((w) => SHOT.test(w) || SHOT_EXTRA.test(w))) return null;
  const has = (re) => words.some((w) => re.test(w));
  const region = has(/^(kursor|mysz)/) ? 'cursor' : has(/^lew/) ? 'left' : has(/^praw/) ? 'right' : has(/^gorn/) ? 'top' : has(/^doln/) ? 'bottom' : has(/^srodek$/) ? 'center' : 'full';
  if (region === 'full' && has(/^(wycinek|fragment|polow)/)) return null; // nie wiadomo, który
  const target = has(/^okn/) ? 'active' : has(/^(2|drugi)/) ? '2' : has(/^(3|trzeci)/) ? '3' : words.find((w) => /^[1-9]$/.test(w)) ?? '1';
  return { kind: 'clip', save: m[1] === 'zapisz' || has(/^(plik|dysk)/), target, region };
}

// ---- Edycja i przewijanie. Samo "cofnij" albo "zapisz" bywa poleceniem dla agenta, więc tu ich nie ma.
const EDIT = [
  [/^(skopiuj|kopiuj)( to)? (zaznaczon\w+|zaznaczenie)( tekst)?$|^ctrl c$/, 'copy'], [/^wytnij( to)? (zaznaczon\w+|zaznaczenie)( tekst)?$|^ctrl x$/, 'cut'],
  [/^wklej( to| tekst| tutaj| tu| ze schowka| zdjecie| zrzut)?$|^ctrl v$/, 'paste'], [/^zaznacz (wszystko|caly tekst)$|^ctrl a$/, 'select_all'],
  [/^cofnij (pisanie|wpisany tekst|ostatnie pisanie)$|^ctrl z$/, 'undo'], [/^zapisz (ten )?(plik|dokument)$|^ctrl s$/, 'save'],
];
const COUNT = { dwa: 2, trzy: 3, cztery: 4, piec: 5 };
function scroll(t) {
  const m = /^(?:przewin|scrolluj|skroluj|zjedz|przescrolluj|przeskroluj)(?: strone)? (.+)$/.exec(t);
  if (!m) return null;
  const w = /^(?:(troche|kawalek|mocno|daleko|(?:[2-9]|dwa|trzy|cztery|piec) razy) )?(?:(na sam\w*|na) )?(?:w |do )?(dol|gore|gory|dolu|nizej|wyzej|koniec|konca|poczatek|poczatku)(?: (troche|kawalek|mocno|daleko|(?:[2-9]|dwa|trzy|cztery|piec) razy))?$/.exec(m[1]);
  if (!w) return null;
  const down = /^(dol|dolu|nizej|kon)/.test(w[3]);
  if (w[2] || /^(kon|pocz)/.test(w[3])) return { kind: 'key', key: down ? 'end' : 'home', times: 1 };
  const how = w[1] ?? w[4] ?? '';
  if (/^(troche|kawalek)/.test(how)) return { kind: 'key', key: down ? 'down' : 'up', times: 6 };
  const n = how.split(' ')[0];
  return { kind: 'key', key: down ? 'page_down' : 'page_up', times: /^(mocno|daleko)$/.test(n) ? 4 : COUNT[n] ?? (Number(n) || 1) };
}

export function toolStep(raw) {
  const t = simplify(norm(raw));
  const edit = EDIT.find(([re]) => re.test(t));
  if (edit) return { kind: 'edit', key: edit[1] };
  const find = /^(?:proszę\s+)?(?:znajdź|wyszukaj|poszukaj)\s+(?:mi\s+)?na\s+(?:tej\s+)?stronie\s+(?:słow[ao]\s+|tekst\s+)?(.+?)[.!?]*$/iu.exec(raw.trim());
  if (find && !/ i (powiedz|kliknij|przeczytaj|otworz|napisz|sprawdz) /.test(` ${t} `)) return { kind: 'find', text: find[1] };
  return shot(t) ?? scroll(t) ?? youtube(raw, t);
}

// ---- Własne polecenia: "zapamiętaj, że gdy powiem tryb pracy, to otwórz discorda, potem głośniej"
const FILE = 'commands.json';
const key = (s) => simplify(norm(s));
export function commands() { const l = readData(FILE, []); return Array.isArray(l) ? l.filter((c) => typeof c?.phrase === 'string' && typeof c?.text === 'string') : []; }
export function parseTeach(raw) {
  const m = /^(?:(?:proszę|naucz się|zapamiętaj)[,:]?\s+)+(?:że\s+)?(?:gdy|kiedy|jak|jeśli|jeżeli)\s+powiem[,:]?\s+(.+?)[,:]?\s+(?:to|wtedy)\s+(.+?)[.!]*$/iu.exec(raw.trim());
  return m && { phrase: m[1], text: m[2] };
}
export function parseForget(raw) { return /^(?:zapomnij|usuń|skasuj)\s+(?:moje\s+)?polecenie\s+(.+?)[.!]*$/iu.exec(raw.trim())?.[1] ?? null; }
export const asksForList = (raw) => /^(pokaz |wymien |przeczytaj )?(jakie )?(lista |liste )?(znasz )?(moje |moich |wlasne |wlasnych )(polecenia|polecen)$/.test(norm(raw));
/** plan: funkcja sprawdzająca, czy program zna wszystkie kroki */
export function saveCommand(phrase, text, plan) {
  const k = key(phrase);
  if (k.length < 5 || k.length > 60) throw new Error('nazwa polecenia musi mieć od 5 do 60 liter');
  if (plan(phrase)) throw new Error(`„${phrase}” to już polecenie programu, wybierz inną nazwę`);
  if (!plan(text)) throw new Error('program nie zna tych kroków');
  const list = commands().filter((c) => key(c.phrase) !== k);
  if (list.length >= 200) throw new Error('jest już 200 własnych poleceń');
  writeData(FILE, [...list, { phrase, text }]);
}
export function forgetCommand(phrase) {
  const list = commands(), left = list.filter((c) => key(c.phrase) !== key(phrase));
  if (left.length === list.length) return false;
  writeData(FILE, left);
  return true;
}
export function findCommand(raw, list = commands()) {
  const k = key(raw);
  return list.find((c) => key(c.phrase) === k) ?? (k.length >= 8 ? list.find((c) => similarity(key(c.phrase), k) >= 0.9) : null) ?? null;
}
