# Wiedza o projekcie (stan z 2026-12-26, apka 1.31, serwer 1.5.0)

## Serwer (`server/src`)
- `index.js`: połączenia WSS, `handle()` (wiadomości z telefonu), `quick()` (polecenia bez AI), `runMacro()`, karty agentów, relacja na żywo.
- `commands.js`: rozpoznawanie mowy na polecenia (`norm`, `simplify`, `parse`). `null` = nie wiadomo, idzie do AI.
- `macro.js`: `step()` (też przeglądarka i okna), `plan()` (kroki po „potem” albo `;`), `describe()`. Nowy rodzaj kroku dopisz w: `step`/`parse`, `quick`, `NAMES`/`describe`, opisie `save_macro` w `claude.js`, testach.
- `browser.js`: karty i zamykanie okien. `input.js` + `input.ps1`: klawiatura i mysz. `pc.js` + `windows.ps1`: okna, programy, sesje agentów. Procesy PowerShell są stałe (`lineProcess`), bo start nowego trwa ok. 0,4 s, a pytanie do stałego 40 ms.
- `tools.js`: rozpoznawanie YouTube, zrzutów, edycji, przewijania oraz własne polecenia (`commands.json` w danych). `run.js`: `execute()`, wykonanie kroków niezależnych od telefonu; `quick()` obsługuje tylko resztę.
- **Agent w terminalu: zamiast pisać skrypty, użyj `node rig.mjs "polecenie"`** w `server` (`--plan` tylko pokazuje kroki). Działa na prawdziwym ekranie, więc na prośbę użytkownika. Szanuje wyłącznik „Sterowanie PC”.
- `claude.js`: `Assistant` (domyślnie Haiku), `Translator`, `Courier` (listonosz), `UsageReader` (limity).
- `watch.js`: podgląd monitora na żywo. Telefon wysyła `watch` (`screen`, 0 = koniec; `id` 0–255), serwer odsyła klatki binarne: bajt `id` + JPEG, a telefon potwierdza każdą przez `watch_ok` (najwyżej 2 niepotwierdzone). Klatki robi osobny proces `shot.ps1` poleceniem `live`, ok. 35 ms na klatkę 3440x1440, 150–300 KB; działa tylko, gdy ktoś ogląda.
- `mods.js`: pobrania modów z publicznego `api.nexusmods.com/v2/graphql` (bez klucza, filtr `uploaderId` = `nexusUser`, wszystkie gry). Stan w `mods.json`; każde sprawdzenie, także automatyczne po połączeniu telefonu (`announceMods`), przesuwa punkt odniesienia. Lista używa istniejącego ekranu `pick` w apce, stąd ikona folderu. Test: `POCKET_RIG_MODS` (JSON z udawanymi modami).
- `mirror.js`: lustro telefonu (scrcpy). `control.js`, `limits.js`: sterowanie przez AI i wyłączniki. `security.js`: parowanie, certyfikat.
- Dane: `%LOCALAPPDATA%\pocket-rig` (`devices.json`, `session.json`, `mode.json`, `usage.json`, `mirror.json`). Makro na telefon: zapisz `phone-macros.json` jako `[{"name","text"}]` (nazwa do 20 znaków); serwer sprawdza co 3 s.
- Zmienne do testów: `POCKET_RIG_DRY`, `POCKET_RIG_DATA`, `POCKET_RIG_PORT`, `POCKET_RIG_TEST_CODE`, `POCKET_RIG_AGENTS` (JSON z udawanymi sesjami albo `@plik`).

