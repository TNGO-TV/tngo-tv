# TNGO mobile release evidence checklist

Status: **not submission-ready**. No signed build, physical-device acceptance,
TestFlight upload, store submission, or compliance certification is established by
this change. Keep `expo.extra.releaseReady` false until the release owner records
the exact integrated commit, binary hashes, test evidence and completed reviews.
This checklist is preparation, not a legal classification or a store declaration.

## Source and integration gates

- [ ] Record the integrated SHA and green repository verification, mobile TypeScript,
      lint, tests, native exports and rendered entry-point checks. Resolve existing
      `foundations.tsx` references to the removed placeholder `label` field in Track 1.
- [ ] Track 1 mounts `AccountComplianceSection` with `AccountComplianceSectionProps`,
      keyed by account identity. Pass the resolved `appearance: "light" | "dark"`
      matching the surrounding shell theme context, `openLink`, and `signOut`. Its
      `deletion` capability is intentionally absent unless a verified mobile adapter
      for `POST /api/account/delete` exists. Current transport rejects that path; the
      server also requires authenticated account context, same-origin checks and
      `x-tngo-account-scope`. Do not bypass these protections or equate a website link
      with working native deletion.
- [ ] Track 2 provides `clearLocalData`, wiping its keys and account caches, and
      verifies account-switch isolation. Pass the real Clerk sign-out callback. Confirm
      a deleted result before cleanup; pending, malformed and failed responses must
      never display deletion success. Test cancellation, rapid repeats, failed cleanup,
      sign-out failure and retry using disposable accounts on an authorized test service.
- [ ] Reconcile security links/copy with the integrated messaging implementation.
      “Security and data handling” currently opens the existing Privacy policy. No
      end-to-end encryption claim or new security-policy page is asserted here.
- [ ] Events entry: All / My Events / Series; save and remove; restart offline;
      refresh; stale timestamp; storage failure; revoked/missing event; large text and
      daylight contrast on real iOS/Android devices. Saving is local, **not organizer
      registration**. Only public event name, date and venue are cached. Current API
      has no series, check-in, general safety, weather or organizer-update fields and
      no push registration. Their unavailable states are deliberate release gaps.
      Do not cache arbitrary response fields or add operational weapon activity data.
- [ ] If push is integrated later, test denied permission, unsupported device,
      token registration failure, revocation, and manual-refresh fallback. This build
      requests no notification permission and promises no push delivery.

## Appearance integration

`app.json` uses `userInterfaceStyle: "automatic"`, with the already installed
`expo-system-ui` dependency for Android. There are no platform-specific appearance
overrides. Expo introspection generates iOS `UIUserInterfaceStyle: Automatic` and
Android activity `uiMode` configuration handling. This allows system changes to reach
the shell; its persisted Light / Dark / System preference chooses content appearance.
The shell at `b24b5cf34d40c4afd332c72e21a291a27d9a06a4` explicitly provides a light
theme context for Calendar and CalendarEvent, matching their daylight surfaces.
The Home calendar preview keeps explicit dark text on its light date badges in either
theme. The Account section accepts the shell's resolved appearance, including its modal.

- [ ] Track 1 fixes the shell Back control outside its resolved theme provider in
      `App.tsx`. At the shell SHA above, Dark/System-dark gives this control light text
      on the Events light page. The owned Back to Events control has correct contrast.
- [ ] Verify Light / Dark / System after restart and OS appearance changes on signed
      iOS and Android device builds. Confirm Events retain readable light surfaces and
      Account text, inputs and confirmation modal match the selected appearance.
      Source inspection, config introspection and web checks do not establish native
      device appearance or system-dialog behavior.

