import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            // The viewer computes its layout from the window size, so the web view stays inside
            // the safe area (notch, home indicator) and only the background extends beyond it.
            ZStack {
                Color(red: 42 / 255, green: 43 / 255, blue: 46 / 255)
                    .ignoresSafeArea()
                CapacitorView()
                    .ignoresSafeArea(.keyboard)
            }
            .onOpenURL { url in
                SceneDelegateProxy.shared.handle(openURL: url)
            }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                SceneDelegateProxy.shared.handle(userActivity: activity)
            }
        }
    }
}