## Wiadomości telefon → sesja w terminalu
- `Courier` to stały Haiku z jednym narzędziem `SendMessage`. Adres i treść wstawia hook programu. Dostarcza w 1–2 s; po 25 wiadomościach startuje świeży. Świeży był w pomiarze prawie tak samo szybki.
- Haiku czasem kończy turę bez wywołania `SendMessage` (błąd „narzędzie nie zostało użyte”, 2026-12-25; w próbie 16/16 dobrze, przyczyna nieznana). `Courier` ponawia raz, a `deliverTo` jeszcze raz ze świeżym listonoszem. Ponawiać wolno tylko błąd z `unsent`. Odpowiedź Haiku widać w oknie serwera.
- Nie wpisuj nazwy adresata w poleceniu dla listonosza: Claude Code nazywa sesję od pierwszego polecenia i listonosz przejmował cudzą nazwę.
- Sesje pomocnicze trafiają do `helperSessions`, żeby nie pokazywać się jako karty.
- `history()` w `pc.js` szuka frazy `przez Pocket Rig…: "…"`. Nie zmieniaj formatu wiadomości.
- Na karcie agenta Pocket Rig działają polecenia bez AI. Na karcie innego agenta wszystko idzie tylko do niego.

## Czat agenta (od 1.30)
- `history` (przy połączeniu i zmianie karty) i `live` niosą `at`, czas wpisu w logu sesji. Po nim apka pomija powtórki i dokłada brakujące wiadomości (`addHistory`). `live` idzie zawsze; czy czytać na głos, decyduje apka. Relacja rusza od ostatniego wpisu historii, więc między nimi nic nie ginie.
- `readLog` w `pc.js` czyta 8 MB końcówki, a potem tylko przyrost. Wcześniejszy odczyt ostatniego 1 MB gubił wiadomości, gdy w logu był duży zrzut.
- Do 1.29 wiadomości w trakcie pracy były tylko chwilowym statusem przy „Na żywo”, a bez niego nie było ich wcale.

## Wakeup (budzik, od 1.31)
- Serwer: `wake.js`, osobne połączenie `/wake?id=SESJA&worked=0|1`. Nie jest w `clients`, bo inaczej zabierałoby odpowiedzi czekające na apkę. Koniec pracy = 10 s bez statusu `busy`, bez shella i bez podagenta (`worksInBackground` w `pc.js`: shelle to bezpośrednie procesy potomne `claude.exe`, podagenci z logu). Decyzja użytkownika; `worked=1` pozwala zadzwonić, gdy agent skończył w czasie zerwania połączenia.
- Apka: `Wake.kt`. `WakeService` (usługa pierwszoplanowa `specialUse`; `dataSync` ma limit 6 h na dobę) działa, dopóki przełącznik jest włączony i otwarta jest karta agenta. Procesor i Wi-Fi trzyma tylko podczas pracy agenta. `AlarmActivity` pokazuje się nad blokadą.
- Agent, który skończył turę i czeka na zadanie w tle, ma status `idle`; stąd sprawdzanie shelli. Shell, który nigdy się nie kończy (np. serwer deweloperski), wstrzymuje budzik.
- Wpisom o końcu shelli w logu nie można ufać: części brakuje.

## Limity
Odczyt przez eksperymentalną metodę SDK `usage_EXPERIMENTAL_…` (to samo co `/usage`), koszt 0, bez modelu. Po aktualizacji SDK nazwa może się zmienić. Wtedy `UsageReader` zwraca `null`, a pasek pokazuje ostatni znany stan.

## Pułapki
- **adb `-e` trafia w telefon połączony po Wi-Fi**, gdy emulator jeszcze nie wstał. Tak 1.20 przypadkiem zainstalowała się na telefonie. `narzedzia/emu.sh` jest przypięty do `emulator-5554`.
- scrcpy domyślnie przenosi dźwięk na komputer i wycisza telefon, więc nie słychać lektora. Stąd `--no-audio`, a kafelek „Dźwięk lustra” to przełącza i otwiera lustro ponownie.
- Lustro po Wi-Fi: numer telefonu jest w `mirror.json`, adres z mDNS, łączymy się tylko z tym telefonem. Wymaga debugowania bezprzewodowego.
- Vivaldi: karty przełącza Ctrl+PageUp, a nie Ctrl+1 ani UI Automation. Aktywną kartę widać tylko w tytule okna. Przed każdym klawiszem sprawdzaj, czy okno jest na wierzchu.
- Vivaldi użytkownika nie ma skrótu do przywracania karty (sprawdzone 2026-12-25), więc „przywróć kartę” nie działa, dopóki użytkownik nie ustawi Ctrl+Shift+T. Program to wykrywa i mówi.
- Kafelki wysyłają `macro`, nie `say`. `say` na karcie innego agenta idzie do niego, więc do 1.28 lustro z kafelka tam nie działało, a bez AI nie działo się nic.
- Na karcie Pocket Rig polecenia bez AI przechwytują wypowiedź przed agentem. Dlatego samo „cofnij” i „zapisz” celowo nie są poleceniami.
- Pierwszy film z YouTube czytamy z kodu strony (`firstVideo`). Gdy YouTube go zmieni, otwiera się lista wyników.
- Pliki `.ps1` muszą mieć UTF-8 z BOM (PowerShell 5.1).
- Gdy test nie znajduje przycisku, w Git Bash ustaw `MSYS_NO_PATHCONV=1` (ścieżki `/sdcard`). Pythona nie ma; skrypty pisz w Node.
- Emulator nie sprawdzi mikrofonu, prawdziwego lektora ani scrcpy.

