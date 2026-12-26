#!/bin/bash
# Usage: ios-smoke-test.sh <App.app built for the simulator> <output directory>
set -euo pipefail

app="$1"
out="$2"
scripts="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
mkdir -p "$out"

# The file input of the app relies on this mapping to keep camera and photo library out of the picker.
echo 'import UniformTypeIdentifiers; print(UTType(mimeType: "application/octet-stream")?.identifier ?? "none")' > "$work/uti.swift"
uti="$(swift "$work/uti.swift")"
echo "application/octet-stream maps to $uti"
test "$uti" = "public.data"

device="$(xcrun simctl list devices available -j | python3 -c '
import json, sys
devices = [d for name, group in json.load(sys.stdin)["devices"].items() if ".iOS-" in name for d in group]
print(next(d["udid"] for d in devices if d["name"].startswith("iPhone")))')"
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" -b > /dev/null

# First launch: the app as it is built.
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" de.mariusoei.online3dviewer
sleep 15
xcrun simctl io "$device" screenshot "$out/start.png"
xcrun simctl terminate "$device" de.mariusoei.online3dviewer

# Second launch: a copy that loads the sample models by itself.
cp -R "$app" "$work/App.app"
node "$scripts/inject-smoke-test.mjs" "$work/App.app/public"
xcrun simctl install "$device" "$work/App.app"
xcrun simctl launch --terminate-running-process --stdout="$work/stdout.log" --stderr="$work/stderr.log" "$device" de.mariusoei.online3dviewer
for _ in $(seq 1 180); do
    if grep -q 'SMOKE DONE' "$work"/*.log 2>/dev/null; then
        break
    fi
    sleep 2
done
sleep 3
xcrun simctl io "$device" screenshot "$out/model.png"
cat "$work"/*.log > "$out/app.log"
grep -h 'SMOKE' "$out/app.log" || { tail -n 60 "$out/app.log"; exit 1; }
test "$(grep -c 'SMOKE OK' "$out/app.log")" -eq 5
