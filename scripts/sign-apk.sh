#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
keydir="${REWIND_SIGNING_DIR:-$PWD/.signing}"
mkdir -p "$keydir" dist
if [[ ! -e "$keydir/rewind.jks" && ! -e "$keydir/password" ]]; then
  openssl rand -hex 32 > "$keydir/password"
  keytool -genkeypair -keystore "$keydir/rewind.jks" -storepass:file "$keydir/password" -keypass:file "$keydir/password" \
    -alias rewind -dname 'CN=Rewind' -keyalg RSA -keysize 3072 -validity 10000
fi
tools="$(find "$ANDROID_HOME/build-tools" -name apksigner -type f | sort | tail -1)"
"$tools" sign --ks "$keydir/rewind.jks" --ks-pass "file:$keydir/password" --ks-key-alias rewind \
  --out dist/Rewind.apk android/app/build/outputs/apk/release/app-release.apk
"$tools" verify --verbose --print-certs dist/Rewind.apk
(cd dist && shasum -a 256 Rewind.apk > Rewind.apk.sha256)
