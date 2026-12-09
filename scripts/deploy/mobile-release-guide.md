# Mobile release guide (shared by the deploy skills)

The judgment + framing for releasing the signed native apps. The deploy skills own
the mechanics (the single-command `gh workflow run` dispatches); this file owns the
**decision** — what to ask greg, the options, the defaults, and the post-release
rules. Follow it whenever the classifier reports `MOBILE_IOS: yes` or
`MOBILE_ANDROID: yes`.

Mirrors how `release-note-guide.md` splits judgment (here) from mechanics (the skill).

---

## What the two flags mean

`classify-changes.sh` treats the iOS and Android apps as **separate distributables**,
each with its own baseline (`mobile-ios-release.yml` / `mobile-android-release.yml`
last success) and its own flag. iOS and Android ship independently — this repo has
released one while holding the other back — so **never bundle them into one question**.

`MOBILE_IOS: yes` / `MOBILE_ANDROID: yes` means **that app is behind its last signed
release** and a rebuild is warranted. Crucially this fires for **web-only changes too**:
the native apps embed the built Vue bundle (`dist/`, no over-the-air layer), so a
`src/**` or `index.html` fix reaches store/TestFlight users only through a new signed
build. The classifier prints how far behind each platform is (`N commit(s) behind`) —
**surface that number to greg**, because a store release burns a version + a review
cycle, so "how far behind, and is it worth shipping now?" is his call, not an automatic yes.

A `yes` is therefore an **invitation to release, not an obligation**. Skipping is always
a valid answer (the change still ships to web/PWA; the app just catches up on a later
mobile release).

---

## The deliberate pause — ask per platform

This is one of the skill's few allowed pauses. Present, for each platform the classifier
flagged, how far behind it is and what would ship, then ask:

### iOS — TestFlight or App Store (`MOBILE_IOS: yes`)

`mobile-ios-release.yml` takes a single `destination` input — iOS's analog of Android's
`track`. It always builds a signed IPA, then either uploads to TestFlight or submits to
the App Store for review. **Ask which destination:**

| Answer greg might give    | `destination`        | Review? | Result                                                          |
| ------------------------- | -------------------- | ------- | --------------------------------------------------------------- |
| internal test / on-device | `testflight`         | no      | internal TestFlight testers (greg + up to 100), within minutes  |
| submit, hold release      | `appstore-manual`    | yes     | App Store review; after approval **greg clicks Release** in ASC |
| submit, auto-release      | `appstore-automatic` | yes     | App Store review; **releases automatically** once approved      |
| submit, phased rollout    | `appstore-phased`    | yes     | App Store review; 7-day phased rollout after approval           |
| not this time             | —                    | —       | skip iOS                                                        |

