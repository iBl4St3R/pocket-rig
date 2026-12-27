# Pocket Rig

A voice remote for a Windows 11 PC. An Android phone connects over your home Wi-Fi to a small server on the PC, which uses **Claude Code on your own subscription** when needed. No API keys.

What it does:

- talk to the Claude Code agents working on your computer, even from the couch,
- open apps, games and websites, and control windows, volume and the browser (mostly without AI),
- dictate text wherever the cursor is,
- watch your monitors live, and show your phone screen on the computer.

> **Note:** the app's interface and voice commands are in Polish. In this document, button names and spoken phrases are given in Polish, with English translations.

| Chat | Agent at work | Macros |
|:---:|:---:|:---:|
| <img src="docs/czat.png" width="260" alt="Chat with an agent"> | <img src="docs/agent.png" width="260" alt="Agent reply in the terminal"> | <img src="docs/makra.png" width="260" alt="Macro panel"> |

## Contents

- [Installation](#installation)
- [Daily use](#daily-use)
- [Main screen](#main-screen)
- [Voice commands](#voice-commands)
- [Macros](#macros)
- [Agents in the terminal](#agents-in-the-terminal)
- [Screen, phone mirror and alarm](#screen-phone-mirror-and-alarm)
- [Safety and permissions](#safety-and-permissions)
- [Without AI and without internet](#without-ai-and-without-internet)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [For developers](#for-developers)

## Installation

Requirements:

- Windows 11,
- [Node.js](https://nodejs.org) (tested with version 24),
- [Claude Code](https://claude.com/claude-code) signed in with a subscription (run `claude` in a terminal, then `/login`),
- a phone with Android 8 or newer on the same Wi-Fi network.

Steps:

1. Clone the repository and run `npm install` in the `server` folder.
2. Install the latest APK from the [`archiwum`](archiwum) folder on your phone.
3. On the computer, run `paruj.bat` (pairing). It shows a single-use QR code valid for 5 minutes. If Windows asks about the firewall, allow private networks.
4. In the app, tap **Skanuj kod** (Scan code).

`paruj.bat` also starts the server, so keep the window open. Install new app versions as an update. Uninstalling the app deletes the pairing and your macros.

## Daily use

1. Run `start.bat` on the computer (you can minimise the window).
2. Open Pocket Rig on your phone.
3. A green dot at the top means you're connected. Tap the microphone and speak.

## Main screen

- **Top bar**: RAM, CPU, subscription limit (refreshes every minute and on tap, costs nothing), plus model and theme selection and clearing the assistant's memory.
- **Tabs**: every open Claude Code terminal is a separate tab with its own chat. The last one is the assistant. Green dot = idle, orange = working. A green frame and "skończył, zobacz" (finished, take a look) means it finished since your last visit.
- **Sterowanie PC** (PC control), **Pliki i wysyłanie** (Files and sending): switches that limit the assistant (see [Safety](#safety-and-permissions)).
- **Ekran telefonu** (Phone screen): "nie gaśnie" (stay on) keeps the screen on while the app is open. It never turns off while you're speaking.
- **Microphone**: in **AUTO** mode it sends after a short silence. In **RĘCZNY** (manual) mode it keeps listening through pauses and sends on the second tap (at the latest after 5 minutes of silence).
- **Keyboard** (bottom left corner): type instead of speaking.
- **Message marks**: ✓ reached the computer, ✓✓ reached Claude, ✗ not delivered (tap to resend).

### Panels

Swipe **right** to open macros, **left** for tools (remote, reading, screens, information) and a second set of macros. Swipe back or use the back gesture to close them.

- **Pilot** (Remote): preview of the active window, a touchpad and keys. Speech and text go to the active window on the PC. Swiping moves the mouse, so close the remote before opening panels.
- **Na żywo** (Live, off by default): the phone reads out what the agent is doing as it happens. Without it, the phone only reads replies to messages sent from the phone.

## Voice commands

Commands are spoken in Polish. All of those below except "PL → angielski" work **without AI**, so they don't use your limit.

| What you want | Say (in Polish) |
|---|---|
| Dictate into an app | „dyktuj na Discordzie” (dictate on Discord), „wyślij” (send), „skasuj” (delete), „koniec dyktowania” (stop dictating) |
| Type text or switch windows | „wpisz …” (type …), „przełącz na …” (switch to …) |
| Websites and search | „wejdź na stronę allegro.pl” (go to the site …), „wyszukaj w Google …” (search Google for …) |
| YouTube | „puść … na YouTube” (play … on YouTube, first video), „wyszukaj na YouTube …” (search YouTube, list) |
| Tabs and windows | „zamknij kartę” (close tab), „następna karta” (next tab), „przywróć kartę” (reopen tab), „zamknij to okno” (close this window), „zamknij Discorda” (close Discord), „zminimalizuj okno …” (minimise window …) |
| Editing and scrolling | „skopiuj zaznaczone” (copy selection), „wklej” (paste), „zaznacz wszystko” (select all), „cofnij pisanie” (undo typing), „zapisz plik” (save file), „znajdź na stronie …” (find on page …), „przewiń trzy razy w dół” (scroll down three times) |
| Screenshots | „pokaż ekran” (show screen), „skopiuj zrzut ekranu” (copy screenshot), „skopiuj lewą połowę ekranu” (copy left half), „skopiuj wycinek przy kursorze” (copy area at cursor), „zapisz zrzut …” (save screenshot, to Pictures, Pocket Rig folder) |
| Computer | „co robi karta graficzna” (what is the graphics card doing) |
| Several steps | „otwórz discorda, potem głośniej” (open Discord, then louder) |

- **Your own commands**: „zapamiętaj, że gdy powiem tryb pracy, to otwórz discorda, potem głośniej” (remember that when I say "work mode", open Discord, then louder). After that, „tryb pracy” is enough. „Moje polecenia” (my commands) lists them, „zapomnij polecenie …” (forget command …) removes one. If the program doesn't know the steps, AI finds them and saves them with your permission.
- **Who you're talking to**: „rozmawiaj z agentem …” (talk to agent …), „wróć do asystenta” (back to the assistant).
- **Voice to text** (button **Głos na tekst**, or say „uruchom voice to tekst”): types your words where the cursor is, without pressing Enter. Enter and ANULUJ (cancel) are on the card in the middle of the screen.
- **PL → angielski** (Polish to English): the same, but Haiku translates each utterance before typing it (uses a little of your limit).

On the tab of an agent other than Pocket Rig, everything you say goes only to that agent.

## Macros

Tiles in the panels. **Green dot** = free, no AI. **Orange** = uses AI, so it counts against your limit.

- **Adding**: **Dodaj** (Add), pre-filled with your last command. Chain steps with the word „potem” (then), e.g. „otwórz discorda, potem poczekaj 5 sekund, potem przełącz na discord” (open Discord, then wait 5 seconds, then switch to Discord).
- **With AI help**: „zrób makro, które…” (make a macro that…). AI works out how once and, with your permission, saves the steps, which the program then runs on its own.
- **Moving**: hold and drag onto another tile (order), onto a page number (another page) or to the edge of the screen (the other panel).
- **Editing and deleting**: hold the tile still for 5 seconds.
- **Pages**: up to 20 per panel, switched on the bottom bar.

## Agents in the terminal

1. Run `claude` (or `claude --continue`) in your project folder.
2. A new tab appears in the app. Open it and speak.

The tab shows all of the agent's messages, including those written while the app was closed. **You approve the agent's permission requests at the computer.**

An agent can also check what's on the screen: `node server/see.mjs` lists the windows, and `node server/see.mjs discord` returns a window's content as text. Read-only.

## Screen, phone mirror and alarm

### Computer screen on your phone

Right panel, **Ekran 1–3 na żywo** (Screen 1–3 live). Picture with cursor, no sound, no AI. Pinch to zoom, drag with one finger to pan, **Obróć** rotates, and the numbers switch monitors.

### Mirror: phone screen on your computer

One-time setup:

1. Install [scrcpy](https://github.com/Genymobile/scrcpy) on the PC: `winget install Genymobile.scrcpy`.
2. Enable developer options on the phone (About phone → tap "Build number" 7 times).
3. In developer options, enable **USB debugging**.
4. Connect the phone with a cable, start the mirror and tap **Allow** on the phone.
5. To use it without a cable later, also enable **Wireless debugging** (Android 11+).

Usage: right panel → **Lustro telefonu** (Phone mirror), or say „lustro telefonu”. Tap again to close the window. The mirror shows picture only; sound stays on the phone so you can hear the app reading. The **Dźwięk lustra** (Mirror sound) tile moves it to the computer.

### Wakeup (alarm)

Right panel, off by default. Rings and vibrates when an agent on an open tab finishes its work, even with the screen off, until you tap **OK, wyłącz** (OK, turn off). "Finished" means it has done nothing for 10 seconds and has no shell or subagent running. If the connection is lost for 5 minutes while it's working, you get an ordinary notification.

## Safety and permissions

- The assistant clicks and types in apps **only after you approve it on the phone**, for at most 5 minutes. It asks separately before every Enter and every button that looks like sending, buying or deleting.
- The red **STOP** button stops the control immediately, but doesn't undo what has already been done.
- **Sterowanie PC** (PC control) off: the assistant doesn't click, type, or open websites or apps.
- **Pliki i wysyłanie** (Files and sending) off: it doesn't change files or write to other agents.
- The assistant runs no system commands while either of those two is off.
- The switches are remembered after a restart. They don't apply to your quick commands, dictation, the remote or terminal sessions.
- Clear the assistant's memory in the model menu or by saying „nowa rozmowa” (new conversation). It also clears itself after a 3-hour break or when full.
- The server removes `ANTHROPIC_*` and `CLAUDE_CODE_USE_*` variables, so it won't switch to the paid API. If paid extra usage is enabled on your Claude account, it applies here too.

## Without AI and without internet

The phone connects to the computer over your home network, not through the cloud.

| Feature | Without Claude (e.g. limit used up) | Without internet |
|---|---|---|
| Connection, computer status, macros without AI, remote, screenshots | works | works |
| Voice to text and voice commands | works | with Polish speech recognition downloaded |
| Reading aloud | works | with a Polish voice downloaded |
| PL → angielski, assistant, new AI macros, talking to agents | doesn't work | doesn't work |

## Configuration

File `server/config.json` (restart the server after changing it):

- `port`: server port (default 8765),
- `reposDir`: the folder with your repositories,
- `sites`, `folders`, `contacts`: shortcuts to websites and folders, and how to recognise names,
- `nexusUser`: your Nexus Mods account number. „Moje mody” (my mods) or „ile nowych pobrań” (how many new downloads) shows your mods with download counts, and when you open the app the phone tells you how many were added.

The certificate, paired phones and conversation state are stored in `%LOCALAPPDATA%\pocket-rig`. Deleting `devices.json` disconnects all phones.

## Troubleshooting

| Symptom | What to do |
|---|---|
| „Szukam komputera…” (Looking for the computer) | Check that `start.bat` is running and the phone is on the same Wi-Fi, without a VPN. |
| Still not connecting, but it worked before | The router may have changed the computer's address. Choose „Rozłącz z komputerem” (Disconnect from computer) in the menu and pair again. |
| „Port jest zajęty” (Port is in use) | The server is already running in another window. Keep only one. |
| „Claude nie ma dostępu do konta” (Claude can't access the account) | Run `claude` in a terminal, then `/login`. |
| A new feature doesn't work after an update | Close the server window and run `start.bat` again. |

## For developers

- `server/`: Node.js server. Tests: `npm test`; full test with Claude: `node e2e.mjs <empty folder>`.
- `android/`: Kotlin/Compose app. Build with `zbuduj-apk.bat` (needs JDK 21 and the Android SDK).
- `archiwum/`: released APK versions.
- [`WIEDZA.md`](WIEDZA.md): architecture, pitfalls, testing and work status (in Polish).

---

by iBlaster
