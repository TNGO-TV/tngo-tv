# Social phase 1 — recovery checkpoint

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Status: incomplete; both PRs remain draft. Same saved cloud workspace recovered twice; no replacement checkout.

Part A: PR32, remote codex/social at 365c9b7a3fb5b630d63f8e299f18a92ded50f654. Profiles/follows, Flare images/drafts/feed, reactions/Flip/Bunker, blocks, reports and moderation are implemented. Six focused tests pass. Browser evidence for five surfaces at phone/desktop/TV is in docs/testing/SOCIAL-PHASE1-A. Controlled session/read responses and empty content; not live provider acceptance.

Part B: PR33, remote codex/social-phase1-b at 8957ec469a1633c87afda4c18223f8942699a825; local checkpoint c3d5f43. Stories, threaded comments, notifications, onboarding and settings are implemented with further verification underway. Messages remain design only. The second branch/PR implements the owner's explicitly requested two-PR split. Both target integration; B depends on A.

Verification: eleven focused tests passed before adding further Story-provider boundary coverage. TypeScript passes. Full cloud verification passed identity/type-check/lint/production build and is finished repository tests with 3,822 passed, 2 failed and 23 skipped. Migration journal registration was fixed and the migration/broadcast rerun passes all 24 cases; no full-suite pass is claimed. The earlier 600-second run timed out. Updated browser checks pass all seven widths.

Blocked: approved Figma SVG download returned HTTP403; navigation symbols remain provisional, not approved visual parity. Authenticated private Images/R2/Mux acceptance and registered Clerk deletion webhook are unverified. Deletion is disabled when its secret is absent. No production data, workflows, deployment, main or integration pushes. Existing design evidence is preserved separately.
