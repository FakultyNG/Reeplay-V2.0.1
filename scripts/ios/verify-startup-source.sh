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
grep -Fq 'import FirebaseCore' ios/Reeplay/AppDelegate.swift
grep -Fq 'FirebaseApp.app() == nil' ios/Reeplay/AppDelegate.swift
grep -Fq 'FirebaseApp.configure()' ios/Reeplay/AppDelegate.swift

node <<'NODE'
const fs = require('fs');

const scene = fs.readFileSync('ios/Reeplay/SceneDelegate.swift', 'utf8');
const appDelegate = fs.readFileSync('ios/Reeplay/AppDelegate.swift', 'utf8');
const indexSource = fs.readFileSync('index.js', 'utf8');
const xcodeProject = fs.readFileSync('ios/Reeplay.xcodeproj/project.pbxproj', 'utf8');

const firebaseGuard = appDelegate.indexOf('FirebaseApp.app() == nil');
const firebaseConfigure = appDelegate.indexOf('FirebaseApp.configure()');
const castConfigure = appDelegate.indexOf('GCKCastContext.setSharedInstanceWith(castOptions)');
if (firebaseGuard < 0 || firebaseConfigure < firebaseGuard) {
  throw new Error('Firebase default app is not configured behind its duplicate-initialization guard');
}
if (castConfigure >= 0 && firebaseConfigure >= castConfigure) {
  throw new Error('Firebase must be configured before optional Google Cast startup');
}

const resourcesSection = xcodeProject.match(
  /\/\* Begin PBXResourcesBuildPhase section \*\/([\s\S]*?)\/\* End PBXResourcesBuildPhase section \*\//,
);
if (!resourcesSection?.[1].includes('GoogleService-Info.plist in Resources')) {
  throw new Error('GoogleService-Info.plist is not in the app target Resources phase');
}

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

const appRegistration = indexSource.indexOf('AppRegistry.registerComponent');
const notificationBootstrap = indexSource.indexOf('if (Platform.OS !== \'ios\')');
if (appRegistration < 0 || notificationBootstrap < appRegistration) {
  throw new Error('The React root must register before notification SDK bootstrap');
}
for (const invariant of [
  'IOSDeferredNotificationRoot',
  'app_component_provider_invoked',
  'ios_notification_bootstrap_scheduled',
  'notification_bootstrap_complete',
]) {
  if (!indexSource.includes(invariant)) {
    throw new Error(`Missing deferred iOS startup invariant: ${invariant}`);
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
