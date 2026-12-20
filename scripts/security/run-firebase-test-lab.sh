#!/usr/bin/env bash
set -euo pipefail
# Offline planning only. Execution requires separate authorization and implementation.
exec python3 "$(dirname "${BASH_SOURCE[0]}")/device_lab_plan.py" firebase "$@"
