/**
 * The phone redirect behind the store-chooser pages (`components/StoreChooserPage.astro`:
 * /download and /review). A phone skips the page and goes straight to its store; desktop and
 * unknown devices stay on the page and see its body.
 *
 * TWO COPIES OF THIS RULE. The shell's 2 s inline fallback (for when the bundled module never
 * loads) repeats it in plain ES5, because an `is:inline` script cannot import. Change both
 * together; `__tests__/storeChooser.test.ts` names the fallback too.
 *
 * The query-append rule matters: a root-relative target (`/ios`) is our own redirect page and
 * carries `location.search` so it can record the campaign tag on its `store_tap`. An absolute
 * store URL is returned unchanged, because appending `?utm_…` to
 * `https://apps.apple.com/app/id…?action=write-review` would corrupt Apple's parameter.
 */

export interface StoreTargets {
  ios: string;
  android: string;
}

/** True for `/ios`, false for `https://…` and protocol-relative `//host/…`. */
function isRootRelative(target: string): boolean {
  return target.startsWith('/') && !target.startsWith('//');
}

/** Where a phone should go, or `null` on desktop / unknown devices (stay on the page). Pure. */
export function chooserTarget(ua: string, targets: StoreTargets, search: string): string | null {
  const target = /iPhone|iPad|iPod/i.test(ua)
    ? targets.ios
    : /Android/i.test(ua)
      ? targets.android
      : null;
  if (!target) return null;
  return isRootRelative(target) ? target + search : target;
}
