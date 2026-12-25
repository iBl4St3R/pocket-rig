import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.POCKET_RIG_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rig-tools-'));
process.env.POCKET_RIG_DRY = '1';
const { config } = await import('../src/config.js');
const { plan, describe } = await import('../src/macro.js');
const T = await import('../src/tools.js');
const { execute } = await import('../src/run.js');
test.after(() => fs.rmSync(process.env.POCKET_RIG_DATA, { recursive: true, force: true }));
const p = (t) => plan(t, { config, apps: [{ name: 'Discord', target: 'd' }], lastMod: null });
const one = (t) => { const s = p(t)?.[0]; return s && [s.kind, s.save ? 'plik' : null, s.key ?? s.target ?? s.text ?? s.name, s.region ?? (s.times > 1 ? s.times : null)].filter((x) => x != null).join(' '); };
test('narzędzia bez AI', () => {
  const same = {
    'odpal na YouTubie filmy z samochodami typu Volvo': 'url YouTube, samochodami Volvo', 'żebyś odpalił na YouTubie filmy z samochodami typu Volvo': 'url YouTube, samochodami Volvo',
    'puść lofi hip hop na YouTube': 'youtube lofi hip hop', 'włącz film o żółwiach na YouTube': 'youtube żółwiach', 'wejdź na YouTube i puść Dawid Podsiadło': 'youtube Dawid Podsiadło',
    'przewiń w dół': 'key page_down', 'przewiń trzy razy w dół': 'key page_down 3', 'przewiń na sam dół': 'key end', 'przewiń trochę w górę': 'key up 6', 'zjedź niżej': 'key page_down',
    'skopiuj zrzut ekranu': 'clip 1 full', 'skopiuj zrzut okna do schowka': 'clip active full', 'zapisz zrzut drugiego ekranu': 'clip plik 2 full', 'skopiuj lewą połowę ekranu': 'clip 1 left', 'skopiuj wycinek przy kursorze': 'clip 1 cursor',
    'skopiuj zaznaczony tekst': 'edit copy', 'wklej': 'edit paste', 'zaznacz wszystko': 'edit select_all', 'zapisz plik': 'edit save', 'znajdź na stronie słowo cena': 'find cena',
  };
  for (const [t, want] of Object.entries(same)) assert.equal(one(t), want, t);
});
test('to nadal idzie do agenta albo AI', () => {
  for (const t of ['cofnij', 'cofnij ostatnie zmiany w kodzie', 'zapisz to', 'skopiuj zdjęcie kota', 'skopiuj wycinek ekranu', 'zapisz zmiany w pliku', 'skopiuj folder src', 'zapisz okno dialogowe w kodzie', 'przewiń do komentarzy', 'puść na YouTube film i powiedz mi o czym jest', 'nie puszczaj filmów na YouTube', 'znajdź na stronie cenę i powiedz mi ile kosztuje', 'dodaj polecenie puść film na YouTube'])
    assert.equal(p(t), null, t);
});
test('pierwszy film', () => { assert.equal(T.firstVideo('x"videoRenderer":{"videoId":"BidxESpriPQ","t'), 'BidxESpriPQ'); assert.equal(T.firstVideo('nic'), null); });
test('własne polecenia', () => {
  assert.deepEqual(T.parseTeach('Zapamiętaj, że gdy powiem tryb pracy, to otwórz discorda, potem głośniej.'), { phrase: 'tryb pracy', text: 'otwórz discorda, potem głośniej' });
  assert.deepEqual(T.parseTeach('naucz się jak powiem czas na relaks to puść lofi na YouTube'), { phrase: 'czas na relaks', text: 'puść lofi na YouTube' });
  assert.equal(T.parseTeach('zapamiętaj to na później'), null);
  T.saveCommand('tryb pracy', 'otwórz discorda, potem głośniej', p);
  assert.equal(T.findCommand('Tryb pracy.').text, 'otwórz discorda, potem głośniej');
  assert.equal(T.findCommand('czemu tryb pracy nie działa'), null);
  assert.throws(() => T.saveCommand('przewiń w dół', 'głośniej', p), /już polecenie/);
  assert.throws(() => T.saveCommand('zrób kawę', 'zaparz kawę', p), /nie zna/);
  assert.ok(T.asksForList('jakie znasz moje polecenia') && T.asksForList('moje polecenia') && !T.asksForList('polecenia'));
  assert.equal(T.parseForget('zapomnij polecenie tryb pracy'), 'tryb pracy');
  assert.ok(T.forgetCommand('tryb pracy') && !T.forgetCommand('tryb pracy'));
});
test('wykonanie i opis', async () => {
  for (const t of ['puść lofi na YouTube', 'skopiuj zrzut okna', 'znajdź na stronie cena', 'przewiń w dół']) { assert.ok((await execute(p(t)[0])).text, t); assert.notEqual(describe(p(t)[0]), p(t)[0].kind); }
  assert.equal(await execute({ kind: 'usage' }), null);
});
