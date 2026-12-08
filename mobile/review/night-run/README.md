# T4-A: App phone alignment

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

PR #30 remains draft. This night-run pass integrated the current base into the published `codex/app` history without force-pushing. An attempted local rebase hit historical modify/delete conflicts; it was aborted cleanly, then a normal merge reconciled the branch without conflicts. No workflow files were authored or modified against the integration base.

Implemented: D1 course/lesson/enrolment/section identities and exact owned-resource/progress contracts from THREAD 3; Foundations phone icon exports; branded empty media with no dimensional labels or fake records; Home sections including five calendar row slots retained when empty; News rows retained; brand banner reserved at 9:16; empty Films, Stories and Flares rails retain their respective geometry.

## Validation

Node 22.23.4. Mobile TypeScript, the dedicated hook-aware native lint and all 106 mobile tests passed. A clean manifest/lockfile install passed with zero audit vulnerabilities. Final web and Android/iOS JavaScript exports passed with `--no-bytecode`; this is bundle validation, not an APK or native runtime acceptance. Earlier Android/iOS Hermes exports passed, including the merged gate/player source in B at `9ad5ba86` with 107 tests, before the final signup/channel-selection additions.

The standard full repository verifier at isolated `3a0e9a1a` timed out in its two-minute type-check step. The identical commands with extended deadlines passed type-check, lint and production build, then reached top-level test 2039 without a reported top-level failure before the supported forty-minute test deadline expired. No full-suite or standard-verifier pass is claimed. No verification workers remain. This repository snapshot predates the later mobile-only profile/player changes; current native source checks are recorded separately. Historical GitHub Verify successes at `08cd8a9c` are linked below and do not establish exact-head green CI for the final App source.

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
| Social Feed unavailable | [Social 2:11](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT/TNGO-SOCIAL?node-id=2-11) | [Capture](social-feed-390.png) | [Capture](social-feed-1440.png) |
| Create Flare empty | [Social 20:433](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT/TNGO-SOCIAL?node-id=20-433) | [Capture](social-create-390.png) | [Capture](social-create-1440.png) |
| Discover unavailable | Same Social Foundations | [Capture](social-discover-390.png) | [Capture](social-discover-1440.png) |
| Notifications unavailable | Same Social Foundations | [Capture](social-notifications-390.png) | [Capture](social-notifications-1440.png) |
| Profile unavailable | [Social 20:1366](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT/TNGO-SOCIAL?node-id=20-1366) | [Capture](social-profile-390.png) | [Capture](social-profile-1440.png) |

## Blocked / remaining

- No signed-in device, accessible real media, or APK. Prior recorded test-origin 403s were not retried. Populated Brand [55:306](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=55-306), Watch/player and Academy journeys remain unaccepted.
- Native Social source is now implemented: Following/Discover feeds, signed-in private Flare images, detail/comments/replies, reactions/Bunker/Flip/report, profile/follow/block, notifications, explicit Story playback, and a manual 4:5 gallery crop composer with draft save/reopen and publish. Native signup and any unsupported messaging flow remain incomplete. Profile Films, explicitly typed Stories, instructor course cards and paged follower/following lists are now wired to T5-A’s existing routes; courses open the native public-course reader when their identity is supported, otherwise their canonical public website page. No populated Social or write acceptance is claimed. Current work does not claim every App frame matches.
- No EAS session (`eas whoami`: Not logged in), configured Expo owner/project ID, Android SDK/emulator, adb or Maestro. No APK install link exists.
- Native Clerk authentication and Watch/Academy writes still need shared-provider compatibility and device acceptance. A read client or web capture cannot establish them.

OWNER TO CONFIRM: neutral native controls and status wording including “Channel”, “Personal profile”, “Allow TNGO to select photos.”, “Confirm crop”, “Draft saved”, “Create your profile.”, screenshot attachment/feedback states and reload controls. Figma supplies the principal Feed, Create, Caption, tag, visibility and Save draft/Publish labels.

## Needs from thread 3

The later T3-H stack (`t3/h-player-tools`) returns `course_<UUID>`, `lesson_<UUID>`, `enrol_<UUID>`, `section_<UUID>` / `outline_<courseId>`, string resource IDs and D1 progress acknowledgements. The App now validates those exact shapes, preserves course/lesson binding and re-reads authoritative progress after completion.

However, that stack retired the earlier public catalogue endpoint and exposes no replacement public catalogue JSON collection. Supply a publication-filtered mobile-compatible collection or document its replacement path. The App will not scrape HTML, read D1 directly or invent an endpoint. Public catalogue browsing remains blocked on this shared read contract. Native customer authentication/same-origin write compatibility remains required for the existing protected routes.

These are client/contract tests against the supplied DTOs, not deployed D1/Stripe/device acceptance. The fixed full-repository run at `08cd8a9c` predates these later native-only D1/calendar edits; their verification is recorded separately.

