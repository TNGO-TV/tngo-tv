#!/usr/bin/env bash
# Runs the journeys on one simulated iPhone against the isolated service. Called by the
# "TNGO app journeys" workflow on a Mac runner; needs Xcode, Maestro and passwordless sudo.
# It rewrites this machine's hosts file, so never run it on a computer someone uses.
# Usage: mobile/e2e/simulator.sh <TNGO.app> <key.pem> <cert.pem> <results folder> [public|chat]
set -euo pipefail
app="$1" key="$2" cert="$3" out="$4" journey="${5:-public}"
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "Only for a disposable GitHub runner"; exit 1; }
mkdir -p "$out"

# A simulated iPhone resolves names through this Mac. Everything the app calls is this machine, or
# is nowhere.
for name in tngo.tv stream.mux.com image.mux.com shop.tngo.tv customer-auth.tervory.com api.push.apple.com; do
  printf '127.0.0.1 %s\n::1 %s\n' "$name" "$name"
done | sudo tee -a /etc/hosts > /dev/null
sudo dscacheutil -flushcache
sudo killall -HUP mDNSResponder || true
node -e '
  const { lookup } = require("node:dns/promises");
  Promise.all(["tngo.tv", "stream.mux.com"].map((name) => lookup(name, { all: true }))).then((all) => {
    const outside = all.flat().filter(({ address }) => !["127.0.0.1", "::1"].includes(address));
    if (outside.length) throw Error("The live site is reachable");
  });'

service_script=local-service.mjs
if [ "$journey" = chat ]; then service_script=chat-service.mjs; fi
JOURNEYS_SLOW="$out/slow" node "mobile/e2e/$service_script" "$key" "$cert" 443 > "$out/service.log" 2>&1 &
service=$!
trap 'kill "$service" 2>/dev/null || true; xcrun simctl shutdown all >/dev/null 2>&1 || true' EXIT
for _ in $(seq 120); do grep -qx ready "$out/service.log" && break; sleep 1; done
curl --silent --show-error --fail --cacert "$cert" --output /dev/null https://tngo.tv/api/mobile/v1/settings \
  || { tail -n 40 "$out/service.log"; exit 1; }

runtime="$(xcrun simctl list runtimes ios --json | node -e '
  const { runtimes } = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const usable = runtimes.filter((r) => r.isAvailable);
  usable.sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
  console.log(usable.at(-1).identifier);')"
phone="$(xcrun simctl create journeys "iPhone 17" "$runtime")"
echo "Simulated iPhone 17 on $runtime"
xcrun simctl boot "$phone"
xcrun simctl bootstatus "$phone" -b
xcrun simctl keychain "$phone" add-root-cert "$cert"
xcrun simctl install "$phone" "$app"
# A new simulator indexes and updates itself for a while, and Maestro's helper on the phone can take
# minutes to start until it has finished.
xcrun simctl launch "$phone" tv.tngo.app
sleep 90
xcrun simctl terminate "$phone" tv.tngo.app || true
export MAESTRO_DRIVER_STARTUP_TIMEOUT=600000 MAESTRO_CLI_NO_ANALYTICS=1

failed=0
run() {
  local name="$1"
  shift
  echo "Journey: $name"
  for attempt in 1 2 3; do
    if (cd "$out" && maestro --device "$phone" test -e ISOLATED_FIXTURE=true --format junit \
      --output "$name.xml" --debug-output "$out/$name" "$@") 2>&1 | tee "$out/$name-$attempt.txt"; then
      return
    fi
    # Only a broken helper earns another go. A journey that ran and failed is a failure.
    grep -qE "driver not ready in time|Device became unreachable" "$out/$name-$attempt.txt" "$out/$name.xml" 2>/dev/null || break
    echo "::warning::Maestro's helper stopped before the end of $name (attempt $attempt)"
    rm -f "$out/$name.xml"
  done
  echo "::error::Journey failed: $name"
  failed=1
  xcrun simctl io "$phone" screenshot "$out/$name-failed.png" || true
}
# Runs a journey while the phone keeps getting an alert: what Apple would deliver, as the website
# sends it (lib/server/alerts.ts).
run_with_alert() {
  local words="$1" kind="$2"
  shift 2
  while sleep 12; do
    echo '{"aps":{"alert":{"title":"TNGO","body":"'"$words"'"},"sound":"default"},"body":{"kind":"'"$kind"'"}}' \
      | xcrun simctl push "$phone" tv.tngo.app - || true
  done > /dev/null 2>&1 &
  local alerts=$!
  run "$@"
  kill "$alerts"
}
flows="$PWD/mobile/e2e/maestro"
if [ "$journey" = chat ]; then
  run chat "$flows/06-chat.yaml"
  run film "$flows/07-film-member.yaml"
  run live-shopping "$flows/12-live-shopping-member.yaml"
  run alerts-on "$flows/09-alerts-on.yaml"
  run_with_alert "You have a new follower." follow alert-tapped "$flows/10-alert-tapped.yaml"
  run_with_alert "You have a new message." message chat-alert-tapped "$flows/11-chat-alert-tapped.yaml"
else
  run smoke "$flows/01-smoke-and-navigation.yaml"
  run every-screen "$flows/05-every-public-screen.yaml"
  run film-visitor "$flows/08-film-visitor.yaml"
  run live-shopping-visitor "$flows/13-live-shopping-visitor.yaml"
fi
xcrun simctl spawn "$phone" log show --last 40m --style compact --predicate 'process == "TNGO"' \
  > "$out/device.log" 2>/dev/null || true
crashes="$(find "$HOME/Library/Logs/DiagnosticReports" -name 'TNGO*' 2>/dev/null || true)"
if [ -n "$crashes" ]; then
  echo "::error::The app crashed"
  while IFS= read -r file; do cp "$file" "$out/"; head -c 4000 "$file"; done <<< "$crashes"
  failed=1
fi
exit "$failed"
