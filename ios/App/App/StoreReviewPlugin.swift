import Foundation
import Capacitor
import StoreKit
import UIKit

/**
 * Asks iOS to show the system App Store rating sheet. The JS side is
 * `src/services/native/storeReviewPlugin.ts`, called only by the in-app review ask on iOS.
 *
 * FIRE-AND-FORGET. Apple decides whether the sheet appears, and never says whether it did.
 * The system caps it at three showings per app in any 365 days, suppresses it once the
 * person has rated this version, lets them switch it off in Settings, and never shows it in
 * TestFlight builds (development builds always show it, but a tap does nothing). So a
 * resolve means only "the request was handed to StoreKit", never "the sheet was shown" or
 * "they rated". The JS cadence owns when to ask; this plugin never decides anything.
 *
 * iOS-ONLY BY DESIGN. Android shows the app's own card that opens the Play listing, so
 * there is no `StoreReviewPlugin.java` and `MainActivity.java` registers nothing for it.
 *
 * MAIN ACTOR. `AppStore.requestReview(in:)` is main-actor isolated, and the scene lookup
 * touches UIKit, so the whole body runs in a main-actor Task rather than on Capacitor's
 * plugin queue.
 *
 * Rejects `no-active-scene` when the bridge's view is not in a window scene (for example,
 * while the app is being torn down); the caller logs it and carries on.
 */
@objc(StoreReviewPlugin)
public class StoreReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreReviewPlugin"
    public let jsName = "StoreReview"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestReview", returnType: CAPPluginReturnPromise)
    ]

    @objc func requestReview(_ call: CAPPluginCall) {
        Task { @MainActor in
            // The bridge's own window, not a search across connected scenes: the sheet must
            // attach to the scene the person is looking at, and this is that scene.
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.reject("no-active-scene", "no-active-scene")
                return
            }
            if #available(iOS 16, *) {
                AppStore.requestReview(in: scene)
            } else {
                SKStoreReviewController.requestReview(in: scene)
            }
            call.resolve()
        }
    }
}
