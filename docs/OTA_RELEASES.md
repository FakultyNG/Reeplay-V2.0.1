# RevoPush OTA releases

Reeplay uses separate RevoPush applications for iOS and Android so a bundle for
one platform can never be delivered to the other platform.

- iOS: `Reeplay-iOS`
- Android: `Reeplay-Android`

Codemagic builds from `main` use each application's `Production` deployment.
Builds from `staging` use the corresponding `Staging` deployment. The first
build containing this integration must be installed from TestFlight/App Store
or the Android release channel before OTA updates can be received.

## Release workflow

1. Commit and test JavaScript-only changes on the `staging` branch.
2. Publish both platform bundles to RevoPush Staging:

   ```powershell
   yarn code-push:staging
   ```

3. Verify the update with a Codemagic internal build from the `staging` branch.
4. Promote the verified release without rebuilding the JavaScript bundles:

   ```powershell
   yarn code-push:promote
   ```

5. If a production OTA causes a regression, roll back both platforms:

   ```powershell
   yarn code-push:rollback
   ```

Native dependency, entitlement, permission, Info.plist, Android manifest,
Gradle, CocoaPods, or signing changes cannot be shipped by OTA and require a
new store build. StoreKit product and storefront configuration also remains
native/App Store configuration even when its JavaScript presentation is updated
over OTA.
