# T4-A: App phone alignment

PR #30 remains draft. This night-run pass integrated the current base into the published `codex/app` history without force-pushing. An attempted local rebase hit historical modify/delete conflicts; it was aborted cleanly, then a normal merge reconciled the branch without conflicts. No workflow files were authored or modified against the integration base.

Implemented: Foundations phone icon exports; branded empty media with no dimensional labels or fake records; Home sections retained when media is empty; News rows retained; brand banner reserved at 9:16; empty Films, Stories and Flares rails retain their respective geometry.

## Validation

Node 22.23.4. Mobile TypeScript and 78 tests passed, including executable screen checks for retained Home sections and empty media geometry. A dedicated mobile lint configuration now checks the native source (including React hook lifecycle rules and only Metro static-asset require exceptions). Mobile lint passed. Transport creation no longer reads refs during render; pending resource data is scoped to its loader/retry; file-view keys dispose the prior resource on changes; note reconciliation happens on server response. The full repository verifier retry passed site identity, type-check, lint and production build, then timed out during the complete test suite. It is not a full verification pass; a longer run against an isolated committed checkout is pending. Android/iOS bundle exports pass; these are not APKs. The final lifecycle source is being re-exported after the screenshot refresh.

The captures below are the actual React Native Web rendering of an exported bundle, with all TNGO network calls explicitly blocked before navigation. No fixture responses, fake content, authentication, playback, native device or APK acceptance is claimed. At 1440 the phone app is centred on its existing 390-wide canvas. Screenshot evidence confirms empty-slot and navigation rendering only.

| Target | Figma | 390 | 1440 |
| --- | --- | --- | --- |
| Home hero | [78:560](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=78-560) | [Capture](home-390.png) | [Capture](home-1440.png) |
| About | Same Home master | [Capture](home-intro-390.png) | [Capture](home-intro-1440.png) |
| Channels | Same Home master | [Capture](home-channels-390.png) | [Capture](home-channels-1440.png) |
| Films / Stories / Flares | Same Home master | [Capture](home-formats-390.png) | [Capture](home-formats-1440.png) |
| App | Same Home master | [Capture](home-app-390.png) | [Capture](home-app-1440.png) |
| Opportunities | Same Home master | [Capture](home-opportunities-390.png) | [Capture](home-opportunities-1440.png) |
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
