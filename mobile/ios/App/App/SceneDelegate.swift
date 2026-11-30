import UIKit

// SwiftUI owns the window, and a scene delegate that implements scene(_:openURLContexts:) would take URL delivery
// away from App.swift's .onOpenURL, so this only hands home-screen quick actions to the app-shortcuts plugin.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    private let shortcutNotification = NSNotification.Name("handleAppShortcutNotification")

    // App started from a quick action.
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let shortcutItem = connectionOptions.shortcutItem {
            NotificationCenter.default.post(name: shortcutNotification, object: nil, userInfo: ["shortcutItem": shortcutItem])
        }
    }

    // Quick action chosen while the app was already running.
    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        NotificationCenter.default.post(name: shortcutNotification, object: nil, userInfo: ["shortcutItem": shortcutItem])
        completionHandler(true)
    }
}