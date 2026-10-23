# App code-phase evidence — incomplete, draft PR #30

Read together with the current PR description, which records the final tested commit and command outcomes. No screen in this batch is claimed to have passed native/Figma acceptance.

The [client integration follow-up](shared-contracts.md) supersedes the older blanket API-blocker descriptions below. Enrolled-course/lesson and persisted film-action clients now exist against PR #36/#31; News reads Section rather than legacy Series. Native lessons now also consume article/file/assessment, notes/bookmarks, captions, resources and forum contracts from Academy PR #36 at `cdffb1d07fc171c7c804696a8de22e2024b56a14`. The native My learning list, offline authorization, full Home HTTP projection and native authentication/write compatibility remain exact dependencies. Historical screenshots below do not establish acceptance of these new authenticated paths.

## Scope and source

Branch `codex/app`, current integration base `c0b6ec7fcee518d34e7b5c7cdce2ac2798f3904e`. Read AGENTS.md, BUILD-PLAN.md, OWNER-DEFAULTS.md, mobile/README.md, docs/prompts/CODE-PHASE.md, the Brand and Academy specs, and the repository RELEASE-RUNBOOK.md. There is no separate App spec in docs/specs at this base.

The ten outdated Academy App phone frames were synchronized from their specified web masters before implementation. `academy-master-map.json` records the exact mapping. Existing App roots were preserved; old content remains hidden, masters were not edited, and no desktop/TV App layouts were added. `figma/` contains retained inline image results from get_design_context, not running-app screenshots. Home's reference image is the retained post-sponsor-correction capture. The ten Academy images were inspected after synchronization. `academy-master-recheck.json` records a subsequent read-only comparison: all ten copied subtrees match their current masters in node types, names, dimensions, relative positions, text and text-style IDs. No further Figma edit was needed.

## Browser evidence — offline state only

After adding native learner-tool dependencies, Home and Academy were opened again from the new web export at both widths with external traffic blocked locally. All four renders matched the retained captures byte-for-byte and produced no JavaScript page errors ([comparison](lesson-smoke-comparison.json)). This checks startup after the dependency change. It does not render authenticated lesson content or establish native learner-tool acceptance. The remaining captures below are retained prior evidence, not new captures of this correction.

The 24 captures below are the actual Expo web export at 390×844 and 1440×844. At 1440, the phone canvas remains 390px wide and centred. They are not native emulator or device screenshots. All external requests were aborted locally after the test site returned HTTP 403; no fixture catalogue or substitute media was supplied. This checks navigation, error handling, gutters and absence of invented content. It does not verify populated media rows, playback, authentication, or exact approved layouts.

`browser-evidence.json` records capture times, viewport sizes, mark/tab bounds and browser errors. The final browser run found no JavaScript page errors and no bottom-tab overflow. Visual inspection found the expected missing-content states and outstanding icon/layout dependencies below. None is labelled checked.

| Screen | Figma | 390 capture | 1440 capture |
| --- | --- | --- | --- |
| Home | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=79-2582) | [Offline browser](screenshots/home-390-final.png) | [Offline browser](screenshots/home-1440-final.png) |
| Brands | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=57-2) | [Offline browser](screenshots/brands-390-final.png) | [Offline browser](screenshots/brands-1440-final.png) |
| Watch | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-13256) | [Offline browser](screenshots/watch-390-final.png) | [Offline browser](screenshots/watch-1440-final.png) |
| Academy | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-1842) | [Offline browser](screenshots/academy-390-final.png) | [Offline browser](screenshots/academy-1440-final.png) |
| News | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-12425) | [Offline browser](screenshots/news-390-final.png) | [Offline browser](screenshots/news-1440-final.png) |
| Account | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-13930) | [Offline browser](screenshots/account-390-final.png) | [Offline browser](screenshots/account-1440-final.png) |
| Sign in | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-14111) | [Unavailable browser](screenshots/sign-in-390-final.png) | [Unavailable browser](screenshots/sign-in-1440-final.png) |
| Firearms 101 | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-2391) | [Offline browser](screenshots/firearms-101-390-final.png) | [Offline browser](screenshots/firearms-101-1440-final.png) |
| Skills and Training | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-2967) | [Offline browser](screenshots/skills-and-training-390-final.png) | [Offline browser](screenshots/skills-and-training-1440-final.png) |
| Gunsmith | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-9353) | [Offline browser](screenshots/gunsmith-390-final.png) | [Offline browser](screenshots/gunsmith-1440-final.png) |
| Sport Shooting | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-9929) | [Offline browser](screenshots/sport-shooting-390-final.png) | [Offline browser](screenshots/sport-shooting-1440-final.png) |
| Advanced Skills | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-10505) | [Offline browser](screenshots/advanced-skills-390-final.png) | [Offline browser](screenshots/advanced-skills-1440-final.png) |

## Blocked / incomplete

