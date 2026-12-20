# TNGO phone app

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Expo 56 / React Native 0.85, phone only, using https://tngo.tv. Draft PR #30 remains incomplete. This source does not change https://tngo.tv.

The native navigation includes Home, Brands, brand channels, Watch/player, Academy and its five channels, News, Account and Sign in. Published rows come from the website's APIs. Empty sections retain branded media slots; film, Story and Flare shapes remain 16:9, 9:16 and 4:5. Artwork with a different shape is omitted. Brand logos on dark tiles remain the permitted fallback until signed film stills are available. There is no bundled catalogue or offline video.

The G mark is the app icon and app-bar mark. Shared colours and Plus Jakarta Sans follow 00 Foundations. Foundation search/bottom-bar icons now use the current Figma exports. Native enrolled-course/lesson routes and persisted Hit/Miss/Bunker client requests now use shared PR #36/#31 contracts. Lessons support articles, protected files, quizzes, notes/bookmarks, searchable transcripts, resources and Q&A. Their native authentication compatibility and real execution remain unverified. Home now consumes the published media/event projection; News consumes Section/subcategory; calendar list/detail, public courses/previews and My learning use the newly delivered shared read contracts. The Home/News/calendar and Academy read adapters are now integrated at `29ba953c`. Creator discovery, native checkout, advanced lesson interactions, certificates, news article bodies and offline owned lessons remain incomplete. Purchase/enrollment and articles open tngo.tv. See [exact shared API dependencies](review/code-phase/shared-contracts.md).

Lesson file delivery uses authenticated requests and transient cache files, cleared when their view unmounts or the account changes, and at App startup. Native PDFs use the OS document/share sheet; images preserve their aspect ratio. This is not offline video permission or an owned downloads library. Quiz attempts, grades and progress remain server-authoritative. Resource files and these learner clients still need authenticated device acceptance.

Native sign-in uses Trigger Customer OIDC Authorization Code + PKCE. The app launches a system browser only after the user chooses sign-in; sign-up first requires an unchecked Terms of Use and Email/Phone Updates, News & Security Checks consent. Identity is the verified opaque `trigger:<sub>`. No email/phone inputs or profile fields are retained on the device. See [native authentication contract and release gates](TRIGGER-AUTH.md).

## Local checks

Use Node **22.23.4** from `.nvmrc` for installation and every check:

```sh
node -v
npm ci
npm run typecheck
npm run lint
npm test
npm run export
```

Metro watches the repository's shared analytics policy. Keep `mobile/` inside this repository. `react-native-web` supports cloud browser inspection; a browser preview is not an installed-device result. At 1440px the phone app remains a centred 390px canvas; this does not add an App desktop layout.

## Android setup

Builder C preparation (9 November 2026): the phone app now uses `tv.tngo.app`
on iOS and Android, the `tngo` scheme and portrait orientation. All Maestro
flows target `tv.tngo.app`. Android prebuild succeeds with the pinned Expo 56
template; generated native files remain ignored. The pending Story/Messages
implementation and its evidence are in `docs/handoff/BUILDER-C-20261109.md`.
Its 117 mobile tests and all other mobile checks pass, while eight legacy
migration-range checks block installation of that implementation. This handoff
checkpoint supplies the source patch without applying it. These results
do not represent an APK, installed-device acceptance or a production release.

For a managed environment with a read-only default user directory, use an
owned Expo/cache directory without changing `HOME`:

```sh
EXPO_HOME=/tmp/tngo-expo EXPO_NO_TELEMETRY=1 npm_config_cache=/tmp/tngo-npm npm run prebuild -- --platform android
EXPO_HOME=/tmp/tngo-expo EXPO_NO_TELEMETRY=1 npm run export
```

The latest code-phase brief authorizes an internal Android preview build, but no GitHub workflow execution or edits. The build is blocked until these prerequisites exist:

1. In the owner's Expo organization, select/create `tngo-mobile`. Set its public identifiers in `expo.owner` and `expo.extra.eas.projectId` in `app.json`. Both are currently absent.
2. Supply `EXPO_TOKEN`, with access to that project, securely to the cloud build environment for a direct build. Never put it in source or chat. No GitHub workflow change is part of this preparation.
3. Register the Trigger customer public native client for the exact `tv.tngo.app://auth/callback` redirect, set `EXPO_PUBLIC_TRIGGER_CLIENT_ID`, and complete the [native readiness contract](TRIGGER-AUTH.md) before enabling `EXPO_PUBLIC_TRIGGER_NATIVE_READY`. Never provide an executive issuer or client secret.
4. Configure the preview Android keystore in EAS. No Play Store or Apple password is needed for an internal APK.
5. Run `eas build --platform android --profile preview --non-interactive` only once those prerequisites are available. The preview profile pins Node 22.23.4 and builds an internal APK. Wait for a successful build and attach the completed APK link to PR #30. A queued build or a skipped workflow is not an APK.

No EAS build has been attempted. The four owner prerequisites above are still
absent: an Expo organization/project with its public owner/project ID,
`EXPO_TOKEN`, the registered Trigger customer native client and verified bearer contract, and
the EAS Android keystore. Do not invoke EAS until all four exist. No workflow
change is required for this preparation. iOS credentials have not been verified
and no iOS build is claimed.

## Device acceptance

Maestro flows in `.maestro/` require an installed preview APK, Maestro and an Android emulator/device. The brand-film flow requires `TNGO_BRAND_NAME` and `TNGO_FILM_TITLE` from the real published catalogue. It must reach actual playback; no conditional content skips remain.

The Maestro learning flow requires a learner already signed in through the hosted Trigger browser flow, plus course/lesson titles. It asserts the signed-in state before proceeding and does not claim to automate hosted authentication. It requires the implemented native My learning collection before the enrolled lesson screen. The shared PR APIs must be available with compatible native authentication, and an installed APK/device is required. It cannot pass merely by opening the website or a successful bundle export.

The existing GitHub app-journeys job can report success when tooling is absent. Only a recorded Maestro run against an installed APK counts as execution. No such execution is claimed here.

Review evidence and exact outstanding requirements are in `review/code-phase/README.md`. The current [client lifecycle correction and native contract handoff](review/code-phase/COMMAND-CLIENT-LIFECYCLE.md) distinguishes integrated API source from remaining authentication and device acceptance.
