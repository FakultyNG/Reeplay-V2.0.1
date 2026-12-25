import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import CodePush
import os

class SceneDelegate: RCTDefaultReactNativeFactoryDelegate, UIWindowSceneDelegate {
  var window: UIWindow?
  var reactNativeFactory: RCTReactNativeFactory?
  private let startupLog = Logger(subsystem: "com.reeplayv2", category: "startup")

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    startupLog.notice("[startup] scene_will_connect")
    guard let windowScene = scene as? UIWindowScene else {
      startupLog.error("[startup] failure_scene_missing_window_scene")
      return
    }

    var launchOptions: [UIApplication.LaunchOptionsKey: Any] = [:]
    if let urlContext = connectionOptions.urlContexts.first {
      launchOptions[.url] = urlContext.url
      if let sourceApplication = urlContext.options.sourceApplication {
        launchOptions[.sourceApplication] = sourceApplication
      }
      if let annotation = urlContext.options.annotation {
        launchOptions[.annotation] = annotation
      }
    }

    dependencyProvider = RCTAppDependencyProvider()
    let factory = RCTReactNativeFactory(delegate: self)
    reactNativeFactory = factory
    window = UIWindow(windowScene: windowScene)
    (UIApplication.shared.delegate as? AppDelegate)?.window = window

    factory.startReactNative(
      withModuleName: "Reeplay",
      in: window,
      launchOptions: launchOptions
    )

    if window?.rootViewController != nil {
      startupLog.notice("[startup] react_native_root_attached")
    } else {
      startupLog.error("[startup] failure_react_native_root_not_attached")
    }
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    guard let urlContext = URLContexts.first else {
      return
    }

    var options: [UIApplication.OpenURLOptionsKey: Any] = [:]
    if let sourceApplication = urlContext.options.sourceApplication {
      options[.sourceApplication] = sourceApplication
    }
    if let annotation = urlContext.options.annotation {
      options[.annotation] = annotation
    }

    RCTLinkingManager.application(
      UIApplication.shared,
      open: urlContext.url,
      options: options
    )
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    RCTLinkingManager.application(
      UIApplication.shared,
      continue: userActivity,
      restorationHandler: { _ in }
    )
  }

  override func sourceURL(for bridge: RCTBridge) -> URL? {
    bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#elseif SMOKE_TEST
    // The release smoke test must validate the bundle produced by this build,
    // not a previously downloaded CodePush package left on the simulator.
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#else
    CodePush.bundleURL()
#endif
  }
}
