#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# No arguments retains the offline contract check. Network capture requires the
# explicit public_origin selection; arbitrary origins and scanner options are rejected.
if [[ $# == 0 ]]; then
  exec node "$ROOT/scripts/security/passive-response-checks.mjs"
fi
if [[ ( $# != 2 && $# != 3 ) || "$1" != --passive-capture ]]; then
  echo "Usage: $0 [--passive-capture summary-directory [local_build|public_origin]]" >&2
  exit 2
fi
TARGET="${3:-local_build}"
case "$TARGET" in local_build|public_origin) ;; *) echo "Invalid passive target" >&2; exit 2 ;; esac
cd "$ROOT"
umask 077
SUMMARY_DIR="$(mkdir -p "$2" && cd "$2" && pwd)"
# Do not archive a prior successful result when this attempt fails early.
rm -f "$SUMMARY_DIR/responses.json" "$SUMMARY_DIR/zap.json" "$SUMMARY_DIR/zap.md" "$SUMMARY_DIR/zap.html"
PRIVATE_DIR="$(mktemp -d)"
CONTAINER="tngo-zap-passive-$$"
mkdir -p "$PRIVATE_DIR/runtime"
export TMPDIR="$PRIVATE_DIR/runtime"
cleanup() {
  timeout --signal=TERM --kill-after=5s 15s docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$PRIVATE_DIR"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# A fresh production build is required for local capture; no dev-server fixtures.
if [[ "$TARGET" == local_build ]]; then
  npm run build > "$PRIVATE_DIR/build.log" 2>&1 || { echo "Local audit build failed; details private." >&2; exit 1; }
fi
# Fail closed BEFORE starting Docker, even if some earlier responses passed.
if ! timeout --signal=TERM --kill-after=10s 5m node "$ROOT/scripts/security/capture-passive-responses.mjs" "$PRIVATE_DIR" "$SUMMARY_DIR" "$TARGET" > "$PRIVATE_DIR/capture.log" 2>&1; then
  echo "Passive response capture failed; details redacted." >&2
  exit 1
fi
test -s "$PRIVATE_DIR/capture.har"
cp "$ROOT/scripts/security/zap-passive-plan.yaml" "$PRIVATE_DIR/plan.yaml"
# The container cannot send requests, including from imported content or add-ons.
# Keep all raw scan logs/reports private, and export a numeric-only summary.
mkdir -p "$PRIVATE_DIR/home"
scan_status=0
timeout --signal=TERM --kill-after=15s 10m docker run --rm --name "$CONTAINER" --network none \
  --cap-drop=ALL --security-opt no-new-privileges:true --user "$(id -u):$(id -g)" \
  -e HOME=/zap/wrk/home \
  -v "$PRIVATE_DIR:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
  zap.sh -cmd -dir /zap/wrk/home -autorun /zap/wrk/plan.yaml \
  -config start.checkForUpdates=false -config start.checkAddonUpdates=false \
  > "$PRIVATE_DIR/zap.log" 2>&1 || scan_status=$?
node "$ROOT/scripts/security/zap-passive-summary.mjs" "$PRIVATE_DIR/zap-private.json" "$SUMMARY_DIR" "$scan_status" "$TARGET"
if [[ $scan_status != 0 ]]; then
  echo "Passive capture or ZAP completion gate failed; private details not exported." >&2
  exit 1
fi
