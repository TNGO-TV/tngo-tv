#!/usr/bin/env bash
set -euo pipefail

# Open-source OWASP MASVS / MASTG static binary security audit using MobSF
# (https://github.com/MobSF/Mobile-Security-Framework-MobSF, GPL-3.0).
#
# Usage:
#   ./scripts/security/mobsf-scan.sh path/to/tngo-android.apk [out-dir]
#   ./scripts/security/mobsf-scan.sh path/to/tngo-ios.ipa [out-dir]

BINARY_PATH="${1:-}"
OUT_DIR="${2:-artifacts/mobsf-report}"

if [ -z "$BINARY_PATH" ] || [ ! -f "$BINARY_PATH" ]; then
  echo "Usage: $0 <path-to-apk-aab-or-ipa> [output-dir]" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
API_KEY="tngo-local-mobsf-$(date +%s)"
CONTAINER="tngo-mobsf-$$"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Starting open-source MobSF container..."
docker run -d --name "$CONTAINER" -p 127.0.0.1:8000:8000 \
  -e MOBSF_API_KEY="$API_KEY" \
  opensecurity/mobile-security-framework-mobsf:latest >/dev/null

for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:8000/api/v1/scans -H "Authorization: $API_KEY" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "Uploading $BINARY_PATH to MobSF..."
UPLOAD_JSON=$(curl -fsS -F "file=@${BINARY_PATH}" http://127.0.0.1:8000/api/v1/upload -H "Authorization: $API_KEY")
HASH=$(printf '%s' "$UPLOAD_JSON" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.hash || '');")
if [ -z "$HASH" ]; then
  echo "MobSF upload failed: $UPLOAD_JSON" >&2
  exit 1
fi

echo "Running OWASP MASVS/MASTG static scan (hash=$HASH)..."
curl -fsS -X POST http://127.0.0.1:8000/api/v1/scan \
  -H "Authorization: $API_KEY" \
  -d "hash=${HASH}" > "${OUT_DIR}/mobsf-report.json"

curl -fsS -X POST http://127.0.0.1:8000/api/v1/download_pdf \
  -H "Authorization: $API_KEY" \
  -d "hash=${HASH}" -o "${OUT_DIR}/mobsf-report.pdf"

node - "${OUT_DIR}/mobsf-report.json" <<'NODE'
const fs = require("node:fs");
const report = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const appsec = report.appsec || {};
const high = (appsec.high || []).length;
const warning = (appsec.warning || []).length;
const score = appsec.security_score ?? "n/a";
console.log(`MobSF Security Score: ${score} | High: ${high} | Warnings: ${warning}`);
if (high > 0) {
  for (const finding of appsec.high) {
    console.error(`  [HIGH] ${finding.title}: ${finding.description}`);
  }
  process.exit(2);
}
NODE

echo "MobSF reports saved to ${OUT_DIR}/mobsf-report.json and ${OUT_DIR}/mobsf-report.pdf"
