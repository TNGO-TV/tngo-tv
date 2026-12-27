#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
APP_ID="tv.tngo.app"
command -v adb >/dev/null || { echo 'BLOCKED: adb unavailable'; exit 1; }
command -v maestro >/dev/null || { echo 'BLOCKED: Maestro unavailable'; exit 1; }
adb get-state >/dev/null 2>&1 || { echo 'BLOCKED: no connected Android device'; exit 1; }
adb shell pm path "$APP_ID" | grep -q '^package:' || { echo "BLOCKED: TNGO APK ($APP_ID) not installed"; exit 1; }
# Active synthetic journey flows use isolated runner fixtures (no production credentials).
FLOWS=(
  "e2e/maestro/01-public-browse.yaml"
  "e2e/maestro/03-events-offline-and-theme.yaml"
  "e2e/maestro/04-account-deletion-and-compliance.yaml"
)
for flow in "${FLOWS[@]}"; do
  [[ -f "$flow" ]] || { echo "BLOCKED: missing active flow $flow"; exit 1; }
done
# Keep raw artifacts private/local; attach only reviewed synthetic screenshots and pass/fail summary.
for flow in "${FLOWS[@]}"; do
  maestro test "$flow"
done
