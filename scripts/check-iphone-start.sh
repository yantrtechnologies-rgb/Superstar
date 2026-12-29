#!/usr/bin/env bash
# Opens the built iPhone app on a simulator, signed out, against the live website. The app must show the sign-in page
# itself; the words on its screen are read to tell.
# It then repeats that with the settings of app version 1.0.52, which people already have, and with settings that have
# the fault of opening sign-in in Safari, which proves the check notices it; those two results are only reported.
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

# The words on a screenshot, read with Apple's text recognition, so the result can be judged without the picture.
cat > "$OUT/../read.swift" <<'SWIFT'
import Foundation
import Vision
let request = VNRecognizeTextRequest()
try VNImageRequestHandler(url: URL(fileURLWithPath: CommandLine.arguments[1])).perform([request])
print((request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " / ").prefix(260))
SWIFT
words() { swift "$OUT/../read.swift" "$OUT/$1.png" 2> /dev/null; }

# A copy of the app with its settings changed by the given JavaScript (c is the settings object).
variant() {
  local copy="$OUT/../$1/App.app"
  rm -rf "$(dirname "$copy")"; mkdir -p "$(dirname "$copy")"; cp -R "$APP" "$copy"
  node -e 'const fs=require("fs"),f=process.argv[1],c=JSON.parse(fs.readFileSync(f));eval(process.argv[2]);fs.writeFileSync(f,JSON.stringify(c))' "$copy/capacitor.config.json" "$2"
  echo "$copy"
}

# The sign-in form on the app's own screen, or not (the offline page, or Safari in front).
verdict() {
  if [ "$1" = "stayed" ] && [[ "$2" == *"Email address"* ]]; then echo "sign-in shown in the app"; else echo "sign-in NOT shown in the app ($1)"; fi
}

NEW=$(try_app "$APP" this-build); NEW_WORDS=$(words this-build)
OLD=$(try_app "$(variant old-settings 'delete c.server.allowNavigation')" version-1.0.52); OLD_WORDS=$(words version-1.0.52)
# This start address redirects outside itself, exactly the fault that broke sign-in: the check must notice it. (Safari
# itself may not start here, because the notification question covers the app; the app then shows its offline page.)
CONTROL=$(try_app "$(variant control 'delete c.server.allowNavigation; c.server.url="https://superstar.xolnet.in/favicon.ico"')" control)
CONTROL_WORDS=$(words control)

echo "::notice title=iPhone start: this build::$(verdict "$NEW" "$NEW_WORDS"). Screen: $NEW_WORDS"
echo "::notice title=iPhone start: version 1.0.52 with the live website::$(verdict "$OLD" "$OLD_WORDS"). Screen: $OLD_WORDS"
echo "::notice title=iPhone start: control with the old fault::$(verdict "$CONTROL" "$CONTROL_WORDS"). Screen: $CONTROL_WORDS"
[[ "$(verdict "$CONTROL" "$CONTROL_WORDS")" == *NOT* ]] || echo "::warning title=iPhone start check::The control showed sign-in too, so this check cannot be trusted."
if [[ "$(verdict "$NEW" "$NEW_WORDS")" == *NOT* ]]; then
  echo "::error title=iPhone start check::The app did not show sign-in inside itself."
  exit 1
fi
