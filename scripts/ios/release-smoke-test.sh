#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="${CM_BUILD_DIR:?CM_BUILD_DIR is required}"
DERIVED_DATA="$ROOT_DIR/build/ios/smoke-derived-data"
ARTIFACT_DIR="$ROOT_DIR/build/ios/smoke-test"
UDID=""

mkdir -p "$ARTIFACT_DIR"

cleanup() {
  if [[ -n "$UDID" ]]; then
    xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

cd "$ROOT_DIR"

# Select a device that CoreSimulator already associates with an installed
# runtime. Constructing a device from independent "latest" runtime and device
# type lists can produce an invalid pairing (CoreSimulator error 403).
DEVICE_INFO="$(xcrun simctl list devices available --json | python3 -c '
import json, re, sys

payload = json.load(sys.stdin)
candidates = []
for runtime, devices in payload.get("devices", {}).items():
    match = re.search(r"\.iOS-([0-9-]+)$", runtime)
    if not match:
        continue
    version = tuple(int(part) for part in match.group(1).split("-"))
    for device in devices:
        name = device.get("name", "")
        if device.get("isAvailable", True) and "iPhone" in name:
            candidates.append((version, "Pro" in name, "Max" not in name, device["udid"], name, runtime))

if not candidates:
    raise SystemExit("No compatible, available iPhone simulator is installed")

selected = max(candidates)
print("\t".join((selected[3], selected[4], selected[5])))
')"
IFS=$'\t' read -r UDID DEVICE_NAME RUNTIME_ID <<< "$DEVICE_INFO"
echo "Using simulator: $DEVICE_NAME ($UDID) on $RUNTIME_ID"

xcodebuild \
  -workspace "ios/${XCODE_WORKSPACE}" \
  -scheme "$XCODE_SCHEME" \
  -configuration Release \
  -sdk iphonesimulator \
  -destination "platform=iOS Simulator,id=$UDID" \
  -derivedDataPath "$DERIVED_DATA" \
  CODE_SIGNING_ALLOWED=NO \
  ONLY_ACTIVE_ARCH=YES \
  build | tee "$ARTIFACT_DIR/xcodebuild.log"

APP_PATH="$(find "$DERIVED_DATA/Build/Products" -type d -path '*Release-iphonesimulator/Reeplay.app' -print | head -n 1)"
test -n "$APP_PATH"
test -f "$APP_PATH/main.jsbundle"
test -f "$APP_PATH/GoogleService-Info.plist"
FIREBASE_BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :BUNDLE_ID' "$APP_PATH/GoogleService-Info.plist")"
test "$FIREBASE_BUNDLE_ID" = "com.reeplayv2"

xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl install "$UDID" "$APP_PATH"

# Cold launch: native startup, Google Cast initialization, Hermes bundle load,
# and the first React render must all complete without process termination.
COLD_LAUNCH_OUTPUT="$(xcrun simctl launch --terminate-running-process "$UDID" com.reeplayv2)"
printf '%s\n' "$COLD_LAUNCH_OUTPUT" | tee "$ARTIFACT_DIR/cold-launch.txt"
COLD_PID="$(printf '%s\n' "$COLD_LAUNCH_OUTPUT" | awk '{print $NF}')"
[[ "$COLD_PID" =~ ^[0-9]+$ ]]
sleep 10
kill -0 "$COLD_PID"
xcrun simctl io "$UDID" screenshot "$ARTIFACT_DIR/cold-launch.png"
xcrun simctl spawn "$UDID" log show --style compact --last 2m --predicate 'process == "Reeplay"' > "$ARTIFACT_DIR/cold-Reeplay.log" || true
if grep -Eiq 'No Firebase App.*\[DEFAULT\]|runtime not ready|Unhandled JS Exception' "$ARTIFACT_DIR/cold-Reeplay.log"; then
  echo "Release cold launch reported an unhandled JavaScript/Firebase startup failure" >&2
  exit 1
fi
if ! grep -Fq '[startup] navigation_ready' "$ARTIFACT_DIR/cold-Reeplay.log"; then
  echo "React Native did not report a navigation-ready cold launch" >&2
  exit 1
fi
python3 scripts/ios/assert-screenshot-visible.py "$ARTIFACT_DIR/cold-launch.png"

# Exercise URL forwarding and a second (warm-path) launch.
xcrun simctl openurl "$UDID" 'reeplay://startup-smoke-test'
sleep 2
xcrun simctl terminate "$UDID" com.reeplayv2
WARM_LAUNCH_OUTPUT="$(xcrun simctl launch "$UDID" com.reeplayv2)"
printf '%s\n' "$WARM_LAUNCH_OUTPUT" | tee "$ARTIFACT_DIR/warm-launch.txt"
WARM_PID="$(printf '%s\n' "$WARM_LAUNCH_OUTPUT" | awk '{print $NF}')"
[[ "$WARM_PID" =~ ^[0-9]+$ ]]
sleep 5
kill -0 "$WARM_PID"
xcrun simctl io "$UDID" screenshot "$ARTIFACT_DIR/warm-launch.png"
xcrun simctl spawn "$UDID" log show --style compact --last 3m --predicate 'process == "Reeplay"' > "$ARTIFACT_DIR/Reeplay.log" || true
if grep -Eiq 'No Firebase App.*\[DEFAULT\]|runtime not ready|Unhandled JS Exception' "$ARTIFACT_DIR/Reeplay.log"; then
  echo "Release warm launch reported an unhandled JavaScript/Firebase startup failure" >&2
  exit 1
fi
if ! grep -Fq '[startup] navigation_ready' "$ARTIFACT_DIR/Reeplay.log"; then
  echo "React Native did not report a navigation-ready warm launch" >&2
  exit 1
fi
python3 scripts/ios/assert-screenshot-visible.py "$ARTIFACT_DIR/warm-launch.png"

echo "Release simulator launch smoke test passed"