Source: [Expo color themes](https://docs.expo.dev/develop/user-interface/color-themes/).

## Organization accounts

- [ ] The authorized account holder verifies the organization's legal entity,
      D-U-N-S record where required, authority to enter agreements, work contact details
      and functioning organization website with Apple. Create the app record for the
      existing identifier and assign the minimum needed App Store Connect roles.
- [ ] The organization owner verifies the Google Play organization account,
      matching legal name/address and payments profile, D-U-N-S record where required,
      operational contacts and applicable trader information. Create the app record
      for `tv.tngo.app`; complete required identity and console setup before uploading.
- [ ] Keep identity documents, account recovery details and signing credentials in
      the providers' approved flows. This task has not created or verified either
      organization's account, accepted agreements or paid enrollment charges.

Sources: [Apple organization enrollment](https://developer.apple.com/help/account/membership/program-enrollment/)
and [Google Play organization account information](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en-en).

## Build matrix and release-owner setup

| Profile            | Intended artifact                                                  | Version handling      |
| ------------------ | ------------------------------------------------------------------ | --------------------- |
| `development`      | Development client on Android / registered iOS device              | Developer managed     |
| `simulator`        | iOS simulator development client                                   | Developer managed     |
| `internal-android` | Internally distributed Android APK                                 | Remote auto-increment |
| `device-ios`       | Internal iOS device build, not simulator                           | Remote auto-increment |
| `testflight`       | iOS store-distribution binary eligible for later TestFlight upload | Remote auto-increment |
| `production`       | Android App Bundle / iOS store binary                              | Remote auto-increment |

`preview` remains compatible with the existing manual preview workflow (Android
APK / iOS simulator); it is not a store build. Both platform identifiers remain
`tv.tngo.app`. They share an installed-app identity; installation can replace an
existing variant. Do not change identifiers to evade store identity requirements.

- [ ] Release owner links the intended Expo project, configures the `mobile-release`
      GitHub environment and its access controls, and provisions signing credentials
      through approved provider tooling. No credentials are collected in this task.
- [ ] Supply the intended Clerk publishable key via the environment variable
      `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`, verify its instance and services, and reconcile
      remote version counters with existing store builds before auto-incrementing.
- [ ] Review workflow dispatch platform/profile pair and exact source ref. The new
      manual workflow runs TypeScript, lint and tests before EAS, freezes credentials,
      waits for the build and performs **no submission**. Store profiles are blocked
      while `releaseReady` is false. No workflow was dispatched by this task.

See [Expo build configuration](https://docs.expo.dev/build/eas-json/),
[version management](https://docs.expo.dev/build-reference/app-versions/) and
[EAS CLI](https://docs.expo.dev/eas/cli/). Build configuration is not proof that a
binary was signed, installed, uploaded or accepted.

## Icon, permissions and privacy manifests

- [ ] Verify the existing G mark in the final binaries: `assets/icon.png` is
      1024 × 1024 opaque RGB. The encoding change removes the unused alpha channel
      without altering pixels. Check Android launcher safe areas and iOS rendering.
- [ ] Inspect generated release Android manifests and iOS Info.plist. The actual
      Story composer calls the camera picker for video/audio; the Flare and Story
      pickers select user media. Camera, microphone and photo purpose strings describe
      those operations. Broad Android media-library, external-storage, location,
      contacts, overlay and vibration permissions are blocked. No location, contacts, push or
      biometric functionality is claimed. Face ID permission is disabled because
      current SecureStore calls do not request biometric authentication.
- [ ] Audit every integrated SDK, generated manifest and final archive. The app-level
      required-reason entries copied from installed React Native 0.85.3's
      `React/Resources/PrivacyInfo.xcprivacy` are UserDefaults `CA92.1` (app preferences)
      and FileTimestamp `C617.1` (app-container file access). ReactCommon also declares
      `C617.1`. These are the only app-level reasons added here. Expo FileSystem's own
      bundled manifest additionally declares file timestamp `0A2A.1` / `3B52.1` and
      disk-space `E174.1` / `85F4.1`; inspect its inclusion and actual reachable native
      uses in the archive, rather than copying every SDK reason into the app manifest.
      Offline event copies use app documents; temporary lessons use app cache.
      No claim of complete aggregated manifest coverage is made without a native archive.
- [ ] Produce the archive's privacy report and reconcile required-reason API use
      with Apple documentation. No empty collection/tracking declarations are added
      as a substitute for a data-flow audit. Inventory Clerk, PostHog, messaging,
      media upload, diagnostics and every release SDK, including settings enabled by
      the backend. Record collection, purposes, retention, sharing and deletion for
      both Apple App Privacy and Google Play Data safety. Do not declare “no data
      collected,” “no tracking,” or universal encryption from this checklist alone.

Sources: [Expo permissions](https://docs.expo.dev/guides/permissions/),
[Expo privacy manifests](https://docs.expo.dev/guides/apple-privacy/),
[Apple required-reason APIs](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api),
[Apple App Privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/),
[Google Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en).

## Account deletion, policies and review

- [ ] Verify the 18+ disclosure and actual age/access controls, policy links, support
      contact and store rating questionnaire against integrated content. A disclosure
      does not establish age verification or a particular store rating.
- [ ] Verify native account deletion end to end and an accessible external deletion
      request page for Google Play, identifying TNGO and explaining retention. The
      existing endpoint can return 202 pending; success does not mean instant erasure
      from all records/backups. Validate the scheduled purge and documented exceptions.
- [ ] If Sign in with Apple is enabled in the integrated release, verify applicable
      token revocation during deletion. Test active subscriptions and explain any
      separate cancellation steps without obstructing account deletion.
- [ ] Prepare reviewer access through secure store-console fields and accurate
      navigation instructions for the actual binary. Describe media, account, events
      and messaging features only when verified. Do not include regulated-product
      commerce, unsupported registration or security claims in reviewer notes.

Sources: [Apple account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion),
[Google account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en),
[Apple complete review information](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/).

## Encryption/export review — unresolved until integrated release evidence

- [ ] Inventory encryption actually shipped, including platform networking,
      SecureStore, authentication, messaging and third-party native libraries. The
      responsible exporter reviews classification, destinations, documentation and
      reporting obligations for that exact binary with qualified advice as needed.
- [ ] Answer App Store Connect's encryption questions using that evidence. Do not
      set `usesNonExemptEncryption`, `ITSAppUsesNonExemptEncryption`, or an export
      compliance code merely to bypass questions. Those declarations remain unset.
- [ ] Determine any BIS classification/reporting requirements from the applicable
      rules; retain the basis and any required receipts. This checklist makes no
      exemption, ECCN, filing-fee, processing-time or waiting-period determination.
      Reassess if the integrated encryption implementation changes.

Sources: [Apple encryption export guidance](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations),
[Apple encryption documentation](https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation),
[BIS encryption review](https://www.bis.gov/learn-support/encryption-controls/encryption-review-ccats),
[BIS EAR §740](https://www.bis.gov/regulations/ear/740).

Official sources checked 19 December 2026. Recheck them at submission. Completion
of a checklist is not Apple/Google acceptance or legal compliance certification.
