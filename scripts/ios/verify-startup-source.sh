#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="${CM_BUILD_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
cd "$ROOT_DIR"

COMMIT_SHA="$(git rev-parse HEAD)"
printf '%s\n' "$COMMIT_SHA" | tee ios-build-commit.txt
git status --short

test -f ios/Reeplay/AppDelegate.swift
test -f ios/Reeplay/SceneDelegate.swift
test -f ios/Reeplay/Info.plist
test -f ios/GoogleService-Info.plist
test -f firebase.json

grep -Fq 'var window: UIWindow?' ios/Reeplay/AppDelegate.swift
grep -Fq 'UIApplicationSceneManifest' ios/Reeplay/Info.plist
grep -Fq 'UISceneDelegateClassName' ios/Reeplay/Info.plist
grep -Fq 'SceneDelegate.swift in Sources' ios/Reeplay.xcodeproj/project.pbxproj

node <<'NODE'
const fs = require('fs');

const scene = fs.readFileSync('ios/Reeplay/SceneDelegate.swift', 'utf8');
const positions = [
  ['dependency provider', scene.indexOf('dependencyProvider = RCTAppDependencyProvider()')],
  ['factory retention', scene.indexOf('reactNativeFactory = factory')],
  ['window creation', scene.indexOf('window = UIWindow(windowScene: windowScene)')],
  ['AppDelegate window mirror', scene.indexOf('(UIApplication.shared.delegate as? AppDelegate)?.window = window')],
  ['React Native startup', scene.indexOf('factory.startReactNative(')],
];
for (const [name, position] of positions) {
  if (position < 0) throw new Error(`Missing ${name} in SceneDelegate.swift`);
}
for (let index = 1; index < positions.length; index += 1) {
  if (positions[index - 1][1] >= positions[index][1]) {
    throw new Error(`${positions[index][0]} occurs before ${positions[index - 1][0]}`);
  }
}

const firebase = JSON.parse(fs.readFileSync('firebase.json', 'utf8'))['react-native'];
if (!firebase?.crashlytics_auto_collection_enabled ||
    !firebase?.crashlytics_disable_auto_disabler) {
  throw new Error('Release Crashlytics collection is not enabled in firebase.json');
}
NODE

FIREBASE_BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :BUNDLE_ID' ios/GoogleService-Info.plist)"
test "$FIREBASE_BUNDLE_ID" = "${BUNDLE_ID:-com.reeplayv2}"

echo "iOS startup source invariants verified for $COMMIT_SHA"
