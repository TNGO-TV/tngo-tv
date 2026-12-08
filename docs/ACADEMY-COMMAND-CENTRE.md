# Academy command centre — 19 October 2026

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Academy is the entire learning platform, never a channel. Its channels, in order:

1. Firearms 101 (`firearms-101`)
2. Skills and Training (`skills-and-training`)
3. Gunsmith (`gunsmith`)
4. Sport Shooting (`sport-shooting`)
5. Advanced Skills (`advanced-skills`)

## Current phase and owner decisions

No courses go in until phase one is complete. Use one course placeholder for
layout review. Do not infer destinations or move existing courses. Empty Stories
and Flares rows are hidden. Top navigation says Academy. No invented artwork,
no cropping, no AI-written course copy. Phone tiles occupy the full content width
and snap one at a time. Do not open further chats or release production before
owner approval of Academy home plus all five channel pages, phone and desktop.

Published test inventory observed, unchanged:

| Course | Existing channel |
| --- | --- |
| TNGO Test — Firearms 101 | Firearms 101 |
| TNGO Test — Range Day | Range Day |
| TNGO Test — Competition Shooting | Competition Shooting |
| TNGO Test — Gunsmith | Gunsmith |
| TNGO Test — Skills | Skills |

This is the public inventory only. Private/archived D1 course associations still
need an authenticated audit. Old data retirement is not included in this migration.

## Approved template and dimensions

The new Figma file has 13 pages. The top-level metadata listing is incomplete;
open Academy directly at `OuJqkqHVlyF6IQvoGm5vuC`, page `1:4`.
The owner confirmed the shared brand/creator/channel template from old file
`LrmLv0ZJTxj9ILILjCwULx`: desktop `7:2`, phone `23:2`, TV `23:96`, kit `18:2`.
The copied template on the new file's Brand pages was reused for editable review
frames; existing frames were preserved. The Claude artifact returns Page not found.

- Desktop 1440, 80 side margins, 1280 content, 24 gap.
- Hero 1440×640 desktop; source 2560×1440. Phone source 1080×1920.
- Course cover tile 410×231 desktop; source 1920×1080.
- Stories 225×400 desktop; source 1080×1920. Flares source 1080×1350.
- Academy feature/advertising source banners 1600×500 / 1600×400.
- Phone 390: 16 side margins, 358-wide tiles, one complete tile per snap.

Review frames on Academy page (desktop / phone):

| Page | Desktop | Phone |
| --- | --- | --- |
| Home | 35:2 | 35:102 |
| Firearms 101 | 35:186 | 35:283 |
| Skills and Training | 35:364 | 35:461 |
| Gunsmith | 35:542 | 35:639 |
| Sport Shooting | 35:720 | 35:817 |
| Advanced Skills | 35:898 | 35:995 |

## Source and verification

Base c4fec34 plus owner build-plan updates through 568f767, working branch `grok/academy-command-centre`, draft PR #28.
Canonical names/routes/sitemap, studio selectors, bootstrap and new-course scope
guards now use the five approved channels. Migration 0076 adds missing
approved channels without moving or renaming existing records. The upgrade
rehearsal checks preservation of all existing rows and the exact five additions.
The mobile source contains no removed channel names or Academy channel picker.

`scripts/acceptance/academy-review.mjs` captures all twelve screenshots and checks
HTTP success, titles, one course placeholder, no old course/channel labels,
phone/desktop tile dimensions, full-width swipe snapping, no page overflow and
no browser exceptions. Playwright is supplied by the acceptance environment,
not added to the application lockfile. The script supports TEST_ORIGIN, OUTPUT,
PLAYWRIGHT_MODULE and PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.

The phase-one course tile has no fabricated course data, enrollment or pricing.
Course/lesson functionality remains in the existing course routes for the next phase.
Neither PR merge nor production release is authorized by visual-review preparation.

The latest owner build plan specifies a light Academy theme. All twelve review
frames and browser pages use light surfaces, dark text and lime buttons.
Type-check, lint, production build and full suite passed: 3,812 passed, 24 skipped,
zero failures. All twelve browser geometry checks passed again after the theme update.
