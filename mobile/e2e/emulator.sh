#!/usr/bin/env bash
# Runs the journeys on one Android emulator against the isolated service. Called by the
# "TNGO app journeys" workflow; needs KVM, the Android SDK, Maestro and dnsmasq.
# Usage: mobile/e2e/emulator.sh <app.apk> <key.pem> <cert.pem> <results folder> [public|chat]
set -euo pipefail
apk="$1" key="$2" cert="$3" out="$4" journey="${5:-public}"
mkdir -p "$out"
host="$(hostname -I | awk '{print $1}')"

service_script=local-service.mjs
if [ "$journey" = chat ]; then service_script=chat-service.mjs; fi
TNGO_E2E_BIND_HOST="$host" TNGO_E2E_RUNNER_ISOLATED=1 JOURNEYS_SLOW="$out/slow" node "mobile/e2e/$service_script" "$key" "$cert" 8443 > "$out/service.log" 2>&1 &
service=$!
trap 'kill "$service" 2>/dev/null || true; adb emu kill >/dev/null 2>&1 || true' EXIT
timeout 90 bash -c "until grep -qx ready '$out/service.log'; do sleep 1; done"
sudo iptables -t nat -A PREROUTING -p tcp --dport 443 -d "$host" -j REDIRECT --to-ports 8443
sudo iptables -t nat -A OUTPUT -p tcp --dport 443 -d "$host" -j REDIRECT --to-ports 8443
# tngo.tv and the video host are this machine; every other name resolves to non-routable 0.0.0.0
# (NOERROR instead of NXDOMAIN so Android netd never blacklists this DNS server on boot).
sudo dnsmasq --no-resolv --no-hosts --bind-interfaces --listen-address="$host" \
  --address="/tngo.tv/$host" --address="/stream.mux.com/$host" --address="/#/0.0.0.0"
curl --silent --show-error --fail --cacert "$cert" --resolve "tngo.tv:443:$host" \
  https://tngo.tv/api/mobile/v1/settings

booted=
for attempt in 1 2; do
  emulator -avd journeys -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect \
    -dns-server "$host" > "$out/emulator.log" 2>&1 &
  phone=$!
  booted=
  for _ in $(seq 150); do
    kill -0 "$phone" 2>/dev/null || break
    [ "$(timeout 10 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && booted=1 && break
    sleep 2
  done
  if [ -n "$booted" ] && grep -q "Netsim Wifi.*is gone" "$out/emulator.log"; then
    echo "::warning::Emulator netsim Wi-Fi dropped on boot (attempt $attempt); restarting emulator"
    adb emu kill >/dev/null 2>&1 || true
    wait "$phone" 2>/dev/null || true
    booted=
    sleep 3
    continue
  fi
  if [ -n "$booted" ]; then
    dns_ok=
    for _ in $(seq 6); do
      if adb shell "ping -c 1 -W 1 tngo.tv 2>&1" | grep -Fq "($host)"; then
        dns_ok=1
        break
      fi
      adb shell svc wifi disable >/dev/null 2>&1 || true
      sleep 2
      adb shell svc wifi enable >/dev/null 2>&1 || true
      sleep 4
    done
    if [ -z "$dns_ok" ]; then
      echo "::warning::Emulator could not resolve tngo.tv to $host (attempt $attempt); restarting emulator"
      adb shell dumpsys dnsresolver > "$out/dnsresolver-attempt-$attempt.log" 2>&1 || true
      adb emu kill >/dev/null 2>&1 || true
      wait "$phone" 2>/dev/null || true
      booted=
      sleep 3
      continue
    fi
    break
  fi
done
[ -n "$booted" ] || { echo "::error::The emulator did not start"; tail -n 40 "$out/emulator.log"; exit 1; }
echo "Emulator started"
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb install "$apk"
adb logcat -c

failed=0
run() {
  local name="$1"
  shift
  echo "Journey: $name"
  (cd "$out" && timeout 720 maestro test -e ISOLATED_FIXTURE=true --format junit --output "$name.xml" \
    --debug-output "$out/$name" "$@") || { echo "::error::Journey failed: $name"; failed=1; }
}
flows="$PWD/mobile/e2e/maestro"
if [ "$journey" = chat ]; then
  run chat "$flows/06-chat.yaml"
  run film "$flows/07-film-member.yaml"
  run live-shopping "$flows/12-live-shopping-member.yaml"
else
  run smoke "$flows/01-smoke-and-navigation.yaml"
  run events-offline "$flows/03-events-offline-and-theme.yaml"
  run every-screen "$flows/05-every-public-screen.yaml"
  run film-visitor "$flows/08-film-visitor.yaml"
  run live-shopping-visitor "$flows/13-live-shopping-visitor.yaml"
  # The same screens when every answer takes 1.5 seconds longer, from an empty app.
  adb shell pm clear tv.tngo.app
  touch "$out/slow"
  run every-screen-slow "$flows/05-every-public-screen.yaml"
  rm "$out/slow"
fi
# Thousands of random taps and swipes inside the app. It stops on the first crash or freeze.
adb shell am force-stop tv.tngo.app
timeout 900 adb shell monkey -p tv.tngo.app -s 20261222 --throttle 40 --pct-syskeys 0 --pct-appswitch 2 5000 \
  > "$out/random-taps.log" 2>&1 || { echo "::error::The app crashed or froze under random taps"; failed=1; }
tail -n 5 "$out/random-taps.log"
adb logcat -d > "$out/device.log"
if grep -A25 "FATAL EXCEPTION" "$out/device.log" | grep -q "tv.tngo.app"; then
  echo "::error::The app crashed"
  grep -A25 "FATAL EXCEPTION" "$out/device.log" | head -60
  failed=1
fi
exit "$failed"
