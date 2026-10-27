# T4-D: Android journeys

**Blocked — no Android execution.** The night-run environment has no adb, Maestro, Android emulator/KVM or completed APK. The runner exits nonzero at its first missing prerequisite, rather than converting missing tooling into a green skip.

| Journey | Flow | Execution |
| --- | --- | --- |
| Open → Brand → film playback | `brand-rows.yaml` | Not run |
| Sign in → My learning → lesson playback | `learning.yaml` | Not run |
| Create Flare → 4:5 crop → caption → publish | `create-flare.yaml` | Not run; native controls now implemented in #30 |
| Feedback submit → confirmation | `feedback.yaml` | Not run; native controls implemented, native-compatible THREAD 1 auth pending |

Run `mobile/scripts/run-invitation-journeys.sh` after the APK, tools and authorized real account/media inputs are available. No conditional content skips occur in these four flows. The older `flare-words.yaml` is historical and is not part of this runner.

The Flare/feedback identifiers now match the native source in #30 (`3a0e9a1a`). The Flare flow reaches Feed through the Home Hit control before opening New Flare; it does not assume a New Flare button on initial Home. Source alignment is not Android execution evidence. A visible crop state alone does not prove the uploaded image is 4:5; review the resulting media dimensions and real published server record during device acceptance. A visible playback control alone also requires actual media playback review.

No sample user, fake media, fixture API or production records were used. Raw Maestro logs may contain typed email codes or personal data: keep them local and review screenshots before attachment. No results or Figma screenshots are fabricated.

The later T1-D stack (#73) contains POST `/api/beta/feedback` with multipart `message`, `url`, `width` and optional `screenshot`. It currently requires same-origin customer context. Native bearer delivery must be supported by THREAD 1; the App will not forge Origin or actor headers.

The App source passes 106 mobile tests, TypeScript, native lint and web/Android/iOS bundle exports. Those checks do not establish any of these four installed-device journeys. The native gallery picker’s filename/selection behavior must be checked on the actual Android version with the authorized media.

Final App source `4faf027b` also preserves failed-read media sections and consumes the explicit phone banner field. Package B provides whole-page revalidation and private-editor suspension. No installed-device acceptance is inferred from these changes; the preflight still stops at missing adb, and no APK/install URL exists.
