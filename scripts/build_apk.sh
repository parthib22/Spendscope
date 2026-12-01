#!/usr/bin/env bash
# Build SpendScope for Android (installable debug-signed APK by default).
#   RELEASE=1 ./scripts/build_apk.sh   -> unsigned release APK (sign it yourself, see README)
#   TARGET=aarch64|armv7|i686|x86_64   -> ABI to build (default aarch64 = nearly every modern phone)
set -euo pipefail
cd "$(dirname "$0")/.."

need() { command -v "$1" >/dev/null 2>&1 || { echo "✗ missing '$1' — $2"; exit 1; }; }
need cargo "install Rust: https://rustup.rs"
need rustup "install Rust: https://rustup.rs"
need java "install JDK 17"
: "${ANDROID_HOME:?✗ set ANDROID_HOME to your Android SDK folder (Android Studio > SDK Manager)}"
: "${NDK_HOME:?✗ set NDK_HOME to your NDK folder, e.g. \$ANDROID_HOME/ndk/27.2.12479018}"

TARGET="${TARGET:-aarch64}"
echo "▶ adding Rust Android targets"
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android

if ! cargo tauri --version >/dev/null 2>&1; then
  echo "▶ installing tauri-cli (one-off, a few minutes)"
  cargo install tauri-cli --version "^2" --locked
fi

[ -f src-tauri/icons/icon.png ] || { echo "▶ generating icons"; cargo tauri icon app-icon.png; }
[ -d src-tauri/gen/android ]   || { echo "▶ initialising Android project"; cargo tauri android init; }

echo "▶ running Rust tests"
(cd src-tauri && cargo test --lib)

echo "▶ building APK ($TARGET)"
if [ "${RELEASE:-0}" = "1" ]; then
  cargo tauri android build --apk --target "$TARGET"
else
  cargo tauri android build --apk --debug --target "$TARGET"
fi

echo; echo "✔ done. APK(s):"
find src-tauri/gen/android -name "*.apk" -newer app-icon.png -print
