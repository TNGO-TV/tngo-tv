#!/usr/bin/env bash
# Runs ON Boston as the `tngo` user, called by .github/workflows/deploy-boston.yml
# after the source has been copied to /srv/tngo/app.
# Installs dependencies (only when package-lock.json changed), builds, and
# (re)starts the loopback-only preview. It touches nothing outside TNGO.
set -euo pipefail

APP="/srv/tngo/app"
PORT="3390"
UNIT="tngo-preview.service"

[[ "$(id -un)" == "tngo" ]] || { echo "Must run as the tngo user." >&2; exit 1; }
cd "${APP}"
export XDG_RUNTIME_DIR="/run/user/$(id -u)"

echo "== Release: $(cat RELEASE 2>/dev/null || echo unknown)"

node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' \
  || { echo "Node $(node -v) is too old; TNGO needs 22.13+." >&2; exit 1; }

echo "== Dependencies"
lock_sha="$(sha256sum package-lock.json | cut -d' ' -f1)"
have_sha="$(node -e 'try{console.log(require(process.cwd()+"/node_modules/.sites-install.json").lockfile_sha256)}catch{console.log("")}')"
if [[ "${lock_sha}" != "${have_sha}" ]]; then
  npm run install:ci
else
  echo "package-lock.json unchanged; reusing installed dependencies."
fi

echo "== Build"
npm run build

echo "== Preview service"
install -d -m 700 "${HOME}/.config/systemd/user"
install -m 644 "deploy/boston/${UNIT}" "${HOME}/.config/systemd/user/${UNIT}"
systemctl --user daemon-reload
systemctl --user enable "${UNIT}" >/dev/null
systemctl --user restart "${UNIT}"

echo "== Health check"
code="000"
for _ in $(seq 1 60); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/" || true)"
  [[ "${code}" != "000" ]] && break
  sleep 2
done
if [[ "${code}" == "000" ]]; then
  echo "Preview did not answer on 127.0.0.1:${PORT}. Last log lines:" >&2
  journalctl --user -u "${UNIT}" -n 60 --no-pager >&2 || true
  exit 1
fi
echo "Preview answered with HTTP ${code}."

# Safety: the preview must only listen on loopback, never on a public address.
listeners="$(ss -ltnH "sport = :${PORT}" | awk '{print $4}')"
echo "Listening on: ${listeners//$'\n'/ }"
if [[ -n "${listeners}" ]] && grep -qvE '^(127\.0\.0\.1|\[::1\]):' <<<"${listeners}"; then
  echo "Preview is listening on a non-loopback address. Stopping it." >&2
  systemctl --user stop "${UNIT}"
  exit 1
fi

echo "== Deployed $(cat RELEASE 2>/dev/null || echo unknown) to Boston preview (loopback only)."
