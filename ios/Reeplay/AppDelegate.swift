import UIKit
import FirebaseCore
#if canImport(GoogleCast) && os(iOS)
import GoogleCast
#endif

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  // RNFirebase Messaging 22.x still reads UIApplication.delegate.window while
  // handling the did-finish-launching notification. Keep this compatibility
  // property even though SceneDelegate owns the window on iOS 15+.
  var window: UIWindow?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // RNFirebase's native modules expect the default app to exist before the
    // SceneDelegate starts React Native and evaluates the JavaScript bundle.
    if FirebaseApp.app() == nil {
      FirebaseApp.configure()
    }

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