- **Default `testflight`** for an unverified native change (same low-stakes default as
  Android's `internal`) — internal only until greg promotes it, ideal for the live-only
  on-device check.
- App Store review takes ~1-3 days regardless of mode; "automatic" only removes the final
  Release click after Apple approves — it does **not** skip review or ship instantly.
- Export compliance is already declared in Info.plist (`ITSAppUsesNonExemptEncryption`
  = `false`), so App Store submits do not stall on the encryption prompt.
- **Every `appstore-*` submit needs a "What's New" note** (`whats_new` input) — Apple
  rejects an update version without one, and the lane fails loud if it's empty. Propose a
  short user-facing line at the gate and get it approved alongside the destination. The
  lane sets only this note (via `release_notes`, keyed to the app's only locale `en-US`),
  leaving the approved listing untouched.
- **App Store copy is all lowercase** to match the beanie theme (greg's standing
  preference — the What's New note AND the promotional text). No em-dashes.
- **Offer promotional text too** (`promotional_text` input, optional, ≤170 chars). It
  shows above the description, needs **no review**, and is not tied to a build, so it can
  change any time. Leaving the input blank keeps the current App Store value. **Canonical
  default** (157 chars — reuse unless greg changes it):
  > the calm, private, and secure home for your family's plans and money. shared calendar, to-dos, meals, budgets and goals, all in one place. every bean counts.
- **Locale note:** `en-US` is the app's only App Store locale. Both `release_notes` and
  `promotional_text` are keyed to `en-US` in `ios/App/fastlane/Fastfile`; keying deliver's
  `"default"` pseudo-locale instead uploads the note but leaves the version localization
  unpopulated, so `submit_for_review` fails with "missing attribute 'whatsNew'" (cost a
  build on the 0.9.13 submit). If a locale is ever added, add its key in the Fastfile.
- **Flag preview (`flag_preview` input, TestFlight only).** Leave it blank for every normal
  release. To try a committed-off feature on a real iPhone, pass its flag id (comma-separated
  for several, for example `appleCalendarImport`): that TestFlight build has the flag on
  for everyone who installs it. Only ids listed in `PREVIEWABLE_FLAGS`
  (`src/config/flagRegistry.ts`) are accepted, and any other id fails the web build step
  before anything is uploaded. The workflow passes the value only when `destination` is
  `testflight`, so an `appstore-*` run never carries it, but nothing stops a manual
  promotion in App Store Connect: **a preview TestFlight build must never be attached to an
  App Store version.** Cut a fresh build without the input for the store.

### Android — Google Play (`MOBILE_ANDROID: yes`)

`mobile-android-release.yml` takes `track` and `upload_to_play`. **Ask which track:**

| Answer greg might give | `track` value | Review? | Reaches                                            |
| ---------------------- | ------------- | ------- | -------------------------------------------------- |
| internal testing       | `internal`    | no      | your registered internal testers (test devices)    |
| closed testing         | `alpha`       | yes     | the closed (alpha) test group, after Google review |
| open / beta testing    | `beta`        | yes     | open testers, after review                         |
| production / live      | `production`  | yes     | all users, after review (+ any staged rollout)     |
| not this time          | —             | —       | skip Android                                       |

- Map "closed testing" → `alpha` (the workflow's choice list is
  `internal | alpha | beta | production`).
- **Default `internal`** for an unverified native change — no review, installs on test
  devices, so the on-device check happens before anything reaches real users.
- `upload_to_play=true` is normal. Use `upload_to_play=false` **only** for a brand-new
  app's first-ever upload (produces a downloadable signed AAB artifact for the manual
  Play Console wizard) — not a normal-operations choice.

---

## Version bump (always, before dispatch)

A signed build with a stale version is indistinguishable on-device, so **`APP_VERSION`
must be bumped before the release build** (the Android `versionName` and the iOS
marketing version both derive from `src/constants/appVersion.ts`; `versionCode` /
`CFBundleVersion` come from the run number). Author a user-facing release note too **if**
the change is user-facing (see `release-note-guide.md`); a manifest/entitlement-only
change needs the version bump but no note. This is handled in the skill's version-bump
step — do not dispatch a release from a HEAD that lacks the bump.

---

## Post-release rules

- **Never auto-retry a failed store upload.** A partial upload can consume a version
  code / build number. Fetch `gh run view <id> --log-failed`, report, and let greg decide.
- **Review-track Android uploads auto-submit for Google review** (`alpha` / `beta` /
  `production`); `internal` does not. Say which happened.
- **iOS now submits to the App Store from the workflow** (`appstore-*` destinations) —
  it is no longer a manual ASC console step. After Apple approves: `appstore-manual`
  waits for greg's **Release** click, while `appstore-automatic`/`appstore-phased`
  self-release. `testflight` stays no-review, internal only.
- **On-device verification happens on the build you just shipped.** Remind greg. For iOS
  App Store submits, the review verdict (and, for `appstore-manual`, the Release click)
  still land later in App Store Connect.
- **iOS is live-only for greg** — he can only verify on the deployed TestFlight build,
  never locally. Sequence any "does it work on device?" expectation after the build lands.
