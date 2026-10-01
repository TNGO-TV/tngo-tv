# Brand video sections and consistent typography

Owner confirmed that replaced selections remain public. Each channel can display up to three Featured Videos and up to three Instructional Videos. An unused instructional section must be absent. Owner also requested a consistent font.

## Delivered

- Brand Studio Content includes video categories and an explicit Show in Featured/Instructional Videos selection. Drafts can be categorised, but only approved, playable public videos can be selected.
- Migration0039 stores versioned category/selection metadata. Selecting a fourth atomically returns the oldest selection in that section to the library, increments displaced versions and records audits. Media, approvals, rights and stored files remain unchanged. Category-only edits preserve selection age.
- Channel pages show selected films only, at most three per section. Empty sections render no heading, empty panel or placeholder. The complete public video library has its own `/manufacturers/[slug]/library` page with search and type/section filters. Watch continues to expose the complete library. Grouped exports appear once and retain variant playback choices.
- Refresh after version conflicts loads exact current details; unready-video responses do not lock the editor. Scoped viewer GET and editor PATCH preserve tenant and same-origin controls.
- Shared Arial/Helvetica sans-serif typography now governs the guide, brand directory/channels, video library/Watch and Brand Studio. Heading scale/weights are consistent; removed the special first-video-card class that changed its title size. Brand logos are unchanged.
- Guide explains both optional sections. Public library routes have canonicals, approved-channel gating, sitemap entries and a working brand selector on nested routes. Global noindex remains unchanged.

## Verification

Full `node scripts/cloud-verify.mjs` passed: Site identity, typecheck, lint (0 errors, 65 warnings), production build and all 80 test files. Evidence: `docs/testing/evidence/BRAND-VIDEO-LIBRARY/`.

SQLite tests cover separate caps, fourth-selection displacement, no publication/data loss, stale/rights/selection races, complete rollback on audit failure, scope and refresh defaults. Domain tests cover grouped variants, overflow preservation, unready films and deterministic ordering.

Actual component browser fixtures at 390/1440px cover selected-section counts, hidden empty instructional section, complete-library filtering and older-video playback, Studio writes, stale refresh, unready recovery, private/viewer restrictions, no overflow and consistent font/title size. Guide checked at 320/390/768/1440px. Browser APIs are intercepted and playback uses a local MP4; no production data or live HLS provider was used.

## Release and next acceptance

Based on deployed v95 receipt503ff9d. Release receipt is recorded separately after successful publication. No existing brand selections were invented or seeded. Owners/brand editors choose their approved videos in Brand Studio → Content; until selected, existing videos remain accessible through the public library. Next: real account-holder selection/upload/approval acceptance using genuine brand assets. Existing private-import, test-only billing and provider boundaries remain.
