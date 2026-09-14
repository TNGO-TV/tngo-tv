# Physical and hosted acceptance scripts — unexecuted

A desktop viewport, JavaScript bundle, generated Xcode/Gradle project and synthetic session probe are separate evidence categories. None is physical installation, a signed native build, real Clerk authentication or store approval. Central retains hosted/provider acceptance and release. Do not open Operations migration UI: mounting it may advance work.

## Evidence form for every case

Record case ID, UTC time, tester, source commit, release/build number, artifact SHA256, environment (fixture/local built web/hosted/provider/native), device model, OS/browser version, install source/track, account alias (no credential/email/token), content/course revision, network transition, exact actions, expected/actual result, pass/fail/blocked, sanitized screenshot/video and log reference. Failures need reproduction and owner. Keep signed URL/token/query values and private records out of screenshots/logs. Empty evidence means pending, not passed.

## Web installed matrix

Run browser and installed modes on physical current iPhone Safari and Android Chrome, one supported older device per chosen OS floor, and desktop Chrome/Edge. Central records chosen supported range.

1. W1 Install/launch: visit Central's approved release, open app help, install through actual system UI, capture icon crop/label, standalone chrome, root launch and deep-linked public page. iPhone Share → Add to Home Screen; Android menu install or actual supported install event. Test dismiss and installed-state prompt suppression. A synthetic beforeinstallprompt is not real installation.
2. W2 Browser/auth: from Library sign-in use only designated enabled methods and disposable controlled accounts. System consent success/cancel, provider return, return-to scope, expiry/recovery, sign-out and account switch. Confirm correct account, wrong-account course denial and no privileged links. Preserve existing owner accounts and provider settings.
3. W3 Privacy: nominated private page/lesson/API/media before/after sign-out, account B and browser restart; check visible data plus actual response `private, no-store` headers and Cache Storage list through tester-assisted local inspection. Service worker cache must contain only offline document/four icons. No auth/OAuth/API/course/media entries. HTTP cache, media buffers and browser back/forward cache require separate observed checks. Real hosted responses are not validated by synthetic cookie probes.
4. W4 Offline: after installation close/reopen while offline; generic public-page fallback gives reconnect instruction. Private/account/course/OAuth paths intentionally bypass offline fallback and must never replay content. No queued save/POST after reconnect. First-ever offline visit cannot install the worker.
5. W5 Upgrade: Central prepares a disposable candidate with next cache version; open two windows with playing clip and unsaved form. New worker waits; no reload, activation or loss. Save/finish, close one window (still waits), close all and reopen (new version); obsolete TNGO cache removed, other app caches preserved. Browser-owned install lifecycle can differ across platforms.
6. W6 Player/accessibility: nominated cleared captioned film, play/pause/seek/fullscreen, orientation, VoiceOver/TalkBack, keyboard focus, actual OS large text, background/foreground, headphone disconnect and slow/offline/reconnect. Confirm no unintended auto-resume or overlapping audio; caption wording/language/timing and fullscreen behavior need actual device observations.

## Native internal build matrix

N0 Build provenance: authorized macOS/Xcode or hosted build and Android SDK/JDK produce IPA/internal iOS distribution and APK/AAB. Record exact toolchain, lock hash, signed artifact hash, provisioning/profile expiry and signing owner; never include private keys. Install on physical iPhone/Android plus chosen older support floor. iOS simulator build is a distinct track.

N1 Fixture smoke (before integration): launch with obvious fixture banner, Catalogue→Watch→Back, Library→Lesson→complete→Library100%, Account→B sees empty library and denied direct lesson link, sign out denies library. Relaunch deliberately resets demo state. Test unknown/encoded deep links, hardware back, native stack back, rotations and app interruption; no Studio/purchase/dealer paths.

N2 Caption/player: verify bundled test MP4 and carried system-test VTT cues in inline view. Fixture caption overlay is outside native fullscreen: record that limitation, not a fullscreen caption pass. Integrated media must supply reviewed embedded native tracks; test selected language/on-off/fullscreen and track absence. Background/blur must pause; no offline download/cache/PiP/background-audio feature.

N3 Connectivity: disconnect before load/save and during playback. Clear status and deliberate retry; no repeated writes/automatic queue. Reconnect and retry explicitly, confirm only last acknowledged percentage/completion; no timecode claim. Account switch while request/token retrieval is pending must discard late data and tear down player/navigation.

N4 Auth (after configuration only): record Native API, enabled strategy, registered exact callback and server contract receipts. Real system-browser consent/cancel, new-account missing requirements, invalid/replayed/unrelated callback, process restart/session persistence, expiry/revocation, sign-out failure/retry, A→B and reinstall. No WebView credentials or tokens in deep-link routing/logs. Verify secure storage and OS backup behavior. Check login parity requirements for selected methods.

N5 API/security: invalid/expired/wrong-issuer/wrong-audience bearer, cookies without bearer, forged identity headers, paired-device token sent as mobile token, missing verified user, cross-account/cross-course grants, invalid percent/lesson binding, replay/conflicting idempotency key,429/503, token expiry/refund/revocation and offline reconnect. Record actual API status plus database/provider receipt where authorized. Browser CSRF/origin checks must remain unchanged. No production test charges.

N6 Accessibility: VoiceOver/TalkBack read every heading/control/error, native back focus, larger fonts/no clipping, touch targets, switch access, rotation and playback captions. Capture physical evidence rather than marking source accessibility props as acceptance.

N7 Store operational journey: approved support/privacy URLs; applicable account deletion initiation and outside-app request; receipt/completion and retained-data explanation, review accounts, content/UGC report/block/contact, entitlement restoration. Do not delete real owner/customer records to satisfy a checklist.

## Distribution-specific calendar gates

Apple TestFlight builds can be tested for90 days, with up to100 internal App Store Connect testers and10,000 external testers. External distribution may require Beta App Review; record actual invitation/access/review state and expiry. These are not an automatic production approval or fixed mandatory14-day Apple period. [Apple TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/).

Google personal accounts created after13 November2023 require at least12 opted-in closed testers continuously for14 days before applying for production access. The actual account type/creation date is missing; mark applicability pending. Record dated opt-in continuity and Play Console production-access decision; internal tests, installs or unit-test counts do not meet the calendar gate. [Google account testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en).

Current outcome: these physical/hosted/store cases are PENDING. Local logs in evidence list only tests actually executed. Central can use this finite script after integrating the branch; no further numbered fixture checkpoint is commissioned.
