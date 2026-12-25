@echo off
set "JAVA_HOME=C:\Program Files\Java\jdk-21"
cd /d "%~dp0android"
call gradlew.bat :app:assembleDebug || exit /b 1
copy /y app\build\outputs\apk\debug\app-debug.apk "%~dp0pocket-rig.apk"
