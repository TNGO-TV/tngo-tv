# T5-A Social live data

The existing Social service reads and writes D1 for profiles, roles, feed, Flare drafts/images/tags, reactions, comments, reports, follows, blocks, notifications and onboarding. Stories use private R2 source and signed Mux playback; browser record/trim remains in the existing composer. Messages have no API.

Changes: timestamp + ID pagination with More, retry-safe Flare notifications, retained empty Stories/Flares sections, canonical New Flare entry and responsive empty tile counts.

Design references: [Feed phone 2:11](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=2-11), [desktop 2:12](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=2-12), [TV 18:305](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=18-305). Empty slots follow the newer night-run instruction: branded tile without dimensions or invented content.

Screenshots: `feed-{390,1440,1920}.png`, plus Create Flare, Create Story, Discover, Profile, Notifications, Comments, Bunker, Interests and Settings at those same widths. `screens.json` records horizontal overflow checks. API interception is local only; these captures prove layout, not a live account or provider journey. The browser script is `tests/browser/t5-social-night.mjs`.

SQLite integration tests: `social-night-feed.test.mjs` and existing `social-phase1.test.mjs` (8 passing). Existing community tests plus new tests: 9 passing, one ffmpeg-dependent metadata decoding test skipped because ffmpeg is absent. Pure WebP metadata rejection still passes.

Full verification results are recorded before readiness. No production reads/writes, provider calls, workflows or secrets were used.

Final audit additions: all five profile tabs now use scoped D1/publication readers (Flares, Films, Stories, Followers, Following). Following state updates after page-two actions. Instructor courses appear after Flares and keep their empty row; native Academy reads use the instructor's server-owned account ID and published/org scope, without falling back to legacy records once the native table exists. Notifications and Viewed by now page by timestamp + ID. TV Social navigation uses the existing spatial focus algorithm and supports checkbox Enter/arrows. Drafts expose edit controls without published reactions. Missing Story posters fall back to the branded tile.

`social-profile-night.test.mjs` adds real SQLite cases for full follower/viewer/notification pagination, blocks, recipient-only reads, author-scoped Stories and native course publication/ownership. Latest focused Social run: 25 passed, one optional ffmpeg case skipped. Existing full repository run: 3,973 passed, 25 skipped, zero failures; final source checks and responsive captures are refreshed separately.

The screenshot set covers 15 routes/role variants × 390/1440/1920 (45 captures), plus all four non-default profile tabs at those widths. `profile-control-results.json` proves each tab calls its scoped endpoint and TV checkbox navigation works. No fixture record is persisted or shown on a deployed site.


| Surface | Figma phone / desktop | 390 | 1440 |
| --- | --- | --- | --- |
| Feed | [2:11 / 2:12](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=2-11) | [Phone](feed-390.png) | [Desktop](feed-1440.png) |
| Create Flare | [20:433 / 20:514](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-433) | [Phone](create-390.png) | [Desktop](create-1440.png) |
| Create Story | [20:1153 / 20:1234](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-1153) | [Phone](story-create-390.png) | [Desktop](story-create-1440.png) |
| Discover | [21:61 / 21:221](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=21-61) | [Phone](discover-390.png) | [Desktop](discover-1440.png) |
| Viewer profile | [20:1366 / 20:1476](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-1366) | [Phone](profile-390.png) | [Desktop](profile-1440.png) |
| Brand profile | [20:2016 / 20:2126](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-2016) | [Phone](brand-profile-390.png) | [Desktop](brand-profile-1440.png) |
| Creator profile | [20:1691 / 20:1801](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-1691) | [Phone](creator-profile-390.png) | [Desktop](creator-profile-1440.png) |
| Instructor profile | [20:2341 / 20:2451](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-2341) | [Phone](instructor-profile-390.png) | [Desktop](instructor-profile-1440.png) |
| Notifications | [21:2302 / 21:2414](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=21-2302) | [Phone](notifications-390.png) | [Desktop](notifications-1440.png) |
| Comments | [21:2608 / 21:2755](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=21-2608) | [Phone](comments-390.png) | [Desktop](comments-1440.png) |
| Bunker | [21:3019 / 21:3136](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=21-3019) | [Phone](bunker-390.png) | [Desktop](bunker-1440.png) |
| Interests | [60:13460 / 60:13893](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=60-13460) | [Phone](onboarding-390.png) | [Desktop](onboarding-1440.png) |
| Settings | [22:61 / 22:233](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=22-61) | [Phone](settings-390.png) | [Desktop](settings-1440.png) |
| Flare view | [20:61 / 20:195](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-61) | [Phone](flare-view-390.png) | [Desktop](flare-view-1440.png) |
| Story view | [20:907 / 20:999](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-907) | [Phone](story-view-390.png) | [Desktop](story-view-1440.png) |

Story shape audit: landscape uploads previously became cropped portrait recordings automatically. The composer now rejects a non-9:16 source before Save draft, requests portrait camera geometry and checks the delivered camera frame. The browser test `t5-story-upload.mjs` proves landscape rejection, real portrait file decoding/recording/upload and server WebM acceptance. No provider API is called. OWNER TO CONFIRM: “Stories must be 9:16”.

Blocked / Needs from thread 6: the actual document Permissions Policy denies camera and microphone. The browser confirms cameraAllowedByDocumentPolicy=false. Allow same-origin camera/audio for the authenticated Story composer document, including direct entry and client navigation, while retaining the restrictive default elsewhere. Security header code is outside T5 scope and was not changed. Native camera acceptance remains blocked; portrait upload/trim is exercised independently. C supplies the canonical navigation SVG icons after integration.

WebM files recorded by browsers often omit finite duration metadata. The composer now seeks the local file to recover its duration before exposing trim bounds. The same real-browser check recovers those bounds, selects an end time and records the trimmed portrait output; `webmDurationRecoveredForTrim` passes.

A second read-only comparison against Instructor phone frame 20:2341 confirmed the action order Follow / Message / Report. The compact profile now keeps that row; Block remains available inside the profile Report dialog. Browser checks at all widths confirm the three buttons and the scoped block POST, in addition to the five profile tabs. Messages remain disabled design-only controls.

Camera audit fixes: recording can now stop before the automatic limit; a timer also ends capture if animation frames stop. Retaking a camera source rebinds the video element to the new stream. `t5-story-record.mjs` runs the actual StoryComposer and native MediaRecorder with fake local camera/audio, verifies retake and manual stop, decodes 720×1280 output after the real sanitizer, then uses a controlled clock to prove the deadline works without animation frames. Its isolated fixture omits the restrictive document policy; it does not claim that the real app camera works before T6's header change. No provider or real camera is accessed. OWNER TO CONFIRM: “Stop recording”.

Short-clip audit: the encoder now pauses and seeks to the selected start after stream setup, draws the initial frame before capture, explicitly requests canvas frames and selects codecs for the actual audio tracks (VP8 first). Empty recordings fail locally before upload. Both the one-second silent-file trim and the camera/audio stop/retake/deadline checks pass after these changes.
