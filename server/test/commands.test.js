import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse, parseMode, startsVoiceEnglish, startsVoiceText, endsVoiceText, parseDictation, matchWindow } from '../src/commands.js';

const config = JSON.parse(fs.readFileSync(new URL('../config.json', import.meta.url)));
const apps = ['Factorio', 'Stellaris', 'Car Mechanic Simulator 2021', 'Car Mechanic Simulator 2026', 'Car Mechanic Simulator 2026 - Single Player Demo', 'Car Mechanic Simulator 2027 - Multiplayer Demo', 'Project Zomboid', 'Visual Studio', 'Visual Studio Code', 'Steam', 'Steam Support Center', 'Discord', 'Discord PTB', 'Hearts of Iron IV', 'SpiritVale'].map((name) => ({ name }));
const p = (s, lastMod) => parse(s, { config, apps, lastMod });
const mod16 = 'https://www.nexusmods.com/carmechanicsimulator2027/mods/16';

test('strony i skróty Nexusa', () => {
  assert.equal(p('wejdź na nexusa do blastcore w sekcję bugów').url, mod16 + '?tab=bugs');
  assert.equal(p('Wejdź na Nexusa do Blast Core w sekcje bugów.').url, mod16 + '?tab=bugs');
  assert.equal(p('otwórz nexusa blastcore').url, mod16);
  assert.equal(p('wejdź na nexusa').url, 'https://www.nexusmods.com/carmechanicsimulator2027');
  assert.equal(p('a teraz pokaż posty', 'BlastCoreOS').url, mod16 + '?tab=posts');
  assert.equal(p('a teraz pokaż bugi'), null);
  assert.equal(p('odpal youtube').name, 'YouTube');
});
test('gry i programy', () => {
  assert.equal(p('odpal Factorio').app.name, 'Factorio');
  assert.equal(p('odpal grę stelaris').app.name, 'Stellaris');
  assert.equal(p('uruchom projekt zomboid').app.name, 'Project Zomboid');
  assert.equal(p('odpal car mechanic simulator 2021').app.name, 'Car Mechanic Simulator 2021');
  assert.equal(p('włącz discorda').app.name, 'Discord');
  assert.equal(p('odpal visual studio').app.name, 'Visual Studio');
  assert.equal(p('odpal car mechanic simulator'), null, 'niejednoznaczne trafia do Claude');
  assert.equal(p('odpal simsy'), null);
});
test('stan komputera', () => {
  assert.equal(p('ile RAM-u jest zajęte').kind, 'stats');
  assert.equal(p('jaki mam usage').kind, 'usage');
  assert.equal(p('pokaż limit').kind, 'usage');
  assert.equal(p('jacy agenci są włączeni').kind, 'agents');
  assert.equal(p('pokaż nowe commity').kind, 'commits');
  assert.equal(p('co zjada RAM'), null);
  assert.equal(p('jacy agenci działają i co robią'), null);
});
test('naturalne polecenia', () => {
  assert.equal(p('czy możesz otworzyć przeglądarkę w tym momencie').kind, 'browser');
  assert.equal(p('Czy możesz mi otworzyć Discorda na komputerze?').app.name, 'Discord');
  assert.equal(p('odpal mi na kompie Factorio').app.name, 'Factorio');
  assert.equal(p('wyszukaj w Google kurs dolara').text, 'kurs dolara');
  assert.equal(p('Wyszukaj mi na komputerze najlepsze części do żuka.').text, 'najlepsze części do żuka');
  assert.equal(p('wyszukaj błąd w pliku config'), null);
  assert.equal(p('wyszukaj kurs dolara i powiedz mi ile wynosi'), null);
  assert.equal(p('sprawdź kurs dolara'), null);
  assert.equal(p('głośniej').key, 'up');
  assert.equal(p('wycisz komputer').key, 'mute');
  assert.equal(p('pokaż pulpit').kind, 'desktop');
  assert.equal(p('zamknij Discorda'), null);
});
test('dyktowanie, klawisze i okna', () => {
  assert.deepEqual(p('dyktuj na Discordzie'), { kind: 'dictate', target: 'discordzie' });
  assert.equal(p('dyktuję teraz tekst').kind, 'dictate');
  assert.equal(p('dobra Dyktuj dalej mam jeszcze coś do powiedzenia').resume, true);
  assert.equal(p('dobra rozmowa jest aktywna, bądź gotowy, zaraz będę ci dyktować co masz pisać').resume, true);
  assert.equal(p('jak działa dyktowanie'), null);
  assert.equal(p('znajdź rozmowę Mircin Seph na discordzie i włącz wpisywanie, będę dyktować'), null);
  assert.equal(p('wpisz Cześć, będę o 18:30!').text, 'Cześć, będę o 18:30!');
  assert.equal(p('przełącz na discorda').kind, 'focus');
  assert.equal(p('przełącz się na agenta renderer'), null);
  assert.equal(p('moja karta graficzna działa teraz bardzo mocno i nie wiem co robi, powiedz mi co się dzieje').kind, 'gpu');
  assert.equal(p('naciśnij enter').key, 'enter');
  assert.equal(p('przewiń w dół').key, 'page_down');
  assert.equal(p('wejdź na stronę allegro.pl').url, 'https://allegro.pl');
  assert.equal(p('wejdź na onet kropka pl').url, 'https://onet.pl');
  assert.equal(p('napisz do agenta renderer cześć'), null);
  assert.equal(parseDictation('wyślij').key, 'enter');
  assert.equal(parseDictation('Koniec dyktowania.').kind, 'end');
  assert.equal(parseDictation('skasuj to').kind, 'erase');
  assert.equal(parseDictation('mówię do ciebie').kind, 'end');
  for (const t of ['dobra Uruchom Boys to tekst', 'włącz bojz to tekst', 'dobra Uruchom wojsko tekst', 'Voice to tekst', 'włącz tryb voice to text', 'uruchom głos na tekst']) assert.ok(startsVoiceText(t), t);
  for (const t of ['wyłącz voice to tekst', 'co to jest voice to tekst', 'wyślij tekst', 'napisz tekst o wojsku']) assert.ok(!startsVoiceText(t), t);
  for (const t of ['anuluj', 'wyłącz voice to tekst', 'koniec dyktowania']) assert.ok(endsVoiceText(t), t);
  assert.ok(!endsVoiceText('anuluj spotkanie jutro'));
  for (const t of ['uruchom głos na angielski', 'dobra uruchom voice to tekst po angielsku', 'tłumacz na angielski']) assert.ok(startsVoiceEnglish(t), t);
  for (const t of ['uruchom głos na tekst', 'jak jest kot po angielsku', 'przetłumacz ten plik na angielski']) assert.ok(!startsVoiceEnglish(t), t);
  assert.equal(parseDictation('mówię do ciebie, bo to ważne').kind, 'text');
  assert.deepEqual(parseDictation('wyślij mi to jutro'), { kind: 'text', text: 'wyślij mi to jutro' });
  const w = [{ id: 1, program: 'Code', title: 'discord-bot.js' }, { id: 2, program: 'Discord', title: '#ogólny' }, { id: 3, program: 'vivaldi', title: 'Allegro' }];
  assert.equal(matchWindow('discordzie', w).id, 2);
  assert.equal(matchWindow('przeglądarce', w).id, 3);
  assert.equal(matchWindow('allegro', w).id, 3);
  assert.equal(matchWindow('spotify', w), null);
});
test('wybór rozmówcy', () => {
  const agents = [{ id: 1, name: 'Zdalne sterowanie PC z Androida', folder: 'pocket-rig' }, { id: 2, name: 'Renderer 3D w stylu kreskowanym', folder: 'CrimeCity' }];
  assert.equal(parseMode('rozmawiaj z agentem zdalne sterowanie', agents).to.id, 1);
  assert.equal(parseMode('Połącz mnie z agentem renderer', agents).to.id, 2);
  assert.equal(parseMode('wróć do asystenta', agents).to, null);
  assert.equal(parseMode('rozmawiaj z agentem', agents).ask, true);
  assert.equal(parseMode('napisz do agenta renderer cześć', agents), null);
});
test('nowa rozmowa', () => {
  for (const s of ['clear', 'Zrób clear.', 'nowa rozmowa', 'wyczyść rozmowę']) assert.equal(p(s)?.kind, 'new', s);
  assert.equal(p('czy możesz wykonać clear w tej sesji'), null);
});
test('zrzuty ekranu', () => {
  assert.equal(p('pokaż ekran').target, '1');
  assert.equal(p('zrób screena').target, '1');
  assert.equal(p('pokaż drugi monitor')?.target ?? null, null);
  assert.equal(p('pokaż monitor 2').target, '2');
  assert.equal(p('zrzut aktywnego okna').target, 'active');
});
test('zwykła rozmowa i złożone polecenia idą do Claude', () => {
  for (const s of ['napraw błąd w BlastCore', 'co robisz', 'odpal Factorio i zrób screena', 'pokaż mi co zmieniło się w pliku config', 'pokaż opis ostatniego commita w BlastCoreOS', 'wejdź na nexusa do blastcore i sprawdź bugi']) assert.equal(p(s), null, s);
});
