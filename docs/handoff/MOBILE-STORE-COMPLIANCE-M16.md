# 03/M16 • US mobile release evidence

**Hold submission.** Both app IDs are `tv.tngo.app`. The Expo project is unlinked and
`extra.releaseReady` stays false. Each checkbox needs dated evidence for the integrated
commit, environment, version, build number, binary SHA-256 and reviewer. Keep credentials,
profiles, device tokens, raw logs and personal data outside Git.

## Build and identity

- [ ] Run `node scripts/security/launch-cutover-check.mjs`, mobile tests, typecheck, lint
      and both Expo exports. Reconcile the generated native projects with the signed artifacts.
      The TestFlight and production profiles request physical iOS Release builds with
      remote credentials. Production requests an Android App Bundle. Confirm the owner-linked
      EAS project, frozen credentials and public Trigger values in the actual build environment.
- [ ] On an approved Mac run the device archive with [Xcode 26 or later and the iOS 26 SDK or later](https://developer.apple.com/news/upcoming-requirements/). The
      macos-15 option in app-journeys selects Xcode 26.3 for simulator testing. The manual
      mobile-release workflow dispatches EAS from Linux. Neither a simulator test nor an
      EAS job request proves the IPA identity. Verify codesign, team and bundle IDs,
      distribution profile, push entitlement, associated domains and export compliance.
      Keep ITSAppUsesNonExemptEncryption true pending review of native chat crypto.
- [ ] Inspect the Xcode aggregated privacy report and each SDK manifest. Source lists
      UserDefaults CA92.1 and FileTimestamp C617.1. Match actual calls, storage scope
      and reasons to [Apple's API rules](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api).
      Check unexpected background modes, photo, camera and microphone purpose strings.
      Video background playback and picture in picture are disabled in app.json.
- [ ] Check every merged Android module and delivery APK. Run
      `bash scripts/security/verify-android-binary.sh <archive>` on both APK and AAB,
      verify the [Play phone submission minimum of Android 16, API 36](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) and the matching project floor,
      check 16 KB alignment, backups, debuggability and cleartext. Compare all 11 blocked
      permissions with verify_android_binary.py. Use the system picker and verify no broad
      library access under [Play's restricted permissions policy](https://support.google.com/googleplay/android-developer/answer/14115180?hl=en).
      Verify APK signatures with apksigner and AAB with jarsigner. Independently match
      upload and Play signing certificates to the respective owner records. The Android
      preview workflow can generate a throwaway key. Reject it for release.
- [ ] Run binary-provenance-gate.mjs for all seven targets and web companions.
      Call verifyMobileReleaseAssurance in mobsf-release-gate.mjs with both final hashes,
      fresh matching scans and pinned images. Verify actual invocation and failure handling
      in release automation. The optional Android audit alone cannot satisfy this.

## Privacy reconciliation

Use [Apple App Privacy](https://developer.apple.com/app-store/app-privacy-details/) and
[Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en).
For each row capture on-device and off-device flows, recipients and retention across
signed-out, signed-in, consent and deletion states. Record Apple purpose, account linkage
and tracking separately from Play collection, sharing, optionality, ephemeral processing,
security and purposes. Apply each store's definitions and processor exceptions separately.
These are fields to investigate. Final answers require the signed builds and provider review.

| Apple fields                                                    | Play fields                                                                         | Source under mobile/src and verification                                                                                                                                                                                                                         |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User ID, email address, phone number, name                      | Personal info                                                                       | trigger-oidc.ts, trigger-session.ts and trigger-auth.tsx use Trigger browser authentication. Verify account management, identity-provider claims and retention separately from local minimal session storage.                                                    |
| Device ID, product interaction, other usage data, diagnostics   | Device or other IDs, app interactions, app info and performance                     | analytics.ts and analytics-sanitize.ts restrict PostHog to the US host and turn off replay, lifecycle capture and error autocapture. Inspect distinct IDs, SDK defaults, IP handling, opt-out, sign-out and network traces before deciding anonymity or linkage. |
| Device ID                                                       | Device or other IDs                                                                 | phone-alerts.tsx and phone-alerts-state.ts handle optional notifications. Verify push registration, provider transfers, revocation and expiry with alerts enabled and disabled.                                                                                  |
| Emails or text messages, other user content, identifiers        | Other in-app messages, user-generated content, user IDs                             | chat-session.ts, chat-storage.ts and messages-data.ts handle encrypted chat. Verify native encryption, key custody, metadata and abuse reports separately. Evaluate end-to-end encrypted content exemptions only after verification.                             |
| Photos or videos, audio data, other user content                | Photos, videos, audio files and other user-generated content                        | story-composer.tsx and flare-composer.tsx use selected or captured media. Check permissions, metadata removal, optional uploads, recipients and deletion.                                                                                                        |
| Search history, product interaction, other usage data           | In-app search history, app interactions and other actions                           | search-screen.tsx, player.tsx, film-actions.ts and learning.ts. Separate local state from transmitted search, viewing progress and learning records.                                                                                                             |
| Advertising data, purchases, financial info, browsing history   | Purchase history, financial info and web browsing                                   | Review store-switch.ts, external links, sponsored material, linked services and transitive SDKs. No direct ad SDK identified in mobile/package.json. Verify the runtime before answering ads, tracking or monetization questions.                                |
| Location, contacts, sensitive info, health, fitness, other data | Location, contacts, calendar, files, health, personal info and remaining categories | Check actual SDK and server flows including inferred location, attachment metadata and event-packet-storage.ts. Blocked permissions alone cannot establish absence.                                                                                              |

- [ ] Confirm TLS coverage, policy URLs, in-app and web deletion paths, retention exceptions,
      pending erasure and retry states using account-compliance.tsx and app/api/account/delete.
      Record the final forms and provider approvals in restricted release evidence.

## Ratings and TestFlight review

- [ ] Declare messaging and user-generated content from messages-screen.tsx and
      social-screens.tsx. Test filtering, reporting, blocking and moderation. Review
      parental controls, age assurance, external browsing and advertising against the build.
- [ ] Inspect the complete accessible catalogue, live media and promotions for weapons,
      realistic and stylized violence, gore, fear, profanity, mature themes, substances,
      sexual content, nudity, medical and wellness material, contests, gambling and loot
      boxes. Record frequencies and audience restrictions. Complete [Apple age ratings](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/)
      and [Play IARC](https://support.google.com/googleplay/android-developer/answer/9859655?hl=en)
      separately. Hold US and regional ratings until content review.
- [ ] Supply reviewer access privately. Review notes should identify the build, region,
      actual enabled services and known limitations. Walk reviewers through public playback,
      Trigger sign-in with a provisioned test account, chat between test devices, safety
      controls, optional media permissions, alerts and Account deletion on isolated data.
      Verify accessibility, denial and offline behavior on physical devices.

## 04/R2 cutover receipts

Run the offline gate again with `--built-config dist/server/wrangler.json` against the
fresh Worker build. Run `--synthetic` for isolated auth, watch, chat, flares, enquiry,
cache and deletion suites. Run `--live-origin https://tngo.tv` for read-only public checks.
HTML receives a fresh nonce and CSRF token after edge lookup and must remain private.
Compare the serving Worker version with the candidate SHA separately. Require fresh
environment-bound D1 migration, integrity, foreign-key, backup and restore receipts and
run d1-release-gate.mjs before cutover. Check every applied migration through the candidate
journal tip. The promotion script defaults compatibility to passing unless explicitly set
to false. Verify workflow success alone does not establish these external receipts.
