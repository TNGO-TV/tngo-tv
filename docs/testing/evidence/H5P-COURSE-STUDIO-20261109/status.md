# Builder B — H5P checkpoint, 9 November 2026

This is an implementation checkpoint, not completion of the owner brief. Base: `3075a8779a3c293e06292fc6b8bcba817b3aed04`. Branch: `claude/run3-academy`.

The real editor failed inside Course Studio because its inner-frame bootstrap replaced the host's integration with the React parent's empty configuration. The host now loads only its bootstrap; the widgets initialize in their own frame. The real editor's clipboard-only `extraTitle` alias is removed before the strict metadata API receives a save. No server metadata checks were relaxed.

Selectors expose native choice and true/false assessments plus supported display content. Unsupported interactions, question pools and incompatible choice scoring are unavailable. Crafted unsupported submissions fail before any draft commit. Fill-in, ordering and drag-and-drop are not offered.

H5P completion messages carry an idempotency identifier. Additive migration `0159_academy_h5p_submissions.sql` prevents duplicate xAPI verbs and HTTP retries from consuming additional attempts. A retry repairs a failed progress write; the same identifier cannot replace its answers. Learner progress is refreshed from D1 after a message from the active, same-origin lesson frame.

## Verification

- `node scripts/cloud-verify.mjs`: PASS, 1,869 tests, zero failures, skips, cancellations or todo. Type-check, lint and production build passed; lint retains 108 warnings and no errors.
- Mounted-route regression tests: pinned real libraries; supported selector contents; unsupported saves rejected; authoritative score and progress retry recovery; changed-answer conflict; revoked enrolment rejection.
- Chromium against the compiled application: slide save/reload; quiz authoring/save; image upload/save/reload; stale-tab 409; reload of the new saved title; ownership revoked during editing returns 403.
- The browser used existing trusted-ingress fixture identities with real application authorization, local migrated D1 and local R2. All 2,613 pinned assets were verified before staging. This is not Clerk login, production acceptance or live signed-Mux evidence.

[Browser evidence](authoring-browser.json) · [Stale and ownership evidence](stale-ownership-browser.json) · [State/frame inventory](../../../figma/academy-h5p-states.json)

## Every brief item

IDs below are ordered 390 / 1440 / 1920 and use Figma file `OuJqkqHVlyF6IQvoGm5vuC`. Approval and visual acceptance remain separate. No 0/0 visual result is claimed.

| Item | Current result | Frame references | Geometry / pixels |
| --- | --- | --- | --- |
| 1. Embedded editor; remove old tools | Mounted slides and quiz now author and save; unused custom quiz builder deleted. Native video upload is retained for Mux. | Slides `275:1928`, `275:2674`, `275:3381`; quiz `275:2301`, `275:3028`, `275:3737` | Not run |
| 2. Only native gradable choices | Supported types and scoring constrained in real selectors; forged choices rejected before save. | Quiz frames above | Not run |
| 3. Learner H5P and authoritative D1 | Existing reviewed player and scoring retained; submission retry and parent progress refresh fixed. Browser learner completion remains open. | Slides `156:12106`, `156:10516`, `156:12994`; quiz `156:12397`, `156:11041`, `156:13519` | Not run |
| 4. Signed Mux interactive video | Native signing routes retained; HLS adapters now reach nested editor and preview frames. Live playback remains open. | `270:1742`, `138:4347`, `270:2060` | Not run |
| 5. TNGO theme in every frame | TNGO stylesheet now reaches nested editor and preview frames. Remaining vendor action and visual styling audit is open. | All H5P states | Not run |
| 6. Draft close/expiry and orphan cleanup | Existing lifecycle and repeat-sweep tests pass; retained images and publications remain intact. | Close/error state frames still needed | Not run |
| 7. Mounted browser acceptance | Authoring/save/reload/image/stale/revocation pass. Learner completion of all types and live signed video remain open. | Authoring frames above; learner frames above | Not run |
| 8. Every H5P state at all widths | Eight existing screen states mapped to 24 references. Image upload, save conflict, revoked ownership, closed session and result retry still need state frames. | [Inventory](../../../figma/academy-h5p-states.json) | No passing comparison |
| 9. Retire legacy authoring | Unused custom quiz builder removed. Legacy `/api/academy-studio/courses/**` routes and their dependent code remain open; existing tests still exercise those routes. | Not applicable | Not applicable |

No existing test or checker rule was changed. No hosted configuration, credentials, live payment settings, production data or workflows were changed. The push receipt in the implementation chat records this checkpoint's commit SHA.
