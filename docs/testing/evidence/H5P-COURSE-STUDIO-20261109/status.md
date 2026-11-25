# Builder B — H5P implementation checkpoint, 9 November 2026

Branch: `claude/run3-academy`. Integration base: `3075a8779a3c293e06292fc6b8bcba817b3aed04`. First checkpoint: `25d49fcec4e41e3a379aa55848914e3ee7d51796`. This report records implementation and local evidence; the brief remains incomplete. Integration and deployment belong to the review queue and have not been performed here.

The real editor now initializes inside Course Studio, authors slides and quizzes, uploads and reloads a retained project image, rejects stale saves, and rechecks current ownership. Unsupported interactions and incompatible scoring are absent from native selectors and rejected before storage. No existing test was edited or skipped. Migration `0159_academy_h5p_submissions.sql` is additive.

Learner completion uses actual native xAPI events and raw answers. D1 stores the authoritative grade and progress; the parent page rereads D1 after an origin/source-checked notification. Network retries preserve the submission ID and cannot consume another attempt. Unscored presentations offer an explicit final-slide completion control through the presentation's native xAPI dispatcher. Standalone creates its content asynchronously, so the control waits for the real initialized event.

Interactive-video authoring binds saved and new drafts to the native course video while preserving interactions. Its upstream upload/URL selector is replaced by a bound-source widget; Course Studio opens that editor only when the course video is ready. This is implemented binding, not evidence of live signed playback. No Mux signing credentials or configured real video asset are available in this execution environment.

One shared TNGO stylesheet reaches outer and inner editor, review and learner frames. Jakarta loads, targeted branding/copyright/clipboard controls are hidden, and closed vendor panels no longer extend horizontal scroll. Origin/source-checked size messages let editor and learner frames follow their contents. Academy learner surfaces use Light tokens; Course Studio remains Dark.

## Verification and reproducibility

- `node scripts/cloud-verify.mjs`: 1,870 passing tests, zero failures/skips/cancellations/todo; type-check, lint and production build pass. Existing lint warnings remain. The final push receipt identifies the verified checkpoint commit.
- Pinned release: `06ad025a6c9cb37769f8a73fe30e2d14854202f043622b60135eac1fda86745d`; all 2,613 runtime assets are validated by size and SHA-256 before local R2 staging.
- Browser evidence uses the compiled application, real application authorization and disposable migrated D1/R2. Identities are existing trusted-ingress fixtures. This is not Clerk login, production course publication or live Mux acceptance.
- Real browser authoring, save/reload, retained image, stale-tab 409, ownership-revoked 403, teacher submission and owner approval passed.
- Native learner quiz completion stored 100%, slides stored completion and course progress reached 100%. A native failed attempt stored 0%; a simulated network failure exposed retry and reused the same submission ID. D1 retained completed progress after that failed attempt.
- Responsive audit at 390/1440/1920: no page errors, inner and outer editor widths match their scroll widths, Jakarta and the TNGO stylesheet are present in both editor frames, and targeted branding controls are hidden. This audit does not establish pixel equality.

Reproduce against a fresh local fixture after building:

```sh
node scripts/acceptance/h5p-course-studio-local.mjs
# In a second terminal, after the server is ready:
node scripts/acceptance/h5p-course-studio-browser.mjs
```

The launcher asserts empty hosted variables and the dummy local database ID, applies local migrations, verifies and stages the pinned archive, and starts the actual compiled app on loopback. The browser harness scopes its report to local authoring/review/learner journeys. Its direct database mutations only set up fixture ownership changes, enrollment and published lesson visibility; they do not count as production publication acceptance. Reports are written under `.sites-runtime/h5p-browser` unless another output directory is supplied.

[Repeatable harness: 13 checks, zero page errors](repeatable-browser.json) · [Authoring](authoring-browser.json) · [Stale/revoked ownership](stale-ownership-browser.json) · [Owner review](review-browser.json) · [Quiz completion](quiz-completion-browser.json) · [Slides completion](slides-completion-browser.json) · [Failed attempt and retry](retry-completion-browser.json) · [Frame conformance](figma-state-conformance.json)

## Every brief item

Frame IDs are ordered 390 / 1440 / 1920 in Figma file `OuJqkqHVlyF6IQvoGm5vuC`. The complete [state inventory](../../../figma/academy-h5p-states.json) and [page map](../../../figma/page-map.json) include every reference. Design approval, structural conformance and visual acceptance are separate.

