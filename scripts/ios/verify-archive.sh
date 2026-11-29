#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="${CM_BUILD_DIR:?CM_BUILD_DIR is required}"
REPORT_FILE="$ROOT_DIR/ios-archive-verification.txt"
IPA_PATH="$(find "$ROOT_DIR/build/ios/ipa" -type f -name '*.ipa' -print 2>/dev/null | head -n 1)"
EXTRACT_DIR="$(mktemp -d)"

cleanup() {
  rm -rf "$EXTRACT_DIR"
}
trap cleanup EXIT

if [[ -z "$IPA_PATH" ]]; then
  echo "The signed IPA was not found after the archive" >&2
  exit 1
fi

unzip -q "$IPA_PATH" -d "$EXTRACT_DIR"
APP_PATH="$(find "$EXTRACT_DIR/Payload" -maxdepth 1 -type d -name '*.app' -print | head -n 1)"
test -n "$APP_PATH"

INFO_PLIST="$APP_PATH/Info.plist"
FIREBASE_PLIST="$APP_PATH/GoogleService-Info.plist"
test -f "$INFO_PLIST"
test -f "$APP_PATH/main.jsbundle"
test -f "$FIREBASE_PLIST"

BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$INFO_PLIST")"
SCENE_DELEGATE="$(/usr/libexec/PlistBuddy -c 'Print :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication:0:UISceneDelegateClassName' "$INFO_PLIST")"
FIREBASE_BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :BUNDLE_ID' "$FIREBASE_PLIST")"

test "$BUNDLE_ID" = "com.reeplayv2"
test "$SCENE_DELEGATE" = "Reeplay.SceneDelegate"
test "$FIREBASE_BUNDLE_ID" = "com.reeplayv2"

{
  echo "commit=$(git -C "$ROOT_DIR" rev-parse HEAD)"
  echo "ipa_path=$IPA_PATH"
  echo "bundle_id=$BUNDLE_ID"
  echo "firebase_bundle_id=$FIREBASE_BUNDLE_ID"
  echo "scene_delegate=$SCENE_DELEGATE"
  echo "main_jsbundle_bytes=$(stat -f%z "$APP_PATH/main.jsbundle")"
} | tee "$REPORT_FILE"
