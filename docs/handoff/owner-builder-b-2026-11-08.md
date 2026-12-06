> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

TNGO — BUILDER B: H5P LIVE END TO END. Owner, 8 Nov. This file is your complete instruction.
Branch: claude/run3-academy (from claude/integrate-lanes-20261009). Migration numbers: 0159 and 0160–0163.

The H5P backend, routes, drafts, release binding, reviewed snapshots and D1 scoring are live. Finish it for real people:
1. Course Studio: the H5P editor (slides, quiz, interactive video) inside Course Studio's own layout. Remove the old file uploader and custom quiz builder from that path.
2. Show teachers only the question and content types native D1 grading supports — or add grading for the rest (ordering, drag-and-drop). No choice a teacher can make may fail at review.
3. Learner lesson player renders H5P lessons; xAPI results land in D1 (quiz_attempts, lesson_progress) as the authority.
4. Interactive video plays the lesson's Mux video with signed playback.
5. H5P looks like TNGO: one TNGO stylesheet in every H5P frame; Plus Jakarta Sans, TNGO colours, buttons, radii, focus ring, icon controls; hide every H5P logo, Reuse, Embed, Rights of use and H5P mark. Light theme for Academy.
6. Draft lifecycle: closed_at / expires_at; delete orphaned private files on close or expiry.
7. Acceptance in a real browser through the mounted, signed-in routes with real H5P libraries: author, save, reload, upload an image, stale-tab conflict, ownership revoked mid-edit; then complete each lesson type as a learner and see the score in D1.
8. Every H5P screen matches its frames at 390 / 1440 / 1920 (draw any missing frame first, in "FOR OWNER APPROVAL").
9. Delete the old /api/academy-studio/courses/** authoring routes and old course-authoring code that Course Studio on D1 doesn't use, and every link to them.

== MODE: BUILD AND SHIP (owner, 4 Nov) ==
- EVERYTHING IS APPROVED. Do not ask questions, ask for approval, or post plans and wait. When something is unclear, take the reading that fits the Figma files and this brief, note it in your report, and keep going.
- Repo TNGO-TV/tngo-tv. Base: claude/integrate-lanes-20261009 (live on tngo.tv at 3075a877). Push to YOUR branch only. Claude merges your branch into integration, and Cloudflare Workers Builds deploys tngo.tv.
- Before every push: node scripts/cloud-verify.mjs passes (type-check, lint, build, every test). Fix code, never tests. No skips, no todo.
- Push every checkpoint as soon as cloud-verify passes. Post one line per push: "PUSHED <branch> <sha> · <what>".
- Figma: components only from 00 Foundations 60:2, never scale an instance, Device variants, TNGO colour variables and text styles only. Placeholders show at their exact shape with their label (lib/domain/media-placeholders.ts) via Placecard / SlotMedia / TextPlaceholder. Nothing hidden when empty. No invented copy, people, prices or media.
- Checker rule (owner-approved): geometry rounds Figma values to Chromium's 1/64 px grid, then must match exactly; pixel threshold 0 with anti-aliasing-only differences excluded.
- Data: D1 migrations additive only, inside your number range; never edit an applied migration or drop a table. Stripe TEST mode only; prices set by the server; only a signed webhook marks anything paid.
- NEVER: secrets, Stripe live mode, Cloudflare settings, .github workflows, tngotv.com, the words demo / sample / "test mode" / "layout test" on any screen. On the Boston server, work only inside your own workspace folder.
- No "done" with an open item. Final message: one report — every item, its frame IDs, checker result and SHA.