- Tło czatu: `figure()` w `MainActivity.kt`, obraz `drawable-nodpi/tlo_postac.webp`. Wycięty z tła Windows Terminal z czernią zamiast tła, rysowany przez `BlendMode.Plus`, więc nie wymaga przezroczystości.

## Diagnostyka telefonu przez adb (sprawdzone 2026-12-25)
Agent w terminalu może sprawdzić stan telefonu użytkownika, gdy działa debugowanie bezprzewodowe. Odczyt robi na zwykłą prośbę, także z telefonu. Każda zmiana (kopiowanie pliku, instalacja, uruchamianie, klikanie, ustawienia) i czytanie SMS-ów wymaga zgody wpisanej na komputerze.
- adb: `$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe`, w Git Bash `MSYS_NO_PATHCONV=1`. Najpierw znajdź właściwy telefon: `getprop ro.serialno` ma się zgadzać z `serial` w `mirror.json`. Potem zawsze `-s`.
- RAM: `grep Mem /proc/meminfo`, programy: `dumpsys meminfo` (część „Total PSS by process”).
- Procesor: `dumpsys cpuinfo` (`top -o` nie sortował poprawnie). Miejsce: `df -h /data`.
- Bateria: `dumpsys battery` (temperatura w dziesiątych stopnia), zużycie od ładowania: `dumpsys batterystats --charged`, nazwa z UID: `pm list packages --uid 10XXX` (u0a426 = 10426). Przegrzanie: `dumpsys thermalservice`, 0 = w normie.
- Awarie wszystkich aplikacji: `dumpsys dropbox`, szczegóły: `dumpsys dropbox --print data_app_crash` (też `data_app_anr`, `data_app_native_crash`).
- Nasza apka: `dumpsys activity exit-info pl.pocketrig` (czemu się zamknęła), `logcat -d --uid=UID '*:W'`, `logcat -b crash -d`, płynność: `dumpsys gfxinfo pl.pocketrig`.
- Plik na telefon (po zgodzie): `push` do `/sdcard/Download/`, potem porównaj `sha256sum` i odśwież spis: `content call --uri content://media --method scan_file --arg /storage/emulated/0/Download/PLIK`. Bez tego plik może zostać z `is_pending=1` i nie widać go w Pobranych (zdarzyło się z 1.29).
- Nie próbowano: zrzut ekranu telefonu użytkownika (`exec-out screencap -p`), klikanie, odczyt SMS-ów.

## Budowanie i testy
- Git przygotowany 2026-12-25 (gałąź `main`, `origin` = `iBl4St3R/pocket-rig`, token w `.git/config` jak w ImportAnyCar; nie wypisuj go). Commit i wysłanie tylko na prośbę.
- `archiwum/`: wydane wersje apki, `pocket-rig-X.Y.apk`. Po wydaniu nowej dołóż tu kopię.
- Serwer ma własną wersję w `server/package.json` (też w `package-lock.json`). Podnoś ją przy każdej zmianie serwera: `npm version X.Y.Z --no-git-tag-version`. Telefon dostaje ją w `hello`.
- APK: w `android` z `JAVA_HOME='C:\Program Files\Java\jdk-21'` uruchom `./gradlew :app:assembleDebug`.
- Emulator, z katalogu `server`: `. ../narzedzia/emu.sh; emu 18812 <pusty katalog>`, testy przez `"$A" -s emulator-5554 …`, na końcu `emuend` (usuwa też ten katalog). `sw x1 x2 y` przesuwa palcem, `st nazwa` mówi, który panel jest otwarty. Instaluje APK z `android/app/build`, więc najpierw zbuduj.
- Telefon: `bash narzedzia/wgraj.sh`, tylko za zgodą wpisaną na komputerze.

