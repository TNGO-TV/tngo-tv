#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# No arguments retains the offline contract check. Network capture requires the
# explicit fixed-scope switch; arbitrary origins and scanner options are rejected.
if [[ $# == 0 ]]; then
  exec node "$ROOT/scripts/security/passive-response-checks.mjs"
fi
if [[ $# != 2 || "$1" != --passive-capture ]]; then
  echo "Usage: $0 [--passive-capture summary-directory]" >&2
  exit 2
fi
umask 077
SUMMARY_DIR="$(mkdir -p "$2" && cd "$2" && pwd)"
PRIVATE_DIR="$(mktemp -d)"
CONTAINER="tngo-zap-passive-$$"
cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$PRIVATE_DIR"
}
trap cleanup EXIT
capture_status=0
node "$ROOT/scripts/security/capture-passive-responses.mjs" "$PRIVATE_DIR" "$SUMMARY_DIR" || capture_status=$?
test -s "$PRIVATE_DIR/capture.har"
cp "$ROOT/scripts/security/zap-passive-plan.yaml" "$PRIVATE_DIR/plan.yaml"
# The container cannot send requests, including from imported content or add-ons.
# Keep all raw scan logs/reports private, and export a numeric-only summary.
scan_status=0
docker run --rm --name "$CONTAINER" --network none --user "$(id -u):$(id -g)" \
  -v "$PRIVATE_DIR:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
  zap.sh -cmd -dir /zap/wrk/home -autorun /zap/wrk/plan.yaml \
  > "$PRIVATE_DIR/zap.log" 2>&1 || scan_status=$?
node "$ROOT/scripts/security/zap-passive-summary.mjs" "$PRIVATE_DIR/zap-private.json" "$SUMMARY_DIR"
if [[ $capture_status != 0 || $scan_status != 0 ]]; then
  echo "Passive capture or ZAP completion gate failed; private details not exported." >&2
  exit 1
fi