| Item | Implementation and evidence | Frame IDs | Checker result |
| --- | --- | --- | --- |
| 1. Native editor in Course Studio; remove old tools | Mounted slides/quiz authoring and persistence pass. Unused custom quiz builder deleted. Native Mux course upload retained. Video editor is gated on readiness. | Slides `275:1928 / 275:2674 / 275:3381`; quiz `275:2301 / 275:3028 / 275:3737`; video `270:1742 / 138:4347 / 270:2060` | Exact geometry/pixels OPEN |
| 2. Only native gradable teacher choices | Native choice/true-false and supported display content only. Unsupported types, pools and incompatible scoring rejected before commit. Unsupported quiz feedback-video upload selectors are hidden. | Quiz frames above | Exact geometry/pixels OPEN |
| 3. Learner player; D1 authority | Actual xAPI pass/fail, slide completion, network retry, attempt rows and progress refresh verified locally. | Slides `156:12106 / 156:10516 / 156:12994`; quiz `156:12397 / 156:11041 / 156:13519`; pass `156:12543 / 156:11304 / 156:13782`; fail `156:12694 / 156:11572 / 156:14050` | Exact geometry/pixels OPEN |
| 4. Signed Mux interactive video | Native signing and HLS adapters retained; source binding and native-only authoring widget implemented. Real signed playback and learner completion BLOCKED by missing credentials/video. | Studio video above; learner `134:4337 / 134:4179 / 156:10277` | Live acceptance and exact comparison OPEN |
| 5. TNGO theme in every H5P frame | Shared CSS, Jakarta, Light player surfaces, hidden target branding, responsive frame sizing and no inner horizontal overflow verified. Vendor layout still differs from references. | All mapped H5P states | Structural audit PASS; exact visual match OPEN |
| 6. Draft lifecycle | Existing close/expiry/orphan cleanup and repeated late-upload sweep tests pass. Referenced private images and immutable publications are retained. Browser session-close is covered by the new harness. | Closed `391:9093 / 391:9295 / 391:9482` | Functional checks pass; exact comparison OPEN |
| 7. Real mounted browser acceptance | Author/save/reload/image/conflict/revocation/review and learner slides/quiz pass/fail/retry are exercised with real libraries. Interactive video remains unverified. | Authoring/learner frames above | Partial; signed-video journey OPEN |
| 8. Every H5P state at all widths | 14 states, 42 frame references. Six missing states drawn first in FOR OWNER APPROVAL, editable, Jakarta, all component definitions under Foundations 60:2; no created instance scaled. | New states below | Width/font/component audit PASS; no 0/0 visual result |
| 9. Delete legacy authoring routes/code/links | Unused quiz builder removed. Twelve legacy `/api/academy-studio/courses/**` route files remain. No mounted Course Studio source calls them. Existing tests explicitly read/import and require those exact paths and old-schema behavior. Deleting them conflicts with the same brief's requirement to keep every existing test passing and never change tests. | Not applicable | BLOCKED by conflicting acceptance requirements |

New state frame IDs:

| State | 390 / 1440 / 1920 |
| --- | --- |
| Image upload | `391:7344 / 391:7553 / 391:7747` |
| Save conflict | `391:7941 / 391:8143 / 391:8330` |
| Ownership revoked | `391:8517 / 391:8719 / 391:8906` |
| Session closed | `391:9093 / 391:9295 / 391:9482` |
| Result-save retry | `391:9669 / 391:9812 / 391:10009` |
| Unscored slide completion | `391:10206 / 391:10360 / 391:10568` |

Legacy test dependencies include `tests/version-48-academy-cas.test.mjs:159` (reads exact route files and requires their mutation logic), `tests/academy-pricing.integration.test.mjs:27`, `tests/academy-media.integration.test.mjs:179`, and course-template, cover, moderation and page-template integration fixtures. These tests were preserved rather than weakened or bypassed.

Exact visual acceptance remains open: the current native widgets and outer layout differ from the mapped frames. No pixel count or zero-difference result is invented. The existing checker also needs connected exports and authenticated page setup for these private routes; direct Figma API access failed in this execution environment while the connected Figma tools remain available. No checker policy was changed.

No hosted configuration, secrets, live payments, production data or workflow settings were changed.
