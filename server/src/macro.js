// Makra wykonywane przez sam program, bez Claude i bez zużywania limitu.
import fs from 'node:fs';
import path from 'node:path';
import { parse, norm, simplify, matchApp, startsVoiceText, startsVoiceEnglish } from './commands.js';
import { toolStep } from './tools.js';
import { asksForMods } from './mods.js';

const STEAM = [[/\bznajom\w*/, 'open/friends', 'znajomi na Steamie'], [/\bbibliote\w*/, 'open/games', 'biblioteka Steam'], [/\bpobiera\w*/, 'open/downloads', 'pobieranie na Steamie'], [/\bsklep\w*/, 'store', 'sklep Steam']];
// Tylko foldery projektów z reposDir, dopasowane po nazwie: "pocket rig" = pocket-rig
const repoNames = (config) => fs.readdirSync(config.reposDir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name);
// Ostatnio używane pierwsze: czas ostatniego commita lub zmiany w gicie, a bez gita czas folderu
export function repoList(config) {
  const time = (n) => Math.max(...['.git/logs/HEAD', '.git/index', '.'].map((f) => { try { return fs.statSync(path.join(config.reposDir, n, f)).mtimeMs; } catch { return 0; } }));
  return repoNames(config).map((name) => ({ name, at: time(name) })).sort((a, b) => b.at - a.at).map((x) => x.name);
}
export function repoPath(config, name) {
  if (!repoNames(config).includes(name)) throw new Error('nie ma takiego repozytorium');
  return path.join(config.reposDir, name);
}
const squash = (s) => norm(s).replace(/[^a-z0-9]/g, '');
function repo(name, { config }) {
  const q = squash(name);
  if (q.length < 3) return null;
  const own = Object.entries(config.folders ?? {}).find(([n]) => squash(n) === q);
  if (own) return { kind: 'app', app: { name: 'folder ' + own[0], target: own[1] } };
  const dirs = repoNames(config);
  const exact = dirs.filter((d) => squash(d) === q);
  const found = exact.length ? exact : dirs.filter((d) => squash(d).startsWith(q));
  return found.length === 1 ? { kind: 'app', app: { name: 'folder ' + found[0], target: path.join(config.reposDir, found[0]) } } : null;
}
const NUMBERS = { dwie: 2, trzy: 3, cztery: 4, piec: 5 };
const WHERE = '(?: (?:w |we |z |na )?(?:moj\\w* )?(?:przegladar\\w*|vivaldi\\w*|chrom\\w*))*';
/** Przeglądarka i okna. t: tekst po simplify */
function browserStep(raw, t, ctx) {
  const is = (re) => new RegExp('^' + re + WHERE + '$').test(t);
  if (new RegExp('^(?:zamknij|pozamykaj|wylacz)' + WHERE + ' wszystkie(?: otwarte| moje)* (?:karty|zakladki)' + WHERE + '(?: (?:i |a )?(?:zostaw|oprocz|poza)(?: tylko| samo| samym)* google\\w*(?: z pust\\w* \\w+)?)?$').test(t)) return { kind: 'close_tabs' };
  if (is('(?:zamknij|wylacz)(?: te| ta| aktywna| obecna)* (?:karte|zakladke)')) return { kind: 'tab', key: 'close_tab', times: 1 };
  if (is('(?:przywroc|cofnij zamkniecie|otworz ponownie)(?: ostatnia| zamknieta| zamknietej)* (?:karte|karty|zakladke)')) return { kind: 'tab', key: 'reopen_tab', times: 1 };
  const more = new RegExp('^przywroc (?:ostatnie )?(dwie|trzy|cztery|piec|[2-9]) (?:ostatnie )?kart\\w*' + WHERE + '$').exec(t);
  if (more) return { kind: 'tab', key: 'reopen_tab', times: NUMBERS[more[1]] ?? Number(more[1]) };
  if (is('(?:(?:przelacz na|pokaz|idz do) )?(?:nastepna|kolejna) (?:karte|karta|zakladke|zakladka)') || is('(?:nastepna|kolejna) (?:karta|zakladka)')) return { kind: 'tab', key: 'next_tab', times: 1 };
  if (is('(?:(?:przelacz na|pokaz|wroc do) )?(?:poprzednia|poprzedniej) (?:karte|karta|karty|zakladke|zakladka)')) return { kind: 'tab', key: 'previous_tab', times: 1 };
  if (is('(?:do przodu|nastepna strona)')) return { kind: 'tab', key: 'forward', times: 1 };
  const act = /^(zamknij|zminimalizuj|schowaj) (.+)$/.exec(t);
  if (act) {
    const action = act[1] === 'zamknij' ? 'close' : 'minimize';
    if (/^(?:to |te |aktywne |obecne |biezace )*(?:okno|okienko)$/.test(act[2])) return { kind: 'window', action, query: null };
    const named = /^(?:okno|program|aplikacje) (.+)$/.exec(act[2])?.[1];
    if (named && !/^(folderow|eksploratora)$/.test(named)) return { kind: 'window', action, query: named };
    if (/^(?:cala )?(?:przegladarke)$/.test(act[2])) return { kind: 'window', action, query: 'przegladarka' };
    if (act[2].split(' ').length <= 4 && matchApp(act[2], ctx.apps)) return { kind: 'window', action, query: act[2] };
  }
  if (/ (a potem|a nastepnie|i (powiedz|sprawdz|przeczytaj|wyslij|napisz|kliknij|otworz)) /.test(t)) return null;
  // "odpal mi Google i wpisz w nim śmieszne koty"
  const google = /^(?!.*\b(?:nie|agent\w*)\b).{0,60}?(?:google\p{L}*|przeglądar\p{L}*|vivaldi)\s+(?:.{0,20}?\s)?i\s+(?:wpisz|wyszukaj|poszukaj|znajdź)\s+(?:(?:mi|tam|w\s+ni[mj]|w\s+niej|w\s+google\p{L}*)\s+)*(.+?)[.!?]*$/iu.exec(raw.trim());
  if (google && !/\b(stronie|discord\w*|nexus\w*|adres)\b/.test(t)) return { kind: 'search', text: google[1] };
  return null;
}
export function step(raw, ctx) {
  const t = norm(raw);
  const tool = toolStep(raw);
  if (tool) return tool;
  if (asksForMods(simplify(t))) return { kind: 'mods' };
  const web = browserStep(raw, simplify(t), ctx);
  if (web) return web;
  const url = /^(?:(?:otwórz|wejdź na)\s+)?(https?:\/\/\S+|steam:\/\/(?:rungameid\/\d+|open\/[a-z]+|store\/?\d*|nav\/[a-z\/]+))$/iu.exec(raw.trim());
  if (url) return url[1].startsWith('steam:') ? { kind: 'app', app: { name: url[1], target: url[1] } } : { kind: 'url', name: new URL(url[1]).hostname, url: url[1] };
  const wait = /^(?:po|za)?czekaj (\d{1,2}) (?:s|sek\w*)$/.exec(t);
  if (wait) return { kind: 'wait', seconds: Math.min(Number(wait[1]), 30) };
  if (/\bsteam\w*/.test(t) && t.split(' ').length <= 7 && /^(pokaz|otworz|zobacz|wlacz|wejdz|odpal|uruchom|wez)\b/.test(t) && !/\b(kto|ktory|czy|ilu|ile|napisz|nie)\b/.test(t)) {
    const page = STEAM.find(([re]) => re.test(t));
    if (page) return { kind: 'app', app: { name: page[2], target: 'steam://' + page[1] } };
  }
  if (/^(prosze )?(otworz|odpal|wlacz|uruchom|pokaz|wyswietl)( mi)?( moj)? telefon na (komputerze|monitorze|pc)$/.test(t)) return { kind: 'mirror', action: 'open' };
  if (/^(prosze )?((otworz|odpal|wlacz|uruchom|pokaz)( mi)? )?(lustro|mirror|ekran)( mojego)? telefonu( na komputerze)?$|^(prosze )?((otworz|odpal|wlacz|uruchom|pokaz)( mi)? )?(lustro|mirror)$/.test(t)) return { kind: 'mirror', action: /^(prosze )?(otworz|odpal|wlacz|uruchom|pokaz)/.test(t) ? 'open' : undefined };
  if (/^(prosze )?(zamknij|wylacz|schowaj)( mi)? (lustro|mirror)( telefonu)?$/.test(t)) return { kind: 'mirror', action: 'close' };
  if (/^(prosze )?(zamknij|pozamykaj)( mi)?( (wszystkie|caly))?( (moje|otwarte))*( (foldery|okna folderow|okna eksploratora|eksplorator|eksploratora|explorer))( (plikow|windows|w calosci|caly))*$/.test(t)) return { kind: 'folders' };
  if (/^(prosze )?((otworz|wybierz|pokaz|wyswietl)( mi)? )?(liste? )?((moje|wszystkie|moich|wszystkich) )*(repozytorium|repozytoria|repozytoriow|repo)( z listy)?$/.test(t)) return { kind: 'repos' };
  const project = /^(?:prosze )?(?:otworz|pokaz|wejdz do|wejdz w) (?:mi )?(?:folder|repo|repozytorium|projekt)(?: projektu| programu)? (.+)$/.exec(t);
  if (project) return repo(project[1], ctx);
  const direct = parse(raw, ctx);
  if (direct) return direct;
  // "przez Steam", "w Vivaldi", "kartę", "dział" nic nie zmieniają w tym, co trzeba otworzyć
  const plain = raw.replace(/\s+(?:przez|na|w|ze)\s+steam\p{L}*[.!]?$/iu, '').replace(/\s+(?:na|w)\s+(?:vivaldi|przeglądarce|przeglądarkę)(?=\s)/iu, '')
    .replace(/(?<=\s)(?:kart[ęaey]|dział\p{L}*)(?=\s)/giu, ' ').replace(/\s+/g, ' ').replace(/\s+i\s+(?=(?:bug|błęd|post|komentarz|plik|opis)\p{L}*[.!]?$)/iu, ' ').replace(/\s+/g, ' ').trim();
  return plain !== raw.trim() ? parse(plain, ctx) : null;
}
// Zwraca listę kroków albo null, gdy choć jednego kroku program nie zna i potrzebne byłoby AI.
export function plan(text, ctx) {
  if (startsVoiceEnglish(text)) return [{ kind: 'voice', english: true }];
  if (startsVoiceText(text)) return [{ kind: 'voice', english: false }];
  const parts = text.split(/\s*[;\n]\s*|\s*,?\s+(?:a |i )?(?:potem|następnie|później)\s+/iu).map((p) => p.trim()).filter(Boolean);
  if (!parts.length || parts.length > 10) return null;
  const steps = parts.map((p) => step(p, ctx));
  return steps.every(Boolean) ? steps : null;
}
// "zrób makro, które...": układa je AI, raz
export const asksForMacro = (raw) => { const t = norm(raw); return /\b(potrzebuj\w*|chce|zrob|stworz|utworz|zapisz|dodaj|uloz|przygotuj|nagraj|zmien|popraw|nowe)\b.{0,30}\bmakr\w*/.test(t) && !/\bagen(t|ta|towi)\b/.test(t); };
// Co dokładnie zrobi krok: pokazywane przed zapisaniem makra
const NAMES = { mods: 'pokaże moje mody i nowe pobrania', stats: 'pokaże RAM i procesor', gpu: 'pokaże kartę graficzną', usage: 'pokaże limity', agents: 'pokaże agentów', commits: 'pokaże commity', browser: 'otworzy przeglądarkę', desktop: 'pokaże pulpit', folders: 'zamknie wszystkie otwarte foldery', close_tabs: 'zamknie wszystkie karty przeglądarki i zostawi czyste Google', mirror: 'otworzy lub zamknie ekran telefonu na komputerze', repos: 'pokaże na telefonie listę repozytoriów do wyboru', new: 'zacznie nową rozmowę' };
export const describe = (s) => NAMES[s.kind] ?? {
  tab: () => ({ close_tab: 'zamknie kartę', reopen_tab: 'przywróci kartę', next_tab: 'następna karta', previous_tab: 'poprzednia karta', forward: 'następna strona' })[s.key], window: () => (s.action === 'close' ? 'zamknie okno' : 'zminimalizuje okno') + (s.query ? ': ' + s.query : ''),
  app: () => 'uruchomi: ' + s.app.name, url: () => 'otworzy stronę: ' + s.name, wait: () => `poczeka ${s.seconds} s`, focus: () => 'przełączy na: ' + s.query, search: () => 'wyszuka: ' + s.text,
  youtube: () => 'puści z YouTube: ' + s.text, clip: () => (s.save ? 'zapisze' : 'skopiuje') + ' zrzut ' + (s.target === 'active' ? 'okna' : 'ekranu ' + s.target) + (s.region === 'full' ? '' : `, ${({ left: 'lewa połowa', right: 'prawa połowa', top: 'górna połowa', bottom: 'dolna połowa', center: 'środek', cursor: 'przy kursorze' })[s.region]}`),
  edit: () => ({ copy: 'skopiuje zaznaczone', cut: 'wytnie zaznaczone', paste: 'wklei', select_all: 'zaznaczy wszystko', undo: 'cofnie pisanie', save: 'zapisze plik' })[s.key], find: () => 'znajdzie na stronie: ' + s.text,
  key: () => 'wciśnie: ' + s.key + (s.times > 1 ? ` × ${s.times}` : ''), type: () => 'wpisze: ' + s.text, media: () => 'dźwięk: ' + s.key, shot: () => 'zrobi zrzut ekranu', dictate: () => 'włączy dyktowanie', voice: () => s.english ? 'włączy PL → angielski' : 'włączy głos na tekst',
}[s.kind]?.() ?? s.kind;
