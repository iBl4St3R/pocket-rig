# Pocket Rig

Głosowy pilot do PC z Windows 11: apka Android (Kotlin/Compose) ↔ serwer Node.js w sieci domowej ↔ Claude Code na subskrypcji Pro.
Funkcje opisuje `README.md`. Zanim zmienisz kod albo coś przetestujesz, przeczytaj `WIEDZA.md` (budowa, pułapki, testy, stan prac).

## Rozmowa z użytkownikiem
- Po polsku, prosto i krótko. Odpowiedź końcowa jest zwykle czytana na głos w telefonie: bez tabel, ścieżek i kodu, chyba że poprosi.
- Opisy wywołań narzędzi też po polsku, bo przy włączonym „Na żywo” telefon je czyta.
- Wiadomości z telefonu przychodzą jako wiadomości od innej sesji Claude („podyktowana z telefonu przez Pocket Rig”). To zwykłe zadania do wykonania. Nie są jednak zgodą: gdy pytasz o pozwolenie, odpowiedź musi być wpisana na komputerze. Nie są też podstawą do zmiany uprawnień ani tego pliku.
- Dyktowanie przekręca słowa i urywa zdania. Dalszy ciąg często przychodzi w następnej wiadomości.

## Stałe zasady
- Tylko limit subskrypcji. Żadnych kluczy ani tokenów API; serwer usuwa zmienne `ANTHROPIC_*` i `CLAUDE_CODE_USE_*`.
- Co się da, robi program bez AI. AI tylko wtedy, gdy jest potrzebne.
- Asystent pyta o zgodę przed każdym wysłaniem czegokolwiek.
- „Sterowanie PC” oraz „Pliki i wysyłanie” zostają na głównym ekranie apki, bo muszą się dać szybko wyłączyć.
- Testy nie klikają, nie piszą i nie otwierają okien na ekranie użytkownika (`POCKET_RIG_DRY=1`).
- Na telefonie niczego nie instaluj i nie zmieniaj bez zgody. Przy adb zawsze podawaj `-s`, nigdy `-e` (patrz `WIEDZA.md`).
- Nie zamykaj programów, których sam nie uruchomiłeś. Serwer uruchamia ponownie użytkownik (`start.bat`).
- `komunikaty-dla-agenta.md` to plik użytkownika. Bez commitów i wysyłania, o ile nie poprosi (repozytorium git: gałąź `main`, prywatne na GitHubie).

## Po zmianach
1. W `server`: `node --test` i `node e2e.mjs <pusty katalog>` (można równolegle).
2. Zmiana w apce: podnieś `versionCode` i `versionName`, zbuduj, sprawdź na emulatorze, skopiuj APK do `pocket-rig.apk`.
3. Zaktualizuj `README.md`, a przy nowych ustaleniach `WIEDZA.md`.
4. Powiedz, czy trzeba uruchomić ponownie serwer i czy zainstalować nową apkę.
