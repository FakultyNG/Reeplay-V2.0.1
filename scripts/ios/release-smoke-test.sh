#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="${CM_BUILD_DIR:?CM_BUILD_DIR is required}"
DERIVED_DATA="$ROOT_DIR/build/ios/smoke-derived-data"
ARTIFACT_DIR="$ROOT_DIR/build/ios/smoke-test"
DEVICE_NAME="Reeplay-CI-${BUILD_NUMBER:-local}"
UDID=""

mkdir -p "$ARTIFACT_DIR"

cleanup() {
  if [[ -n "$UDID" ]]; then
    xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true
    xcrun simctl delete "$UDID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

cd "$ROOT_DIR"
xcodebuild \
  -workspace "ios/${XCODE_WORKSPACE}" \
  -scheme "$XCODE_SCHEME" \
  -configuration Release \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$DERIVED_DATA" \
  CODE_SIGNING_ALLOWED=NO \
  build | tee "$ARTIFACT_DIR/xcodebuild.log"

APP_PATH="$(find "$DERIVED_DATA/Build/Products" -type d -path '*Release-iphonesimulator/Reeplay.app' -print | head -n 1)"
test -n "$APP_PATH"
test -f "$APP_PATH/main.jsbundle"

RUNTIME_ID="$(xcrun simctl list runtimes --json | python3 -c 'import json,sys; values=[r for r in json.load(sys.stdin)["runtimes"] if r.get("isAvailable") and r["identifier"].startswith("com.apple.CoreSimulator.SimRuntime.iOS-")]; print(sorted(values, key=lambda r: tuple(int(x) for x in r["version"].split(".")))[-1]["identifier"])')"
DEVICE_TYPE="$(xcrun simctl list devicetypes --json | python3 -c 'import json,sys; values=[d["identifier"] for d in json.load(sys.stdin)["devicetypes"] if "iPhone" in d["name"]]; preferred=[v for v in values if "Pro" in v]; print((preferred or values)[-1])')"
UDID="$(xcrun simctl create "$DEVICE_NAME" "$DEVICE_TYPE" "$RUNTIME_ID")"
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b
xcrun simctl install "$UDID" "$APP_PATH"

# Cold launch: native startup, Google Cast initialization, Hermes bundle load,
# and the first React render must all complete without process termination.
xcrun simctl launch --terminate-running-process "$UDID" com.reeplayv2 | tee "$ARTIFACT_DIR/cold-launch.txt"
sleep 10
xcrun simctl spawn "$UDID" ps -ax | grep -Fq '/Reeplay.app/Reeplay'
xcrun simctl io "$UDID" screenshot "$ARTIFACT_DIR/cold-launch.png"

# Exercise URL forwarding and a second (warm-path) launch.
xcrun simctl openurl "$UDID" 'reeplay://startup-smoke-test'
sleep 2
xcrun simctl terminate "$UDID" com.reeplayv2
xcrun simctl launch "$UDID" com.reeplayv2 | tee "$ARTIFACT_DIR/warm-launch.txt"
sleep 5
xcrun simctl spawn "$UDID" ps -ax | grep -Fq '/Reeplay.app/Reeplay'
xcrun simctl io "$UDID" screenshot "$ARTIFACT_DIR/warm-launch.png"
xcrun simctl spawn "$UDID" log show --style compact --last 3m --predicate 'process == "Reeplay"' > "$ARTIFACT_DIR/Reeplay.log" || true

echo "Release simulator launch smoke test passed"
