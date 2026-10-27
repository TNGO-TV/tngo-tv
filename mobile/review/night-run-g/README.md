# T4-G: App beta readiness

**PR #30 is not Ready.** The owner's beta-build approval authorizes the internal build; it does not supply missing EAS configuration or make unexecuted device journeys pass. The HEADER's readiness conditions remain unmet, so this package cannot honestly mark the App Ready.

| Package | PR | State and exact blocker |
| --- | --- | --- |
| A | [#30](https://github.com/zenascapetown-code/tngo-tv/pull/30) | Draft: current base integrated, icons/empty sections and lifecycle fixes implemented; remaining native Social/signup and populated visual/device acceptance incomplete |
| B | [#78](https://github.com/zenascapetown-code/tngo-tv/pull/78) | Draft: fail-closed access and exact invite-fragment handling implemented; native bearer acceptance and verified Android App Links unvalidated |
| C | [#81](https://github.com/zenascapetown-code/tngo-tv/pull/81) | Blocked: EAS not logged in, project/preview identity not configured; no completed APK or TestFlight credential verification |
| D | [#82](https://github.com/zenascapetown-code/tngo-tv/pull/82) | Blocked: no adb/Maestro/emulator/APK, plus pending Flare/feedback native controls; zero executed device journeys |
| E | [#83](https://github.com/zenascapetown-code/tngo-tv/pull/83) | Blocked: no authenticated Expo device registry or event delivery; reuse T1-D account preferences and existing social settings |
| F | [#84](https://github.com/zenascapetown-code/tngo-tv/pull/84) | Blocked: no authorized downloadable lesson rendition/lifetime contract; Downloads/offline playback unimplemented |

## Validation evidence

- App source snapshot `08cd8a9c`: Node 22.23.4, native TypeScript, dedicated native lint and 78 mobile tests passed. Android/iOS Hermes exports passed; those are bundles, not APKs.
- B incorporates the latest App source and passes native TypeScript/lint and 83 tests, including server roles and `#invite=…` URLs from the later T1-D stack.
- App 390/1440 captures beside Figma references are in #30's `mobile/review/night-run/README.md`. They are actual offline browser captures; no installed-device, authenticated populated screen or playback acceptance is claimed.
- Full repository verification: first attempt timed out in lint; second passed type-check/lint/build but timed out during tests. The isolated standard verifier also hit its fixed two-minute lint deadline. The exact `validationSteps` commands are now running against detached `08cd8a9c` with non-test deadlines extended to ten minutes and the supported forty-minute test deadline/concurrency 4; no source/workflow/verifier edits or skipped steps. No full-suite pass is claimed yet.
- Docs/flow blocker packages are not feature completion. No fake fixture data, secrets, provider changes, deployments, workflow edits or production mutations were introduced.

## Next acceptance

Complete the native screens and the shared native-compatible API contracts; configure the authorized EAS project, build the internal APK, provide the real install link, run the four device journeys, compare actual populated 390/1440 captures to Figma, and complete verification. Reassess #30 Ready only after those conditions pass. The release owner/reviewer owns integration and publication.
