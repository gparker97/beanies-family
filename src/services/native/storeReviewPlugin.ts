// Registration of the first-party native `StoreReview` plugin (iOS only; see
// `ios/App/App/StoreReviewPlugin.swift`). Android has no native counterpart: it shows the
// app's own review card, which opens the Play listing instead.

import { registerPlugin } from '@capacitor/core';

export interface StoreReviewPlugin {
  /**
   * Hands a rating request to StoreKit (`AppStore.requestReview(in:)` on iOS 16+,
   * `SKStoreReviewController.requestReview(in:)` on iOS 15). Fire-and-forget: Apple decides
   * whether the sheet shows (at most three times in 365 days, never in TestFlight), and a
   * resolve means only that the request was made, never that the sheet appeared or that
   * the person rated.
   *
   * REJECTS with `no-active-scene` when the app's view is not attached to a window scene
   * (the app is being torn down or backgrounded); nothing reached StoreKit. The caller
   * reports it as a `store-review` warning (`request-failed`) and carries on.
   *
   * iOS ONLY. On Android and web the call rejects with Capacitor's `UNIMPLEMENTED`; callers
   * must not invoke it there (Android uses the in-app card, web the review link).
   */
  requestReview(): Promise<void>;
}

export const StoreReview = registerPlugin<StoreReviewPlugin>('StoreReview');
