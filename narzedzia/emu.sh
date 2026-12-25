# wspólny start emulatora: emu PORT KATALOG
export JAVA_HOME='C:\Program Files\Java\jdk-21' SDK="$LOCALAPPDATA/Android/Sdk"; ADB="$SDK/platform-tools/adb.exe"; A=adbemu; adbemu(){ [ "$1" = -s ] && shift 2; [ "$1" = -e ] && shift; "$ADB" -s emulator-5554 "$@"; }; export ANDROID_AVD_HOME="$LOCALAPPDATA\\pocket-rig-build\\avd"
emu(){ mkdir -p "$LOCALAPPDATA/pocket-rig-build/avd" "$2"; D="$2"
powershell.exe -NoProfile -Command "cmd /c 'echo no| \"$SDK\\cmdline-tools\\latest\\bin\\avdmanager.bat\" create avd -n rig -k \"system-images;android-34;google_apis;x86_64\" -d pixel_6 --force' | Out-Null"
"$SDK/emulator/emulator.exe" -avd rig -no-window -no-audio -no-boot-anim -no-snapshot -memory 2048 -cores 4 -gpu swiftshader_indirect >/dev/null 2>&1 &
POCKET_RIG_DATA="$D" POCKET_RIG_PORT=$1 POCKET_RIG_DRY=1 POCKET_RIG_TEST_CODE=1 node src/index.js --pair > "$D/log.txt" 2>&1 & P=$!
for i in $(seq 30); do [ "$("$A" -e shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done
"$A" -e install -r -g ../android/app/build/outputs/apk/debug/app-debug.apk | tail -1
L=$(grep -o 'pocketrig://.*' "$D/log.txt"); C=$(echo "$L" | sed 's/.*c=\([0-9a-f]*\).*/\1/'); F=$(echo "$L" | sed 's/.*f=//')
K=$(curl -sk -X POST https://127.0.0.1:$1/pair -d "{\"code\":\"$C\"}" | sed 's/.*"token":"\([0-9a-f]*\)".*/\1/')
printf '<?xml version="1.0" encoding="utf-8"?><map><string name="host">10.0.2.2</string><string name="port">%s</string><string name="print">%s</string><string name="token">%s</string></map>' $1 "$F" "$K" > "$D/r.xml"
"$A" -e shell run-as pl.pocketrig mkdir -p shared_prefs; "$A" -e shell "run-as pl.pocketrig sh -c 'cat > shared_prefs/rig.xml'" < "$D/r.xml"; "$A" -e logcat -c
"$A" -e shell am start -W -n pl.pocketrig/.MainActivity >/dev/null; sleep 5; }
emuend(){ echo "awarie:"; "$A" -e logcat -d | grep -E "FATAL|ANR in pl" -A6; "$A" -e emu kill; kill $P; rm -rf "$LOCALAPPDATA/pocket-rig-build/avd" "$D" 2>/dev/null; }
sw(){ "$A" -e shell input swipe $1 $3 $2 $3 250; sleep 1.3; }
saved(){ "$A" -e shell run-as pl.pocketrig cat shared_prefs/ui.xml | grep -oE 'name="shortcuts(Right)?">[^<]*' | sed 's/&quot;/"/g' | while read -r l; do echo "   $(echo "$l" | cut -d'"' -f2): $(echo "$l" | grep -oE '"name":"[^"]*"' | cut -d: -f2 | tr '\n' ' ')"; done; }
st(){ "$A" -e shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; U=$("$A" -e shell cat /sdcard/u.xml); if echo "$U" | grep -q 'Przytrzymaj i przec'; then echo "$U" | grep -q 'text="Pilot"' && echo "$1: PRAWY" || echo "$1: LEWY"; else echo "$1: czat"; fi; }
