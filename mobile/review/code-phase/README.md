# App code-phase evidence — incomplete, draft PR #30

Read together with the current PR description, which records the final tested commit and command outcomes. No screen in this batch is claimed to have passed native/Figma acceptance.

The [client integration follow-up](shared-contracts.md) is the current source/contract inventory. Native learner tools, public courses/previews and My learning consume Academy PR #36 at `da9ea7d0850c1db4072eb3d14215e075d5846da7`. Home/News/calendar consume PR #34 at `f5dc7e7b9df053f3dfe0b176f25a5853d06e1bcb`. Film actions consume PR #31. These shared APIs are now integrated at `29ba953cdd1665286727a65ae4d0ea094c66060d`; the earlier PR heads remain source provenance. A normal test-Worker deployment receipt is not canonical-domain/native acceptance. The [current lifecycle correction and exact native boundaries](COMMAND-CLIENT-LIFECYCLE.md) supersede the old unmerged-dependency status. Native authentication/write compatibility, owned offline authorization, provider prerequisites and actual device acceptance remain held.

## Scope and source

Branch `codex/app`, current integration base `c0b6ec7fcee518d34e7b5c7cdce2ac2798f3904e`. Read AGENTS.md, BUILD-PLAN.md, OWNER-DEFAULTS.md, mobile/README.md, docs/prompts/CODE-PHASE.md, the Brand and Academy specs, and the repository RELEASE-RUNBOOK.md. There is no separate App spec in docs/specs at this base.

The ten outdated Academy App phone frames were synchronized from their specified web masters before implementation. `academy-master-map.json` records the exact mapping. Existing App roots were preserved; old content remains hidden, masters were not edited, and no desktop/TV App layouts were added. `figma/` contains retained inline image results from get_design_context, not running-app screenshots. Home's reference image is the retained post-sponsor-correction capture. The ten Academy images were inspected after synchronization. `academy-master-recheck.json` records a subsequent read-only comparison: all ten copied subtrees match their current masters in node types, names, dimensions, relative positions, text and text-style IDs. No further Figma edit was needed.

## Browser evidence — offline state only

The latest shared-read integration export was captured at 390×844 and 1440×844, 12 reachable screens at each width. All 24 renders were visually inspected; no page errors or bottom-tab overflow occurred. At 1440 the App remains a centred 390px phone canvas. [Capture metadata and SHA-256 values](read-contracts-browser.json) accompany the original viewport images below.

All external traffic was aborted locally after the recorded test-site 403. No fake catalogue, learner or media responses were supplied. These captures establish only offline startup/navigation, error states and bounds. Home now has the master phone hero height with the permitted dark fallback; absent media/content remains absent. This is not a populated visual match, authentication, native playback or installable-app acceptance. Public course, library, lesson/preview and calendar detail require real records/identity and do not have acceptance captures. Existing prior screenshots and [learner-dependency smoke comparison](lesson-smoke-comparison.json) are preserved as historical evidence.

| Screen | Figma | 390 capture | 1440 capture |
| --- | --- | --- | --- |
| Home | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=79-2582) | [Offline browser](read-contracts-screenshots/home-390-final.png) | [Offline browser](read-contracts-screenshots/home-1440-final.png) |
| Brands | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=57-2) | [Offline browser](read-contracts-screenshots/brands-390-final.png) | [Offline browser](read-contracts-screenshots/brands-1440-final.png) |
| Watch | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-13256) | [Offline browser](read-contracts-screenshots/watch-390-final.png) | [Offline browser](read-contracts-screenshots/watch-1440-final.png) |
| Academy | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-1842) | [Offline browser](read-contracts-screenshots/academy-390-final.png) | [Offline browser](read-contracts-screenshots/academy-1440-final.png) |
| News | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-12425) | [Offline browser](read-contracts-screenshots/news-390-final.png) | [Offline browser](read-contracts-screenshots/news-1440-final.png) |
| Account | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-13930) | [Offline browser](read-contracts-screenshots/account-390-final.png) | [Offline browser](read-contracts-screenshots/account-1440-final.png) |
| Sign in | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-14111) | [Unavailable browser](read-contracts-screenshots/sign-in-390-final.png) | [Unavailable browser](read-contracts-screenshots/sign-in-1440-final.png) |
| Firearms 101 | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-2391) | [Offline browser](read-contracts-screenshots/firearms-101-390-final.png) | [Offline browser](read-contracts-screenshots/firearms-101-1440-final.png) |
| Skills and Training | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-2967) | [Offline browser](read-contracts-screenshots/skills-and-training-390-final.png) | [Offline browser](read-contracts-screenshots/skills-and-training-1440-final.png) |
| Gunsmith | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-9353) | [Offline browser](read-contracts-screenshots/gunsmith-390-final.png) | [Offline browser](read-contracts-screenshots/gunsmith-1440-final.png) |
| Sport Shooting | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-9929) | [Offline browser](read-contracts-screenshots/sport-shooting-390-final.png) | [Offline browser](read-contracts-screenshots/sport-shooting-1440-final.png) |
| Advanced Skills | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-10505) | [Offline browser](read-contracts-screenshots/advanced-skills-390-final.png) | [Offline browser](read-contracts-screenshots/advanced-skills-1440-final.png) |

