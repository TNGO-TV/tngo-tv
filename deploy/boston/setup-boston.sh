#!/usr/bin/env bash
# One-time Boston VPS setup for TNGO (work/test server).
#
# Run as root (after `su -`):   bash setup-boston.sh <boston-hostname-or-ip>
#
# This script only ADDS things for TNGO. It never changes, restarts or removes
# anything that belongs to AmmoSync, Shot Bonus, Tervory or the shared Caddy.
# It is safe to run again: existing TNGO pieces are reused, not replaced.
#
# What it adds:
#   - Unix user `tngo` (no sudo), with systemd "linger" so its services run
#     without anyone logged in.
#   - /srv/tngo/app and /srv/tngo/backups, owned by `tngo`.
#   - A dedicated SSH key that GitHub Actions uses to deploy as `tngo`.
#     The key cannot open tunnels, forward agents or get a terminal.
#   - rsync/curl/git packages, only if missing.
#
# What it prints:
#   The values for the GitHub secrets BOSTON_HOST, BOSTON_PORT and
#   BOSTON_KNOWN_HOSTS, and where the private key for BOSTON_SSH_KEY is.

set -euo pipefail

TNGO_USER="tngo"
APP_ROOT="/srv/tngo"
PREVIEW_PORT="3390"
KEY_FILE="/root/tngo-boston-deploy-key"
HOST_NAME="${1:-}"

say() { printf '\n== %s\n' "$*"; }
fail() { printf '\nSTOPPED: %s\nNothing further was changed.\n' "$*" >&2; exit 1; }

[[ "$(id -u)" -eq 0 ]] || fail "run this as root (use su - first)."
[[ -n "${HOST_NAME}" ]] || fail "usage: bash setup-boston.sh <boston-hostname-or-ip>"

say "Checking the server"
. /etc/os-release
echo "OS: ${PRETTY_NAME}"

# Node.js: use the existing system Node; never replace it (other apps use it).
command -v node >/dev/null 2>&1 || fail "Node.js is not installed. TNGO needs Node 22.13 or newer."
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' \
  || fail "Node $(node -v) is too old. TNGO needs Node 22.13 or newer."
echo "Node: $(node -v) ($(command -v node))"

# The preview port must be free so TNGO never collides with another app.
if ss -ltnH "sport = :${PREVIEW_PORT}" 2>/dev/null | grep -q .; then
  if id "${TNGO_USER}" >/dev/null 2>&1 && ss -ltneH "sport = :${PREVIEW_PORT}" 2>/dev/null | grep -q "uid:$(id -u "${TNGO_USER}") "; then
    echo "Port ${PREVIEW_PORT}: already used by TNGO's own preview (fine)."
  else
    fail "port ${PREVIEW_PORT} is already used by another program."
  fi
else
  echo "Port ${PREVIEW_PORT}: free."
fi

# SSH port, read without letting `sshd -T` abort the script (it can error on
# Ubuntu 26.04 when run like this; that must not stop the setup).
SSH_PORT="$( { sshd -T 2>/dev/null || true; } | awk '/^port /{print $2; exit}' )"
SSH_PORT="${SSH_PORT:-22}"
echo "SSH port: ${SSH_PORT}"

ALLOW_USERS="$( { sshd -T 2>/dev/null || true; } | awk '/^allowusers /{ $1=""; print; exit}' )"
if [[ -n "${ALLOW_USERS// /}" ]] && ! grep -qw "${TNGO_USER}" <<<"${ALLOW_USERS}"; then
  echo "WARNING: SSH only allows these users:${ALLOW_USERS}"
  echo "         '${TNGO_USER}' is not among them, so GitHub Actions will not be able to log in."
  echo "         This script does not change the SSH configuration. Tell Claude before changing it."
fi

say "Installing missing tools (only if missing)"
missing=()
for c in rsync curl git; do command -v "$c" >/dev/null 2>&1 || missing+=("$c"); done
if ((${#missing[@]})); then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${missing[@]}"
  echo "Installed: ${missing[*]}"
else
  echo "All present: rsync curl git"
fi
for c in flock timeout sha256sum ss; do command -v "$c" >/dev/null 2>&1 || fail "required tool '$c' is missing."; done

say "TNGO user"
if id "${TNGO_USER}" >/dev/null 2>&1; then
  echo "User '${TNGO_USER}' already exists; reusing it unchanged."
else
  useradd --create-home --shell /bin/bash "${TNGO_USER}"
  echo "Created user '${TNGO_USER}' (no sudo)."
fi
TNGO_HOME="$(getent passwd "${TNGO_USER}" | cut -d: -f6)"
loginctl enable-linger "${TNGO_USER}"
echo "Linger enabled: TNGO services keep running without a login."

say "TNGO folders"
install -d -m 750 -o "${TNGO_USER}" -g "${TNGO_USER}" "${APP_ROOT}" "${APP_ROOT}/app" "${APP_ROOT}/backups"
echo "${APP_ROOT}/app and ${APP_ROOT}/backups ready (owner ${TNGO_USER}, mode 750)."

say "Deploy key for GitHub Actions"
install -d -m 700 -o "${TNGO_USER}" -g "${TNGO_USER}" "${TNGO_HOME}/.ssh"
AUTH="${TNGO_HOME}/.ssh/authorized_keys"
touch "${AUTH}"; chown "${TNGO_USER}:${TNGO_USER}" "${AUTH}"; chmod 600 "${AUTH}"
if [[ -f "${KEY_FILE}.pub" ]]; then
  echo "Key already exists at ${KEY_FILE}; reusing it."
else
  ssh-keygen -q -t ed25519 -N "" -C "github-actions-tngo-boston" -f "${KEY_FILE}"
  chmod 600 "${KEY_FILE}"
  echo "Created a new key at ${KEY_FILE}."
fi
PUB="$(cut -d' ' -f1,2 "${KEY_FILE}.pub")"
if grep -qF "${PUB}" "${AUTH}"; then
  echo "Key is already authorised for '${TNGO_USER}'."
else
  echo "no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ${PUB} github-actions-tngo-boston" >> "${AUTH}"
  echo "Key authorised for '${TNGO_USER}' (no tunnels, no agent, no terminal)."
fi

say "Values for GitHub (Settings > Secrets and variables > Actions)"
echo "BOSTON_HOST  = ${HOST_NAME}"
echo "BOSTON_PORT  = ${SSH_PORT}"
echo "BOSTON_KNOWN_HOSTS = (copy all lines between the markers)"
echo "----- start -----"
for f in /etc/ssh/ssh_host_*_key.pub; do
  if [[ "${SSH_PORT}" == "22" ]]; then
    echo "${HOST_NAME} $(cut -d' ' -f1,2 "$f")"
  else
    echo "[${HOST_NAME}]:${SSH_PORT} $(cut -d' ' -f1,2 "$f")"
  fi
done
echo "----- end -----"
echo "BOSTON_SSH_KEY = the private key in ${KEY_FILE}"
echo "  Show it in THIS terminal only:   cat ${KEY_FILE}"
echo "  Copy it straight into GitHub. Never paste it into a chat."
echo "  After saving it in GitHub, delete the server copy:   shred -u ${KEY_FILE}"

say "Done. Nothing belonging to other apps was changed."
