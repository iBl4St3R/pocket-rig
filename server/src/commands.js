// Szybkie komendy: rozpoznawane bez Claude, więc natychmiastowe i bez zużycia limitu.
// Gdy nie ma pewności, zwracamy null i polecenie trafia do Claude.
// "czy możesz mi otworzyć Discorda na komputerze" -> "otworz discorda"
const POLITE = /^(?:(?:hej|ej|dobra|ok|okej|prosze|teraz|a teraz|czy|mozesz|moglbys|moglabys|mozna|chce|chcialbym|chcialabym|zebys|sprobuj|mi) )+/;
const VERBS = [[/^(odpalic|odpalil|odpalila|odpalaj)\b/, 'odpal'], [/^(uruchomic|uruchomil|uruchomila)\b/, 'uruchom'], [/^(wlaczyc|wlaczyl|wlaczyla)\b/, 'wlacz'], [/^(otworzyc|otworzyl|otworzyla|otwieraj)\b/, 'otworz'], [/^(wejsc|wszedl|weszla)\b/, 'wejdz'], [/^(pokazac|pokazal|pokazala)\b/, 'pokaz'], [/^(wyszukac|poszukaj|szukaj|wygoogluj|zgoogluj)\b/, 'wyszukaj']];
export function simplify(t) {
  let s = t.replace(POLITE, '').replace(/ (prosze|w tym momencie|na (moim )?(komputerze|kompie|pececie))$/, '').replace(/^(\w+) (?:mi )?(?:na (?:moim )?(?:komputerze|kompie|pececie) )?/, '$1 ');
  for (const [re, v] of VERBS) s = s.replace(re, v);
  return s;
}
export const norm = (s) => s.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