## Blocked / incomplete

- **Remote access:** read-only GETs to `https://tngotv.com/api/v1/homepage`, `/api/v1/news`, `/api/academy/odoo/catalog`, `/api/mobile/v1/catalogue`, and `/api/v1/channels/founding-brands` returned HTTP 403. Per OWNER-DEFAULTS.md, no alternative route or retry was used. Subsequent browser captures deliberately prevent external traffic.
- **Shared API dependencies:** [Exact source/contract inventory](shared-contracts.md). PR #36 adds Odoo dispatch to enrolled-course, lesson playback and learner-tool routes; the native client now consumes them. Library/public course, Home/News/calendar read projections have now been supplied in PR code and connected. Offline authorization, native auth/write compatibility and Home Mux-only signed playback are unresolved. Creator, native checkout, advanced lesson controls/interactions, teaching and article bodies remain incomplete. No separate backend or duplicate Odoo state was added.
- **Foundation assets:** `curl -fLsS` GET of the Figma Search SVG asset for shared Icon/Search (61:80) returned HTTP 403. No download retry or alternative route was used. Search and bottom navigation currently use text controls; exact shared icons are unfinished. Temporary asset URLs are not retained here.
- **Media:** previous approved evidence reported no signed 2560×1440 film still or 1080×1920 Story still exposed for POF USA, Hardy Rifles, Archon Firearms or Grayboe. Current availability cannot be revalidated after the 403. No timestamp has been selected for any of the four. Logos on dark tiles are the permitted fallback; no hero photos or rights records were invented.
- **Clerk:** the development publishable key is absent in this cloud build environment. Real email-code authentication, account details and owned learning acceptance have not run. GitHub secret values were not read.
- **Android:** `expo.owner` and `expo.extra.eas.projectId` are unset; EXPO_TOKEN is not present in this cloud build environment. No EAS build was started and no APK exists from this work. mobile/README.md gives exact setup steps without requesting passwords.
- **iOS:** credentials are not verified; no iOS build was attempted. Hermes export is not an installable build.
- **Native journeys:** Maestro and adb are unavailable, and no preview APK is installed. The Maestro files require actual content/playback and have no conditional content skips. The learning route is implemented but requires available shared APIs and compatible native authentication. A green app-journeys badge with missing tooling is not execution.
- **Interactions:** Hit/Miss/Bunker now read/write the PR #31 shared contract with pending/failure handling; incompatible native auth and same-origin requirements prevent real acceptance. Search filters only the loaded screen. Public course selection and My learning now use native routes; enrollment/purchase and articles still use the website.
- **Review gates:** Command rejected the prior head `8869cb4` in PR comment 6375283237. This work does not resolve the missing native evidence, APK or owner acceptance. No workflow was edited or run. GitHub CI has not been substituted for local tests or claimed green. The draft is not merge-ready.
- **Academy provider:** the named test host expires 28 October 2026; its version/hosting/custom-addon capability is unverified. The proposed Odoo 19 assessment addon is not evidence of a supported or installed transaction service. Authoritative confirmation, an owner-approved supported implementation and test credentials are required; no new host requests or provider changes were made.
- **Lighthouse:** no public page was deployed or changed by this branch. The test-site 403 prevents a meaningful live public-page score; no score is claimed from the offline browser preview.

The remaining assigned screens have no native acceptance capture:

| Screen | Figma | Exact missing evidence / implementation |
| --- | --- | --- |
| Brand channel | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=79-3455) | Implemented route; real catalogue/media access and native capture unavailable. |
| Creator channel | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-1350) | Native discovery/profile integration remains incomplete. |
| Course | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-11000) | Native public detail/preview and enrolled content added; exact visual parity and real/native capture missing. |
| Lesson | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-11333) | Native playback, non-video lessons, assessments and learner tools added. Offline save, advanced controls/interactions and authenticated device capture remain missing; PDF/share behavior is unaccepted. |
| My learning | [Frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-11633) | Native owned collection and Continue revalidation added; real authentication, certificate collection and native capture missing. |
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

The email form now uses the Sign in and Email verification frames, with the shared button typography, full-width rounded fields, Continue, Verify and Resend code. Account reads real Clerk name/email only when signed in. Missing account data is hidden. The Maestro flow now requires the actual authenticated account marker before My learning; the always-visible Home tab is no longer used as authentication evidence. Four additional unit tests cover blank input, rejected codes, additional-factor status, failed finalization and provider-message redaction. These are unit tests, not real authentication acceptance. Shared icon exports and both real device journeys remain blocked/incomplete as above.
