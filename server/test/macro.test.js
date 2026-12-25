import test from 'node:test';
import assert from 'node:assert/strict';
import { isTerminal, windowToClose } from '../src/browser.js';
import { findOnWifi, pickPhone } from '../src/mirror.js';
import { repoList, repoPath, describe, plan, asksForMacro } from '../src/macro.js';
import { config } from '../src/config.js';
const apps = [{ name: 'Discord', target: 'd' }, { name: 'Steam', target: 's' }, { name: 'Vivaldi', target: 'v' }, { name: 'Car Mechanic Simulator 2027 - Multiplayer Demo', target: 'steam://rungameid/1', game: true }];
const p = (t) => plan(t, { config, apps, lastMod: null });
test('makra bez AI', () => {
  assert.equal(p('włącz Car Mechanic Simulator 2027 przez Steam')[0].app.target, 'steam://rungameid/1');
  assert.equal(p('weź Steama zobacz znajomych')[0].app.target, 'steam://open/friends');
  assert.equal(p('pokaż znajomych na Steamie')[0].app.target, 'steam://open/friends');
  assert.match(p('wejdź na Vivaldi na kartę Nexusa import any car i dział bugi')[0].url, /mods\/25\?tab=bugs/);
  assert.deepEqual(p('otwórz discorda, potem poczekaj 5 sekund, a potem przełącz na discord').map((s) => s.kind), ['app', 'wait', 'focus']);
  assert.equal(p('uruchom głos na angielski')[0].english, true);
});
test('czego program nie umie, to idzie do AI', () => {
  for (const t of ['sprawdź kto jest dostępny na Steamie', 'otwórz discorda, a potem napisz coś miłego do Sepha', 'przejmij sterowanie i pokaż znajomych na Steamie', '']) assert.equal(p(t), null, t);
});
test('zamykanie folderów', () => {
  for (const t of ['zamknij wszystkie foldery', 'zamknij wszystkie moje otwarte foldery', 'zamknij eksplorator windows', 'zamknij cały eksplorator']) assert.equal(p(t)?.[0].kind, 'folders', t);
  for (const t of ['zamknij folder pobrane']) assert.equal(p(t), null, t);
});
test('folder projektu', () => {
  for (const t of ['otwórz repozytorium pocket rig', 'otwórz folder Pocket-Rig']) assert.match(p(t)[0].app.target, /repos[\\/]pocket-rig$/, t);
  assert.match(p('otwórz folder Crime City')[0].app.target, /CrimeCity$/);
  assert.equal(p('otwórz repozytorium')[0].kind, 'repos');
  assert.ok(repoList(config).includes('pocket-rig'));
  for (const bad of ['..', '../..', 'C:/Windows', '']) assert.throws(() => repoPath(config, bad));
  for (const t of ['otwórz folder ..', 'otwórz repozytorium nieistniejące', 'otwórz folder C:/Windows']) assert.equal(p(t), null, t);
});
test('lustro telefonu', () => {
  for (const t of ['lustro telefonu', 'Otwórz lustro telefonu', 'włącz mirror', 'pokaż telefon na komputerze']) assert.equal(p(t)?.[0].kind, 'mirror', t);
  assert.deepEqual(['lustro telefonu', 'otwórz lustro', 'zamknij lustro telefonu'].map((t) => p(t)[0].action), [undefined, 'open', 'close']);
  assert.equal(pickPhone('List of devices attached\nemulator-5554\tdevice\nZY22\tdevice\n').serial, 'ZY22');
  assert.match(pickPhone('List of devices attached\nZY22\tunauthorized\n').problem, /Zezwól/);
  assert.match(pickPhone('List of devices attached\nemulator-5554\tdevice\n').problem, /Nie widzę/);
});
test('lustro po Wi-Fi', () => {
  const tls = 'adb-ZY22-AbC123._adb-tls-connect._tcp\tdevice\n';
  assert.deepEqual(pickPhone('ZY22\tdevice\n' + tls, 'ZY22'), { serial: 'ZY22', usb: true });
  assert.deepEqual(pickPhone(tls, 'ZY22'), { serial: 'adb-ZY22-AbC123._adb-tls-connect._tcp', usb: false });
  assert.deepEqual(pickPhone('192.168.1.5:37123\tdevice\n', 'ZY22', '192.168.1.5:37123'), { serial: '192.168.1.5:37123', usb: false });
  for (const x of [pickPhone(tls, 'INNY'), pickPhone(tls), pickPhone('192.168.1.9:5555\tdevice\n', 'ZY22')]) assert.ok(x.problem);
  const services = 'List of discovered mdns services\nadb-OBCY-x\t_adb-tls-connect._tcp\t192.168.1.9:1\nadb-ZY22-AbC123\t_adb-tls-connect._tcp\t192.168.1.5:37123\n';
  assert.equal(findOnWifi(services, 'ZY22'), '192.168.1.5:37123');
  assert.equal(findOnWifi(services, null), null);
});
test('przeglądarka i okna bez AI', () => {
  const k = (t) => { const s = p(t)?.[0]; return s && [s.kind, s.key ?? s.action ?? s.text ?? s.name, s.query ?? s.times].filter((x) => x != null).join(' '); };
  const same = {
    'Zamknij wszystkie karty w przeglądarce Vivaldi Zostaw tylko Google z pustym wynikiem': 'close_tabs', 'zamknij wszystkie karty': 'close_tabs', 'pozamykaj wszystkie moje zakładki w Vivaldi': 'close_tabs',
    'zamknij tę kartę': 'tab close_tab 1', 'przywróć kartę': 'tab reopen_tab 1', 'przywróć trzy karty': 'tab reopen_tab 3', 'następna karta': 'tab next_tab 1', 'przełącz na poprzednią kartę': 'tab previous_tab 1',
    'zamknij to okno': 'window close', 'zamknij Discorda': 'window close discorda', 'zminimalizuj okno Discord': 'window minimize discord', 'zamknij przeglądarkę': 'window close przegladarka',
    'weź na moje przeglądarce i odpal mi Google i wpisz w nim śmieszne koty': 'search śmieszne koty', 'otwórz Google i wyszukaj pogoda Kraków': 'search pogoda Kraków', 'wyszukaj w Google śmieszne koty': 'search śmieszne koty',
    'wyszukaj na YouTube śmieszne koty': 'url YouTube, śmieszne koty', 'znajdź lofi hip hop na YouTube': 'url YouTube, lofi hip hop', 'otwórz Google': 'url Google',
  };
  for (const [t, want] of Object.entries(same)) assert.equal(k(t), want, t);
  for (const t of ['zamknij sprawę z Mircinem', 'nie zamykaj kart', 'zamknij wszystkie karty oprócz Nexusa', 'czemu zamknąłeś wszystkie karty', 'otwórz Google i wyszukaj koty i powiedz mi ile ich jest', 'dodaj polecenie zamknij wszystkie karty']) assert.equal(p(t), null, t);
});
test('które okno wolno zamknąć', () => {
  const list = [{ id: 1, program: 'vivaldi', title: 'Discord - Vivaldi' }, { id: 2, program: 'WindowsTerminal', title: 'Pocket Rig' }];
  assert.equal(windowToClose('discorda', list), null);
  assert.equal(windowToClose('przegladarka', list).id, 1);
  assert.equal(windowToClose('discorda', [...list, { id: 3, program: 'Discord', title: 'x' }]).id, 3);
  assert.ok(isTerminal(list[1]) && !isTerminal(list[0]));
});
test('opis kroków', () => {
  assert.equal(p('otwórz discorda; poczekaj 2 sekundy; ile ramu').map(describe).join(', '), 'uruchomi: Discord, poczeka 2 s, pokaże RAM i procesor');
});
test('kroki zapisywane przez AI', () => {
  assert.equal(p('steam://rungameid/1190000; poczekaj 3 sekundy; https://example.com/a?b=1').length, 3);
  for (const t of ['steam://uninstall/10', 'file:///C:/x.exe', 'javascript:alert(1)', 'steam://run/1//-exec']) assert.equal(p(t), null, t);
  assert.ok(asksForMacro('zrób makro które odpala nową grę na Steamie') && asksForMacro('Nowe Makro włącz Discorda') && asksForMacro('potrzebuję następne Makro') && !asksForMacro('co to są makra'));
});
