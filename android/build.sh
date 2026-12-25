#!/bin/sh
# Собирает apk без Android Studio.
# Нужны пакеты Ubuntu: aapt dalvik-exchange libandroid-23-java zipalign apksigner и JDK 17 или новее.
# Ключ подписи в репозитории не хранится. Создать свой:
#   keytool -genkeypair -keystore my.jks -alias game -keyalg RSA -keysize 2048 -validity 20000
# Запуск из корня: npm run build && KEYSTORE=my.jks KEYSTORE_PASSWORD=... sh android/build.sh Лунатики.apk
set -e
: "${KEYSTORE:?укажите путь к ключу подписи}" "${KEYSTORE_PASSWORD:?укажите пароль ключа}"
export KEYSTORE_PASSWORD
# Номер из package.json: 4.0.0 превращается в versionCode 40000
VERSION=$(node -p "require('./package.json').version")
CODE=$(node -p "'$VERSION'.split('.').reduce((a, b) => a * 100 + +b, 0)")
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
B=$(mktemp -d)
mkdir -p "$B/gen" "$B/cls" "$B/assets"
cp dist/index.html "$B/assets/game.html"
aapt package -f -m -J "$B/gen" -M android/AndroidManifest.xml -S android/res -I "$JAR"
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath "$JAR" -d "$B/cls" $(find android/java "$B/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output="$B/classes.dex" "$B/cls"
aapt package -f --version-name "$VERSION" --version-code "$CODE" -M android/AndroidManifest.xml -S android/res -A "$B/assets" -I "$JAR" -F "$B/raw.apk"
(cd "$B" && aapt add raw.apk classes.dex >/dev/null)
zipalign -f -p 4 "$B/raw.apk" "$B/out.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASSWORD --out "$1" "$B/out.apk"
rm -r "$B"
