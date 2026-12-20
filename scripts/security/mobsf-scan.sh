#!/usr/bin/env bash
set -euo pipefail

# Open-source OWASP MASVS / MASTG static binary security audit using MobSF
# (https://github.com/MobSF/Mobile-Security-Framework-MobSF, GPL-3.0).
#
# Usage:
#   ./scripts/security/mobsf-scan.sh path/to/tngo-android.apk [out-dir] [redacted-summary-dir]
#   ./scripts/security/mobsf-scan.sh path/to/tngo-ios.ipa [out-dir] [redacted-summary-dir]

BINARY_PATH="${1:-}"
OUT_DIR="${2:-artifacts/mobsf-report}"
SUMMARY_DIR="${3:-$OUT_DIR}"

if [ -z "$BINARY_PATH" ] || [ ! -f "$BINARY_PATH" ]; then
  echo "Usage: $0 <path-to-apk-aab-or-ipa> [output-dir] [redacted-summary-dir]" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
API_KEY="$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')"
CONTAINER="tngo-mobsf-$$"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Starting open-source MobSF container..."
docker run -d --name "$CONTAINER" -p 127.0.0.1:8000:8000 \
  -e MOBSF_API_KEY="$API_KEY" \
  opensecurity/mobile-security-framework-mobsf:latest >/dev/null

ready=false
for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:8000/api/v1/scans -H "Authorization: $API_KEY" >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 2
done
if [[ "$ready" != true ]]; then
  echo "MobSF did not become ready" >&2
  exit 1
fi

echo "Uploading $BINARY_PATH to MobSF..."
UPLOAD_JSON=$(curl -fsS -F "file=@${BINARY_PATH}" http://127.0.0.1:8000/api/v1/upload -H "Authorization: $API_KEY")
HASH=$(printf '%s' "$UPLOAD_JSON" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.hash || '');")
if [[ ! "$HASH" =~ ^[0-9a-f]{32}$ ]]; then
  echo "MobSF upload failed or did not return a valid hash" >&2
  exit 1
fi

echo "Running OWASP MASVS/MASTG static scan (hash=$HASH)..."
curl -fsS -X POST http://127.0.0.1:8000/api/v1/scan \
  -H "Authorization: $API_KEY" \
  -d "hash=${HASH}" > /dev/null

# The scan endpoint does not expose the AppSec dashboard score.
curl -fsS -X POST http://127.0.0.1:8000/api/v1/report_json \
  -H "Authorization: $API_KEY" \
  -d "hash=${HASH}" > "${OUT_DIR}/mobsf-report.json"

curl -fsS -X POST http://127.0.0.1:8000/api/v1/download_pdf \
  -H "Authorization: $API_KEY" \
  -d "hash=${HASH}" -o "${OUT_DIR}/mobsf-report.pdf"

node "$(dirname "$0")/mobsf-release-gate.mjs" "$OUT_DIR/mobsf-report.json" "$SUMMARY_DIR"
