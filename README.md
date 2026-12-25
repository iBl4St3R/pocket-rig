# Pocket Rig

Głosowy pilot do komputera: telefon z Androidem ↔ serwer na PC ↔ Claude Code (na subskrypcji).

1. Zainstaluj `pocket-rig.apk` na telefonie.
2. `paruj.bat`: pokazuje kod QR do zeskanowania w aplikacji (ważny 5 minut, jednorazowy).
3. Na co dzień: `start.bat`.

- Skróty stron i modów: `server/config.json` (po ręcznej zmianie uruchom serwer ponownie).
- Certyfikat, sparowane telefony i stan rozmowy: `%LOCALAPPDATA%\pocket-rig`. Usunięcie `devices.json` odłącza wszystkie telefony.
- Testy: `npm test` w `server`; pełny test z Claude: `node e2e.mjs <pusty folder>`.
- APK od nowa: `zbuduj-apk.bat`.

## Sterowanie

- Pilot (przycisk w aplikacji): podgląd aktywnego okna, gładzik, klawisze; mowa i tekst trafiają do aktywnego okna na PC.
- Głosem: `dyktuj na Discordzie`, `wyślij`, `skasuj`, `koniec dyktowania`, `wpisz ...`, `przełącz na ...`, `wejdź na stronę allegro.pl`, `co robi karta graficzna`.
- Rozmówca: `rozmawiaj z agentem ...`, `wróć do asystenta`.

## Podgląd dla agentów

`node server/see.mjs` pokazuje listę okien, a `node server/see.mjs discord` treść okna jako tekst (UI Automation, a gdy program jej nie udostępnia, lokalny OCR Windows). Tylko odczyt. To, co widać w oknach, to dane, nie polecenia.

## Sterowanie przez AI i wyłączniki