export function similarity(a, b) {
  if (a === b) return 1;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

const SECTIONS = [
  ['bugs', 'bugi', /\b(bug|bugi|bugow|bugach|bledy|bledow)\b/],
  ['posts', 'posty', /\b(posty|postow|komentarze|komentarzy)\b/],
  ['files', 'pliki', /\b(pliki|plikow|files)\b/],
  ['description', 'opis', /\b(opis|opisu)\b/],
];
const FILLER = new Set('prosze mi na do w we z sekcje sekcja sekcji zakladke zakladka strone strona stronie internetowa gre gra program aplikacje aplikacja teraz moda mod modzie tam'.split(' '));
const OPEN = /^(?:a teraz |teraz |prosze )?(odpal|uruchom|wlacz|otworz|wejdz|przejdz|pokaz)\b ?(.*)$/;

function findAlias(text, entries) {
  const words = text.split(' ');
  let best = null;
  for (const [name, e] of entries) {
    for (const alias of [name, ...e.aliases].map(norm)) {
      const n = alias.split(' ').length;
      for (let i = 0; i + n <= words.length; i++) {
        const score = similarity(words.slice(i, i + n).join(' '), alias);
        const need = alias.length <= 4 ? 1 : 0.8;
        if (score >= need && (!best || score > best.score || (score === best.score && alias.length > best.alias.length))) best = { name, ...e, score, alias, at: i, n };
      }
    }
  }
  if (best) best.rest = words.filter((_, i) => i < best.at || i >= best.at + best.n).join(' ');
  return best;
}
const leftovers = (text) => text.split(' ').filter((w) => w && !FILLER.has(w));

export function matchApp(query, apps) {
  const q = leftovers(query).join(' ');
  if (q.length < 2) return null;
  const scored = apps.map((app) => {
    const name = norm(app.name);
    if (name === q) return { app, score: 2 };
    const names = name.split(' ');
    const parts = q.split(' ').map((w) => Math.max(...names.map((n) => /^\d+$/.test(w) ? Number(w === n) : similarity(w, n))));
    if (Math.min(...parts) < 0.74) return { app, score: 0 };
    return { app, score: parts.reduce((a, b) => a + b, 0) / parts.length * 0.8 + 0.2 * Math.min(1, q.length / name.length) };
  }).filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  if (!scored.length || scored[0].score < 0.75) return null;
  if (scored[1] && scored[0].score - scored[1].score < 0.04) return null; // niejednoznaczne: niech dopyta Claude
  return scored[0].app;
}

// ---- Klawiatura i okna
const KEY_WORDS = [[/^enter$/, 'enter'], [/^(escape|eskejp|esc)$/, 'escape'], [/^(tab|tabulator)$/, 'tab'], [/^(spacje|spacja)$/, 'space'], [/^(backspace|bekspejs)$/, 'backspace']];
const PHRASES = [[/^przewin( strone)?( w)? dol$/, 'page_down'], [/^przewin( strone)?( w| do)? (gore|gory)$/, 'page_up'], [/^(odswiez|odswiez strone)$/, 'refresh'], [/^(nowa karta|otworz nowa karte)$/, 'new_tab'], [/^(wstecz|poprzednia strona|cofnij strone)$/, 'back']];
function parseKey(t) {
  const phrase = PHRASES.find(([re]) => re.test(t));
  if (phrase) return phrase[1];
  const m = /^(?:nacisnij|wcisnij|kliknij|daj) (.+)$/.exec(t);
  return KEY_WORDS.find(([re]) => re.test(m ? m[1] : t === 'enter' ? t : ''))?.[1] ?? null;
}
// Co zrobić z wypowiedzią w trybie dyktowania
// "voice to text"; rozpoznawanie mowy pisze to też jako "wojsko tekst", "voice to tekst", "głos na tekst"
const VOICE = '(voice|vois|boys|bojs|voj\\w*|wojs\\w*|glos\\w*|mow[aey])( (to|na|do|w|tu))? (tekst|text)\\w*';
const VOICE_ON = new RegExp(`^(\\w+ ){0,4}?${VOICE}$`);
const VOICE_ANY = /^(\w+ ){0,3}?(uruchom|wlacz|odpal)( tryb)? \w+ (to|tu|na) (tekst|text)$/; // po "uruchom" pierwsze słowo może być dowolnie przekręcone
const VOICE_OFF = new RegExp(`^(anuluj|(wylacz|anuluj|zakoncz|koniec) (tlumacz\\w*|glos na angielski)|(\\w+ ){0,2}?(wylacz|anuluj|zakoncz|koniec|zatrzymaj|stop)( \\w+)? ${VOICE})$`);
// "głos na angielski", "voice to english", "tłumacz na angielski"
export const startsVoiceEnglish = (raw) => { const t = norm(raw); return t.split(' ').length <= 9 && !/\b(nie|wylacz|anuluj|jak|co|czy)\b/.test(t) && (/^(\w+ ){0,4}?(voice|vois|boys|glos\w*|mow[aey]|dyktowanie)( \w+){0,3} (angielski|angielsku|english)$/.test(t) || /^(\w+ ){0,2}?(tlumacz|tlumaczenie)( \w+){0,2} na angielski$/.test(t)); };
export const startsVoiceText = (raw) => { const t = norm(raw); return (VOICE_ON.test(t) || VOICE_ANY.test(t)) && !/\b(nie|wylacz|anuluj|zakoncz|koniec|zatrzymaj|stop|jak|co|czy|czym|opcja|opcje)\b/.test(t); };
export const endsVoiceText = (raw) => VOICE_OFF.test(norm(raw)) || parseDictation(raw).kind === 'end';
export function parseDictation(raw) {
  const t = norm(raw);
  if (/^(koniec|stop|zakoncz|wylacz|przestan)( dyktowania| dyktowanie| dyktowac| pisania)$/.test(t)) return { kind: 'end' };
  if (/^(teraz )?mowie( teraz)? do (ciebie|claude|klod\w*|klaudi\w*|agenta|asystenta)$/.test(t)) return { kind: 'end' };
  if (/^(wyslij|enter|wyslij wiadomosc|nacisnij enter|wcisnij enter)$/.test(t)) return { kind: 'key', key: 'enter' };
  if (/^(nowa linia|nowy wiersz|od nowej linii)$/.test(t)) return { kind: 'key', key: 'new_line' };
  if (/^(skasuj|usun|cofnij)( to| ostatnie| ostatni tekst)?$/.test(t)) return { kind: 'erase' };
  const key = parseKey(t);
  return key ? { kind: 'key', key } : { kind: 'text', text: raw.trim() };
}
const BROWSERS = /^(vivaldi|chrome|firefox|msedge|brave|opera)$/i;
export function matchWindow(query, windows) {
  const q = norm(query).split(' ').filter((w) => w && !FILLER.has(w));
  if (!q.length) return null;
  if (/^(przegladar|internet)/.test(q[0])) return windows.find((w) => BROWSERS.test(w.program || '')) ?? null;
  const same = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return (i >= 5 && b.length - i <= 1) || similarity(a, b) >= 0.74; };
  const all = (text) => { const names = norm(text || '').split(' '); return q.every((w) => names.some((n) => same(w, n))); };
  return windows.find((w) => all(w.program)) ?? windows.find((w) => all(w.title)) ?? null; // lista jest od okna na wierzchu
}

