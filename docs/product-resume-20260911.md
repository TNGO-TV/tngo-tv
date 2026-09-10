# TNGO product milestone — 11 September 2026

Owner resume file explicitly lifted the pause for TNGO only and authorized this bounded public release. No duplicate task, account recreation, new service or substantive redesign.

Initial saved state: development HEAD 4632501, clean tree; Sites returned active/public, latest version 60, https://tngotv.com. Existing course announcements were preserved.

## Defects repaired

- Firearms 101 topics were outside the search results; even an empty search result left unrelated topic cards visible. All four cards now participate in the same search, count and clear operation. Topic cards explicitly state that videos are in preparation.
- Escape hid the phone navigation while leaving keyboard focus inside it. Focus now returns to the Menu button.
- Course-plan hash destinations lacked sticky-header clearance because the existing selector required the header immediately before main; Academy inserts its subnavigation there. Section/topic targets now have explicit clearance. Breadcrumbs now use legible dark text on their pale surface, 14px text and larger link targets. Long plan headings wrap safely.
- Visitor player labels now say Ready to watch / In preparation instead of internal delivery terminology.

## Validation

One complete cloud verifier: all 227 tests, typecheck, lint (existing warnings) and production build passed. Exact log under docs/evidence/20260911.

New browser acceptance: 360, 844 and 1440px; phone menu focus recovery and Academy navigation, Firearms topic filtering/no matches/clear, direct topic and Essentials anchors, all four course-plan routes, no fake video elements, unavailable-channel recovery and no horizontal overflow. All passed. Initial test selector omitted the visible arrow in View topic; corrected the selector, no product repair was needed for that failure.

Existing media/mobile regression: five widths (360,390,430,768,1440), real included MP4 play/pause, one injected play rejection followed by successful retry, mute and Chromium fullscreen, brand no-match recovery and unavailable-channel recovery. Passed. Local simulated database has no production catalogue; no provider classification/upload claim follows from these tests.

Physical iPhone/Android/WebKit testing remains outstanding. No authentication settings changed; Google remains test-user-only. No private technical draft or course media was published. Human review/publication and test-only billing are preserved.

## Remaining inputs and next task

Owner-supplied trailers/lesson files and reviewed course outlines, essentials and recommended tools are still needed. No invented enrolment, progress or playable courses. Substantive new design direction awaits owner. The next focused task is attaching the four supplied trailers after resolving the saved Stream provisioning hold, then testing the actual private upload/review/playback path. Do not retry that ambiguous reservation with a new key. Automated content classification is still unconnected.

Release and public acceptance receipt to be appended after hosting succeeds. Stop after this milestone.
