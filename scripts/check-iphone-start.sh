#!/usr/bin/env bash
# Opens the built iPhone app on a simulator, signed out, against the live website. The app must show the sign-in page
# itself: if it hands the page to Safari, Safari starts running on the simulator, and this check fails.
# It then repeats that with the settings of app version 1.0.52, which people already have; that result is only reported.
# Usage: check-iphone-start.sh <App.app> <folder for screenshots>
set -uo pipefail
APP="$1"; OUT="$2"; BUNDLE=in.xolnet.superstar
mkdir -p "$OUT"

PHONE=$(xcrun simctl list devices available | grep -E '^ +iPhone' | head -1 | grep -oE '[0-9A-F-]{36}')
if [ -z "$PHONE" ] || ! xcrun simctl bootstatus "$PHONE" -b > "$OUT/boot.txt" 2>&1; then
  echo "::warning title=iPhone start check::No iPhone simulator could be started, so this check did not run."
  exit 0
fi

# Prints "safari" or "stayed".
try_app() {
  xcrun simctl terminate "$PHONE" com.apple.mobilesafari > /dev/null 2>&1
  xcrun simctl uninstall "$PHONE" "$BUNDLE" > /dev/null 2>&1
  xcrun simctl install "$PHONE" "$1" >&2 || { echo "failed"; return; }
  xcrun simctl launch "$PHONE" "$BUNDLE" >&2 || { echo "failed"; return; }
  local result=stayed
  for _ in $(seq 1 15); do
    sleep 3
    if xcrun simctl spawn "$PHONE" launchctl list | grep -q 'UIKitApplication:com.apple.mobilesafari'; then result=safari; break; fi
  done
  sleep 3
  xcrun simctl io "$PHONE" screenshot "$OUT/$2.png" >&2
  echo "$result"
}

NEW=$(try_app "$APP" this-build)
OLD_APP="$OUT/../old-settings/App.app"
rm -rf "$(dirname "$OLD_APP")"; mkdir -p "$(dirname "$OLD_APP")"; cp -R "$APP" "$OLD_APP"
node -e 'const fs=require("fs"),f=process.argv[1],c=JSON.parse(fs.readFileSync(f));delete c.server.allowNavigation;fs.writeFileSync(f,JSON.stringify(c))' "$OLD_APP/capacitor.config.json"
OLD=$(try_app "$OLD_APP" version-1.0.52-settings)

echo "::notice title=iPhone start check::This build: $NEW. Settings of version 1.0.52 with the live website: $OLD."
[ "$NEW" = "stayed" ] || { echo "::error title=iPhone start check::The app did not keep sign-in inside itself ($NEW)."; exit 1; }
