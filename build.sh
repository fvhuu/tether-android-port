#!/usr/bin/env bash
# TeTher 安卓移植版 · 无 Gradle 的最小构建脚本
# 依赖：JDK 17（仅 javac/jar 需要；字节码目标 Java 11）、Android SDK platform + build-tools
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

SDK="${ANDROID_HOME:-$HOME/android-sdk}"
JAVA_HOME="${JAVA_HOME:-$HOME/jdk17}"
BT_VERSION="${BUILD_TOOLS_VERSION:-36.0.0}"
PLATFORM="${PLATFORM_VERSION:-android-36}"

BT="$SDK/build-tools/$BT_VERSION"
ANDROID_JAR="$SDK/platforms/$PLATFORM/android.jar"
AAPT2="$BT/aapt2"
D8="$BT/d8"
ZIPALIGN="$BT/zipalign"
APKSIGNER="$BT/apksigner"
JAVAC="$JAVA_HOME/bin/javac"
KEYTOOL="$JAVA_HOME/bin/keytool"

for f in "$ANDROID_JAR" "$AAPT2" "$D8" "$ZIPALIGN" "$APKSIGNER"; do
  if [ ! -x "$f" ] && [ ! -f "$f" ]; then
    echo "缺少构建组件: $f" >&2
    exit 1
  fi
done

OUT="$ROOT/build"
DIST="$ROOT/dist"
KEYSTORE="$ROOT/keystore/release.keystore"
STORE_PASS="tether123456"
KEY_ALIAS="tether"
VERSION_CODE="1624"
VERSION_NAME="1.6.4-android.4"

rm -rf "$OUT"
mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex" "$DIST" "$(dirname "$KEYSTORE")"

echo "[1/7] aapt2 compile"
"$AAPT2" compile --dir app/src/main/res -o "$OUT/res.zip"

echo "[2/7] aapt2 link"
"$AAPT2" link \
  -o "$OUT/unsigned.apk" \
  -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml \
  -R "$OUT/res.zip" \
  -A app/src/main/assets \
  --java "$OUT/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay

echo "[3/7] javac"
find app/src/main/java "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
"$JAVAC" --release 11 -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$OUT/classes" @"$OUT/sources.txt"

echo "[4/7] d8"
find "$OUT/classes" -name '*.class' > "$OUT/classes.txt"
"$D8" --release --lib "$ANDROID_JAR" --min-api 24 --output "$OUT/dex" @"$OUT/classes.txt"

echo "[5/7] package dex"
python3 - "$OUT/unsigned.apk" "$OUT/dex/classes.dex" <<'PY'
import sys, zipfile, shutil
apk, dex = sys.argv[1], sys.argv[2]
tmp = apk + ".tmp"
with zipfile.ZipFile(apk, 'r') as zin, zipfile.ZipFile(tmp, 'w') as zout:
    for item in zin.infolist():
        data = zin.read(item.filename)
        if item.filename == 'classes.dex':
            continue
        zout.writestr(item, data)
    zout.write(dex, 'classes.dex')
shutil.move(tmp, apk)
PY

echo "[6/7] zipalign"
"$ZIPALIGN" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

if [ ! -f "$KEYSTORE" ]; then
  echo "[key] 生成测试签名证书（仅用于侧载验证，非官方签名）"
  "$KEYTOOL" -genkeypair -keystore "$KEYSTORE" -alias "$KEY_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$STORE_PASS" -keypass "$STORE_PASS" \
    -dname "CN=TeTher Android Port (unofficial), OU=Port, O=Community, L=Hengshui, ST=Hebei, C=CN" >/dev/null 2>&1
fi

echo "[7/7] apksigner"
APK_OUT="$DIST/tether-android-${VERSION_NAME}.apk"
"$APKSIGNER" sign \
  --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$STORE_PASS" --key-pass "pass:$STORE_PASS" \
  --out "$APK_OUT" "$OUT/aligned.apk"
"$APKSIGNER" verify --print-certs "$APK_OUT" | head -6

ls -lh "$APK_OUT"
echo "BUILD_OK $APK_OUT"