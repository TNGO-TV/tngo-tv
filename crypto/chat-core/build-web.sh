#!/usr/bin/env bash
# Builds the encryption core for the website and records its hash, which the
# browser checks before running it. Needs Rust 1.94+ with the
# wasm32-unknown-unknown target and wasm-bindgen 0.2.130 on the PATH.
set -euo pipefail
cd "$(dirname "$0")"
root=$(cd ../.. && pwd)
target=${CARGO_TARGET_DIR:-target}
# Keeps this machine's folder names out of the file, so builds can be compared.
export RUSTFLAGS="--cfg getrandom_backend=\"wasm_js\" --remap-path-prefix=$HOME=/build --remap-path-prefix=$root=/src"
cargo build --locked --config 'profile.release.strip="debuginfo"' --release --lib --target wasm32-unknown-unknown
out=$(mktemp -d)
wasm-bindgen --target web --out-dir "$out" --out-name core \
  "$target/wasm32-unknown-unknown/release/tngo_chat_core.wasm"
# The host always passes the module in; a default address would confuse bundlers.
sed -i "s|new URL('core_bg.wasm', import.meta.url)|undefined|" "$out/core.js"
hash=$(sha256sum "$out/core_bg.wasm" | cut -d' ' -f1)
mkdir -p "$root/public/chat" "$root/lib/client/chat-core"
rm -f "$root"/public/chat/core-*.wasm
cp "$out/core_bg.wasm" "$root/public/chat/core-${hash:0:16}.wasm"
cp "$out/core.js" "$out/core.d.ts" "$root/lib/client/chat-core/"
cat > "$root/lib/client/chat-core/release.ts" <<TS
/** Written by crypto/chat-core/build-web.sh. */
export const CHAT_CORE = {
  path: "/chat/core-${hash:0:16}.wasm",
  sha256: "$hash",
} as const;
TS
rm -rf "$out"
echo "$hash"
