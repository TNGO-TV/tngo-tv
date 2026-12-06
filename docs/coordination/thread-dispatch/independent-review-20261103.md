> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Review chat: 01a1a2d3-3a3e-7270-b224-b71ed0541212
VPS host: remote-ssh-discovered:boston

**Review result: not ready for integration or release.** The atomic-draft milestone is credible as an internal backend checkpoint. It does not complete H5P or any A/B/C phase.

Reviewed HEAD `ccb04bc0`; recorded application verification covers `19e48764`. The saved log confirms **1,853 passing tests, zero failures/skips/TODOs**. I inspected source and evidence without running tests, builds, or production operations. Command’s changing homepage files were excluded from acceptance.

### Findings

1. **[P1] H5P has no customer-accessible authoring or learning journey.**  
   Save and upload handlers explicitly remain unmounted. Course Studio still renders the existing file uploader and custom quiz builder; the learner renders document slides and its existing quiz component. These components cannot establish H5P acceptance.

   Evidence: [save handler:29](/home/ammosync/tngo-review-20261027/lib/server/academy-h5p-save.ts:29), [upload handler:32](/home/ammosync/tngo-review-20261027/lib/server/academy-h5p-upload.ts:32), [Course Studio:69](/home/ammosync/tngo-review-20261027/app/course-studio/course-workspace.tsx:69), [learner rendering:82](/home/ammosync/tngo-review-20261027/app/academy/learn/[courseId]/lesson-player.tsx:82).

2. **[P2] Saved drafts are not bound to an immutable asset release.**  
   Draft records store the main library name, but no release identity. Editor construction selects libraries from the supplied release; draft reads check the main library’s major/minor version only. A changed patch or dependency release could therefore reopen a draft with different semantics or assets without triggering that check. Bind drafts to the exact release before enabling resume.

   Evidence: [draft schema:3](/home/ammosync/tngo-review-20261027/drizzle/0156_academy_h5p_drafts.sql:3), [release selection:41](/home/ammosync/tngo-review-20261027/lib/server/academy-h5p-editor.ts:41), [read compatibility check:85](/home/ammosync/tngo-review-20261027/lib/server/academy-h5p-save.ts:85).

3. **[P2] Save tests and browser initialization do not jointly prove real-library authoring.**  
   The HTTP save tests use synthetic Question Set semantics containing one text field. The actual-library browser fixture substitutes authorization and supplies read-only storage; it initializes editors without saving content. Missing acceptance includes real slides, quiz and interactive-video creation, image upload, save, reload, stale-tab conflict and ownership revocation through authenticated mounted routes.

   Evidence: [synthetic semantics:23](/home/ammosync/tngo-review-20261027/tests/support/academy-h5p-fixture.mjs:23), [HTTP fixture:15](/home/ammosync/tngo-review-20261027/tests/academy-h5p-save-http.test.mjs:15), [browser fixture boundaries:24](/home/ammosync/tngo-review-20261027/scripts/acceptance/h5p-editor-browser.mjs:24).

4. **[P1] Publication, signed Mux and authoritative H5P assessment remain acceptance blockers.**  
   The attachment guard deliberately accepts retained local files and leaves native Mux resolution unfinished. The editor disables generic learner-result authority, which is appropriate, but there is no completed H5P-to-native assessment/player integration. Immutable reviewed publication snapshots remain open.

   Evidence: [attachment policy:8](/home/ammosync/tngo-review-20261027/lib/server/academy-h5p-save-attachments.ts:8), [disabled result authority:49](/home/ammosync/tngo-review-20261027/lib/server/academy-h5p-editor.ts:49).

5. **[P2] Failed/conflicting saves retain private files without completed lifecycle cleanup.**  
   Retention protects concurrent saves, but deletion is deferred to closed-session cleanup. Draft records currently have no closure or expiry fields. Complete that lifecycle before exposing sustained authoring.

   Evidence: [deferred deletion:32](/home/ammosync/tngo-review-20261027/lib/server/academy-h5p-atomic-storage.ts:32), [draft schema:3](/home/ammosync/tngo-review-20261027/drizzle/0156_academy_h5p_drafts.sql:3).

### Milestone acceptance matrix

“Recorded pass” means inspected historical evidence, not an independently rerun suite. Integration/deployment below refer to these milestone changes.

| Milestone | Implemented scope | Test evidence | Acceptance | Integrated / deployed |
|---|---|---|---|---|
| A calendar density | Device row-count changes | Recorded focused/browser pass | Visual open | Unestablished / unestablished |
| B media and currency | Empty-media and display fixes | Recorded pass | Visual open | Unestablished / unestablished |
| A strict checker | Exact geometry/pixel checker | Recorded pass | Mapping incomplete | Unestablished / unestablished |
| B H5P foundation | Private storage, authorization, compatibility | Recorded pass | Partial backend only | No / no |
| A Opportunities/CSP | Card surfaces and CSP origins | Recorded pass | Visual open | Unestablished / unestablished |
| A News media slots | Missing-photo placeholders | Recorded pass | Visual open | No / no |
| A connected checker/News layout | Export-backed comparison/layout changes | Recorded pass | **Visual failed** | No / no |
| A homepage/calendar spacing | Layout and placeholders | Recorded pass | **Visual failed** | No / no |
| B temporary uploads | Scoped expiring private files | Recorded pass | Component checkpoint only | No / no |
| B editor references | Eight reference frames | Design evidence | Owner approval pending | UI absent / no |
| B immutable libraries | Pinned, hash-verified library adapter | Recorded pass | Component checkpoint only | No / no |
| B editor capability | Authorized offline upstream editor | Recorded pass | Unmounted capability | No / no |
| B assets/browser initialization | Staged assets and three editor engines | Recorded initialization pass | Authoring journey absent | No / no |
| B private images | Internal bounded upload/read handlers | Recorded pass | Mounted journey absent | No / no |
| B atomic drafts | Conditional manifest save/read | Recorded pass; source supports design | Resume/release binding and journey open | No / no |

The atomic implementation has meaningful safeguards: manifest writes are buffered, attachment failures abort, commits use R2 compare-and-swap, and GET returns parameters and ETag from one object. I found no additional confirmed atomicity defect in the inspected path.

### Broader requirement ledger

All **113 requirements remain OPEN: A30/B44/C39**. Across 108 route records:

- **91 unverified; 17 failed visual acceptance; zero accepted.**
- 97 lack frame mappings in the ledger; 107 lack an approval reference there. These are evidence gaps, not proof that frames do not exist elsewhere.
- The recorded homepage checkpoint still differs by **606,873 / 1,221,130 / 1,463,884 pixels** at 390/1440/1920.
- Protected customer journeys, Stripe test lifecycle, release backup/restore, deployed identity and live acceptance remain unestablished.

The checker retains exact geometry comparisons and pixel threshold zero: [geometry comparison:24](/home/ammosync/tngo-review-20261027/scripts/figma-check-core.mjs:24), [pixel comparison:181](/home/ammosync/tngo-review-20261027/scripts/figma-check.mjs:181). Keep those requirements unchanged.

**Accept the atomic-draft work as a limited backend checkpoint; keep every phase and release acceptance open.**
