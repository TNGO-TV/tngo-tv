# T4-G: App beta readiness

**PR #30 remains Draft / Blocked.** The owner's beta-build approval authorizes the internal build. It does not supply EAS configuration or establish unexecuted device journeys. The HEADER's readiness conditions remain unmet.

| Package | PR | Final state and blocker |
| --- | --- | --- |
| A | [#30](https://github.com/zenascapetown-code/tngo-tv/pull/30) | Draft: base integrated; Foundations/empty sections, D1 client identities, native Social crop/drafts/profile/feedback and player controls implemented. No completed APK, authenticated populated native/Figma acceptance, or complete native signup/Brand Follow binding. |
| B | [#78](https://github.com/zenascapetown-code/tngo-tv/pull/78) | Draft: whole-page access revalidation, retained hidden editors and exact invite links implemented. Native bearer admission and verified Android domain association remain unvalidated. |
| C | [#81](https://github.com/zenascapetown-code/tngo-tv/pull/81) | Blocked: EAS not logged in, Expo owner/project ID unset; no APK/install URL or existing Apple credential verification. Four plain Android install steps are provided. |
| D | [#82](https://github.com/zenascapetown-code/tngo-tv/pull/82) | Blocked: strict flows and current native selectors exist; runner exits 1 at `adb unavailable`. No emulator/Maestro/APK or executed device journeys. |
| E | [#83](https://github.com/zenascapetown-code/tngo-tv/pull/83) | Blocked: authenticated Expo device registration/revocation and event delivery are absent. Reuse T1-D account preferences and existing Social settings. |
| F | [#84](https://github.com/zenascapetown-code/tngo-tv/pull/84) | Blocked: no authorized downloadable lesson rendition/lifetime contract. Downloads/offline playback remains unimplemented. |

## Source validation

- App source `4faf027b`: Node 22.23.4, TypeScript, dedicated hook-aware native lint and **106 mobile tests passed**.
- B integrates that source and passes TypeScript, native lint and **112 tests**, including the real gate function's retained-editor/revocation transitions and a late-invite/background race. No role is assigned through URL or client metadata.
- Final web and Android/iOS JavaScript exports passed with `--no-bytecode`. Earlier Android/iOS Hermes exports passed, including B source `9ad5ba86` with 107 tests before the last signup/channel/empty-state changes. These are bundles, never an APK or native runtime acceptance.
- A clean package manifest/lockfile install audited 686 packages with **zero vulnerabilities**. The SDK 56 update and patched Zod override include installed Expo schema compatibility coverage.
- Real exported React Native Web captures at 390/1440 sit beside Figma links in #30's `mobile/review/night-run/README.md` and B's evidence. TNGO API traffic was blocked before navigation; no fake API bodies, populated media, session or native/device acceptance was manufactured.

## Full repository verification

The standard verifier at isolated `3a0e9a1a` timed out in its two-minute type-check step. Identical commands with extended deadlines passed type-check, lint and production build, then reached top-level test 2039 without a reported top-level failure before the supported forty-minute test deadline expired. No full-suite or standard-verifier pass is claimed. No verification workers remain.

That repository snapshot predates later mobile-only profile/player changes; their native checks are recorded separately. Historical exact-source GitHub Verify successes at `08cd8a9c` do not establish green CI for the final App head. No workflow was edited or manually dispatched.

## Remaining integration and acceptance

T1-D now explicitly documents browser-cookie admission; supply and validate native-compatible Clerk authentication without spoofed Origin/actor headers. The App keeps canonical browser invitation/signup/acceptance and then native sign-in. T3-H retires the old public catalogue without a replacement collection; owned D1 reads are adapted, but public collection browsing still needs that contract. Native profile collections/pagination depend on the later T5-A routes. Brand Follow needs an unambiguous Social profile binding; no name-based identity inference is introduced.

Configure the authorized existing EAS project, produce the internal APK and actual install link, run all four real Android journeys, compare populated captures to Figma, and complete exact-source verification before reassessing Ready. The reviewer/release owner owns integration and publication. No production, secret, Odoo customization, migration, server/service or deployment changes were performed by THREAD 4.