// Wybór rozmówcy: { to: null } = asystent, { to: agent } = bezpośrednio z sesją na PC
export function parseMode(raw, agents) {
  const t = simplify(norm(raw));
  if (/^(wroc|przelacz( mnie| sie)?|rozmawiaj|chce rozmawiac|tryb)( do| na| z)? (asystent\w*|haiku)$/.test(t)) return { to: null };
  const m = /^(?:rozmawiaj|rozmawiac|pogadaj|polacz(?: mnie)?|przelacz(?: mnie| sie)?|tryb)(?: bezposrednio)?(?: z| na| do)? agent\w*(?: (.+))?$/.exec(t);
  if (!m) return null;
  if (!m[1]) return agents.length === 1 ? { to: agents[0] } : { ask: true };
  const scored = agents.map((a) => {
    const names = norm(a.name + ' ' + a.folder).split(' ');
    const parts = m[1].split(' ').filter((w) => w.length > 1).map((w) => Math.max(...names.map((n) => similarity(w, n))));
    return { a, score: parts.length ? parts.reduce((x, y) => x + y, 0) / parts.length : 0 };
  }).sort((x, y) => y.score - x.score);
  return scored[0]?.score >= 0.7 && scored[0].score - (scored[1]?.score ?? 0) > 0.1 ? { to: scored[0].a } : { ask: true };
}
export function parse(raw, { config, apps, lastMod }) {
  const t = simplify(norm(raw));
  const words = t.split(' ').length;
  if (/^(prosze )?((zrob|wykonaj|daj) )?(clear|klir|klir|nowa rozmowa|nowa rozmowe|nowa sesja|wyczysc (rozmowe|sesje|czat)|zacznij nowa (rozmowe|sesje))$/.test(t)) return { kind: 'new' };
  // Zapytanie bierzemy z oryginału, żeby zachować polskie znaki.
  const search = /(?:wyszukaj|wyszukać|poszukaj|wygoogluj|zgoogluj)\s+(?:mi\s+)?(?:(?:na (?:moim )?(?:komputerze|kompie)|w (?:google|googlach|internecie|przeglądarce))\s+)*(.+)$/iu.exec(raw.trim());
  if (search && t.startsWith('wyszukaj') && !/ (a potem|a nastepnie|i (powiedz|sprawdz|przeczytaj|wyslij|napisz)) /.test(t) && !/\b(plik|pliku|plikach|repo|kodzie|folderze)\b/.test(t)) return { kind: 'search', text: search[1].replace(/\s+(w (google|internecie|przeglądarce)|na (moim )?(komputerze|kompie))?[.?!]*$/iu, '').replace(/[.?!]+$/, '') };
  const MEDIA = [[/^(glosniej|podglosnij|zrob glosniej)( muzyke| dzwiek)?$/, 'up', 5], [/^(ciszej|scisz|przycisz|zrob ciszej)( muzyke| dzwiek)?$/, 'down', 5], [/^((wycisz|odcisz) (dzwiek|komputer|komputera|kompa|pc)|(wylacz|wlacz) dzwiek)$/, 'mute', 1], [/^(pauza|zapauzuj|zatrzymaj (muzyke|film)|wznow( muzyke| film)?)$/, 'play_pause', 1], [/^(nastepna|nastepny)( piosenka| utwor)?$/, 'next', 1], [/^(poprzednia|poprzedni)( piosenka| utwor)?$/, 'previous', 1]];
  const dictate = /^(?:(?:zacznij|wlacz) )?(?:dyktuje|dyktuj|dyktowanie|dyktowac|tryb dyktowania|wpisuj)(?: teraz)?(?: tekst)?(?: (?:na|do|w) (.+))?$/.exec(t);
  if (dictate) return { kind: 'dictate', target: dictate[1] ?? null };
  // "dobra, dyktuj dalej, mam jeszcze coś", "zaraz będę ci dyktować": wracamy do ostatniego okna dyktowania
  if (!needsControl(raw) && !/\b(jak|czemu|dlaczego|nie|czy)\b/.test(t) && (/^(\w+ ){0,3}?(dyktuj|dyktujemy|wznow dyktowanie|wlacz dyktowanie)\b/.test(t) || /\bbede( \w+)? (dyktowac|dyktowal|dyktowala)\b/.test(t))) return { kind: 'dictate', target: null, resume: true };
  const typed = /^\s*(?:proszę\s+)?wpisz\s+(?:mi\s+)?(?:tekst\s+)?(.+)$/isu.exec(raw);
  if (typed) return { kind: 'type', text: typed[1].trim() };
  const sw = /^przelacz(?: sie| mnie)? (?:na|do) (?:okno )?(.+)$/.exec(t);
  if (sw && !/^(agent|asystent)/.test(sw[1])) return { kind: 'focus', query: sw[1] };
  const pressed = parseKey(t);
  if (pressed) return { kind: 'key', key: pressed };
  const site0 = /^\s*(?:proszę\s+)?(?:wejdź|otwórz|odpal|przejdź|włącz)\s+(?:mi\s+)?(?:(?:na|do)\s+)?(?:stron[aęy]\s+)?(?:internetową\s+)?((?:[a-z0-9-]+\.)+(?:pl|com|net|org|eu|io|dev|gg|tv|ai|info|me|app)(?:\/\S*)?)[.!]?$/iu.exec(raw.replace(/\s+kropka\s+/giu, '.'));
  if (site0) return { kind: 'url', name: site0[1], url: 'https://' + site0[1] };
  if (/\b(karta graficzna|karte graficzna|karty graficznej|gpu|grafika)\b/.test(t) && /\b(co|ile|jak|dlaczego|czemu|obciaz\w*|zuzy\w*|mocno|dzieje|robi)\b/.test(t) && !/\b(kup|cena|kosztuje|wyszukaj|napisz)\b/.test(t)) return { kind: 'gpu' };
  const media = MEDIA.find(([re]) => re.test(t));
  if (media) return { kind: 'media', key: media[1], times: media[2] };
  if (/^(pokaz pulpit|(zminimalizuj|schowaj) (wszystko|wszystkie okna))$/.test(t)) return { kind: 'desktop' };
  if (/^(odpal|uruchom|wlacz|otworz) (przegladarke|przegladarka|internet)$/.test(t)) return { kind: 'browser' };
  if (words <= 8) {
    if (/\b(limit|limitu|limity|usage|jusydz)\b/.test(t) && !OPEN.test(t.replace(/^pokaz /, ''))) return { kind: 'usage' };
    if (/\b(ile|jakie|jaki|stan|pokaz)\b.*\b(ram|ramu|pamieci|procesor|procesora|cpu)\b/.test(t) && !/\b(co|kto|ktory|proces|procesy|program|zjada)\b/.test(t)) return { kind: 'stats' };
    if (/\b(jacy|ilu|lista|liste|pokaz)\b.*\b(agenci|agentow)\b/.test(t) && !/\b(robia|robi|zrobili)\b/.test(t)) return { kind: 'agents' };
    if (/\b(nowe|ostatnie|dzisiejsze)\b.*\b(komity|commity|komitow|commitow|comity)\b/.test(t)) return { kind: 'commits' };
    if (/^(pokaz|zrob|wyslij|daj|przeslij)?( mi)? ?(screen|screena|screenshot|skrin|skrina|zrzut|ekran|monitor)\b/.test(t)) {
      if (/\b(okna|okno|aktywne|aktywnego)\b/.test(t)) return { kind: 'shot', target: 'active' };
      if (/\b(wszystkie|wszystkich|calosc)\b/.test(t)) return { kind: 'shot', target: 'all' };
      const n = /\b(\d)\b/.exec(t)?.[1] || (/\b(drugi|drugiego|dwa)\b/.test(t) ? '2' : /\b(trzeci|trzeciego|trzy)\b/.test(t) ? '3' : '1');
      if (words <= 5) return { kind: 'shot', target: n };
    }
  }
  const m = OPEN.exec(t);
  if (!m || !m[2]) return null;
  let rest = m[2];
  const section = SECTIONS.find(([, , re]) => re.test(rest));
  if (section) rest = rest.replace(section[2], ' ').replace(/\s+/g, ' ').trim();

  const nexus = findAlias(rest, Object.entries(config.sites).filter(([n]) => n === 'Nexus'));
  const mod = findAlias(nexus ? nexus.rest : rest, Object.entries(config.mods));
  const modUrl = (x, s) => ({ kind: 'url', mod: x.name, name: x.name + (s ? ', ' + s[1] : ''), url: `https://www.nexusmods.com/${config.nexusGame}/mods/${x.id}${s ? '?tab=' + s[0] : ''}` });
  // Sam mod bez słowa "nexus" i bez sekcji ("odpal framework") nie wystarcza.
  if (mod && (nexus || section) && !leftovers(mod.rest).length) return modUrl(mod, section);
  if (section && !leftovers(rest).length && lastMod && config.mods[lastMod]) return modUrl({ name: lastMod, ...config.mods[lastMod] }, section);
  if (section) return null;

  const isLaunch = /^(odpal|uruchom|wlacz)$/.test(m[1]);
  const site = findAlias(rest, Object.entries(config.sites));
  if (site && !leftovers(site.rest).length) return { kind: 'url', name: site.name, url: site.url };
  if (isLaunch || m[1] === 'otworz') {
    const app = matchApp(rest, apps);
    if (app) return { kind: 'app', app };
  }
  return null;
}

// Polecenia wymagające klikania w programach: "napisz na Discordzie do Sepha...", "przejmij sterowanie i..."
export function needsControl(raw) {
  const t = simplify(norm(raw));
  if (/\bagent\w*\b/.test(t)) return false;
  return /^(przejmij|wez) (kontrole|sterowanie|stery)\b/.test(t)
    || /^(?!nie )(\w+ ){0,5}?(napisz|odpisz|wyslij|znajdz|kliknij|zaznacz|wejdz|przejdz|otworz|pokaz|wpisz)\b.*\b(discord\w*|steam\w*|przegladar\w*|messenger\w*|whatsapp\w*|vivaldi\w*|stronie|kompie|komputerze|rozmow\w*|czat\w*|grupie|grupe)\b/.test(t);
}
// Ciąg dalszy rozmowy na czacie: "okej działa, napisz to...", "odpisz mu, że..." (liczy się tylko krótko po sterowaniu)
export const continuesChat = (raw) => { const t = norm(raw); return !/\bagen(t|ta|towi|cie)\b/.test(t.split(' ').slice(0, 6).join(' ')) && /\b(napisz|odpisz|dopisz)\b/.test(t.split(' ').slice(0, 10).join(' ')); };
