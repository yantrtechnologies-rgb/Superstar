#!/usr/bin/env bash
# Opens the built iPhone app on a simulator, signed out, against the live website. The app must show the sign-in page
# itself: if it hands the page to Safari, Safari starts running on the simulator, and this check fails.
# It then repeats that with the settings of app version 1.0.52, which people already have, and with settings that must
# open Safari, which proves the check notices it; those two results are only reported.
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

NEW=$(try_app "$APP" this-build)
OLD=$(try_app "$(variant old-settings 'delete c.server.allowNavigation')" version-1.0.52)
# This start address redirects outside itself, exactly the fault that sent sign-in to Safari: it must be noticed.
CONTROL=$(try_app "$(variant control 'delete c.server.allowNavigation; c.server.url="https://superstar.xolnet.in/favicon.ico"')" control)

echo "::notice title=iPhone start: this build::$NEW. Screen: $(words this-build)"
echo "::notice title=iPhone start: version 1.0.52 with the live website::$OLD. Screen: $(words version-1.0.52)"
echo "::notice title=iPhone start: control that must open Safari::$CONTROL. Screen: $(words control)"
[ "$CONTROL" = "safari" ] || echo "::warning title=iPhone start check::The control did not open Safari ($CONTROL), so this check cannot be trusted."
[ "$NEW" = "stayed" ] || { echo "::error title=iPhone start check::The app did not keep sign-in inside itself ($NEW)."; exit 1; }
