# T4-A: App phone alignment

PR #30 remains draft. This night-run pass integrated the current base into the published `codex/app` history without force-pushing. An attempted local rebase hit historical modify/delete conflicts; it was aborted cleanly, then a normal merge reconciled the branch without conflicts. No workflow files were authored or modified against the integration base.

Implemented: D1 course/lesson/enrolment/section identities and exact owned-resource/progress contracts from THREAD 3; Foundations phone icon exports; branded empty media with no dimensional labels or fake records; Home sections including five calendar row slots retained when empty; News rows retained; brand banner reserved at 9:16; empty Films, Stories and Flares rails retain their respective geometry.

## Validation

Node 22.23.4. Mobile TypeScript and 82 tests passed, including executable screen checks for retained Home sections and empty media geometry. A dedicated mobile lint configuration now checks the native source (including React hook lifecycle rules and only Metro static-asset require exceptions). Mobile lint passed. Transport creation no longer reads refs during render; pending resource data is scoped to its loader/retry; file-view keys dispose the prior resource on changes; note reconciliation happens on server response. The full repository verifier retry passed site identity, type-check, lint and production build, then timed out during the complete test suite. The isolated standard run also hit the fixed lint deadline. The same commands with extended deadlines passed lint/build and reached the full suite; that redundant baseline run was stopped after both normal GitHub Verify jobs passed for exactly `08cd8a9c`. No VPS full-suite pass is claimed. The D1/calendar web and Android/iOS Hermes exports passed; no APK is claimed.

The captures below are the actual React Native Web rendering of an exported bundle, with all TNGO network calls explicitly blocked before navigation. No fixture responses, fake content, authentication, playback, native device or APK acceptance is claimed. At 1440 the phone app is centred on its existing 390-wide canvas. Screenshot evidence confirms empty-slot and navigation rendering only.

| Target | Figma | 390 | 1440 |
| --- | --- | --- | --- |
| Home hero | [78:560](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=78-560) | [Capture](home-390.png) | [Capture](home-1440.png) |
| About | Same Home master | [Capture](home-intro-390.png) | [Capture](home-intro-1440.png) |
| Channels | Same Home master | [Capture](home-channels-390.png) | [Capture](home-channels-1440.png) |
| Films / Stories / Flares | Same Home master | [Capture](home-formats-390.png) | [Capture](home-formats-1440.png) |
| App | Same Home master | [Capture](home-app-390.png) | [Capture](home-app-1440.png) |
| Opportunities | Same Home master | [Capture](home-opportunities-390.png) | [Capture](home-opportunities-1440.png) |
| Sporting calendar | [80:5947](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=80-5947) | [Capture](home-calendar-390.png) | [Capture](home-calendar-1440.png) |
| Academy row | Same Home master | [Capture](home-academy-390.png) | [Capture](home-academy-1440.png) |
| Brands unavailable | [54:53](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=54-53) | [Capture](brands-390.png) | [Capture](brands-1440.png) |
| Watch unavailable | [App 82:13256](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-13256) | [Capture](watch-390.png) | [Capture](watch-1440.png) |
| Academy unavailable | [App 82:1842](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-1842) | [Capture](academy-390.png) | [Capture](academy-1440.png) |
| Account signed out | [App 82:13930](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-13930) | [Capture](account-390.png) | [Capture](account-1440.png) |

## Blocked / remaining

- No signed-in device, accessible real media, or APK. Prior recorded test-origin 403s were not retried. Populated Brand [55:306](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=55-306), Watch/player and Academy journeys remain unaccepted.
- Native Social Feed / Flare create/view / Profile and native signup still require implementation; existing website navigation does not fulfil those phone screens. Current work does not claim every App frame matches.
- No EAS session (`eas whoami`: Not logged in), configured Expo owner/project ID, Android SDK/emulator, adb or Maestro. No APK install link exists.
- Native Clerk authentication and Watch/Academy writes still need shared-provider compatibility and device acceptance. A read client or web capture cannot establish them.

OWNER TO CONFIRM: no new public wording introduced in this package.

## Needs from thread 3

The later T3-H stack (`t3/h-player-tools`) returns `course_<UUID>`, `lesson_<UUID>`, `enrol_<UUID>`, `section_<UUID>` / `outline_<courseId>`, string resource IDs and D1 progress acknowledgements. The App now validates those exact shapes, preserves course/lesson binding and re-reads authoritative progress after completion. Legacy identifiers remain supported without calling Odoo from the App.

However, that stack returns 410 from `/api/academy/odoo/catalog` and exposes no replacement public catalogue JSON collection. Supply a publication-filtered mobile-compatible collection or document its replacement path. The App will not scrape HTML, read D1 directly or invent an endpoint. Public catalogue browsing remains blocked on this shared read contract. Native customer authentication/same-origin write compatibility remains required for the existing protected routes.

These are client/contract tests against the supplied DTOs, not deployed D1/Stripe/device acceptance. The fixed full-repository run at `08cd8a9c` predates these later native-only D1/calendar edits; their verification is recorded separately.

Both normal GitHub Verify jobs passed at `08cd8a9cf544d0b4697b176e5bc5f6c0f3b94277`: [job 122001004141](https://github.com/zenascapetown-code/tngo-tv/actions/runs/40447062939/job/122001004141) and [job 122001001925](https://github.com/zenascapetown-code/tngo-tv/actions/runs/40447057192/job/122001001925). These predate the later native-only D1/calendar edits; fresh exact-head CI is required for those.
