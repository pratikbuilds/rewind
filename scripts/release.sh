#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME}"
: "${EXPO_PUBLIC_REWIND_API_URL:?Set the deployed Rewind HTTPS origin}"
node -e '
const url = new URL(process.env.EXPO_PUBLIC_REWIND_API_URL)
if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash || /^(localhost|127\.)/.test(url.hostname)) throw Error("Expected a public HTTPS origin without credentials")
fetch(new URL("/health",url),{signal:AbortSignal.timeout(12000)}).then(async r=>{ if(!r.ok || !(await r.json()).coingecko) throw Error("API is not ready") })'
if [[ -e android/app/src/release/res/xml/rewind_local_qa.xml ]]; then
  echo 'Local emulator configuration detected. Use a clean Android prebuild for release.' >&2
  exit 1
fi
export NODE_ENV=production
export CI=1
node_modules/.bin/expo prebuild --no-install --platform android
(cd android && ./gradlew :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease -PreactNativeArchitectures=armeabi-v7a,arm64-v8a,x86_64 --max-workers=4)
node -e '
const bytes = require("fs").readFileSync("android/app/build/generated/assets/react/release/index.android.bundle")
if (!bytes.includes(process.env.EXPO_PUBLIC_REWIND_API_URL)) throw Error("API origin missing from Android bundle")
'
bash scripts/sign-apk.sh
