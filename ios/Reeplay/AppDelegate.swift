import UIKit
import FirebaseCore
import os
#if canImport(GoogleCast) && os(iOS)
import GoogleCast
#endif

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  // RNFirebase Messaging 22.x still reads UIApplication.delegate.window while
  // handling the did-finish-launching notification. Keep this compatibility
  // property even though SceneDelegate owns the window on iOS 15+.
  var window: UIWindow?
  private let startupLog = Logger(subsystem: "com.reeplayv2", category: "startup")

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    startupLog.notice("[startup] app_delegate_did_finish_launching")

    // RNFirebase's native modules expect the default app to exist before the
    // SceneDelegate starts React Native and evaluates the JavaScript bundle.
    if FirebaseApp.app() == nil {
      startupLog.notice("[startup] firebase_default_app_configuration_started")
      FirebaseApp.configure()
    }
    startupLog.notice("[startup] firebase_default_app_ready")

#if canImport(GoogleCast) && os(iOS)
    let discoveryCriteria = GCKDiscoveryCriteria(
      applicationID: kGCKDefaultMediaReceiverApplicationID
    )
    let castOptions = GCKCastOptions(discoveryCriteria: discoveryCriteria)
    castOptions.disableDiscoveryAutostart = false
    castOptions.startDiscoveryAfterFirstTapOnCastButton = true
    castOptions.suspendSessionsWhenBackgrounded = true
    GCKCastContext.setSharedInstanceWith(castOptions)
#endif

    return true
  }
}