## Decyzje użytkownika
- Drobne zmiany wyglądu: użytkownik nie wymaga sprawdzania na emulatorze. Większe sprawdzaj.
- Mikrofon domyślnie automatyczny, ręczny jako przełącznik. Kolory stanów (`Good`, `Warn`) nie zależą od motywu, bo zielony znaczy „wolny / za darmo”.
- Panele na cały ekran, 3 kolumny, strony zmieniane tylko na dolnym pasku, bez przycisku X. Na dole po lewej klawiatura i przełącznik AUTO/RĘCZNY, w środku mikrofon, po prawej kolejno: apka, serwer, „by iBlaster”.
- „Na żywo” domyślnie wyłączone. Komunikatów „myślę” i „agent pracuje” nie czytać. Pomarańczowy przycisk „Cisza” usunięty, wystarczy prawy panel.
- Kropka makra: zielona = za darmo, pomarańczowa = zużywa limit (także „PL → angielski”, bo tłumaczy Haiku).
- Lampka agenta: pomarańczowa = pracuje, zielona = wolny, zielona ramka „skończył, zobacz” = koniec pracy.
- „Zamknij wszystkie karty” zostawia czyste Google. Terminali głosem nie zamykać.
- Crime City: `C:\Unity projects\CrimeCity`.

## Jeszcze niesprawdzone na żywo
- Wakeup na prawdziwym telefonie: głośność i całonocne działanie w tle (na emulatorze dzwoni przy zgaszonym ekranie i wymuszonym uśpieniu).
- Lista modów i komunikat o nowych pobraniach na prawdziwym telefonie (serwer sprawdzony testami i prawdziwym zapytaniem do Nexusa).
- Ręczny mikrofon (`manualMic`): Android dzieli mowę na fragmenty, więc sprawdzić, czy przy długich przerwach nie gubi słów i nie piszczy.
- „Zamknij wszystkie karty” nowym sposobem w prawdziwej przeglądarce.
- Kopiowanie zrzutu do schowka (zapis do pliku sprawdzony), „wklej”, „znajdź na stronie” i odtworzenie filmu przez „puść”.
- Podgląd monitora na żywo na prawdziwym telefonie: płynność po Wi-Fi i nagrzewanie (na emulatorze działa, też przybliżanie i powrót po zerwaniu połączenia).
- Dźwięk lustra w telefonie i po przełączeniu na komputer.
- Płynność lustra po Wi-Fi i polskie litery w lustrze.
- Mikrofon po zmianach z 1.19 (kończy po 2,5 s ciszy, na pierwsze słowo czeka 6 s).
- Raz prawy panel nie otworzył się po przeniesieniu makra na drugi panel; nie udało się powtórzyć.

## Odłożone pomysły
- Polecenie „stan telefonu” bez AI: bateria, RAM, procesor, miejsce i ostatnie awarie, przeczytane na głos. Użytkownik chce to może kiedyś, nie teraz. Jak: nowy krok `phone` w `macro.js`, wykonanie w `run.js`, a w `mirror.js` jest już wyszukiwanie telefonu (`pickPhone`, `findOnWifi`). Polecenia adb są w części „Diagnostyka telefonu”. Tylko odczyt.
- Podpis „by iBlaster” (`Signature()`) ma kiedyś prowadzić do repo; link poda użytkownik.
- Zasada: drobiazgi na kartę Asystent, większe zadania do agenta.
- Krótki dźwięk zamiast mówienia po makrze.
- Wyłączniki z telefonu blokujące też sesję w terminalu (wymaga zgody wpisanej na komputerze).