Both normal GitHub Verify jobs passed at `08cd8a9cf544d0b4697b176e5bc5f6c0f3b94277`: [job 122001004141](https://github.com/zenascapetown-code/tngo-tv/actions/runs/40447062939/job/122001004141) and [job 122001001925](https://github.com/zenascapetown-code/tngo-tv/actions/runs/40447057192/job/122001001925). These predate the later native-only D1/calendar edits; fresh exact-head CI is required for those.

## Native Social and feedback source checks

The composer opens only the gallery, never crops on import, and emits WebP only after explicit crop confirmation. It preserves the source aspect while dragging/pinching, enforces 4:5 output and ten-image limits, strips metadata through the existing shared WebP sanitizer, and uploads images before publishing through the existing Social API. The author and role remain server-assigned. Stable post identity/version and an authoritative read recover an uncertain save without creating another post. Draft images are read through authenticated transient files, not a public URL or offline entitlement.

Feedback uses the existing T1 multipart contract with bounded optional PNG/JPEG/WebP bytes. FormData is permitted only on that authenticated endpoint; no Origin or browser identity headers are forged. Closing the form aborts its request generation and discards late gallery results. App and lesson access are independent player gates. These source paths require the native-compatible server authentication/write contract before live acceptance.

The Expo 56 lockfile is updated to 56.0.24; gallery/manipulator packages match SDK 56. A Zod 4.6.7 override removes the remaining vulnerable CLI transitive version. Executable compatibility checks cover the installed Expo devtools schemas. `npm audit` reports zero vulnerabilities across production and development dependencies. No camera or microphone permission is introduced.

A separate clean `npm ci` from the committed package manifest/lockfile installed 685 packages and audited 686 with zero vulnerabilities. The source checks include the installed Expo schema compatibility test, multipart endpoint isolation, request-generation cancellation, manual crop gestures, and uncertain post-save recovery by exact identity/version/tags/image order.

## Needs from thread 5

The later T5-A stack adds profile `/media`, `/connections` and `/flares` collections. Profile media currently returns `items` without dimensions or a format discriminant, including the `kind=stories` branch sourced from public Flares. Document the media shape/format and authoritative pagination cursor before the App treats those records as 9:16 Stories. Native Feed and profile Flare pages now send both the timestamp and identity cursor. These routes require the later T5-A stack (#70). The Stories tab uses only the explicit `stories` collection and does not infer 9:16 from legacy `items`. No client inference of media rights, shape or visibility is added.

Native signup remains on the canonical browser invite/signup/accept path. A native signup/accept journey needs a documented exchange for the server's HttpOnly invitation cookie and Clerk session; the App does not assign an invited role or manufacture that cookie.

The native Profile tabs now match the supplied Flares / Films / Stories / Followers / Following navigation. Connections retain the server’s order and returned cursor. The Bunker action opens a native saved-content view with the existing authenticated Bunker query; it does not show a Discover Stories feed. Populated profile and pagination/device acceptance still require real authorized records and the integrated T5-A server routes.

Mutation request leases now survive React effect replay. Cleanup aborts the old lease, and its later completion cannot release or overwrite a newer write; the executed actual-hook regression covers that case. This adds no authorization bypass or automatic write retry.

## App Watch / Player frame

[Player 82:13668](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-13668) supplies the 61-pixel top tabs, title/label below the video, playback controls and vertical Flip / Hit / Miss / Bunker stack. Watch and Player now retain those top tabs; Captions toggles an actual available Expo subtitle track and Full screen calls the mounted video view. Native controls retain track selection. Empty playback still shows its branded 16:9 box and Films rail. Real up-next titles can render with branded media slots because the current up-next DTO has no artwork path; no cover is invented. The existing source player tests now exercise captions/full-screen delegation and the empty-player component. Actual decoded playback, captions, full-screen and populated Figma parity remain unaccepted without the APK/real media.

The film action store also discards stale request generations on suspension and performs a fresh read when reactivated; effect replay cannot permanently disable the controls, and a late old response cannot restore private state. The App gate suspends the action store alongside native playback. No failed mutation is retried automatically.

Needs from thread 5: include publication-filtered artwork metadata in the existing mobile up-next DTO if real cover art should replace its branded media tiles.

New Social profiles can select one of the real channel memberships returned by `/api/social/me`. The POST carries only the selected channel ID, name and bio; profile type and verification remain server-assigned. Existing profile edits preserve their association. Failed profile edits keep their draft when reloaded. The Home Join TNGO action opens canonical browser signup; it does not send a new member into an existing-account-only email sign-in flow. Source navigation and owned-channel parsing are covered by the mobile tests.

Final visual review caught and fixed remaining empty-read branches: Watch always renders its Films / Stories / Flares rails, and Brand always reserves its 9:16 banner, all three rails, the exact 144-pixel minimum About panel, Links & contact and footer. No missing title, media record or contact detail is invented. The existing founding-brand DTO already supplies `hero.mobileImage`; the App now uses that explicit phone artwork only, verifies its natural 9:16 shape, and never crops the desktop hero as a fallback. Full-bleed banners have square corners. Native Brand Follow still needs an unambiguous Social profile binding in the public channel DTO; it must not be guessed from a brand name.
