import test from 'node:test';
import assert from 'node:assert/strict';
import { needsControl, continuesChat } from '../src/commands.js';
import { checkProgram, clickNeedsConsent, Control } from '../src/control.js';
test('kiedy AI steruje', () => {
  for (const s of ['napisz na Discordzie do Sepha dzień dobry', 'Wejdź na discorda, znajdź rozmowę z Sephem i napisz dzień dobry', 'przejmij sterowanie i pokaż znajomych na Steamie', 'może zróbmy tak Znajdź rozmowę Marcin Save na discordzie i włącz aktywne aktywne wpisywanie do niego będę dyktować tekst', 'jeszcze raz Znajdź rozmowę mircinsef ona jest pierwsza z góry i napisz tam Dzień dobry']) assert.ok(needsControl(s), s);
  for (const s of ['napisz do agenta na kompie cześć', 'napraw błąd w BlastCore', 'co słychać']) assert.ok(!needsControl(s), s);
});
test('ciąg dalszy czatu', () => {
  assert.ok(continuesChat('okej działa to dość szybko Napisz to cały czas działa'));
  assert.ok(continuesChat('odpisz mu, że zaraz wracam'));
  assert.ok(!continuesChat('napisz do agenta, żeby poprawił testy'));
  assert.ok(!continuesChat('co słychać'));
});
test('zablokowane programy', () => {
  for (const program of ['WindowsTerminal', 'cmd', 'powershell', 'Code', 'claude', 'Taskmgr', '?']) assert.throws(() => checkProgram({ program, title: '' }), program);
  for (const program of ['Discord', 'vivaldi', 'steamwebhelper']) checkProgram({ program, title: '' });
});
test('wysyłające kliknięcia wymagają zgody', () => {
  assert.ok(clickNeedsConsent('Button: Wyślij', 'x', ''));
  assert.ok(clickNeedsConsent('', 'klikam Kup teraz', ''));
  assert.ok(clickNeedsConsent('', 'puste miejsce', 'tekst'), 'nieznany element po wpisaniu tekstu');
  assert.ok(clickNeedsConsent('Napis: Dodaj do koszyka', 'przycisk', 'tekst'));
  assert.ok(clickNeedsConsent('Napis: Kup teraz', 'otwieram opis', ''), 'liczy się napis, a nie opis modelu');
  assert.ok(!clickNeedsConsent('ListItem: Seph', 'otwieram rozmowę', ''));
});
test('bez zgody nie ma sterowania, a koniec zadania ją odbiera', async () => {
  const c = new Control(async () => true, () => {});
  await assert.rejects(c.look('1'), /Brak zgody/);
  await assert.rejects(c.type('x'), /Brak zgody/);
  c.grant(); assert.ok(c.on); c.end();
  await assert.rejects(c.key('enter'), /Brak zgody/);
});
