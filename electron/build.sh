#!/bin/sh
# Собирает один файл для Windows x64. Работает в Linux, Windows и Wine не нужны.
# Нужны пакеты: nsis, unzip, curl. Запуск из корня: npm run build && sh electron/build.sh Лунатики.exe
set -e
export LC_ALL=C.UTF-8
ELECTRON=45.8.2
VERSION=$(node -p "require('./package.json').version")
export VERSION
OUT=$(realpath -m "$1")
B=$(mktemp -d)
mkdir -p "$B/app" "$B/src"
curl -fL -o "$B/electron.zip" "https://github.com/electron/electron/releases/download/v$ELECTRON/electron-v$ELECTRON-win32-x64.zip"
unzip -q "$B/electron.zip" -d "$B/app"
rm "$B/app/resources/default_app.asar"
# Из переводов самого Chromium нужны только русский и английский
find "$B/app/locales" -type f ! -name ru.pak ! -name en-US.pak -delete
cp dist/index.html "$B/src/game.html"
cp electron/main.cjs electron/icon.png "$B/src/"
echo "{\"name\":\"lunatiki3\",\"productName\":\"Лунатики 3D\",\"version\":\"$VERSION\",\"main\":\"main.cjs\"}" > "$B/src/package.json"
npx asar pack "$B/src" "$B/app/resources/app.asar"
mv "$B/app/electron.exe" "$B/app/Лунатики 3D.exe"
node electron/resources.mjs "$B/app/Лунатики 3D.exe" electron/icon.ico
cp electron/icon.ico "$B/icon.ico"
# STAMP меняется с каждой сборкой: новая версия распакуется поверх старой
makensis -INPUTCHARSET UTF8 -DSRC="$B" -DOUT="$OUT" -DVERSION="$VERSION" -DSTAMP="$(date +%s)" electron/game.nsi
rm -r "$B"
