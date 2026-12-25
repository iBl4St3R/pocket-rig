// Sterowanie komputerem przez AI. Zasady wymusza kod, a nie instrukcja dla modelu:
// 1. zgoda na telefonie otwiera sterowanie na jedno zadanie, najwyżej na CONTROL_MS,
// 2. Enter, Spacja, Delete oraz kliknięcia, które mogą coś wysłać, kupić lub usunąć, wymagają osobnej zgody,
// 3. terminale, narzędzia systemowe, okna Claude i pola haseł są zablokowane.
import * as pc from './pc.js';
import * as input from './input.js';

const CONTROL_MS = 5 * 60_000;
const BLOCKED = /^(cmd|powershell.*|pwsh|windowsterminal|openconsole|conhost|wt|bash|mintty|git-bash|wsl.*|ubuntu.*|regedit|mmc|taskmgr|consent|credentialuibroker|claude.*|code|cursor|antigravity|devenv|rider.*|python.*|node|java.*|autohotkey.*|systemsettings|keepass.*|bitwarden|1password|\?)$/i;
export const RISKY = /(wy[sś]lij|send|submit|opublikuj|publish|\bpost\b|odpowiedz|reply|\bkup|\bbuy|zap[lł]a[cć]|\bpay|zam[oó]w|order|checkout|usu[nń]|delete|remove|skasuj|potwierd|confirm|akceptuj|accept|zgadzam|agree|zapisz|\bsave|zainstaluj|install|pobierz|download|wyloguj|log ?out|zaloguj|log ?in|sign ?in|do[lł][aą]cz|\bjoin|po[lł][aą]cz|\bcall|zadzwo|zablokuj|\bblock|zapro[sś]|invite|dodaj znaj|add friend|przelew|transfer|subskry|subscribe)/i;
const ASK_KEYS = new Set(['enter', 'new_line', 'space', 'delete', 'paste']);
const testWindow = process.env.POCKET_RIG_TEST_WINDOW; // test: wolno ruszać wyłącznie to jedno okno

export function checkProgram({ program, title }) {
  if (testWindow) { if (!title.startsWith(testWindow)) throw new Error('Test: to nie jest okno testowe'); return; }
  if (BLOCKED.test(program)) throw new Error(`Sterowanie programem ${program} jest zablokowane`);
}
// Czy kliknięcie wymaga osobnej zgody. element: opis z Windows ('' = nieznany), what: opis od modelu
export const clickNeedsConsent = (element, what, typed) => RISKY.test(element) || RISKY.test(what) || ((!element || element.startsWith('Napis:')) && !!typed);

export class Control {
  until = 0; view = null; target = '1'; typed = '';
  constructor(confirm, onChange) { this.confirm = confirm; this.onChange = onChange; }
  get on() { return Date.now() < this.until; }
  grant() { this.until = Date.now() + CONTROL_MS; this.onChange(true); }
  end() { if (this.until) { this.until = 0; this.onChange(false); } this.view = null; this.typed = ''; }
  check() { if (!this.on) throw new Error('Brak zgody na sterowanie. Najpierw request_control.'); }
  async consent(title, detail) {
    if (!await this.confirm(title, detail)) throw new Error('Użytkownik nie zgodził się na telefonie. Nie próbuj zrobić tego inaczej.');
    this.check(); // w czasie pytania zadanie mogło zostać przerwane
  }
  async look(target) {
    this.check();
    if (target) this.target = target;
    this.view = await pc.capture(this.target, 1500);
    return { content: [{ type: 'image', data: this.view.jpg.toString('base64'), mimeType: 'image/jpeg' }] };
  }
  point(x, y) {
    const v = this.view;
    if (!v) throw new Error('Najpierw obejrzyj ekran (look)');
    if (!(x >= 0 && y >= 0 && x < v.width * v.scale && y < v.height * v.scale)) throw new Error('Punkt poza obrazem');
    return [Math.round(v.x + x / v.scale), Math.round(v.y + y / v.scale)];
  }
  async settle() { await new Promise((r) => setTimeout(r, 700)); return this.look(); }
  async click(x, y, what, button, double) {
    this.check();
    const [px, py] = this.point(x, y);
    const where = await input.windowAt(px, py);
    checkProgram(where);
    const element = await pc.elementAt(px, py).catch(() => '');
    if (clickNeedsConsent(element, what, this.typed)) {
      await this.consent('Kliknięcie', `${what}\n\nPrzycisk: ${element || 'nierozpoznany'}\nOkno: ${where.title}${this.typed ? `\n\nWpisany tekst:\n${this.typed}` : ''}`);
      const now = await input.windowAt(px, py);
      if (now.title !== where.title) throw new Error('W tym miejscu jest już inne okno. Obejrzyj ekran jeszcze raz.');
      checkProgram(now);
      this.typed = '';
    }
    this.check(); // STOP mógł przyjść w trakcie sprawdzania
    await input.moveTo(px, py);
    this.check();
    await input.click(button);
    if (double) await input.click(button);
    return this.settle();
  }
  async scroll(x, y, n) { this.check(); const p = this.point(x, y); checkProgram(await input.windowAt(...p)); await input.moveTo(...p); await input.scroll(n); return this.settle(); }
  async type(text) {
    this.check();
    const w = await input.activeInfo();
    checkProgram(w);
    if (await pc.passwordFocused()) throw new Error('To pole hasła. Hasło wpisuje tylko użytkownik.');
    this.check();
    await input.type(w.id, text);
    this.typed = (this.typed + input.clean(text)).slice(-4000);
    return this.settle();
  }
  async key(name) {
    this.check();
    const w = await input.activeInfo();
    checkProgram(w);
    if (ASK_KEYS.has(name)) {
      await this.consent(name === 'enter' ? 'Wysłać? (Enter)' : `Klawisz: ${name}`, `Okno: ${w.title}\n\n${this.typed ? 'Wpisany tekst:\n' + this.typed : '(nic nie wpisano w tym zadaniu)'}`);
      await input.focus(w.id);
      const now = await input.activeInfo();
      if (now.title !== w.title) throw new Error('Okno się zmieniło podczas pytania. Obejrzyj ekran jeszcze raz.');
      if (name !== 'space') this.typed = '';
    }
    this.check();
    await input.key(name);
    return this.settle();
  }
}