- **Remote access:** read-only GETs to `https://tngotv.com/api/v1/homepage`, `/api/v1/news`, `/api/academy/odoo/catalog`, `/api/mobile/v1/catalogue`, and `/api/v1/channels/founding-brands` returned HTTP 403. Per OWNER-DEFAULTS.md, no alternative route or retry was used. Subsequent browser captures deliberately prevent external traffic.
- **Shared API dependencies:** [Exact source/contract inventory](shared-contracts.md). PR #36 adds Odoo dispatch to enrolled-course, lesson playback and learner-tool routes; the native client now consumes them. Native library, public course detail and offline authorization HTTP projections are still missing. Home's public feed remains the old document, and News omits Section. No separate backend or duplicate Odoo state was added. Creator, public course sales/preview, checkout, advanced lesson controls/interactions, teaching, articles and calendar integration remain incomplete.
- **Foundation assets:** `curl -fLsS` GET of the Figma Search SVG asset for shared Icon/Search (61:80) returned HTTP 403. No download retry or alternative route was used. Search and bottom navigation currently use text controls; exact shared icons are unfinished. Temporary asset URLs are not retained here.
- **Media:** previous approved evidence reported no signed 2560×1440 film still or 1080×1920 Story still exposed for POF USA, Hardy Rifles, Archon Firearms or Grayboe. Current availability cannot be revalidated after the 403. No timestamp has been selected for any of the four. Logos on dark tiles are the permitted fallback; no hero photos or rights records were invented.
- **Clerk:** the development publishable key is absent in this cloud build environment. Real email-code authentication, account details and owned learning acceptance have not run. GitHub secret values were not read.
- **Android:** `expo.owner` and `expo.extra.eas.projectId` are unset; EXPO_TOKEN is not present in this cloud build environment. No EAS build was started and no APK exists from this work. mobile/README.md gives exact setup steps without requesting passwords.
- **iOS:** credentials are not verified; no iOS build was attempted. Hermes export is not an installable build.
- **Native journeys:** Maestro and adb are unavailable, and no preview APK is installed. The Maestro files require actual content/playback and have no conditional content skips. The learning flow cannot pass before its native route is implemented. A green app-journeys badge with missing tooling is not execution.
- **Interactions:** Hit/Miss/Bunker now read/write the PR #31 shared contract with pending/failure handling; incompatible native auth and same-origin requirements prevent real acceptance. Search filters only the loaded screen. Signed-in course selection opens native enrolled content; anonymous course browsing, articles and My learning still use the website.
- **Review gates:** Command rejected the prior head `8869cb4` in PR comment 6375283237. This work does not resolve the missing native evidence, APK or owner acceptance. No workflow was edited or run. GitHub CI has not been substituted for local tests or claimed green. The draft is not merge-ready.
- **Lighthouse:** no public page was deployed or changed by this branch. The test-site 403 prevents a meaningful live public-page score; no score is claimed from the offline browser preview.

The remaining assigned screens have no native acceptance capture:

| Screen | Figma | Exact missing evidence / implementation |
| --- | --- | --- |
| Brand channel | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=79-3455) | Implemented route; real catalogue/media access and native capture unavailable. |
| Creator channel | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-1350) | Native discovery/profile integration remains incomplete. |
| Course | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-11000) | Native enrolled content added; public sales detail contract, full parity and authenticated capture missing. |
| Lesson | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-11333) | Native playback, non-video lessons, assessments and learner tools added. Offline save, advanced controls/interactions and authenticated device capture remain missing; PDF/share behavior is unaccepted. |
| My learning | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-11633) | Native owned library missing; opens website. |
| Academy checkout | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-11913) | Native test-only commerce integration missing. |
| Teach on TNGO | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-12105) | Native form integration missing; opens website. |
| News article | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-12915) | Native article body integration missing; opens website. |
| Player | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-13668) | Signed playback cannot be accepted without real media/device; action client exists but native API auth compatibility is unresolved. |
| Sign in | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-14111) | Email form updated and unavailable-state browser captures retained; development key and native/real authentication still missing. |
| Email verification | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-14268) | Verification form and resend action updated; Clerk dependency prevents real code/session acceptance and a runtime verification capture. |

## Verification method

All Node commands use 22.23.4. The final PR body records the exact commit and outcomes of `npm run lint`, `npm test`, `node scripts/cloud-verify.mjs`, mobile type-check/tests, and Android/iOS/web exports. A first full test run exposed an obsolete narrow-tile source assertion and an inadvertently removed survey provider. The row-contract test replaced the obsolete assertion; the provider was restored. Both affected test files passed before the final full run. The initial failed run is not counted as a pass.

No deployment, merge, integration/main push, workflow edit/dispatch, production data change, library publication or sharing change was performed.

## Authentication follow-up

The email form now uses the Sign in and Email verification frames, with the shared button typography, full-width rounded fields, Continue, Verify and Resend code. Account reads real Clerk name/email only when signed in. Missing account data is hidden. The Maestro flow now requires the actual authenticated account marker before My learning; the always-visible Home tab is no longer used as authentication evidence. Four additional unit tests cover blank input, rejected codes, additional-factor status, failed finalization and provider-message redaction. These are unit tests, not real authentication acceptance. Shared icon exports, native Academy routes and both device journeys remain blocked/incomplete as above.
