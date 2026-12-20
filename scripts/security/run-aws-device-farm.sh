#!/usr/bin/env bash
set -euo pipefail
# Offline planning only. Never creates/uploads/schedules a paid provider resource.
exec python3 "$(dirname "${BASH_SOURCE[0]}")/device_lab_plan.py" aws "$@"
