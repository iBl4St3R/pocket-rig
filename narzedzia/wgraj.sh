# Instaluje pocket-rig.apk na telefonie użytkownika (USB albo Wi-Fi). Uruchamiać tylko po jego zgodzie wpisanej na komputerze.
cd "$(dirname "$0")/.." || exit 1
A="$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"
K=$(grep -o '"serial": *"[^"]*"' "$LOCALAPPDATA/pocket-rig/mirror.json" | cut -d'"' -f4)
[ -z "$K" ] && { echo "nieznany telefon: raz otworz lustro po kablu"; exit 1; }
for i in 1 2 3 4; do
  N=""
  for d in $("$A" devices | tr -d '\r' | awk '$2=="device" && $1 !~ /^emulator/ {print $1}'); do [ "$("$A" -s "$d" shell getprop ro.serialno | tr -d '\r')" = "$K" ] && N=$d; done
  [ -n "$N" ] && break
  H=$("$A" mdns services | tr -d '\r' | grep "adb-$K-" | grep _adb-tls-connect | awk '{print $NF}' | head -1); [ -n "$H" ] && "$A" connect "$H" >/dev/null; sleep 1
done
[ -z "$N" ] && { echo "telefon niedostepny"; exit 1; }
"$A" -s "$N" install -r pocket-rig.apk | tail -1
"$A" -s "$N" shell dumpsys package pl.pocketrig | grep versionName
"$A" -s "$N" shell am start -n pl.pocketrig/.MainActivity >/dev/null
