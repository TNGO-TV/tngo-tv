#!/usr/bin/env bash
# Builds the encryption core for the phone app and puts it in the app's own
# native module. Runs on Linux or a Mac. Needs Rust 1.94+ with the targets below
# and, for Android, ANDROID_NDK_HOME (r28 or later).
set -euo pipefail
cd "$(dirname "$0")"
root=$(cd ../.. && pwd)
module="$root/mobile/modules/tngo-chat-core"
target=${CARGO_TARGET_DIR:-$PWD/target}
export CARGO_TARGET_DIR="$target"
paths="--remap-path-prefix=$HOME=/build --remap-path-prefix=$root=/src"

android() { # Rust target, folder name in the app, compiler name in the NDK
  local bin
  bin=$(echo "$ANDROID_NDK_HOME"/toolchains/llvm/prebuilt/*/bin)
  local upper=${1//-/_}
  env "CC_${1//-/_}=$bin/${3}24-clang" "AR_${1//-/_}=$bin/llvm-ar" \
    "CARGO_TARGET_${upper^^}_LINKER=$bin/${3}24-clang" \
    RUSTFLAGS="$paths -C link-arg=-Wl,-z,max-page-size=16384 -C link-arg=-Wl,--build-id=none" \
    cargo rustc --locked --release --lib --crate-type cdylib --target "$1"
  mkdir -p "$module/android/src/main/jniLibs/$2"
  "$bin/llvm-strip" -o "$module/android/src/main/jniLibs/$2/libtngo_chat_core.so" \
    "$target/$1/release/libtngo_chat_core.so"
}
ios() { # Rust target, folder name in the framework
  RUSTFLAGS="$paths" cargo rustc --locked --release --lib --crate-type staticlib --target "$1"
  mkdir -p "$module/ios/TngoChatCore.xcframework/$2"
  local file="$module/ios/TngoChatCore.xcframework/$2/libtngo_chat_core.a"
  cp "$target/$1/release/libtngo_chat_core.a" "$file"
  # Leaves out debug details. Without the NDK's tool the file is only larger.
  local strip
  strip=$(ls "${ANDROID_NDK_HOME:-/none}"/toolchains/llvm/prebuilt/*/bin/llvm-strip 2>/dev/null || true)
  if [ -n "$strip" ]; then "$strip" --strip-debug "$file"; fi
}

for part in "${@:-all}"; do
  case "$part" in
    arm64) android aarch64-linux-android arm64-v8a aarch64-linux-android ;;
    arm) android armv7-linux-androideabi armeabi-v7a armv7a-linux-androideabi ;;
    x64) android x86_64-linux-android x86_64 x86_64-linux-android ;;
    x86) android i686-linux-android x86 i686-linux-android ;;
    iphone) ios aarch64-apple-ios ios-arm64 ;;
    simulator) ios aarch64-apple-ios-sim ios-arm64-simulator ;;
    all) "$0" arm64 arm x64 x86 iphone simulator ;;
    *) echo "unknown part: $part" >&2; exit 1 ;;
  esac
done
