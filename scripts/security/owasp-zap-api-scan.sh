#!/usr/bin/env bash
set -euo pipefail
# Compatibility name only: no ZAP, network request, crawler, probe or scan runs.
exec node "$(dirname "${BASH_SOURCE[0]}")/passive-response-checks.mjs" "$@"
