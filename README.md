# Pocket Rig

Głosowy pilot do komputera z Windows 11. Telefon z Androidem łączy się przez domowe Wi-Fi z małym serwerem na PC, a ten w razie potrzeby korzysta z **Claude Code na Twojej subskrypcji**. Żadnych kluczy API.

Do czego to służy:

- rozmawiasz z agentami Claude Code, którzy pracują na komputerze, także leżąc na kanapie,
- otwierasz programy, gry i strony, sterujesz oknami, głośnością i przeglądarką (większość bez AI),
- dyktujesz tekst tam, gdzie stoi kursor,
- podglądasz monitory na żywo, a ekran telefonu pokazujesz na komputerze.

| Czat | Praca agenta | Makra |
|:---:|:---:|:---:|
| <img src="docs/czat.png" width="260" alt="Czat z agentem"> | <img src="docs/agent.png" width="260" alt="Odpowiedź agenta w terminalu"> | <img src="docs/makra.png" width="260" alt="Panel z makrami"> |

## Spis treści

- [Instalacja](#instalacja)
- [Codzienne używanie](#codzienne-używanie)
- [Ekran główny](#ekran-główny)
- [Polecenia głosowe](#polecenia-głosowe)
- [Makra](#makra)
- [Agenci w terminalu](#agenci-w-terminalu)
- [Ekran, lustro telefonu i budzik](#ekran-lustro-telefonu-i-budzik)
- [Bezpieczeństwo i zgody](#bezpieczeństwo-i-zgody)
- [Bez AI i bez internetu](#bez-ai-i-bez-internetu)
- [Konfiguracja](#konfiguracja)
- [Gdy coś nie działa](#gdy-coś-nie-działa)
- [Dla programisty](#dla-programisty)

## Instalacja

Potrzebne:

- Windows 11,
- [Node.js](https://nodejs.org) (sprawdzone na wersji 24),
- [Claude Code](https://claude.com/claude-code) zalogowany na subskrypcję (w terminalu `claude`, potem `/login`),
- telefon z Androidem 8 lub nowszym w tej samej sieci Wi-Fi.

Kroki:

1. Sklonuj repozytorium i w folderze `server` uruchom `npm install`.
2. Zainstaluj na telefonie najnowszy plik APK z folderu [`archiwum`](archiwum).
3. Na komputerze uruchom `paruj.bat`. Pokaże kod QR ważny 5 minut, jednorazowy. Jeśli Windows zapyta o zaporę, zezwól na sieć prywatną.
4. W aplikacji dotknij **Skanuj kod**.

`paruj.bat` od razu włącza serwer, więc nie zamykaj okna. Nową wersję apki instaluj przez „Aktualizuj”. Odinstalowanie kasuje parowanie i makra.

## Codzienne używanie

1. Uruchom `start.bat` na komputerze (okno można zminimalizować).
2. Otwórz Pocket Rig na telefonie.
3. Zielona kropka u góry oznacza połączenie. Dotknij mikrofonu i mów.

## Ekran główny

- **Górny pasek**: RAM, procesor, limit subskrypcji (odświeża się co minutę i po dotknięciu, nic nie zużywa) oraz wybór modelu, motywu i czyszczenie pamięci asystenta.
- **Karty**: każdy otwarty terminal Claude Code to osobna karta z osobnym czatem. Ostatnia to asystent. Kropka zielona = wolny, pomarańczowa = pracuje. Zielona ramka i „skończył, zobacz” = skończył od Twojej ostatniej wizyty.
- **Sterowanie PC**, **Pliki i wysyłanie**: wyłączniki dla asystenta (patrz [Bezpieczeństwo](#bezpieczeństwo-i-zgody)).
- **Ekran telefonu**: „nie gaśnie” trzyma ekran włączony, gdy apka jest otwarta. Podczas mówienia nie gaśnie nigdy.
- **Mikrofon**: w trybie **AUTO** wysyła po chwili ciszy. W trybie **RĘCZNY** słucha mimo przerw i wysyła po drugim dotknięciu (najdalej po 5 minutach ciszy).
- **Klawiatura** (lewy dolny róg): pisanie zamiast mówienia.
- **Znaczki pod wiadomością**: ✓ jest na komputerze, ✓✓ doszła do Claude, ✗ nie doszła (dotknij, aby wysłać ponownie).

### Panele

Przesunięcie palcem **w prawo** otwiera makra, **w lewo** funkcje (Pilot, czytanie, ekrany, informacje) i drugi zestaw makr. Zamyka je przesunięcie z powrotem albo gest cofania.

- **Pilot**: podgląd aktywnego okna, gładzik i klawisze. Mowa i tekst trafiają do aktywnego okna na PC. Przesuwanie rusza myszką, więc przed otwarciem paneli zamknij Pilota.
- **Na żywo** (domyślnie wyłączone): telefon na bieżąco czyta, co robi agent. Bez tego czyta tylko odpowiedzi na to, co wysłano z telefonu.

## Polecenia głosowe

Wszystkie poniższe poza „PL → angielski” działają **bez AI**, więc nie zużywają limitu.

| Co chcesz | Powiedz |
|---|---|
| Dyktować w programie | „dyktuj na Discordzie”, „wyślij”, „skasuj”, „koniec dyktowania” |
| Wpisać tekst lub przełączyć okno | „wpisz …”, „przełącz na …” |
| Strony i wyszukiwanie | „wejdź na stronę allegro.pl”, „wyszukaj w Google …” |
| YouTube | „puść … na YouTube” (pierwszy film), „wyszukaj na YouTube …” (lista) |
| Karty i okna | „zamknij kartę”, „następna karta”, „przywróć kartę”, „zamknij to okno”, „zamknij Discorda”, „zminimalizuj okno …” |
| Edycja i przewijanie | „skopiuj zaznaczone”, „wklej”, „zaznacz wszystko”, „cofnij pisanie”, „zapisz plik”, „znajdź na stronie …”, „przewiń trzy razy w dół” |
| Zrzuty | „pokaż ekran”, „skopiuj zrzut ekranu”, „skopiuj lewą połowę ekranu”, „skopiuj wycinek przy kursorze”, „zapisz zrzut …” (Obrazy, folder Pocket Rig) |
| Komputer | „co robi karta graficzna” |
| Kilka kroków | „otwórz discorda, potem głośniej” |

- **Własne polecenia**: „zapamiętaj, że gdy powiem tryb pracy, to otwórz discorda, potem głośniej”. Później wystarczy „tryb pracy”. „Moje polecenia” podaje listę, „zapomnij polecenie …” usuwa. Jeśli program nie zna kroków, poszuka ich AI i zapisze za zgodą.
- **Rozmówca**: „rozmawiaj z agentem …”, „wróć do asystenta”.
- **Głos na tekst** (przycisk albo „uruchom voice to tekst”): wpisuje słowa tam, gdzie jest kursor, bez Entera. Enter i ANULUJ są na karcie na środku ekranu.
- **PL → angielski**: to samo, ale Haiku tłumaczy każdą wypowiedź przed wpisaniem (zużywa odrobinę limitu).

Na karcie innego agenta niż Pocket Rig wszystko, co powiesz, idzie tylko do niego.

## Makra

Kafelki w panelach. **Zielona kropka** = za darmo, bez AI. **Pomarańczowa** = używa AI, więc zużywa limit.

- **Dodawanie**: „Dodaj” (domyślnie z ostatnim poleceniem). Kroki łącz słowem „potem”, np. „otwórz discorda, potem poczekaj 5 sekund, potem przełącz na discord”.
- **Z pomocą AI**: „zrób makro, które…”. AI raz znajduje sposób i po zgodzie zapisuje kroki, które potem wykonuje sam program.
- **Przenoszenie**: przytrzymaj i przeciągnij na inny kafelek (kolejność), na numer strony (inna strona) albo do krawędzi ekranu (drugi panel).
- **Zmiana i usuwanie**: trzymaj kafelek 5 sekund w miejscu.
- **Strony**: do 20 na panel, zmieniane na dolnym pasku.

## Agenci w terminalu

1. W folderze projektu uruchom `claude` (albo `claude --continue`).
2. W apce pojawi się nowa karta. Wejdź na nią i mów.

Na karcie widać wszystkie wiadomości agenta, także napisane, gdy apka była zamknięta. **Zgody, o które pyta agent, zatwierdzasz przy komputerze.**

Agent może też sprawdzić, co jest na ekranie: `node server/see.mjs` pokazuje listę okien, a `node server/see.mjs discord` treść okna jako tekst. Tylko odczyt.

## Ekran, lustro telefonu i budzik

### Ekran komputera na telefonie

Prawy panel, **Ekran 1–3 na żywo**. Obraz z kursorem, bez dźwięku i bez AI. Dwa palce przybliżają, jeden przesuwa, „Obróć” obraca, numery przełączają monitory.

### Lustro: ekran telefonu na komputerze

Jednorazowe przygotowanie:

1. Zainstaluj na PC [scrcpy](https://github.com/Genymobile/scrcpy): `winget install Genymobile.scrcpy`.
2. W telefonie włącz opcje programisty (Informacje o telefonie → 7 razy w „Numer kompilacji”).
3. W opcjach programisty włącz **Debugowanie USB**.
4. Podłącz telefon kablem, uruchom lustro i na telefonie dotknij **Zezwól**.
5. Żeby później działało bez kabla, włącz też **Debugowanie bezprzewodowe** (Android 11+).

Użycie: prawy panel → **Lustro telefonu** (albo powiedz „lustro telefonu”). Drugie dotknięcie zamyka okno. Lustro pokazuje tylko obraz, dźwięk zostaje w telefonie, żeby było słychać lektora. Kafelek **Dźwięk lustra** przenosi go na komputer.

### Wakeup (budzik)

Prawy panel, domyślnie wyłączony. Dzwoni alarmem i wibruje, gdy agent z otwartej karty skończy pracę, także przy zgaszonym ekranie, aż dotkniesz „OK, wyłącz”. „Skończył” znaczy: przez 10 sekund nic nie robi i nie ma włączonego shella ani podagenta. Po 5 minutach bez połączenia w trakcie pracy przychodzi zwykłe powiadomienie.

## Bezpieczeństwo i zgody

- Asystent klika i pisze w programach **dopiero po zgodzie na telefonie**, najwyżej przez 5 minut. O każdy Enter i każdy przycisk wyglądający na wysłanie, zakup lub usunięcie pyta osobno.
- Czerwony **STOP** przerywa sterowanie od razu, ale nie cofa tego, co już zrobiono.
- **Sterowanie PC** wyłączone: asystent nie klika, nie pisze, nie otwiera stron ani programów.
- **Pliki i wysyłanie** wyłączone: nie zmienia plików i nie pisze do innych agentów.
- Poleceń systemowych asystent nie wykonuje, gdy którykolwiek z tych dwóch jest wyłączony.
- Wyłączniki są pamiętane po restarcie. Nie dotyczą Twoich szybkich komend, dyktowania, Pilota ani sesji w terminalu.
- Pamięć asystenta czyścisz w menu modelu albo mówiąc „nowa rozmowa”. Czyści się też sama po 3 godzinach przerwy lub po zapełnieniu.
- Serwer usuwa zmienne `ANTHROPIC_*` i `CLAUDE_CODE_USE_*`, więc nie przełączy się na płatne API. Płatne dodatkowe użycie włączone na koncie Claude obowiązuje też tutaj.

## Bez AI i bez internetu

Telefon łączy się z komputerem przez domową sieć, nie przez chmurę.

| Funkcja | Bez Claude (np. wyczerpany limit) | Bez internetu |
|---|---|---|
| Połączenie, stan komputera, makra bez AI, Pilot, zrzuty | działa | działa |
| Głos na tekst i komendy głosowe | działa | z pobranym polskim rozpoznawaniem mowy |
| Czytanie na głos | działa | z pobranym polskim głosem |
| PL → angielski, asystent, nowe makra z AI, rozmowa z agentami | nie działa | nie działa |

## Konfiguracja

Plik `server/config.json` (po zmianie uruchom serwer ponownie):

- `port`: port serwera (domyślnie 8765),
- `reposDir`: folder z Twoimi repozytoriami,
- `sites`, `folders`, `contacts`: skróty do stron i folderów oraz jak rozpoznawać nazwy,
- `nexusUser`: numer konta Nexus Mods. „Moje mody” albo „ile nowych pobrań” pokazuje Twoje mody z liczbą pobrań, a po wejściu do apki telefon mówi, ile przybyło.

Certyfikat, sparowane telefony i stan rozmowy są w `%LOCALAPPDATA%\pocket-rig`. Usunięcie `devices.json` odłącza wszystkie telefony.

## Gdy coś nie działa

| Objaw | Co zrobić |
|---|---|
| „Szukam komputera…” | Sprawdź, czy `start.bat` działa i czy telefon jest w tym samym Wi-Fi, bez VPN. |
| Nadal nie łączy, a wcześniej działało | Router mógł zmienić adres komputera. W menu wybierz „Rozłącz z komputerem” i sparuj ponownie. |
| „Port jest zajęty” | Serwer działa już w innym oknie. Zostaw tylko jeden. |
| „Claude nie ma dostępu do konta” | W terminalu `claude`, potem `/login`. |
| Nowa funkcja nie działa po aktualizacji | Zamknij okno serwera i uruchom `start.bat` ponownie. |

## Dla programisty

- `server/`: serwer Node.js. Testy: `npm test`; pełny test z Claude: `node e2e.mjs <pusty folder>`.
- `android/`: apka Kotlin/Compose. Budowanie: `zbuduj-apk.bat` (wymaga JDK 21 i Android SDK).
- `archiwum/`: wydane wersje APK.
- [`WIEDZA.md`](WIEDZA.md): budowa, pułapki, testy i stan prac.

---

by iBlaster