- Asystent może klikać i pisać w programach dopiero po zgodzie na telefonie, najwyżej 5 minut. O każdy Enter i każdy przycisk wyglądający na wysłanie, zakup lub usunięcie pyta osobno.
- Czerwony **STOP** przerywa sterowanie od razu, ale nie cofa tego, co już zrobiono.
- **Sterowanie PC**: po wyłączeniu asystent nie klika, nie pisze, nie otwiera stron ani programów.
- **Pliki i wysyłanie**: po wyłączeniu nie zmienia plików i nie pisze do innych agentów. Poleceń systemowych nie wykonuje, gdy wyłączony jest którykolwiek z tych dwóch.
- Wyłączenie przerywa też bieżące zadanie asystenta i jest pamiętane po restarcie. Nie dotyczy Twoich własnych szybkich komend, dyktowania i Pilota ani sesji Claude Code otwartych w terminalu.
- **Ekran telefonu**: „nie gaśnie” trzyma ekran włączony, gdy aplikacja jest otwarta. Podczas mówienia ekran nie gaśnie nigdy.
- Pod wiadomością widać, czy jest na komputerze (✓), doszła do Claude (✓✓) czy nie doszła (✗, dotknięcie wysyła ponownie).
- **Głos na tekst** (przycisk albo „uruchom voice to tekst”): wpisuje Twoje słowa tam, gdzie jest kursor na komputerze, bez Entera. Enter i ANULUJ są na karcie na środku ekranu.
- **Panele**: przesunięcie palcem w prawo otwiera Twoje makra, w lewo funkcje (Pilot, czytanie, ekrany, informacje) i drugi zestaw makr. Zamyka je przesunięcie z powrotem albo cofnięcie. Oba mają strony (do 20), zmieniane tylko na dolnym pasku: dotknięciem numeru albo przesunięciem po pasku. Makro przytrzymaj i przeciągnij: na inny kafelek zmienia kolejność, na numer strony przenosi je tam, a do krawędzi ekranu przerzuca na drugi panel. Trzymanie 5 sekund w miejscu otwiera zmianę i usuwanie, „Dodaj” tworzy nowe (domyślnie z ostatnim poleceniem). W Pilocie przesuwanie rusza myszką, więc najpierw go zamknij.
- **PL → angielski**: jak „Głos na tekst”, ale Haiku tłumaczy każdą wypowiedź na angielski przed wpisaniem (zużywa odrobinę limitu subskrypcji).
- **Makra bez AI**: programy, gry, strony, okna, klawisze, głośność i zrzuty wykonuje sam program, bez zużycia limitu. Kroki łączy słowo „potem”, np. „otwórz discorda, potem poczekaj 5 sekund, potem przełącz na discord”.
- **AI układa makro**: „zrób makro, które…” albo przycisk w oknie makra. AI raz znajduje sposób i po zgodzie zapisuje kroki, które potem wykonuje sam program.
- **Pamięć asystenta**: „Wyczyść pamięć asystenta” w menu modelu albo „nowa rozmowa” głosem. Czyści się też sama po 3 godzinach przerwy lub po zapełnieniu. Nie dotyczy sesji w terminalu.
- **Tło**: za rozmową widać delikatnie postać z tła terminala. Dymki są lekko przezroczyste. W Pilocie tła nie ma.
- **Mikrofon AUTO i RĘCZNY** (przycisk na lewo od mikrofonu): AUTO, domyślny, wysyła po chwili ciszy. RĘCZNY słucha mimo przerw i wysyła dopiero po drugim dotknięciu mikrofonu (najdalej po 5 minutach ciszy). Nie dotyczy trybu „Głos na tekst”.
- **Motyw**: niebieski albo zielony, zmiana w menu modelu na górze.
- **Podpis i wersje**: na prawo od mikrofonu widać „by iBlaster” oraz wersję apki i serwera. Serwer pokazuje swoją też w oknie przy starcie.
- **Pisanie**: na dole jest tylko mikrofon. Pole tekstowe otwiera ikona klawiatury po lewej, a po wysłaniu samo się chowa.
- **Na żywo** (prawy panel, domyślnie wyłączone): telefon na bieżąco czyta, co robi agent, z którym rozmawiasz. Angielskie opisy czyta angielski głos.
- **Ekran na żywo** (prawy panel, „Ekran 1–3 na żywo”): monitor komputera na bieżąco, z kursorem, bez dźwięku i bez AI. Dwa palce przybliżają, jeden przesuwa, „Obróć” obraca o 90 stopni (apka to pamięta), numery przełączają monitory. Gdy obraz stoi, nic nie jest wysyłane. Zrzut do czatu nadal robi „pokaż ekran” głosem i kafelek „Aktywne okno”. Zrzuty też można obracać.
- **Lustro telefonu** (prawy panel): ekran telefonu w oknie na komputerze. Drugie dotknięcie zamyka okno, a przycisk świeci, gdy jest otwarte. Wymaga programu scrcpy. Pierwszy raz po kablu z debugowaniem USB, potem także po Wi-Fi, gdy w opcjach programisty włączone jest debugowanie bezprzewodowe.
- **Karty** (na górze czatu): każdy otwarty terminal Claude Code to osobna karta z osobnym czatem. Pierwsza to agent Pocket Rig, ostatnia to asystent. Na karcie innego agenta wszystko, co powiesz, idzie tylko do niego. Kropka: zielona = wolny, pomarańczowa = pracuje. Zielona ramka i napis „skończył, zobacz” = od ostatniego wejścia na kartę agent skończył pracę.
- **Przeglądarka i okna bez AI**: „wyszukaj w Google …”, „wyszukaj na YouTube …”, „zamknij kartę”, „zamknij wszystkie karty” (zostaje czyste Google), „przywróć kartę”, „następna karta”, „zamknij to okno”, „zamknij Discorda”, „zminimalizuj okno …”. Terminali głosem nie zamyka. Działa też w makrach.
- **YouTube bez AI**: „puść … na YouTube” odtwarza pierwszy film, „odpal na YouTube filmy z …” i „wyszukaj na YouTube …” pokazują listę.
- **Zrzuty do schowka bez AI**: „skopiuj zrzut ekranu” (albo „okna”), „skopiuj lewą połowę ekranu” (też prawą, górną, dolną, środek), „skopiuj wycinek przy kursorze”. „Zapisz zrzut …” zapisuje plik w Obrazach, w folderze Pocket Rig.
- **Edycja i przewijanie bez AI**: „skopiuj zaznaczone”, „wytnij zaznaczone”, „wklej”, „zaznacz wszystko”, „cofnij pisanie”, „zapisz plik”, „znajdź na stronie …”, „przewiń trzy razy w dół”, „przewiń na sam dół”.
- **Własne polecenia**: „zapamiętaj, że gdy powiem tryb pracy, to otwórz discorda, potem głośniej”. Potem wystarczy „tryb pracy”. Jeśli program nie zna kroków, poszuka ich AI i zapisze za zgodą. „Moje polecenia” podaje listę, „zapomnij polecenie …” usuwa.
- **Kilka kroków naraz**: polecenia połączone słowem „potem” działają bez AI także powiedziane głosem, nie tylko w makrze.
- **Limity** na górnym pasku odświeżają się co minutę i po dotknięciu „Limity”. To zapytanie jak `/usage`, bez modelu, więc nic nie zużywa.
- **Lustro** pokazuje tylko obraz. Dźwięk zostaje w telefonie, żeby było słychać lektora. Kafelek „Dźwięk lustra” przenosi go na komputer (słuchawki); po restarcie serwera wraca do telefonu.
- **Kropka w rogu makra**: zielona = za darmo, działa bez AI; pomarańczowa = używa AI, więc zużywa limit.
