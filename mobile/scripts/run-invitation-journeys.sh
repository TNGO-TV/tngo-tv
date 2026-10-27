#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
command -v adb >/dev/null || { echo 'BLOCKED: adb unavailable'; exit 1; }
command -v maestro >/dev/null || { echo 'BLOCKED: Maestro unavailable'; exit 1; }
adb get-state >/dev/null 2>&1 || { echo 'BLOCKED: no connected Android device'; exit 1; }
adb shell pm path com.tngotv.viewer.preview | rg -q '^package:' || { echo 'BLOCKED: TNGO APK not installed'; exit 1; }
for required in TNGO_BRAND_NAME TNGO_FILM_TITLE TNGO_TEST_EMAIL TNGO_TEST_EMAIL_CODE TNGO_COURSE_TITLE TNGO_LESSON_TITLE TNGO_FLARE_IMAGE TNGO_FLARE_IMAGE_NAME TNGO_FLARE_CAPTION TNGO_FEEDBACK_MESSAGE; do
  [[ -n "${!required:-}" ]] || { echo "BLOCKED: missing $required"; exit 1; }
done
# Authentication codes and learner data can appear in Maestro output. Keep raw
# artifacts local; attach only reviewed screenshots and the pass/fail summary.
for flow in brand-rows learning create-flare feedback; do
  maestro test ".maestro/$flow.yaml"
done
